import { Badge } from '@/components/ui'
import { formatShort } from '@/lib/date'
import { inquiryStageLabel, postStageLabel } from '@/lib/mahesa'

type Tone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger'

const POST_TONE: Record<string, Tone> = {
  ide: 'neutral', brief: 'neutral', produksi: 'accent', review: 'warn', terjadwal: 'accent', terposting: 'success',
}

export function PostStageBadge({ stage }: { stage: string }) {
  return <Badge tone={POST_TONE[stage] ?? 'neutral'}>{postStageLabel(stage)}</Badge>
}

const INQUIRY_TONE: Record<string, Tone> = {
  tanya: 'neutral', pricelist: 'accent', survei: 'accent', deal: 'success', batal: 'neutral',
}

export function InquiryStageBadge({ stage }: { stage: string }) {
  return <Badge tone={INQUIRY_TONE[stage] ?? 'neutral'}>{inquiryStageLabel(stage)}</Badge>
}

/** Jadwal posting untuk ditampilkan: "2 Des, 19:30", atau "Belum dijadwalkan". */
export function postWhen(date: string | null, time: string | null): string {
  if (!date) return 'Belum dijadwalkan'
  return time ? `${formatShort(date)}, ${time}` : formatShort(date)
}

const idNum = new Intl.NumberFormat('id-ID')

/** Angka insight dengan pemisah ribuan. Kosong ditulis tanda hubung. */
export const num = (n: number | null): string => (n === null ? '-' : idNum.format(n))

/** Persen interaksi, contoh "3,5%". */
export const pct = (n: number | null): string => (n === null ? '-' : `${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`)

/** Hari menuju tanggal untuk daftar jadwal. */
export function daysText(days: number): string {
  if (days === 0) return 'Hari ini'
  if (days === 1) return 'Besok'
  if (days < 0) return `Lewat ${-days} hari`
  return `${days} hari lagi`
}
