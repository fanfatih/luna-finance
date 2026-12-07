import type { Db } from './adapter'
import { monthBurden } from './expenses'
import { summariesBetween } from './finance'
import { addDays, diffDays, formatDate, monthLabel, toDateStr, todayStr } from '@/lib/date'
import { shiftYm } from '@/lib/expense'
import {
  calcDateFor, capitalFor, computeShare, DEFAULT_INVESTOR_SETTINGS, dueInvestorReminders, isPayoutStatus, parseReport, pendingBefore,
  periodFor, validateInvestorSettings, type CapitalEvents, type HistoryEvent, type InvestorHistoryRow, type InvestorReminder,
  type InvestorReport, type InvestorSettings, type PayoutStatus, type ReminderMonth, type ReminderWithdrawal,
} from '@/lib/investor'
import { rupiah } from '@/lib/money'

const now = (): number => Date.now()
const uid = (): string => crypto.randomUUID()
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const NAME_MAX = 80
const NOTE_MAX = 300
const text = (s: string | null | undefined): string | null => s?.trim() || null

/* ---------- Pengaturan (satu baris, id 'main') ---------- */

export async function loadInvestorSettings(db: Db): Promise<InvestorSettings> {
  const r = await db.all<{
    manager_capital: number; threshold: number; rate_low_bp: number; rate_high_bp: number
    calc_day: number; notice_days: number; default_deposit: number
  }>(`SELECT manager_capital, threshold, rate_low_bp, rate_high_bp, calc_day, notice_days, default_deposit FROM investor_settings WHERE id = 'main' AND deleted_at IS NULL`)
  if (!r.length) return { ...DEFAULT_INVESTOR_SETTINGS }
  const x = r[0]
  return {
    managerCapital: x.manager_capital, threshold: x.threshold, rateLowBp: x.rate_low_bp, rateHighBp: x.rate_high_bp,
    calcDay: x.calc_day, noticeDays: x.notice_days, defaultDeposit: x.default_deposit,
  }
}

export async function saveInvestorSettings(db: Db, s: InvestorSettings): Promise<void> {
  const err = validateInvestorSettings(s)
  if (err) throw new Error(err)
  await db.run(
    `INSERT INTO investor_settings (id, manager_capital, threshold, rate_low_bp, rate_high_bp, calc_day, notice_days, default_deposit, updated_at, deleted_at)
     VALUES ('main',?,?,?,?,?,?,?,?,NULL)
     ON CONFLICT(id) DO UPDATE SET manager_capital=excluded.manager_capital, threshold=excluded.threshold,
       rate_low_bp=excluded.rate_low_bp, rate_high_bp=excluded.rate_high_bp, calc_day=excluded.calc_day,
       notice_days=excluded.notice_days, default_deposit=excluded.default_deposit, updated_at=excluded.updated_at, deleted_at=NULL`,
    [s.managerCapital, s.threshold, s.rateLowBp, s.rateHighBp, s.calcDay, s.noticeDays, s.defaultDeposit, now()],
  )
}

/* ---------- Investor ---------- */

export interface Investor {
  id: string
  name: string
  phone: string | null
  bank: string | null
  account_no: string | null
  account_name: string | null
  joined_date: string | null
  note: string | null
}

export interface InvestorInput {
  name: string
  phone?: string | null
  bank?: string | null
  accountNo?: string | null
  accountName?: string | null
  joinedDate?: string | null
  note?: string | null
}

const INVESTOR_COLS = 'id, name, phone, bank, account_no, account_name, joined_date, note'

export async function listInvestors(db: Db): Promise<Investor[]> {
  return db.all<Investor>(`SELECT ${INVESTOR_COLS} FROM investors WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE, id`)
}

