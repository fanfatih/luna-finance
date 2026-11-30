import type { Db } from './adapter'
import { uid } from './finance'
import { deleteMomExpense, saveMomExpense } from './momentum'
import { addDays, monthLabel, toDateStr, todayStr } from '@/lib/date'
import { billReminderText, dueBillReminders, type BillReminder, type RecurringBill } from './expenses'
import { dueDateAfter, type BillPeriod } from '@/lib/expense'
import { isMomCategory, type MomCategory } from '@/lib/momentum'
import { isWorkerRole, workerRoleLabel, type HonorSlip, type WorkerRole } from '@/lib/worker'

const now = (): number => Date.now()
const DATE = /^\d{4}-\d{2}-\d{2}$/
const NAME_MAX = 80
const HOUR = 3_600_000

const text = (s: string | null | undefined): string | null => {
  const t = s?.trim()
  return t ? t : null
}

/* ---------- Worker ---------- */

export interface Worker {
  id: string
  name: string
  role: WorkerRole
  phone: string | null
  bank: string | null
  account_no: string | null
  account_name: string | null
  note: string | null
  updated_at: number
}

/** Worker beserta jumlah pekerjaan dan honor yang belum dibayar. */
export interface WorkerRow extends Worker {
  jobs: number
  unpaid: number
  unpaid_jobs: number
}

export interface WorkerInput {
  name: string
  role: string
  phone?: string | null
  bank?: string | null
  accountNo?: string | null
  accountName?: string | null
  note?: string | null
}

const WORKER_COLS = 'w.id, w.name, w.role, w.phone, w.bank, w.account_no, w.account_name, w.note, w.updated_at'

const WORKER_ROW = `SELECT ${WORKER_COLS},
  (SELECT COUNT(*) FROM mom_assignments a WHERE a.worker_id = w.id AND a.deleted_at IS NULL) AS jobs,
  COALESCE((SELECT SUM(a.fee) FROM mom_assignments a WHERE a.worker_id = w.id AND a.deleted_at IS NULL AND a.paid_date IS NULL), 0) AS unpaid,
  (SELECT COUNT(*) FROM mom_assignments a WHERE a.worker_id = w.id AND a.deleted_at IS NULL AND a.paid_date IS NULL) AS unpaid_jobs
  FROM mom_workers w`

export async function listWorkers(db: Db): Promise<WorkerRow[]> {
  return db.all<WorkerRow>(`${WORKER_ROW} WHERE w.deleted_at IS NULL ORDER BY w.name COLLATE NOCASE`)
}

export async function getWorker(db: Db, id: string): Promise<WorkerRow | null> {
  const r = await db.all<WorkerRow>(`${WORKER_ROW} WHERE w.id = ? AND w.deleted_at IS NULL`, [id])
  return r[0] ?? null
}

function validateWorker(w: WorkerInput): void {
  if (!w.name.trim()) throw new Error('Nama worker wajib diisi.')
  if (w.name.trim().length > NAME_MAX) throw new Error(`Nama worker terlalu panjang (maksimal ${NAME_MAX} karakter).`)
  if (!isWorkerRole(w.role)) throw new Error('Peran tidak dikenal.')
  if ((w.phone?.trim().length ?? 0) > 30) throw new Error('Nomor WhatsApp terlalu panjang (maksimal 30 karakter).')
  if ((w.bank?.trim().length ?? 0) > 40) throw new Error('Nama bank terlalu panjang (maksimal 40 karakter).')
  if ((w.accountNo?.trim().length ?? 0) > 40) throw new Error('Nomor rekening terlalu panjang (maksimal 40 karakter).')
  if ((w.accountName?.trim().length ?? 0) > NAME_MAX) throw new Error(`Nama pemilik rekening terlalu panjang (maksimal ${NAME_MAX} karakter).`)
  if ((w.note?.trim().length ?? 0) > 300) throw new Error('Catatan terlalu panjang (maksimal 300 karakter).')
}

