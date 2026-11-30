import { addDays, formatShort, parseDate, toDateStr } from './date'
import { parseNominal } from './money'

/* ---------- Platform dan format ---------- */

export const PLATFORMS = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
] as const

export type Platform = (typeof PLATFORMS)[number]['id']

export const isPlatform = (id: string): id is Platform => PLATFORMS.some((p) => p.id === id)
export const platformLabel = (id: string): string => PLATFORMS.find((p) => p.id === id)?.label ?? id

export const POST_FORMATS = [
  { id: 'reel', label: 'Reel' },
  { id: 'feed', label: 'Foto feed' },
  { id: 'carousel', label: 'Carousel' },
  { id: 'story', label: 'Story' },
  { id: 'video', label: 'Video' },
] as const

export type PostFormat = (typeof POST_FORMATS)[number]['id']

export const isPostFormat = (id: string): id is PostFormat => POST_FORMATS.some((f) => f.id === id)
export const postFormatLabel = (id: string): string => POST_FORMATS.find((f) => f.id === id)?.label ?? id

/* ---------- Tahap konten ---------- */

export const POST_STAGES = [
  { id: 'ide', label: 'Ide' },
  { id: 'brief', label: 'Brief' },
  { id: 'produksi', label: 'Produksi' },
  { id: 'review', label: 'Review' },
  { id: 'terjadwal', label: 'Terjadwal' },
  { id: 'terposting', label: 'Terposting' },
] as const

export type PostStage = (typeof POST_STAGES)[number]['id']

export const isPostStage = (id: string): id is PostStage => POST_STAGES.some((s) => s.id === id)
export const postStageLabel = (id: string): string => POST_STAGES.find((s) => s.id === id)?.label ?? id

/** Terjadwal dan terposting harus punya tanggal posting. */
export const stageNeedsDate = (stage: PostStage): boolean => stage === 'terjadwal' || stage === 'terposting'

/* ---------- Inquiry ---------- */

export const INQUIRY_STAGES = [
  { id: 'tanya', label: 'Baru tanya' },
  { id: 'pricelist', label: 'Pricelist terkirim' },
  { id: 'survei', label: 'Survei' },
  { id: 'deal', label: 'Deal' },
  { id: 'batal', label: 'Batal' },
] as const

export type InquiryStage = (typeof INQUIRY_STAGES)[number]['id']

export const isInquiryStage = (id: string): id is InquiryStage => INQUIRY_STAGES.some((s) => s.id === id)
export const inquiryStageLabel = (id: string): string => INQUIRY_STAGES.find((s) => s.id === id)?.label ?? id

/** Inquiry yang masih berjalan dan perlu ditindaklanjuti. */
export const isActiveInquiry = (stage: string): boolean => stage === 'tanya' || stage === 'pricelist' || stage === 'survei'

export const INQUIRY_SOURCES = [
  { id: 'wa', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'referral', label: 'Rekomendasi' },
  { id: 'lain', label: 'Lainnya' },
] as const

export type InquirySource = (typeof INQUIRY_SOURCES)[number]['id']

export const isInquirySource = (id: string): id is InquirySource => INQUIRY_SOURCES.some((s) => s.id === id)
export const inquirySourceLabel = (id: string): string => INQUIRY_SOURCES.find((s) => s.id === id)?.label ?? id

/** Pesan pembuka follow up lewat WhatsApp. Bisa diubah sebelum dikirim. */
export const followUpMessage = (name: string): string =>
  `Halo Kak ${name.trim()}, mau menanyakan kelanjutan rencana acaranya. Ada yang bisa kami bantu?`

/* ---------- Bank caption dan hashtag ---------- */

export const SNIPPET_KINDS = [
  { id: 'caption', label: 'Caption' },
  { id: 'hashtag', label: 'Hashtag' },
] as const

export type SnippetKind = (typeof SNIPPET_KINDS)[number]['id']

export const isSnippetKind = (id: string): id is SnippetKind => SNIPPET_KINDS.some((k) => k.id === id)
export const snippetKindLabel = (id: string): string => SNIPPET_KINDS.find((k) => k.id === id)?.label ?? id

/* ---------- Insight ---------- */

export interface PostMetrics {
  views: number | null
  reach: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
}

export const METRIC_KEYS = ['views', 'reach', 'likes', 'comments', 'shares', 'saves'] as const
export type MetricKey = (typeof METRIC_KEYS)[number]

export const METRIC_LABEL: Record<MetricKey, string> = {
  views: 'Tayangan', reach: 'Jangkauan', likes: 'Suka', comments: 'Komentar', shares: 'Dibagikan', saves: 'Disimpan',
}

export const hasInsight = (m: PostMetrics): boolean => METRIC_KEYS.some((k) => m[k] !== null)

/** Suka, komentar, dibagikan, dan disimpan. Yang belum diisi dihitung nol. */
export const interactions = (m: PostMetrics): number => (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) + (m.saves ?? 0)

/**
 * Persen interaksi terhadap jangkauan. Bila jangkauan kosong, memakai tayangan.
 * Kosong (null) bila tidak ada pembagi atau belum ada angka interaksi sama sekali.
 */
export function engagementRate(m: PostMetrics): number | null {
  const base = m.reach && m.reach > 0 ? m.reach : m.views && m.views > 0 ? m.views : 0
  if (!base) return null
  if (m.likes === null && m.comments === null && m.shares === null && m.saves === null) return null
  return Math.round((interactions(m) / base) * 1000) / 10
}

/** Bilangan bulat tak negatif. Satuan rb, k, jt diterima seperti nominal. Kosong berarti belum diisi. */
export type CountResult = { ok: true; value: number | null } | { ok: false }

export function parseCount(raw: string): CountResult {
  const s = raw.trim()
  if (!s) return { ok: true, value: null }
  if (/^0+$/.test(s)) return { ok: true, value: 0 }
  const r = parseNominal(s)
  return r.ok ? { ok: true, value: r.value } : { ok: false }
}

/* ---------- Minggu ---------- */

/** Senin dari minggu yang memuat tanggal itu. */
export function weekStart(date: string): string {
  const d = parseDate(date)
  return addDays(toDateStr(d), -((d.getDay() + 6) % 7))
}

/** Contoh: "24 Nov sampai 30 Nov 2026". */
export function weekLabel(start: string): string {
  const end = addDays(start, 6)
  const year = end.slice(0, 4)
  return `${formatShort(start)} sampai ${formatShort(end)} ${year}`
}

export interface WeeklyLike {
  id: string
  week_start: string
  platform: string
  followers: number | null
}

/** Selisih pengikut terhadap catatan sebelumnya di platform yang sama. Kosong bila belum ada pembanding. */
export function followerChanges<T extends WeeklyLike>(rows: readonly T[]): Map<string, number | null> {
  const out = new Map<string, number | null>()
  const byPlatform = new Map<string, T[]>()
  for (const r of rows) byPlatform.set(r.platform, [...(byPlatform.get(r.platform) ?? []), r])
  for (const list of byPlatform.values()) {
    const sorted = [...list].sort((a, b) => a.week_start.localeCompare(b.week_start))
    let prev: number | null = null
    for (const r of sorted) {
      out.set(r.id, r.followers !== null && prev !== null ? r.followers - prev : null)
      if (r.followers !== null) prev = r.followers
    }
  }
  return out
}

/** Tanggal nyata dalam format YYYY-MM-DD (menolak 2026-02-31). */
export function isRealDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && toDateStr(parseDate(s)) === s
}
