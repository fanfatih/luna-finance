import { formatDate } from './date'
import type { InvoiceIdentity } from './momentum'
import { rupiah } from './money'

/* ---------- Peran worker ---------- */

export const WORKER_ROLES = [
  { id: 'videografer', label: 'Videografer' },
  { id: 'fotografer', label: 'Fotografer' },
  { id: 'editor', label: 'Editor' },
  { id: 'drone', label: 'Operator drone' },
  { id: 'asisten', label: 'Asisten' },
  { id: 'lain', label: 'Lainnya' },
] as const

export type WorkerRole = (typeof WORKER_ROLES)[number]['id']

export const workerRoleLabel = (id: string): string => WORKER_ROLES.find((r) => r.id === id)?.label ?? 'Lainnya'
export const isWorkerRole = (id: string): id is WorkerRole => WORKER_ROLES.some((r) => r.id === id)

/* ---------- Honor dan slip ---------- */

/** Satu pekerjaan dalam slip: project, tanggal kerja, peran, honor, dan kapan dibayar. */
export interface HonorLine {
  project: string
  date: string | null
  role: string
  fee: number
  paidDate: string | null
}

export interface HonorTotals {
  total: number
  paid: number
  unpaid: number
}

export function honorTotals(lines: readonly Pick<HonorLine, 'fee' | 'paidDate'>[]): HonorTotals {
  let total = 0
  let paid = 0
  for (const l of lines) {
    total += l.fee
    if (l.paidDate) paid += l.fee
  }
  return { total, paid, unpaid: total - paid }
}

export interface HonorSlipWorker {
  name: string
  role: string
  phone: string | null
  bank: string | null
  accountNo: string | null
  accountName: string | null
}

export interface HonorSlip {
  worker: HonorSlipWorker
  /** Contoh: "November 2026". */
  periodLabel: string
  /** Tanggal slip dibuat, YYYY-MM-DD. */
  issueDate: string
  lines: HonorLine[]
}

/** "BCA 1234567890" dan "a.n. Budi", atau kosong bila worker belum punya rekening. */
export function workerPayLines(w: Pick<HonorSlipWorker, 'bank' | 'accountNo' | 'accountName'>): string[] {
  const first = w.bank && w.accountNo ? `${w.bank} ${w.accountNo}` : w.accountNo || ''
  return [first, w.accountName ? `a.n. ${w.accountName}` : ''].filter(Boolean)
}

/** Status satu baris slip untuk ditampilkan. */
export const honorLineStatus = (l: Pick<HonorLine, 'paidDate'>): string =>
  l.paidDate ? `Dibayar ${formatDate(l.paidDate)}` : 'Belum dibayar'

/** Teks WhatsApp rekap honor. PDF slip dilampirkan sendiri oleh pengirim. */
export function honorMessage(identity: Pick<InvoiceIdentity, 'name'>, slip: HonorSlip): string {
  const t = honorTotals(slip.lines)
  const lines = [`Halo ${slip.worker.name}, berikut rekap honor ${slip.periodLabel} dari ${identity.name}.`, '']
  for (const l of slip.lines) {
    const when = l.date ? `${formatDate(l.date)}, ` : ''
    lines.push(`- ${when}${l.project} (${l.role}): ${rupiah(l.fee)}, ${l.paidDate ? `sudah dibayar ${formatDate(l.paidDate)}` : 'belum dibayar'}`)
  }
  lines.push('', `Total honor: ${rupiah(t.total)}`)
  if (t.paid > 0) lines.push(`Sudah dibayar: ${rupiah(t.paid)}`)
  if (t.unpaid > 0) {
    lines.push(`Belum dibayar: ${rupiah(t.unpaid)}`)
    const pay = workerPayLines(slip.worker)
    if (pay.length) lines.push('', 'Akan ditransfer ke:', ...pay)
  }
  lines.push('', 'Slip PDF terlampir. Terima kasih.')
  return lines.join('\n')
}

/** Nama berkas slip yang aman, tanpa karakter yang dilarang di nama file. */
export function slipFileName(workerName: string, ym: string): string {
  const base = `Slip honor ${workerName} ${ym}`.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${base}.pdf`
}