export async function getInvestor(db: Db, id: string): Promise<Investor> {
  const r = await db.all<Investor>(`SELECT ${INVESTOR_COLS} FROM investors WHERE id = ? AND deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Investor tidak ditemukan.')
  return r[0]
}

function validateInvestor(i: InvestorInput): void {
  if (!i.name.trim()) throw new Error('Nama investor wajib diisi.')
  if (i.name.trim().length > NAME_MAX) throw new Error(`Nama terlalu panjang (maksimal ${NAME_MAX} karakter).`)
  if ((i.note?.trim().length ?? 0) > NOTE_MAX) throw new Error(`Catatan terlalu panjang (maksimal ${NOTE_MAX} karakter).`)
  if (i.joinedDate && !DATE.test(i.joinedDate)) throw new Error('Tanggal bergabung tidak valid.')
}

export async function saveInvestor(db: Db, i: InvestorInput, id?: string): Promise<string> {
  validateInvestor(i)
  const vals = [i.name.trim(), text(i.phone), text(i.bank), text(i.accountNo), text(i.accountName), i.joinedDate || null, text(i.note)]
  if (id) {
    await getInvestor(db, id)
    await db.run(
      `UPDATE investors SET name=?, phone=?, bank=?, account_no=?, account_name=?, joined_date=?, note=?, updated_at=? WHERE id=?`,
      [...vals, now(), id],
    )
    return id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO investors (id, name, phone, bank, account_no, account_name, joined_date, note, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    [nid, ...vals, now()],
  )
  return nid
}

/** Investor yang sudah punya setoran, penarikan, atau hitungan tidak bisa dihapus, supaya riwayat dana tidak hilang. */
export async function deleteInvestor(db: Db, id: string): Promise<void> {
  for (const t of ['investor_deposits', 'investor_withdrawals', 'investor_payouts']) {
    if ((await db.all(`SELECT 1 FROM ${t} WHERE investor_id = ? AND deleted_at IS NULL LIMIT 1`, [id])).length) {
      throw new Error('Investor ini sudah punya setoran, penarikan, atau hitungan bagi hasil, jadi tidak bisa dihapus.')
    }
  }
  await db.run(`UPDATE investors SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Pencatatan modal masuk/keluar (dipakai setoran dan penarikan) ---------- */

async function insertCapitalMove(db: Db, date: string, amount: number, note: string): Promise<string> {
  const id = uid()
  await db.run(`INSERT INTO capital_moves (id, date, amount, note, updated_at) VALUES (?,?,?,?,?)`, [id, date, amount, note, now()])
  return id
}

async function dropCapitalMove(db: Db, id: string | null): Promise<void> {
  if (id) await db.run(`UPDATE capital_moves SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`, [now(), now(), id])
}

async function channelName(db: Db, id: string | null): Promise<string | null> {
  if (!id) return null
  const r = await db.all<{ name: string }>(`SELECT name FROM channels WHERE id = ?`, [id])
  return r[0]?.name ?? null
}

async function assertChannel(db: Db, id: string | null, keep: string | null): Promise<void> {
  if (!id || id === keep) return
  if (!(await db.all(`SELECT 1 FROM channels WHERE id = ? AND deleted_at IS NULL`, [id])).length) throw new Error('Channel tidak ditemukan.')
}

/* ---------- Modal investor ---------- */

interface DepositRow { id: string; date: string; amount: number }
interface WithdrawalRow { id: string; effective_date: string; amount: number }

export async function capitalEvents(db: Db, investorId: string): Promise<CapitalEvents> {
  const [deps, wds, pays] = await Promise.all([
    db.all<DepositRow>(`SELECT id, date, amount FROM investor_deposits WHERE investor_id = ? AND deleted_at IS NULL`, [investorId]),
    db.all<WithdrawalRow>(`SELECT id, effective_date, amount FROM investor_withdrawals WHERE investor_id = ? AND deleted_at IS NULL`, [investorId]),
    db.all<{ month: string; share: number; status: string }>(`SELECT month, share, status FROM investor_payouts WHERE investor_id = ? AND deleted_at IS NULL`, [investorId]),
  ])
  return {
    deposits: deps.map((d) => ({ date: d.date, amount: d.amount })),
    withdrawals: wds.map((w) => ({ effectiveDate: w.effective_date, amount: w.amount })),
    payouts: pays,
  }
}

/** Modal investor saat ini: semua setoran, dikurangi semua penarikan yang sudah dicatat, ditambah bagi hasil yang sudah ditambahkan. */
export async function investorCapitalNow(db: Db, investorId: string, ignoreWithdrawalId?: string): Promise<number> {
  const [deps, wds, pays] = await Promise.all([
    db.all<{ s: number | null }>(`SELECT SUM(amount) AS s FROM investor_deposits WHERE investor_id = ? AND deleted_at IS NULL`, [investorId]),
    db.all<{ s: number | null }>(
      `SELECT SUM(amount) AS s FROM investor_withdrawals WHERE investor_id = ? AND deleted_at IS NULL AND id <> ?`, [investorId, ignoreWithdrawalId ?? ''],
    ),
    db.all<{ s: number | null }>(`SELECT SUM(share) AS s FROM investor_payouts WHERE investor_id = ? AND deleted_at IS NULL AND status = 'ditambahkan'`, [investorId]),
  ])
  return (deps[0]?.s ?? 0) - (wds[0]?.s ?? 0) + (pays[0]?.s ?? 0)
}

/**
 * Setoran atau penarikan yang tanggalnya sudah masuk ke hitungan bulan yang dikirim atau sudah ditambahkan
 * tidak boleh diubah, supaya laporan yang sudah terkirim tidak berubah diam-diam.
 */
async function assertNotLocked(db: Db, investorId: string, date: string): Promise<void> {
  const rows = await db.all<{ month: string; period_from: string }>(
    `SELECT month, period_from FROM investor_payouts WHERE investor_id = ? AND deleted_at IS NULL AND status <> 'draf' ORDER BY month`,
    [investorId],
  )
  for (const p of rows) {
    if (date <= addDays(p.period_from, -1)) {
      throw new Error(`Tanggal ini sudah masuk hitungan ${monthLabel(p.month)} yang statusnya bukan draf. Kembalikan hitungan itu ke draf dulu bila memang perlu diubah.`)
    }
  }
}

/* ---------- Setoran ---------- */

export interface Deposit {
  id: string
  investor_id: string
  date: string
  amount: number
  channel_id: string | null
  channel_name: string | null
  note: string | null
  capital_move_id: string | null
}

export interface DepositInput {
  investorId: string
  date: string
  amount: number
  channelId?: string | null
  note?: string | null
}

const DEPOSIT_SELECT = `SELECT d.id, d.investor_id, d.date, d.amount, d.channel_id, c.name AS channel_name, d.note, d.capital_move_id
  FROM investor_deposits d LEFT JOIN channels c ON c.id = d.channel_id`

export async function listDeposits(db: Db, investorId: string): Promise<Deposit[]> {
  return db.all<Deposit>(`${DEPOSIT_SELECT} WHERE d.investor_id = ? AND d.deleted_at IS NULL ORDER BY d.date DESC, d.updated_at DESC`, [investorId])
}

function validateMoney(date: string, amount: number, note: string | null | undefined): void {
  if (!DATE.test(date)) throw new Error('Tanggal tidak valid.')
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Nominal harus lebih dari nol.')
  if ((note?.trim().length ?? 0) > NOTE_MAX) throw new Error(`Catatan terlalu panjang (maksimal ${NOTE_MAX} karakter).`)
}

/** Setoran investor. Otomatis tercatat sebagai modal masuk (tidak dihitung sebagai profit). */
export async function addDeposit(db: Db, d: DepositInput): Promise<string> {
  const inv = await getInvestor(db, d.investorId)
  validateMoney(d.date, d.amount, d.note)
  await assertChannel(db, d.channelId ?? null, null)
  await assertNotLocked(db, d.investorId, d.date)
  const ch = await channelName(db, d.channelId ?? null)
  const moveId = await insertCapitalMove(db, d.date, d.amount, `Setoran investor ${inv.name}${ch ? ` ke ${ch}` : ''}`)
  const id = uid()
  await db.run(
    `INSERT INTO investor_deposits (id, investor_id, date, amount, channel_id, note, capital_move_id, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    [id, d.investorId, d.date, d.amount, d.channelId || null, text(d.note), moveId, now()],
  )
  return id
}

async function getDeposit(db: Db, id: string): Promise<Deposit> {
  const r = await db.all<Deposit>(`${DEPOSIT_SELECT} WHERE d.id = ? AND d.deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Setoran tidak ditemukan.')
  return r[0]
}

export async function updateDeposit(db: Db, id: string, d: Omit<DepositInput, 'investorId'>): Promise<void> {
  const cur = await getDeposit(db, id)
  const inv = await getInvestor(db, cur.investor_id)
  validateMoney(d.date, d.amount, d.note)
  await assertChannel(db, d.channelId ?? null, cur.channel_id)
  await assertNotLocked(db, cur.investor_id, cur.date)
  await assertNotLocked(db, cur.investor_id, d.date)
  const ch = await channelName(db, d.channelId ?? null)
  const note = `Setoran investor ${inv.name}${ch ? ` ke ${ch}` : ''}`
  let moveId = cur.capital_move_id
  const live = moveId ? await db.all(`SELECT 1 FROM capital_moves WHERE id = ? AND deleted_at IS NULL`, [moveId]) : []
  if (live.length) {
    await db.run(`UPDATE capital_moves SET date=?, amount=?, note=?, updated_at=? WHERE id=?`, [d.date, d.amount, note, now(), moveId])
  } else {
    moveId = await insertCapitalMove(db, d.date, d.amount, note)
  }
  await db.run(
    `UPDATE investor_deposits SET date=?, amount=?, channel_id=?, note=?, capital_move_id=?, updated_at=? WHERE id=?`,
    [d.date, d.amount, d.channelId || null, text(d.note), moveId, now(), id],
  )
  if ((await investorCapitalNow(db, cur.investor_id)) < 0) {
    // kembalikan perubahan: nominal lebih kecil membuat penarikan yang sudah ada melebihi modal
    await db.run(`UPDATE investor_deposits SET date=?, amount=?, channel_id=?, note=?, updated_at=? WHERE id=?`, [cur.date, cur.amount, cur.channel_id, cur.note, now(), id])
    await db.run(`UPDATE capital_moves SET date=?, amount=?, updated_at=? WHERE id=?`, [cur.date, cur.amount, now(), moveId])
    throw new Error('Nominal ini membuat penarikan yang sudah dicatat melebihi modal investor.')
  }
}

export async function deleteDeposit(db: Db, id: string): Promise<void> {
  const cur = await getDeposit(db, id)
  await assertNotLocked(db, cur.investor_id, cur.date)
  if ((await investorCapitalNow(db, cur.investor_id)) - cur.amount < 0) {
    throw new Error('Setoran ini tidak bisa dihapus karena penarikan yang sudah dicatat akan melebihi modal investor.')
  }
  await db.run(`UPDATE investor_deposits SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
  await dropCapitalMove(db, cur.capital_move_id)
}

/* ---------- Penarikan ---------- */

export interface Withdrawal {
  id: string
  investor_id: string
  request_date: string
  effective_date: string
  amount: number
  channel_id: string | null
  channel_name: string | null
  note: string | null
  paid_date: string | null
  capital_move_id: string | null
}

export interface WithdrawalInput {
  investorId: string
  requestDate: string
  effectiveDate: string
  amount: number
  channelId?: string | null
  note?: string | null
}

const WITHDRAWAL_SELECT = `SELECT w.id, w.investor_id, w.request_date, w.effective_date, w.amount, w.channel_id, c.name AS channel_name,
  w.note, w.paid_date, w.capital_move_id FROM investor_withdrawals w LEFT JOIN channels c ON c.id = w.channel_id`

export async function listWithdrawals(db: Db, investorId: string): Promise<Withdrawal[]> {
  return db.all<Withdrawal>(`${WITHDRAWAL_SELECT} WHERE w.investor_id = ? AND w.deleted_at IS NULL ORDER BY w.effective_date DESC, w.updated_at DESC`, [investorId])
}

async function getWithdrawal(db: Db, id: string): Promise<Withdrawal> {
  const r = await db.all<Withdrawal>(`${WITHDRAWAL_SELECT} WHERE w.id = ? AND w.deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Penarikan tidak ditemukan.')
  return r[0]
}

async function validateWithdrawal(db: Db, w: WithdrawalInput, ignoreId: string | undefined, keepChannel: string | null): Promise<void> {
  validateMoney(w.requestDate, w.amount, w.note)
  if (!DATE.test(w.effectiveDate)) throw new Error('Tanggal efektif tidak valid.')
  if (w.effectiveDate < w.requestDate) throw new Error('Tanggal efektif tidak boleh sebelum tanggal permintaan.')
  await assertChannel(db, w.channelId ?? null, keepChannel)
  const available = await investorCapitalNow(db, w.investorId, ignoreId)
  if (w.amount > available) {
    throw new Error(`Penarikan ${rupiah(w.amount)} melebihi modal investor saat ini (${rupiah(Math.max(available, 0))}).`)
  }
}

/** Permintaan tarik dana. Modal investor berkurang sejak tanggal efektif, dan uangnya baru tercatat keluar saat ditandai dibayar. */
export async function addWithdrawal(db: Db, w: WithdrawalInput): Promise<string> {
  await getInvestor(db, w.investorId)
  await validateWithdrawal(db, w, undefined, null)
  await assertNotLocked(db, w.investorId, w.effectiveDate)
  const id = uid()
  await db.run(
    `INSERT INTO investor_withdrawals (id, investor_id, request_date, effective_date, amount, channel_id, note, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    [id, w.investorId, w.requestDate, w.effectiveDate, w.amount, w.channelId || null, text(w.note), now()],
  )
  return id
}

export async function updateWithdrawal(db: Db, id: string, w: Omit<WithdrawalInput, 'investorId'>): Promise<void> {
  const cur = await getWithdrawal(db, id)
  if (cur.paid_date) throw new Error('Penarikan yang sudah dibayar tidak bisa diubah. Batalkan status dibayar dulu.')
  const input = { ...w, investorId: cur.investor_id }
  await validateWithdrawal(db, input, id, cur.channel_id)
  await assertNotLocked(db, cur.investor_id, cur.effective_date)
  await assertNotLocked(db, cur.investor_id, w.effectiveDate)
  await db.run(
    `UPDATE investor_withdrawals SET request_date=?, effective_date=?, amount=?, channel_id=?, note=?, updated_at=? WHERE id=?`,
    [w.requestDate, w.effectiveDate, w.amount, w.channelId || null, text(w.note), now(), id],
  )
}

/** Tandai uang sudah ditransfer ke investor: tercatat sebagai modal keluar pada tanggal itu. */
export async function payWithdrawal(db: Db, id: string, date: string): Promise<void> {
  const cur = await getWithdrawal(db, id)
  if (cur.paid_date) throw new Error('Penarikan ini sudah ditandai dibayar.')
  if (!DATE.test(date)) throw new Error('Tanggal tidak valid.')
  const inv = await getInvestor(db, cur.investor_id)
  const moveId = await insertCapitalMove(db, date, -cur.amount, `Penarikan investor ${inv.name}${cur.channel_name ? ` dari ${cur.channel_name}` : ''}`)
  await db.run(`UPDATE investor_withdrawals SET paid_date=?, capital_move_id=?, updated_at=? WHERE id=?`, [date, moveId, now(), id])
}

export async function unpayWithdrawal(db: Db, id: string): Promise<void> {
  const cur = await getWithdrawal(db, id)
  if (!cur.paid_date) return
  await dropCapitalMove(db, cur.capital_move_id)
  await db.run(`UPDATE investor_withdrawals SET paid_date=NULL, capital_move_id=NULL, updated_at=? WHERE id=?`, [now(), id])
}

export async function deleteWithdrawal(db: Db, id: string): Promise<void> {
  const cur = await getWithdrawal(db, id)
  await assertNotLocked(db, cur.investor_id, cur.effective_date)
  await dropCapitalMove(db, cur.capital_move_id)
  await db.run(`UPDATE investor_withdrawals SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Hitungan bagi hasil ---------- */

export interface Payout {
  id: string
  investor_id: string
  month: string
  period_from: string
  period_to: string
  manager_capital: number
  investor_capital: number
  gross_profit: number
  burden: number
  net_profit: number
  weighted: number
  share: number
  status: PayoutStatus
  recorded_days: number
  period_days: number
  params: string | null
  sent_date: string | null
  added_date: string | null
  note: string | null
}

const PAYOUT_COLS = `id, investor_id, month, period_from, period_to, manager_capital, investor_capital, gross_profit, burden, net_profit,
  weighted, share, status, recorded_days, period_days, params, sent_date, added_date, note`

export async function listPayouts(db: Db, investorId: string): Promise<Payout[]> {
  return db.all<Payout>(`SELECT ${PAYOUT_COLS} FROM investor_payouts WHERE investor_id = ? AND deleted_at IS NULL ORDER BY month DESC`, [investorId])
}

export async function getPayout(db: Db, id: string): Promise<Payout> {
  const r = await db.all<Payout>(`SELECT ${PAYOUT_COLS} FROM investor_payouts WHERE id = ? AND deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Hitungan bagi hasil tidak ditemukan.')
  return r[0]
}

interface PayoutParams { threshold: number; rateLowBp: number; rateHighBp: number; calcDay: number }

export function payoutParams(p: Pick<Payout, 'params'>): PayoutParams {
  try {
    const x = JSON.parse(p.params ?? '') as Partial<PayoutParams>
    if (typeof x.threshold === 'number' && typeof x.rateLowBp === 'number' && typeof x.rateHighBp === 'number') {
      return { threshold: x.threshold, rateLowBp: x.rateLowBp, rateHighBp: x.rateHighBp, calcDay: x.calcDay ?? 30 }
    }
  } catch { /* pakai bawaan di bawah */ }
  return { threshold: DEFAULT_INVESTOR_SETTINGS.threshold, rateLowBp: DEFAULT_INVESTOR_SETTINGS.rateLowBp, rateHighBp: DEFAULT_INVESTOR_SETTINGS.rateHighBp, calcDay: 30 }
}

interface Figures {
  month: string
  periodFrom: string
  periodTo: string
  managerCapital: number
  investorCapital: number
  grossProfit: number
  burden: number
  netProfit: number
  weighted: number
  share: number
  recordedDays: number
  periodDays: number
  params: PayoutParams
}

async function livePayoutRow(db: Db, investorId: string, ym: string): Promise<Payout | null> {
  const r = await db.all<Payout>(`SELECT ${PAYOUT_COLS} FROM investor_payouts WHERE investor_id = ? AND month = ? AND deleted_at IS NULL LIMIT 1`, [investorId, ym])
  return r[0] ?? null
}

/** Hitung angka bagi hasil bulan `ym` dari data sekarang, tanpa menyimpan apa pun. */
async function figuresFor(db: Db, investorId: string, ym: string): Promise<Figures> {
  if (!MONTH.test(ym)) throw new Error('Bulan tidak valid.')
  await getInvestor(db, investorId)
  const s = await loadInvestorSettings(db)
  const ev = await capitalEvents(db, investorId)

  const pending = pendingBefore(ym, s.calcDay, ev)
  if (pending) {
    throw new Error(`Bagi hasil ${monthLabel(pending)} belum ditambahkan ke modal. Selesaikan dulu supaya modal bulan ini sudah benar.`)
  }
  const capital = capitalFor(ym, s.calcDay, ev)
  if (capital <= 0) {
    throw new Error(`Belum ada modal investor yang dihitung di ${monthLabel(ym)}. Setoran baru dihitung mulai bulan setelah tanggal ${s.calcDay} bulan setoran.`)
  }

  // Periode menyambung tepat setelah hitungan bulan sebelumnya, walau tanggal hitung pernah diubah.
  const prev = await livePayoutRow(db, investorId, shiftYm(ym, -1))
  const planned = periodFor(ym, s.calcDay)
  const periodFrom = prev ? addDays(prev.period_to, 1) : planned.from
  const periodTo = planned.to
  if (periodFrom > periodTo) throw new Error('Periode hitungan tidak valid. Cek tanggal hitung di Pengaturan Investor.')

  const days = await summariesBetween(db, periodFrom, periodTo)
  const grossProfit = days.reduce((a, d) => a + (d.profit ?? 0), 0)
  const burden = (await monthBurden(db, ym)).total
  const netProfit = grossProfit - burden
  const r = computeShare({
    investorCapital: capital, managerCapital: s.managerCapital, netProfit,
    threshold: s.threshold, rateLowBp: s.rateLowBp, rateHighBp: s.rateHighBp,
  })
  return {
    month: ym, periodFrom, periodTo, managerCapital: s.managerCapital, investorCapital: capital, grossProfit, burden, netProfit,
    weighted: r.weighted, share: r.share, recordedDays: days.length, periodDays: diffDays(periodFrom, periodTo) + 1,
    params: { threshold: s.threshold, rateLowBp: s.rateLowBp, rateHighBp: s.rateHighBp, calcDay: s.calcDay },
  }
}

/**
 * Hitung (atau hitung ulang) bagi hasil satu bulan dan simpan sebagai draf. Hitungan yang sudah dikirim
 * atau ditambahkan ke modal tidak bisa ditimpa: kembalikan ke draf dulu.
 */
export async function computePayout(db: Db, investorId: string, ym: string): Promise<string> {
  const existing = await livePayoutRow(db, investorId, ym)
  if (existing && existing.status !== 'draf') {
    throw new Error(`Bagi hasil ${monthLabel(ym)} sudah ${existing.status === 'dikirim' ? 'dikirim' : 'ditambahkan ke modal'}. Kembalikan ke draf dulu untuk menghitung ulang.`)
  }
  const f = await figuresFor(db, investorId, ym)
  const vals = [
    f.periodFrom, f.periodTo, f.managerCapital, f.investorCapital, f.grossProfit, f.burden, f.netProfit, f.weighted, f.share,
    f.recordedDays, f.periodDays, JSON.stringify(f.params),
  ]
  if (existing) {
    await db.run(
      `UPDATE investor_payouts SET period_from=?, period_to=?, manager_capital=?, investor_capital=?, gross_profit=?, burden=?, net_profit=?,
         weighted=?, share=?, recorded_days=?, period_days=?, params=?, updated_at=? WHERE id=?`,
      [...vals, now(), existing.id],
    )
    return existing.id
  }
  const id = uid()
  await db.run(
    `INSERT INTO investor_payouts (id, investor_id, month, period_from, period_to, manager_capital, investor_capital, gross_profit, burden,
       net_profit, weighted, share, status, recorded_days, period_days, params, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'draf',?,?,?,?)`,
    [id, investorId, ym, ...vals.slice(0, 9), ...vals.slice(9), now()],
  )
  return id
}

export async function deletePayout(db: Db, id: string): Promise<void> {
  const p = await getPayout(db, id)
  if (p.status !== 'draf') throw new Error('Hanya hitungan berstatus draf yang bisa dihapus. Kembalikan ke draf dulu.')
  await db.run(`UPDATE investor_payouts SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/** Isi laporan dari satu hitungan. Untuk draf dipakai langsung sebagai pratinjau, untuk yang dikirim disimpan sebagai salinan. */
export async function buildReport(db: Db, payoutId: string, createdDate = todayStr()): Promise<InvestorReport> {
  const p = await getPayout(db, payoutId)
  const inv = await getInvestor(db, p.investor_id)
  const params = payoutParams(p)
  const r = computeShare({
    investorCapital: p.investor_capital, managerCapital: p.manager_capital, netProfit: p.net_profit,
    threshold: params.threshold, rateLowBp: params.rateLowBp, rateHighBp: params.rateHighBp,
  })
  const [deps, wds, past] = await Promise.all([
    db.all<{ s: number | null }>(
      `SELECT SUM(amount) AS s FROM investor_deposits WHERE investor_id = ? AND deleted_at IS NULL AND date >= ? AND date <= ?`,
      [p.investor_id, p.period_from, p.period_to],
    ),
    db.all<{ s: number | null }>(
      `SELECT SUM(amount) AS s FROM investor_withdrawals WHERE investor_id = ? AND deleted_at IS NULL AND effective_date >= ? AND effective_date <= ?`,
      [p.investor_id, p.period_from, p.period_to],
    ),
    db.all<{ month: string; investor_capital: number; net_profit: number; share: number }>(
      `SELECT month, investor_capital, net_profit, share FROM investor_payouts
       WHERE investor_id = ? AND deleted_at IS NULL AND status <> 'draf' AND month < ? ORDER BY month DESC LIMIT 6`,
      [p.investor_id, p.month],
    ),
  ])
  const depositsInPeriod = deps[0]?.s ?? 0
  const withdrawalsInPeriod = wds[0]?.s ?? 0
  const history: InvestorHistoryRow[] = past
    .map((h) => ({ month: h.month, capitalStart: h.investor_capital, netProfit: h.net_profit, share: h.share }))
    .reverse()
  return {
    version: 1, investorName: inv.name, month: p.month, periodFrom: p.period_from, periodTo: p.period_to, createdDate,
    managerCapital: p.manager_capital, investorCapital: p.investor_capital, portionPct: r.portionPct,
    grossProfit: p.gross_profit, burden: p.burden, netProfit: p.net_profit,
    threshold: params.threshold, rateLowBp: params.rateLowBp, rateHighBp: params.rateHighBp,
    base: r.base, excess: r.excess, weighted: p.weighted, share: p.share,
    depositsInPeriod, withdrawalsInPeriod, capitalAfter: p.investor_capital + p.share + depositsInPeriod - withdrawalsInPeriod,
    recordedDays: p.recorded_days, periodDays: p.period_days, history,
  }
}

export interface ReportCopy {
  id: string
  payout_id: string
  month: string
  created_date: string
  snapshot: string
}

export async function listReports(db: Db, investorId: string): Promise<ReportCopy[]> {
  return db.all<ReportCopy>(
    `SELECT id, payout_id, month, created_date, snapshot FROM investor_reports WHERE investor_id = ? AND deleted_at IS NULL ORDER BY created_date DESC, updated_at DESC`,
    [investorId],
  )
}

export async function latestReportCopy(db: Db, payoutId: string): Promise<InvestorReport | null> {
  const r = await db.all<{ snapshot: string }>(
    `SELECT snapshot FROM investor_reports WHERE payout_id = ? AND deleted_at IS NULL ORDER BY created_date DESC, updated_at DESC LIMIT 1`,
    [payoutId],
  )
  return r.length ? parseReport(r[0].snapshot) : null
}

/**
 * Ubah status hitungan: draf -> dikirim -> ditambahkan ke modal (dan mundur satu langkah).
 * Dikirim dan ditambahkan baru boleh sesudah tanggal hitung. Saat dikirim, angka dicek ulang terhadap data
 * sekarang dan salinan laporan disimpan. Ditambahkan ke modal hanya catatan buku, bukan uang masuk, jadi
 * tidak membuat modal masuk dan tidak mengubah saldo channel.
 */
export async function setPayoutStatus(db: Db, id: string, next: PayoutStatus, today = todayStr()): Promise<void> {
  if (!isPayoutStatus(next)) throw new Error('Status tidak dikenal.')
  const p = await getPayout(db, id)
  if (p.status === next) return
  const ok =
    (p.status === 'draf' && next === 'dikirim') || (p.status === 'dikirim' && (next === 'draf' || next === 'ditambahkan')) ||
    (p.status === 'ditambahkan' && next === 'dikirim')
  if (!ok) throw new Error('Urutan status harus draf, dikirim, lalu ditambahkan ke modal.')

  if (next === 'dikirim' && p.status === 'draf') {
    if (today < p.period_to) throw new Error(`Belum tanggal hitung (${formatDate(p.period_to)}). Kirim laporan setelah tanggal itu supaya profit bulan ini sudah lengkap.`)
    const f = await figuresFor(db, p.investor_id, p.month)
    if (f.share !== p.share || f.netProfit !== p.net_profit || f.investorCapital !== p.investor_capital || f.periodTo !== p.period_to) {
      throw new Error('Data berubah sejak dihitung (saldo, biaya, atau setoran). Hitung ulang dulu, cek angkanya, lalu kirim.')
    }
    const report = await buildReport(db, id, today)
    await db.run(
      `INSERT INTO investor_reports (id, payout_id, investor_id, month, created_date, snapshot, updated_at) VALUES (?,?,?,?,?,?,?)`,
      [uid(), id, p.investor_id, p.month, today, JSON.stringify(report), now()],
    )
    await db.run(`UPDATE investor_payouts SET status='dikirim', sent_date=?, updated_at=? WHERE id=?`, [today, now(), id])
    return
  }
  if (next === 'ditambahkan') {
    await db.run(`UPDATE investor_payouts SET status='ditambahkan', added_date=?, updated_at=? WHERE id=?`, [today, now(), id])
    return
  }
  if (next === 'dikirim' && p.status === 'ditambahkan') {
    const later = await db.all(`SELECT 1 FROM investor_payouts WHERE investor_id = ? AND month > ? AND deleted_at IS NULL LIMIT 1`, [p.investor_id, p.month])
    if (later.length) throw new Error('Ada hitungan bulan berikutnya yang memakai modal ini. Hapus hitungan itu dulu.')
    await db.run(`UPDATE investor_payouts SET status='dikirim', added_date=NULL, updated_at=? WHERE id=?`, [now(), id])
    return
  }
  // dikirim -> draf: salinan laporan yang pernah dikirim tetap disimpan sebagai riwayat
  await db.run(`UPDATE investor_payouts SET status='draf', sent_date=NULL, updated_at=? WHERE id=?`, [now(), id])
}

/* ---------- Ringkasan dan riwayat ---------- */

export interface InvestorSummary {
  investor: Investor
  capital: number
  portionPct: number
  totalDeposits: number
  totalWithdrawn: number
  totalShare: number
  lastPayout: Payout | null
  /** Bulan yang bisa dihitung berikutnya, atau null bila belum ada setoran. */
  nextMonth: string | null
  nextCalcDate: string | null
}

export async function investorSummary(db: Db, investorId: string, today = todayStr()): Promise<InvestorSummary> {
  const investor = await getInvestor(db, investorId)
  const s = await loadInvestorSettings(db)
  const [capital, ev, payouts] = await Promise.all([investorCapitalNow(db, investorId), capitalEvents(db, investorId), listPayouts(db, investorId)])
  const totalDeposits = ev.deposits.reduce((a, d) => a + d.amount, 0)
  const totalWithdrawn = ev.withdrawals.reduce((a, w) => a + w.amount, 0)
  const added = payouts.filter((p) => p.status === 'ditambahkan')
  const totalShare = added.reduce((a, p) => a + p.share, 0)
  const total = s.managerCapital + Math.max(capital, 0)
  const portionPct = total > 0 ? Math.round((Math.max(capital, 0) / total) * 10_000) / 100 : 0

  // Bulan berikutnya: yang pertama belum ditambahkan ke modal, mulai dari bulan modal pertama ada.
  const thisMonth = today.slice(0, 7)
  let nextMonth: string | null = null
  for (let m = shiftYm(thisMonth, -24); m <= shiftYm(thisMonth, 1); m = shiftYm(m, 1)) {
    if (capitalFor(m, s.calcDay, ev) <= 0) continue
    if (!payouts.some((p) => p.month === m && p.status === 'ditambahkan')) { nextMonth = m; break }
  }
  return {
    investor, capital, portionPct, totalDeposits, totalWithdrawn, totalShare,
    lastPayout: added[0] ?? null, nextMonth, nextCalcDate: nextMonth ? calcDateFor(nextMonth, s.calcDay) : null,
  }
}

/** Semua kejadian dana investor untuk CSV: setoran, penarikan (pada tanggal efektif), dan bagi hasil yang ditambahkan. */
export async function historyEvents(db: Db, investorId: string): Promise<HistoryEvent[]> {
  const [deps, wds, pays] = await Promise.all([listDeposits(db, investorId), listWithdrawals(db, investorId), listPayouts(db, investorId)])
  const out: HistoryEvent[] = []
  for (const d of deps) out.push({ date: d.date, kind: 'setoran', label: 'Setoran', amount: d.amount, note: d.note ?? '' })
  for (const w of wds) {
    out.push({
      date: w.effective_date, kind: 'penarikan', label: w.paid_date ? 'Penarikan (sudah dibayar)' : 'Penarikan (belum dibayar)',
      amount: -w.amount, note: w.note ?? '',
    })
  }
  for (const p of pays) {
    if (p.status !== 'ditambahkan') continue
    out.push({ date: p.added_date ?? p.period_to, kind: 'bagi-hasil', label: `Bagi hasil ${monthLabel(p.month)}`, amount: p.share, note: '' })
  }
  return out
}

/* ---------- Pengingat ---------- */

/** Ambil pengingat investor yang sudah waktunya dan tandai sudah dikirim. Pemanggil yang menampilkannya. */
export async function collectInvestorReminders(db: Db, nowMs = Date.now()): Promise<InvestorReminder[]> {
  const investors = await listInvestors(db)
  if (!investors.length) return []
  const s = await loadInvestorSettings(db)
  const thisMonth = toDateStr(new Date(nowMs)).slice(0, 7)
  const months: ReminderMonth[] = []
  const withdrawals: ReminderWithdrawal[] = []
  for (const inv of investors) {
    const ev = await capitalEvents(db, inv.id)
    const payouts = await listPayouts(db, inv.id)
    for (const ym of [shiftYm(thisMonth, -1), thisMonth]) {
      if (capitalFor(ym, s.calcDay, ev) <= 0) continue
      const p = payouts.find((x) => x.month === ym)
      months.push({ month: ym, calcDate: calcDateFor(ym, s.calcDay), investorName: inv.name, status: p?.status ?? null })
    }
    const wds = await db.all<{ id: string; effective_date: string; amount: number; updated_at: number }>(
      `SELECT id, effective_date, amount, updated_at FROM investor_withdrawals WHERE investor_id = ? AND deleted_at IS NULL AND paid_date IS NULL`,
      [inv.id],
    )
    for (const w of wds) withdrawals.push({ id: w.id, investorName: inv.name, effectiveDate: w.effective_date, amount: w.amount, updatedAt: w.updated_at })
  }
  const logged = await db.all<{ key: string }>(`SELECT key FROM reminder_log WHERE key LIKE 'inv|%'`)
  const due = dueInvestorReminders(months, withdrawals, nowMs, new Set(logged.map((r) => r.key)))
  for (const r of due) await db.run(`INSERT OR REPLACE INTO reminder_log (key, at) VALUES (?, ?)`, [r.key, nowMs])
  return due
}
