import { addDays, diffDays, formatDate, formatShort, monthLabel, toDateStr } from './date'
import { monthIndex, shiftYm } from './expense'
import { rupiah } from './money'

/* ---------- Pengaturan ---------- */

/**
 * Angka yang dipakai hitungan bagi hasil. Semuanya bisa diubah di Pengaturan Investor.
 * Persentase disimpan sebagai basis poin (3000 = 30%) supaya tetap bilangan bulat.
 */
export interface InvestorSettings {
  /** Modal pengelola (uang pemilik aplikasi). Tetap manual, tidak naik sendiri dari laba. */
  managerCapital: number
  /** Batas profit bersih bulanan antara tingkat 1 dan tingkat 2. */
  threshold: number
  rateLowBp: number
  rateHighBp: number
  /** Tanggal hitung tiap bulan. Di bulan yang lebih pendek dipakai hari terakhir bulan. */
  calcDay: number
  /** Lama pemberitahuan sebelum dana ditarik, dalam hari. Dasar untuk usulan tanggal efektif. */
  noticeDays: number
  /** Usulan nominal setoran bulanan. Hanya isian awal, bukan aturan. */
  defaultDeposit: number
}

export const DEFAULT_INVESTOR_SETTINGS: InvestorSettings = {
  managerCapital: 7_600_000,
  threshold: 1_000_000,
  rateLowBp: 3000,
  rateHighBp: 4000,
  calcDay: 30,
  noticeDays: 3,
  defaultDeposit: 1_000_000,
}

export function validateInvestorSettings(s: InvestorSettings): string | null {
  const int = (n: number) => Number.isInteger(n)
  if (!int(s.managerCapital) || s.managerCapital <= 0) return 'Modal pengelola harus lebih dari nol.'
  if (!int(s.threshold) || s.threshold <= 0) return 'Batas profit harus lebih dari nol.'
  for (const [name, bp] of [['tingkat 1', s.rateLowBp], ['tingkat 2', s.rateHighBp]] as const) {
    if (!int(bp) || bp < 0 || bp > 10_000) return `Persentase ${name} harus antara 0 dan 100.`
  }
  if (!int(s.calcDay) || s.calcDay < 1 || s.calcDay > 31) return 'Tanggal hitung harus antara 1 dan 31.'
  if (!int(s.noticeDays) || s.noticeDays < 0 || s.noticeDays > 365) return 'Lama pemberitahuan harus antara 0 dan 365 hari.'
  if (!int(s.defaultDeposit) || s.defaultDeposit < 0) return 'Usulan setoran tidak boleh negatif.'
  return null
}

/** "30%" atau "37,5%". */
export function pctLabel(bp: number): string {
  return `${(bp / 100).toString().replace('.', ',')}%`
}

/** Membaca persen yang diketik ("30", "37,5") jadi basis poin, atau null bila bukan angka 0 sampai 100 dengan paling banyak 2 desimal. */
export function parsePercentBp(raw: string): number | null {
  const s = raw.trim().replace('%', '').replace(',', '.').trim()
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null
  const n = Math.round(Number(s) * 100)
  return n >= 0 && n <= 10_000 ? n : null
}

/* ---------- Tanggal hitung dan periode ---------- */

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}

/** Tanggal hitung bulan `ym`: tanggal `calcDay`, atau hari terakhir bila bulannya lebih pendek. */
export function calcDateFor(ym: string, calcDay: number): string {
  return `${ym}-${String(Math.min(Math.max(calcDay, 1), daysInMonth(ym))).padStart(2, '0')}`
}

export interface Period {
  from: string
  to: string
}

/** Periode profit bulan `ym`: sehari setelah tanggal hitung bulan lalu sampai tanggal hitung bulan ini. */
export function periodFor(ym: string, calcDay: number): Period {
  return { from: addDays(calcDateFor(shiftYm(ym, -1), calcDay), 1), to: calcDateFor(ym, calcDay) }
}