export async function saveWorker(db: Db, w: WorkerInput, id?: string): Promise<string> {
  validateWorker(w)
  const vals = [w.name.trim(), w.role, text(w.phone), text(w.bank), text(w.accountNo), text(w.accountName), text(w.note)]
  if (id) {
    const cur = await db.all(`SELECT 1 FROM mom_workers WHERE id = ? AND deleted_at IS NULL`, [id])
    if (!cur.length) throw new Error('Worker tidak ditemukan.')
    await db.run(
      `UPDATE mom_workers SET name=?, role=?, phone=?, bank=?, account_no=?, account_name=?, note=?, updated_at=? WHERE id=?`,
      [...vals, now(), id],
    )
    return id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO mom_workers (id, name, role, phone, bank, account_no, account_name, note, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    [nid, ...vals, now()],
  )
  return nid
}

/** Worker yang masih punya penugasan tidak dihapus, supaya riwayat honornya tidak hilang diam-diam. */
export async function deleteWorker(db: Db, id: string): Promise<void> {
  const r = await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM mom_assignments WHERE worker_id = ? AND deleted_at IS NULL`, [id])
  if (r[0].n > 0) {
    throw new Error(`Worker ini punya ${r[0].n} penugasan. Hapus penugasannya dari project dulu.`)
  }
  await db.run(`UPDATE mom_workers SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Penugasan dan honor ---------- */

export interface Assignment {
  id: string
  project_id: string
  project_name: string | null
  worker_id: string
  worker_name: string | null
  role: string
  fee: number
  date: string
  note: string | null
  paid_date: string | null
  expense_id: string | null
}

export interface AssignmentInput {
  projectId: string
  workerId: string
  role: string
  fee: number
  date: string
  note?: string | null
}

const ASSIGN_SELECT = `SELECT a.id, a.project_id, p.name AS project_name, a.worker_id, w.name AS worker_name, a.role, a.fee, a.date,
  a.note, a.paid_date, a.expense_id
  FROM mom_assignments a
  LEFT JOIN mom_projects p ON p.id = a.project_id
  LEFT JOIN mom_workers w ON w.id = a.worker_id`

export async function listProjectAssignments(db: Db, projectId: string): Promise<Assignment[]> {
  return db.all<Assignment>(
    `${ASSIGN_SELECT} WHERE a.project_id = ? AND a.deleted_at IS NULL ORDER BY a.date, w.name COLLATE NOCASE`,
    [projectId],
  )
}

/** Penugasan satu worker, boleh dibatasi ke rentang tanggal kerja. */
export async function listWorkerAssignments(db: Db, workerId: string, from?: string, to?: string): Promise<Assignment[]> {
  const where = from && to ? ' AND a.date >= ? AND a.date <= ?' : ''
  return db.all<Assignment>(
    `${ASSIGN_SELECT} WHERE a.worker_id = ? AND a.deleted_at IS NULL${where} ORDER BY a.date DESC, p.name COLLATE NOCASE`,
    from && to ? [workerId, from, to] : [workerId],
  )
}

async function getAssignment(db: Db, id: string): Promise<Assignment> {
  const r = await db.all<Assignment>(`${ASSIGN_SELECT} WHERE a.id = ? AND a.deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Penugasan tidak ditemukan.')
  return r[0]
}

async function validateAssignment(db: Db, a: AssignmentInput): Promise<void> {
  if (!a.role.trim()) throw new Error('Peran di project ini wajib diisi.')
  if (a.role.trim().length > 40) throw new Error('Peran terlalu panjang (maksimal 40 karakter).')
  if (!Number.isInteger(a.fee) || a.fee <= 0) throw new Error('Honor harus lebih dari nol.')
  if (!DATE.test(a.date)) throw new Error('Tanggal kerja tidak valid.')
  if ((a.note?.trim().length ?? 0) > 200) throw new Error('Catatan terlalu panjang (maksimal 200 karakter).')
  const [proj, worker] = await Promise.all([
    db.all(`SELECT 1 FROM mom_projects WHERE id = ? AND deleted_at IS NULL`, [a.projectId]),
    db.all(`SELECT 1 FROM mom_workers WHERE id = ? AND deleted_at IS NULL`, [a.workerId]),
  ])
  if (!proj.length) throw new Error('Project tidak ditemukan.')
  if (!worker.length) throw new Error('Worker tidak ditemukan.')
}

export async function saveAssignment(db: Db, a: AssignmentInput, id?: string): Promise<string> {
  await validateAssignment(db, a)
  if (id) {
    const cur = await getAssignment(db, id)
    if (cur.paid_date) throw new Error('Honor ini sudah dibayar. Batalkan pembayarannya dulu kalau mau mengubah.')
    await db.run(
      `UPDATE mom_assignments SET project_id=?, worker_id=?, role=?, fee=?, date=?, note=?, updated_at=? WHERE id=?`,
      [a.projectId, a.workerId, a.role.trim(), a.fee, a.date, text(a.note), now(), id],
    )
    return id
  }
  const dup = await db.all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM mom_assignments WHERE project_id = ? AND worker_id = ? AND date = ? AND role = ? AND deleted_at IS NULL`,
    [a.projectId, a.workerId, a.date, a.role.trim()],
  )
  if (dup[0].n > 0) throw new Error('Worker ini sudah ditugaskan dengan peran dan tanggal yang sama di project ini.')
  const nid = uid()
  await db.run(
    `INSERT INTO mom_assignments (id, project_id, worker_id, role, fee, date, note, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    [nid, a.projectId, a.workerId, a.role.trim(), a.fee, a.date, text(a.note), now()],
  )
  return nid
}

export async function deleteAssignment(db: Db, id: string): Promise<void> {
  const cur = await getAssignment(db, id)
  if (cur.paid_date) throw new Error('Honor ini sudah dibayar. Batalkan pembayarannya dulu sebelum menghapus penugasan.')
  await db.run(`UPDATE mom_assignments SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/**
 * Tandai honor sudah dibayar. Tiap penugasan membuat satu catatan biaya kategori Honor crew di project-nya,
 * jadi laba project langsung berkurang. Yang sudah dibayar dilewati. Mengembalikan jumlah yang diproses.
 */
export async function payAssignments(db: Db, ids: string[], paidDate: string): Promise<number> {
  if (!DATE.test(paidDate)) throw new Error('Tanggal bayar tidak valid.')
  let done = 0
  for (const id of ids) {
    const a = await getAssignment(db, id)
    if (a.paid_date) continue
    const expenseId = await saveMomExpense(db, {
      date: paidDate,
      name: `Honor ${a.worker_name ?? 'worker'}`.slice(0, NAME_MAX),
      category: 'honor',
      amount: a.fee,
      projectId: a.project_id,
      spreadMonths: 1,
      note: a.role,
    })
    await db.run(`UPDATE mom_assignments SET paid_date = ?, expense_id = ?, updated_at = ? WHERE id = ?`, [paidDate, expenseId, now(), id])
    done += 1
  }
  return done
}

/** Batalkan pembayaran honor: catatan biayanya dihapus dan penugasan kembali belum dibayar. */
export async function unpayAssignment(db: Db, id: string): Promise<void> {
  const a = await getAssignment(db, id)
  if (!a.paid_date) return
  if (a.expense_id) await deleteMomExpense(db, a.expense_id)
  // Bila catatan biayanya sudah tidak ada, penugasan tetap dikembalikan.
  await db.run(`UPDATE mom_assignments SET paid_date = NULL, expense_id = NULL, updated_at = ? WHERE id = ?`, [now(), id])
}

export interface HonorOutstanding {
  amount: number
  jobs: number
  workers: number
}

/** Honor yang sudah jadi tanggungan tapi belum dibayar, untuk dashboard. */
export async function honorOutstanding(db: Db): Promise<HonorOutstanding> {
  const r = await db.all<{ amount: number | null; jobs: number; workers: number }>(
    `SELECT SUM(fee) AS amount, COUNT(*) AS jobs, COUNT(DISTINCT worker_id) AS workers
     FROM mom_assignments WHERE deleted_at IS NULL AND paid_date IS NULL`,
  )
  return { amount: r[0]?.amount ?? 0, jobs: r[0]?.jobs ?? 0, workers: r[0]?.workers ?? 0 }
}

/** Data slip honor satu worker untuk satu bulan (menurut tanggal kerja). */
export async function honorSlipData(db: Db, workerId: string, ym: string, issueDate = todayStr()): Promise<HonorSlip> {
  const w = await getWorker(db, workerId)
  if (!w) throw new Error('Worker tidak ditemukan.')
  const rows = await listWorkerAssignments(db, workerId, ym + '-01', ym + '-31')
  return {
    worker: {
      name: w.name, role: workerRoleLabel(w.role), phone: w.phone, bank: w.bank, accountNo: w.account_no, accountName: w.account_name,
    },
    periodLabel: monthLabel(ym),
    issueDate,
    lines: rows
      .slice()
      .sort((x, y) => x.date.localeCompare(y.date))
      .map((r) => ({ project: r.project_name ?? 'Project dihapus', date: r.date, role: r.role, fee: r.fee, paidDate: r.paid_date })),
  }
}

/* ---------- Tagihan rutin Momentum ---------- */

export interface MomBill {
  id: string
  name: string
  category: MomCategory
  amount: number
  period: BillPeriod
  next_due: string
  anchor_day: number
  updated_at: number
}

export interface MomBillInput {
  name: string
  category: string
  amount: number
  period: string
  nextDue: string
}

const BILL_COLS = 'id, name, category, amount, period, next_due, anchor_day, updated_at'

export async function listMomBills(db: Db): Promise<MomBill[]> {
  return db.all<MomBill>(`SELECT ${BILL_COLS} FROM mom_recurring WHERE deleted_at IS NULL ORDER BY next_due, name COLLATE NOCASE`)
}

export async function upcomingMomBills(db: Db, limit: number): Promise<MomBill[]> {
  return db.all<MomBill>(
    `SELECT ${BILL_COLS} FROM mom_recurring WHERE deleted_at IS NULL ORDER BY next_due, name COLLATE NOCASE LIMIT ?`,
    [limit],
  )
}

async function getMomBill(db: Db, id: string): Promise<MomBill> {
  const r = await db.all<MomBill>(`SELECT ${BILL_COLS} FROM mom_recurring WHERE id = ? AND deleted_at IS NULL`, [id])
  if (!r.length) throw new Error('Tagihan rutin tidak ditemukan.')
  return r[0]
}

function validateMomBill(b: MomBillInput): void {
  if (!b.name.trim()) throw new Error('Nama tagihan wajib diisi.')
  if (b.name.trim().length > NAME_MAX) throw new Error(`Nama tagihan terlalu panjang (maksimal ${NAME_MAX} karakter).`)
  if (!Number.isInteger(b.amount) || b.amount <= 0) throw new Error('Nominal harus lebih dari nol.')
  if (!isMomCategory(b.category)) throw new Error('Kategori tidak dikenal.')
  if (b.period !== 'bulanan' && b.period !== 'tahunan') throw new Error('Siklus harus bulanan atau tahunan.')
  if (!DATE.test(b.nextDue)) throw new Error('Tanggal jatuh tempo tidak valid.')
}

export async function saveMomBill(db: Db, b: MomBillInput, id?: string): Promise<string> {
  validateMomBill(b)
  let anchor = Number(b.nextDue.slice(8, 10))
  if (id) {
    const cur = await getMomBill(db, id)
    // Tanggal acuan hanya dihitung ulang bila jatuh tempo diubah, supaya tagihan tanggal 31 tidak bergeser.
    if (cur.next_due === b.nextDue) anchor = cur.anchor_day
    await db.run(
      `UPDATE mom_recurring SET name=?, category=?, amount=?, period=?, next_due=?, anchor_day=?, updated_at=? WHERE id=?`,
      [b.name.trim(), b.category, b.amount, b.period, b.nextDue, anchor, now(), id],
    )
    return id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO mom_recurring (id, name, category, amount, period, next_due, anchor_day, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
    [nid, b.name.trim(), b.category, b.amount, b.period, b.nextDue, anchor, now()],
  )
  return nid
}

export async function deleteMomBill(db: Db, id: string): Promise<void> {
  await db.run(`UPDATE mom_recurring SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

export interface MomBillPayment {
  date: string
  amount: number
  note?: string | null
}

/** Tandai satu putaran tagihan dibayar: biaya umum dicatat dan jatuh tempo maju satu siklus. Tahunan dibagi 12 bulan. */
export async function payMomBill(db: Db, billId: string, p: MomBillPayment): Promise<string> {
  const bill = await getMomBill(db, billId)
  const expenseId = await saveMomExpense(db, {
    date: p.date, name: bill.name, category: bill.category, amount: p.amount, projectId: null,
    spreadMonths: bill.period === 'tahunan' ? 12 : 1, note: p.note ?? null,
  })
  await db.run(`UPDATE mom_recurring SET next_due = ?, updated_at = ? WHERE id = ?`, [
    dueDateAfter(bill.next_due, bill.period, bill.anchor_day), now(), bill.id,
  ])
  return expenseId
}

/* ---------- Pengingat tagihan rutin Momentum ---------- */

/** Pengingat memakai aturan yang sama dengan tagihan rutin Lunatopup (H-3, hari H, lalu tiap hari bila terlambat). */
export function dueMomBillReminders(bills: MomBill[], nowMs: number, logged: ReadonlySet<string>): BillReminder[] {
  const shaped: RecurringBill[] = bills.map((b) => ({ ...b, category: 'lain', channel_id: null }))
  return dueBillReminders(shaped, nowMs, logged)
}

export function momBillReminderText(r: BillReminder): { title: string; body: string } {
  const t = billReminderText(r)
  return { title: `${t.title} (Momentum)`, body: t.body }
}

/** Ambil pengingat tagihan Momentum yang jatuh tempo dan tandai sudah dikirim. Pemanggil yang menampilkannya. */
export async function collectMomBillReminders(db: Db, nowMs = Date.now()): Promise<BillReminder[]> {
  const horizon = addDays(toDateStr(new Date(nowMs)), 3)
  const bills = await db.all<MomBill>(`SELECT ${BILL_COLS} FROM mom_recurring WHERE deleted_at IS NULL AND next_due <= ?`, [horizon])
  if (!bills.length) return []
  const rows = await db.all<{ key: string }>(`SELECT key FROM reminder_log WHERE key LIKE 'bill|%'`)
  const due = dueMomBillReminders(bills, nowMs, new Set(rows.map((r) => r.key)))
  for (const r of due) await db.run(`INSERT OR REPLACE INTO reminder_log (key, at) VALUES (?, ?)`, [r.key, nowMs])
  await db.run(`DELETE FROM reminder_log WHERE at < ?`, [nowMs - 14 * 24 * HOUR])
  return due
}