/** Setoran dan penarikan sampai tanggal ini sudah dihitung sebagai modal bulan `ym`. */
export function capitalCutoff(ym: string, calcDay: number): string {
  return calcDateFor(shiftYm(ym, -1), calcDay)
}

/* ---------- Modal investor ---------- */

export type PayoutStatus = 'draf' | 'dikirim' | 'ditambahkan'

export const PAYOUT_STATUSES: readonly PayoutStatus[] = ['draf', 'dikirim', 'ditambahkan']
export const isPayoutStatus = (s: string): s is PayoutStatus => (PAYOUT_STATUSES as readonly string[]).includes(s)

export const payoutStatusLabel = (s: string): string =>
  s === 'ditambahkan' ? 'Ditambahkan ke modal' : s === 'dikirim' ? 'Dikirim' : 'Draf'

export interface CapitalEvents {
  deposits: { date: string; amount: number }[]
  /** Penarikan berlaku sejak tanggal efektifnya. */
  withdrawals: { effectiveDate: string; amount: number }[]
  /** Hanya bagi hasil berstatus "ditambahkan" yang menambah modal. */
  payouts: { month: string; share: number; status: string }[]
}

/**
 * Modal investor yang dipakai untuk hitungan bulan `ym`: saldo akhir bulan sebelumnya.
 * Setoran dan penarikan sampai tanggal hitung bulan lalu ikut, yang sesudahnya baru berlaku bulan berikutnya.
 */
export function capitalFor(ym: string, calcDay: number, ev: CapitalEvents): number {
  const cut = capitalCutoff(ym, calcDay)
  const idx = monthIndex(ym)
  let c = 0
  for (const d of ev.deposits) if (d.date <= cut) c += d.amount
  for (const w of ev.withdrawals) if (w.effectiveDate <= cut) c -= w.amount
  for (const p of ev.payouts) if (p.status === 'ditambahkan' && monthIndex(p.month) < idx) c += p.share
  return Math.max(c, 0)
}

/** Bulan pertama yang modalnya sudah lebih dari nol, atau null bila belum ada setoran. */
export function firstComputableMonth(calcDay: number, ev: CapitalEvents): string | null {
  const dates = ev.deposits.map((d) => d.date).sort()
  if (!dates.length) return null
  const start = dates[0].slice(0, 7)
  for (let i = 0; i <= 3; i++) {
    const ym = shiftYm(start, i)
    if (capitalFor(ym, calcDay, ev) > 0) return ym
  }
  return null
}

/**
 * Bulan paling awal sebelum `ym` yang punya modal tetapi bagi hasilnya belum ditambahkan ke modal.
 * Selama ada, bulan `ym` tidak boleh dihitung karena modalnya belum final.
 */
export function pendingBefore(ym: string, calcDay: number, ev: CapitalEvents): string | null {
  const first = firstComputableMonth(calcDay, ev)
  if (!first) return null
  for (let m = first; monthIndex(m) < monthIndex(ym); m = shiftYm(m, 1)) {
    if (capitalFor(m, calcDay, ev) <= 0) continue
    if (!ev.payouts.some((p) => p.month === m && p.status === 'ditambahkan')) return m
  }
  return null
}

/* ---------- Rumus bagi hasil ---------- */

export interface ShareInput {
  investorCapital: number
  managerCapital: number
  /** Profit bersih bulan itu. Nol atau negatif berarti bagi hasil Rp0. */
  netProfit: number
  threshold: number
  rateLowBp: number
  rateHighBp: number
}

export interface ShareResult {
  /** Bagi hasil, rupiah bulat. */
  share: number
  /** Bagian profit sampai batas dan di atas batas. */
  base: number
  excess: number
  /** Profit tertimbang (30% x bagian pertama + 40% x bagian kedua), dibulatkan untuk tampilan. */
  weighted: number
  /** Porsi modal investor dalam persen (misalnya 11.63). Hanya untuk tampilan. */
  portionPct: number
}

/**
 * Bagi hasil = porsi modal x profit tertimbang, dibulatkan ke rupiah terdekat (setengah naik).
 * Dihitung dengan bilangan bulat besar supaya persis tanpa selisih pecahan desimal.
 */
export function computeShare(i: ShareInput): ShareResult {
  const inv = Math.max(i.investorCapital, 0)
  const total = i.managerCapital + inv
  const portionPct = total > 0 ? Math.round((inv / total) * 10_000) / 100 : 0
  const profit = Math.max(i.netProfit, 0)
  const base = Math.min(profit, i.threshold)
  const excess = profit - base
  const weightedNum = BigInt(base) * BigInt(i.rateLowBp) + BigInt(excess) * BigInt(i.rateHighBp)
  const weighted = Number((2n * weightedNum + 10_000n) / 20_000n)
  if (profit <= 0 || inv <= 0 || total <= 0) return { share: 0, base, excess, weighted, portionPct }
  const num = BigInt(inv) * weightedNum
  const den = BigInt(total) * 10_000n
  const share = Number((2n * num + den) / (2n * den))
  return { share, base, excess, weighted, portionPct }
}

/* ---------- Laporan ke investor ---------- */

export interface InvestorHistoryRow {
  month: string
  capitalStart: number
  netProfit: number
  share: number
}

/** Isi laporan bulanan. Disimpan sebagai salinan saat dikirim, jadi tidak berubah walau data sesudahnya berubah. */
export interface InvestorReport {
  version: 1
  investorName: string
  month: string
  periodFrom: string
  periodTo: string
  createdDate: string
  managerCapital: number
  investorCapital: number
  portionPct: number
  grossProfit: number
  burden: number
  netProfit: number
  threshold: number
  rateLowBp: number
  rateHighBp: number
  base: number
  excess: number
  weighted: number
  share: number
  depositsInPeriod: number
  withdrawalsInPeriod: number
  /** Modal sesudah bagi hasil ditambahkan, ditambah setoran dan dikurangi penarikan di periode ini. */
  capitalAfter: number
  recordedDays: number
  periodDays: number
  history: InvestorHistoryRow[]
}

export function parseReport(raw: string | null): InvestorReport | null {
  if (!raw) return null
  try {
    const r = JSON.parse(raw) as Partial<InvestorReport>
    if (!r || r.version !== 1 || typeof r.month !== 'string' || typeof r.share !== 'number') return null
    return r as InvestorReport
  } catch {
    return null
  }
}

/** Teks WhatsApp ringkas. PDF dilampirkan sendiri oleh pengirim. */
export function reportMessage(brand: string, r: InvestorReport): string {
  const lines = [
    `Halo ${r.investorName}, berikut laporan bagi hasil ${monthLabel(r.month)} dari ${brand}.`,
    '',
    `Periode: ${formatDate(r.periodFrom)} sampai ${formatDate(r.periodTo)}`,
    `Profit usaha: ${rupiah(r.grossProfit)}`,
    `Biaya operasional: ${rupiah(r.burden)}`,
    `Profit bersih: ${rupiah(r.netProfit)}`,
    '',
    `Modal kamu di awal bulan: ${rupiah(r.investorCapital)}`,
    `Porsi modal: ${r.portionPct.toString().replace('.', ',')}%`,
  ]
  if (r.netProfit > 0) lines.push(`Bagi hasil: ${rupiah(r.share)}`)
  else lines.push('Bulan ini usaha tidak untung, jadi bagi hasil Rp0. Modalmu tidak berkurang.')
  if (r.depositsInPeriod > 0) lines.push(`Setoran bulan ini: ${rupiah(r.depositsInPeriod)}`)
  if (r.withdrawalsInPeriod > 0) lines.push(`Penarikan bulan ini: ${rupiah(r.withdrawalsInPeriod)}`)
  lines.push(`Modal setelah bagi hasil ditambahkan: ${rupiah(r.capitalAfter)}`)
  if (r.periodDays > r.recordedDays) lines.push('', `Catatan: ${r.periodDays - r.recordedDays} dari ${r.periodDays} hari di periode ini tidak punya catatan saldo.`)
  lines.push('', 'Rincian lengkap di PDF terlampir. Terima kasih.')
  return lines.join('\n')
}

/* ---------- Ringkasan kesepakatan (F1) ---------- */

export const AGREEMENT_DISCLAIMER =
  'Ringkasan ini membantu mencatat kesepakatan kalian berdua. Ini bukan nasihat hukum dan bukan perjanjian resmi. Tuliskan dan sepakati aturannya bersama sebelum uang masuk, dan tanyakan ke orang yang paham hukum atau akuntan bila perlu.'

/** Butir-butir kesepakatan dari angka di Pengaturan Investor. Dipakai halaman ringkasan dan PDF-nya. */
export function agreementLines(s: InvestorSettings, investorName: string): string[] {
  return [
    `Pihak: pengelola usaha Lunatopup dan investor (${investorName || 'nama investor belum diisi'}).`,
    `Modal pengelola yang dipakai dalam hitungan: ${rupiah(s.managerCapital)} (uang pengelola sendiri, tidak termasuk dana investor).`,
    `Setoran investor: ${rupiah(s.defaultDeposit)} per bulan untuk menambah saldo usaha. Semua dana investor diputar untuk usaha.`,
    `Bagi hasil dihitung dari profit bersih bulanan (profit usaha dikurangi biaya operasional), dikalikan porsi modal investor: modal investor dibagi (modal pengelola + modal investor).`,
    `Dua tingkat: investor mendapat ${pctLabel(s.rateLowBp)} dari profit bersih sampai ${rupiah(s.threshold)}, dan ${pctLabel(s.rateHighBp)} dari bagian profit di atas ${rupiah(s.threshold)}.`,
    'Bulan rugi atau tanpa untung: bagi hasil Rp0. Modal investor tidak dikurangi oleh kerugian.',
    'Bagi hasil tidak dibayar tunai, tetapi ditambahkan ke modal investor sehingga ikut dihitung di bulan berikutnya.',
    `Perhitungan tiap tanggal ${s.calcDay} (di bulan yang lebih pendek memakai hari terakhir bulan). Setoran dan penarikan sebulan berjalan mulai dihitung di bulan berikutnya.`,
    `Penarikan dana boleh kapan saja dengan pemberitahuan lebih dulu, bawaannya ${s.noticeDays} hari. Penarikan tidak bisa melebihi modal investor.`,
    'Pengelola mengirim laporan bulanan (PDF dan pesan WhatsApp) kepada investor.',
  ]
}

/* ---------- Riwayat dan CSV ---------- */

export interface HistoryEvent {
  date: string
  kind: 'setoran' | 'penarikan' | 'bagi-hasil'
  label: string
  /** Positif menambah modal, negatif mengurangi. */
  amount: number
  note: string
}

export const kindLabel = (k: HistoryEvent['kind']): string =>
  k === 'setoran' ? 'Setoran' : k === 'penarikan' ? 'Penarikan' : 'Bagi hasil'

/** Satu sel CSV, dengan petik di depan teks yang bisa terbaca sebagai rumus di Excel. */
function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return String(v)
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Riwayat setoran, penarikan, dan bagi hasil urut tanggal dengan saldo modal berjalan. */
export function investorCsv(events: HistoryEvent[]): string {
  const rank = { setoran: 0, 'bagi-hasil': 1, penarikan: 2 } as const
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind])
  let bal = 0
  const lines = sorted.map((e) => {
    bal += e.amount
    return [e.date, kindLabel(e.kind), e.label, e.amount, bal, e.note].map(cell).join(',')
  })
  const head = ['Tanggal', 'Jenis', 'Keterangan', 'Nominal', 'Modal investor setelahnya', 'Catatan']
  return '﻿' + [head.join(','), ...lines].join('\n')
}

/* ---------- Pengingat ---------- */

export type InvestorReminderKind = 'hitung' | 'tarik-h0' | 'tarik-late'

export interface InvestorReminder {
  kind: InvestorReminderKind
  key: string
  triggerAt: number
  title: string
  body: string
}

export interface ReminderMonth {
  month: string
  calcDate: string
  investorName: string
  /** Status bagi hasil bulan itu, atau null bila belum dihitung. */
  status: PayoutStatus | null
}

export interface ReminderWithdrawal {
  id: string
  investorName: string
  effectiveDate: string
  amount: number
  /** Kapan catatan dibuat atau diubah terakhir. Pengingat yang waktunya lewat sebelum itu tidak dimunculkan. */
  updatedAt: number
}

const REMIND_HOUR = 9
/** Pengingat hitung diulang tiap hari sampai sekian hari setelah tanggal hitung, lalu berhenti. */
export const CALC_REMIND_DAYS = 7

function at9(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, REMIND_HOUR, 0).getTime()
}

/**
 * Pengingat yang sudah waktunya dan belum pernah dikirim. Fungsi murni.
 * Hitung: di tanggal hitung jam 09.00, lalu tiap hari sampai bagi hasil bulan itu dikirim dan ditambahkan.
 * Tarik dana: di tanggal efektif, lalu tiap hari sampai ditandai sudah dibayar.
 */
export function dueInvestorReminders(
  months: ReminderMonth[], withdrawals: ReminderWithdrawal[], nowMs: number, logged: ReadonlySet<string>,
): InvestorReminder[] {
  const today = toDateStr(new Date(nowMs))
  const out: InvestorReminder[] = []
  for (const m of months) {
    if (m.status === 'ditambahkan') continue
    const late = diffDays(m.calcDate, today)
    if (late < 0 || late > CALC_REMIND_DAYS) continue
    const key = late === 0 ? `inv|hitung|${m.month}` : `inv|hitung|${m.month}|${today}`
    const triggerAt = at9(late === 0 ? m.calcDate : today)
    if (triggerAt > nowMs || logged.has(key)) continue
    const what =
      m.status === 'dikirim' ? 'Laporan sudah dikirim, tinggal konfirmasi bagi hasil ditambahkan ke modal.'
      : m.status === 'draf' ? 'Hitungan masih draf. Cek, lalu kirim laporannya.'
      : 'Waktunya hitung bagi hasil dan kirim laporannya.'
    out.push({
      kind: 'hitung', key, triggerAt,
      title: `Bagi hasil investor ${monthLabel(m.month)}`,
      body: late === 0 ? `Hari ini tanggal hitung. ${what}` : `Tanggal hitung ${formatShort(m.calcDate)} sudah lewat. ${what}`,
    })
  }
  for (const w of withdrawals) {
    const days = diffDays(today, w.effectiveDate)
    if (days > 0) continue
    const late = days < 0
    const key = late ? `inv|tarik|${w.id}|${today}` : `inv|tarik|${w.id}|h0`
    const triggerAt = at9(late ? today : w.effectiveDate)
    if (triggerAt < w.updatedAt || triggerAt > nowMs || logged.has(key)) continue
    out.push({
      kind: late ? 'tarik-late' : 'tarik-h0', key, triggerAt,
      title: `Penarikan dana ${w.investorName}`,
      body: late
        ? `${rupiah(w.amount)} seharusnya dibayarkan sejak ${formatShort(w.effectiveDate)} (${-days} hari lalu).`
        : `${rupiah(w.amount)} jatuh tempo hari ini. Transfer lalu tandai sudah dibayar.`,
    })
  }
  return out.sort((a, b) => a.triggerAt - b.triggerAt)
}
