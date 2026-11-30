import type { Db } from './adapter'
import { uid } from './finance'
import { addDays, diffDays, formatShort, toDateStr, todayStr } from '@/lib/date'
import {
  followerChanges, isActiveInquiry, isInquirySource, isInquiryStage, isPlatform, isPostFormat, isPostStage,
  isRealDate, isSnippetKind, METRIC_KEYS, platformLabel, postFormatLabel, postStageLabel, stageNeedsDate, weekStart,
  type InquirySource, type InquiryStage, type MetricKey, type Platform, type PostFormat, type PostMetrics, type PostStage,
  type SnippetKind,
} from '@/lib/mahesa'
import { waNumber } from '@/lib/whatsapp'

const now = (): number => Date.now()
const HOUR = 3_600_000
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const text = (s: string | null | undefined): string | null => {
  const t = s?.trim()
  return t ? t : null
}

function need(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg)
}

function optDate(s: string | null | undefined, label: string): string | null {
  const t = text(s)
  if (t === null) return null
  need(isRealDate(t), `${label} tidak valid.`)
  return t
}

/* ---------- Pilar konten ---------- */

export interface Pillar {
  id: string
  name: string
  note: string | null
  posts: number
  updated_at: number
}

const PILLAR_SELECT = `SELECT l.id, l.name, l.note, l.updated_at,
  (SELECT COUNT(*) FROM mah_posts p WHERE p.pillar_id = l.id AND p.deleted_at IS NULL) AS posts
  FROM mah_pillars l`

export async function listPillars(db: Db): Promise<Pillar[]> {
  return db.all<Pillar>(`${PILLAR_SELECT} WHERE l.deleted_at IS NULL ORDER BY l.name COLLATE NOCASE`)
}

export async function savePillar(db: Db, p: { name: string; note?: string | null }, id?: string): Promise<string> {
  const name = p.name.trim()
  need(name.length > 0, 'Nama pilar wajib diisi.')
  need(name.length <= 40, 'Nama pilar maksimal 40 karakter.')
  const dup = await db.all(`SELECT 1 FROM mah_pillars WHERE deleted_at IS NULL AND LOWER(name) = LOWER(?) AND id <> ?`, [name, id ?? ''])
  need(dup.length === 0, 'Pilar dengan nama itu sudah ada.')
  const note = text(p.note)
  if (id) {
    const cur = await db.all(`SELECT 1 FROM mah_pillars WHERE id = ? AND deleted_at IS NULL`, [id])
    need(cur.length > 0, 'Pilar tidak ditemukan.')
    await db.run(`UPDATE mah_pillars SET name = ?, note = ?, updated_at = ? WHERE id = ?`, [name, note, now(), id])
    return id
  }
  const nid = uid()
  await db.run(`INSERT INTO mah_pillars (id, name, note, updated_at) VALUES (?,?,?,?)`, [nid, name, note, now()])
  return nid
}

/** Pilar yang masih dipakai konten tidak dihapus, supaya konten tidak kehilangan kelompoknya diam-diam. */
export async function deletePillar(db: Db, id: string): Promise<void> {
  const r = await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM mah_posts WHERE pillar_id = ? AND deleted_at IS NULL`, [id])
  need(r[0].n === 0, `Pilar ini dipakai ${r[0].n} konten. Pindahkan atau hapus kontennya dulu.`)
  await db.run(`UPDATE mah_pillars SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Konten ---------- */

export interface Post extends PostMetrics {
  id: string
  title: string
  pillar_id: string | null
  pillar_name: string | null
  platform: Platform
  format: PostFormat
  stage: PostStage
  post_date: string | null
  post_time: string | null
  brief: string | null
  caption: string | null
  hashtags: string | null
  link: string | null
  note: string | null
  updated_at: number
}

export interface PostInput {
  title: string
  pillarId?: string | null
  platform: string
  format: string
  stage: string
  postDate?: string | null
  postTime?: string | null
  brief?: string | null
  caption?: string | null
  hashtags?: string | null
  link?: string | null
  note?: string | null
}

const POST_SELECT = `SELECT p.id, p.title, p.pillar_id, l.name AS pillar_name, p.platform, p.format, p.stage, p.post_date, p.post_time,
  p.brief, p.caption, p.hashtags, p.link, p.views, p.reach, p.likes, p.comments, p.shares, p.saves, p.note, p.updated_at
  FROM mah_posts p LEFT JOIN mah_pillars l ON l.id = p.pillar_id AND l.deleted_at IS NULL`

const POST_ORDER = `ORDER BY (p.post_date IS NULL), p.post_date, COALESCE(p.post_time, '99:99'), p.title COLLATE NOCASE`

export async function getPost(db: Db, id: string): Promise<Post> {
  const r = await db.all<Post>(`${POST_SELECT} WHERE p.id = ? AND p.deleted_at IS NULL`, [id])
  need(r.length > 0, 'Konten tidak ditemukan.')
  return r[0]
}

/** Konten dengan tanggal posting di rentang itu (termasuk ujung-ujungnya). */
export async function listPosts(db: Db, from: string, to: string): Promise<Post[]> {
  return db.all<Post>(`${POST_SELECT} WHERE p.deleted_at IS NULL AND p.post_date >= ? AND p.post_date <= ? ${POST_ORDER}`, [from, to])
}

/** Semua konten, termasuk yang belum punya tanggal. Penyaringan tahap dilakukan di layar. */
export async function listAllPosts(db: Db): Promise<Post[]> {
  return db.all<Post>(`${POST_SELECT} WHERE p.deleted_at IS NULL ${POST_ORDER}`)
}

async function validatePost(db: Db, p: PostInput): Promise<void> {
  const title = p.title.trim()
  need(title.length > 0, 'Judul konten wajib diisi.')
  need(title.length <= 120, 'Judul konten maksimal 120 karakter.')
  need(isPlatform(p.platform), 'Platform tidak dikenal.')
  need(isPostFormat(p.format), 'Format konten tidak dikenal.')
  need(isPostStage(p.stage), 'Tahap konten tidak dikenal.')
  const date = optDate(p.postDate, 'Tanggal posting')
  const time = text(p.postTime)
  if (time !== null) {
    need(TIME.test(time), 'Jam posting tidak valid.')
    need(date !== null, 'Isi tanggal posting kalau jam diisi.')
  }
  if (stageNeedsDate(p.stage as PostStage)) need(date !== null, `Tahap ${postStageLabel(p.stage)} butuh tanggal posting.`)
  if (p.stage === 'terposting') need(date !== null && date <= todayStr(), 'Konten yang sudah terposting tidak bisa bertanggal di masa depan.')
  const link = text(p.link)
  if (link !== null) need(/^https?:\/\/\S+$/i.test(link) && link.length <= 500, 'Link harus diawali http:// atau https://.')
  need((text(p.brief)?.length ?? 0) <= 4000, 'Brief maksimal 4000 karakter.')
  need((text(p.caption)?.length ?? 0) <= 4000, 'Caption maksimal 4000 karakter.')
  need((text(p.hashtags)?.length ?? 0) <= 1000, 'Hashtag maksimal 1000 karakter.')
  need((text(p.note)?.length ?? 0) <= 500, 'Catatan maksimal 500 karakter.')
  const pillarId = text(p.pillarId)
  if (pillarId !== null) {
    const r = await db.all(`SELECT 1 FROM mah_pillars WHERE id = ? AND deleted_at IS NULL`, [pillarId])
    need(r.length > 0, 'Pilar tidak ditemukan.')
  }
}

/** Simpan konten. Angka insight tidak disentuh di sini, itu lewat saveInsight. */
export async function savePost(db: Db, p: PostInput, id?: string): Promise<string> {
  await validatePost(db, p)
  const vals = [
    p.title.trim(), text(p.pillarId), p.platform, p.format, p.stage, text(p.postDate), text(p.postDate) ? text(p.postTime) : null,
    text(p.brief), text(p.caption), text(p.hashtags), text(p.link), text(p.note),
  ]
  if (id) {
    const cur = await db.all(`SELECT 1 FROM mah_posts WHERE id = ? AND deleted_at IS NULL`, [id])
    need(cur.length > 0, 'Konten tidak ditemukan.')
    await db.run(
      `UPDATE mah_posts SET title=?, pillar_id=?, platform=?, format=?, stage=?, post_date=?, post_time=?, brief=?, caption=?, hashtags=?, link=?, note=?, updated_at=? WHERE id=?`,
      [...vals, now(), id],
    )
    return id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO mah_posts (id, title, pillar_id, platform, format, stage, post_date, post_time, brief, caption, hashtags, link, note, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [nid, ...vals, now()],
  )
  return nid
}

export async function deletePost(db: Db, id: string): Promise<void> {
  await db.run(`UPDATE mah_posts SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/**
 * Pindah tahap dari daftar. Terposting tanpa tanggal, atau bertanggal di masa depan, diberi tanggal hari ini.
 * Terjadwal tanpa tanggal ditolak, karena tidak ada yang bisa dijadwalkan.
 */
export async function setPostStage(db: Db, id: string, stage: string): Promise<void> {
  need(isPostStage(stage), 'Tahap konten tidak dikenal.')
  const p = await getPost(db, id)
  let date = p.post_date
  if (stage === 'terposting' && (date === null || date > todayStr())) date = todayStr()
  if (stage === 'terjadwal') need(date !== null, 'Isi tanggal posting dulu di rincian konten.')
  await db.run(`UPDATE mah_posts SET stage = ?, post_date = ?, updated_at = ? WHERE id = ?`, [stage, date, now(), id])
}

/** Salin konten ke platform lain (tanpa link dan angka insight). Terposting menjadi terjadwal. */
export async function duplicatePost(db: Db, id: string, platform: string): Promise<string> {
  need(isPlatform(platform), 'Platform tidak dikenal.')
  const p = await getPost(db, id)
  return savePost(db, {
    title: p.title, pillarId: p.pillar_id, platform, format: p.format, stage: p.stage === 'terposting' ? 'terjadwal' : p.stage,
    postDate: p.post_date, postTime: p.post_time, brief: p.brief, caption: p.caption, hashtags: p.hashtags, note: p.note,
  })
}

export type InsightInput = Partial<Record<MetricKey, number | null>> & { link?: string | null }

/** Isi angka insight satu konten. Hanya konten yang sudah terposting. Kosong berarti belum diisi. */
export async function saveInsight(db: Db, id: string, m: InsightInput): Promise<void> {
  const p = await getPost(db, id)
  need(p.stage === 'terposting', 'Insight hanya untuk konten yang sudah terposting.')
  const vals: (number | null)[] = []
  for (const k of METRIC_KEYS) {
    const v = m[k] ?? null
    need(v === null || (Number.isInteger(v) && v >= 0 && v <= 2_000_000_000), 'Angka insight harus bilangan bulat nol atau lebih.')
    vals.push(v)
  }
  const link = text(m.link === undefined ? p.link : m.link)
  if (link !== null) need(/^https?:\/\/\S+$/i.test(link) && link.length <= 500, 'Link harus diawali http:// atau https://.')
  await db.run(
    `UPDATE mah_posts SET views=?, reach=?, likes=?, comments=?, shares=?, saves=?, link=?, updated_at=? WHERE id=?`,
    [...vals, link, now(), id],
  )
}

/** Konten terposting di satu bulan (YYYY-MM), untuk tabel insight. */
export async function listPostedInMonth(db: Db, ym: string): Promise<Post[]> {
  return db.all<Post>(
    `${POST_SELECT} WHERE p.deleted_at IS NULL AND p.stage = 'terposting' AND p.post_date >= ? AND p.post_date <= ? ${POST_ORDER}`,
    [ym + '-01', ym + '-31'],
  )
}

/* ---------- Bank caption dan hashtag ---------- */

export interface Snippet {
  id: string
  kind: SnippetKind
  title: string
  body: string
  updated_at: number
}

export async function listSnippets(db: Db, kind?: string): Promise<Snippet[]> {
  const where = kind ? `AND kind = ?` : ''
  return db.all<Snippet>(
    `SELECT id, kind, title, body, updated_at FROM mah_snippets WHERE deleted_at IS NULL ${where} ORDER BY title COLLATE NOCASE`,
    kind ? [kind] : [],
  )
}

export async function saveSnippet(db: Db, s: { kind: string; title: string; body: string }, id?: string): Promise<string> {
  need(isSnippetKind(s.kind), 'Jenis tidak dikenal.')
  const title = s.title.trim()
  const body = s.body.trim()
  need(title.length > 0, 'Judul wajib diisi.')
  need(title.length <= 60, 'Judul maksimal 60 karakter.')
  need(body.length > 0, 'Isi wajib diisi.')
  need(body.length <= 4000, 'Isi maksimal 4000 karakter.')
  if (id) {
    const cur = await db.all(`SELECT 1 FROM mah_snippets WHERE id = ? AND deleted_at IS NULL`, [id])
    need(cur.length > 0, 'Data tidak ditemukan.')
    await db.run(`UPDATE mah_snippets SET kind = ?, title = ?, body = ?, updated_at = ? WHERE id = ?`, [s.kind, title, body, now(), id])
    return id
  }
  const nid = uid()
  await db.run(`INSERT INTO mah_snippets (id, kind, title, body, updated_at) VALUES (?,?,?,?,?)`, [nid, s.kind, title, body, now()])
  return nid
}

export async function deleteSnippet(db: Db, id: string): Promise<void> {
  await db.run(`UPDATE mah_snippets SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Insight akun mingguan ---------- */

export interface Weekly {
  id: string
  week_start: string
  platform: Platform
  followers: number | null
  reach: number | null
  note: string | null
  updated_at: number
}

export interface WeeklyInput {
  /** Tanggal apa pun di minggu itu. Disimpan sebagai Senin minggu tersebut. */
  date: string
  platform: string
  followers?: number | null
  reach?: number | null
  note?: string | null
}

export async function listWeekly(db: Db, limit = 40): Promise<Weekly[]> {
  return db.all<Weekly>(
    `SELECT id, week_start, platform, followers, reach, note, updated_at FROM mah_weekly WHERE deleted_at IS NULL
     ORDER BY week_start DESC, platform LIMIT ?`,
    [limit],
  )
}

/**
 * Satu catatan per platform per minggu. Menyimpan minggu yang sudah ada mengubah catatan itu,
 * kecuali sedang mengubah catatan lain ke minggu yang sudah terisi (ditolak).
 */
export async function saveWeekly(db: Db, w: WeeklyInput, id?: string): Promise<string> {
  need(isRealDate(w.date), 'Tanggal tidak valid.')
  need(isPlatform(w.platform), 'Platform tidak dikenal.')
  const start = weekStart(w.date)
  need(start <= weekStart(todayStr()), 'Minggu itu belum tiba.')
  const followers = w.followers ?? null
  const reach = w.reach ?? null
  for (const v of [followers, reach]) need(v === null || (Number.isInteger(v) && v >= 0), 'Angka harus bilangan bulat nol atau lebih.')
  need(followers !== null || reach !== null, 'Isi pengikut atau jangkauan.')
  const note = text(w.note)
  need((note?.length ?? 0) <= 500, 'Catatan maksimal 500 karakter.')
  const same = await db.all<{ id: string }>(
    `SELECT id FROM mah_weekly WHERE deleted_at IS NULL AND week_start = ? AND platform = ?`, [start, w.platform],
  )
  const clash = same.find((r) => r.id !== id)
  if (id) {
    need(!clash, 'Minggu itu sudah punya catatan untuk platform ini.')
    const cur = await db.all(`SELECT 1 FROM mah_weekly WHERE id = ? AND deleted_at IS NULL`, [id])
    need(cur.length > 0, 'Catatan tidak ditemukan.')
    await db.run(
      `UPDATE mah_weekly SET week_start=?, platform=?, followers=?, reach=?, note=?, updated_at=? WHERE id=?`,
      [start, w.platform, followers, reach, note, now(), id],
    )
    return id
  }
  if (clash) {
    await db.run(
      `UPDATE mah_weekly SET followers=?, reach=?, note=?, updated_at=? WHERE id=?`, [followers, reach, note, now(), clash.id],
    )
    return clash.id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO mah_weekly (id, week_start, platform, followers, reach, note, updated_at) VALUES (?,?,?,?,?,?,?)`,
    [nid, start, w.platform, followers, reach, note, now()],
  )
  return nid
}

export async function deleteWeekly(db: Db, id: string): Promise<void> {
  await db.run(`UPDATE mah_weekly SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Inquiry ---------- */

export interface Inquiry {
  id: string
  name: string
  phone: string | null
  source: InquirySource
  event_date: string | null
  interest: string | null
  stage: InquiryStage
  follow_up: string | null
  note: string | null
  updated_at: number
}

export interface InquiryInput {
  name: string
  phone?: string | null
  source: string
  eventDate?: string | null
  interest?: string | null
  stage: string
  followUp?: string | null
  note?: string | null
}

const INQUIRY_COLS = 'id, name, phone, source, event_date, interest, stage, follow_up, note, updated_at'

export type InquiryFilter = 'aktif' | 'deal' | 'batal' | 'semua'

export async function listInquiries(db: Db, filter: InquiryFilter = 'aktif'): Promise<Inquiry[]> {
  const where =
    filter === 'aktif' ? `AND stage IN ('tanya','pricelist','survei')` : filter === 'semua' ? '' : `AND stage = '${filter}'`
  const order =
    filter === 'aktif'
      ? `ORDER BY (follow_up IS NULL), follow_up, name COLLATE NOCASE`
      : `ORDER BY updated_at DESC`
  return db.all<Inquiry>(`SELECT ${INQUIRY_COLS} FROM mah_inquiries WHERE deleted_at IS NULL ${where} ${order}`)
}

export async function getInquiry(db: Db, id: string): Promise<Inquiry> {
  const r = await db.all<Inquiry>(`SELECT ${INQUIRY_COLS} FROM mah_inquiries WHERE id = ? AND deleted_at IS NULL`, [id])
  need(r.length > 0, 'Inquiry tidak ditemukan.')
  return r[0]
}

function validateInquiry(i: InquiryInput): { phone: string | null; eventDate: string | null; followUp: string | null } {
  const name = i.name.trim()
  need(name.length > 0, 'Nama calon klien wajib diisi.')
  need(name.length <= 80, 'Nama maksimal 80 karakter.')
  need(isInquirySource(i.source), 'Sumber tidak dikenal.')
  need(isInquiryStage(i.stage), 'Tahap inquiry tidak dikenal.')
  const phone = text(i.phone)
  if (phone !== null) need(waNumber(phone) !== null, 'Nomor WhatsApp tidak valid.')
  const eventDate = optDate(i.eventDate, 'Tanggal acara')
  const followUp = optDate(i.followUp, 'Tanggal follow up')
  need((text(i.interest)?.length ?? 0) <= 200, 'Minat maksimal 200 karakter.')
  need((text(i.note)?.length ?? 0) <= 1000, 'Catatan maksimal 1000 karakter.')
  return { phone, eventDate, followUp: isActiveInquiry(i.stage) ? followUp : null }
}

export async function saveInquiry(db: Db, i: InquiryInput, id?: string): Promise<string> {
  const v = validateInquiry(i)
  const vals = [i.name.trim(), v.phone, i.source, v.eventDate, text(i.interest), i.stage, v.followUp, text(i.note)]
  if (id) {
    const cur = await db.all(`SELECT 1 FROM mah_inquiries WHERE id = ? AND deleted_at IS NULL`, [id])
    need(cur.length > 0, 'Inquiry tidak ditemukan.')
    await db.run(
      `UPDATE mah_inquiries SET name=?, phone=?, source=?, event_date=?, interest=?, stage=?, follow_up=?, note=?, updated_at=? WHERE id=?`,
      [...vals, now(), id],
    )
    return id
  }
  const nid = uid()
  await db.run(
    `INSERT INTO mah_inquiries (id, name, phone, source, event_date, interest, stage, follow_up, note, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [nid, ...vals, now()],
  )
  return nid
}

/** Pindah tahap. Deal dan batal menghapus jadwal follow up. Tahap berjalan tanpa jadwal diberi jadwal 2 hari lagi. */
export async function setInquiryStage(db: Db, id: string, stage: string): Promise<void> {
  need(isInquiryStage(stage), 'Tahap inquiry tidak dikenal.')
  const cur = await getInquiry(db, id)
  const followUp = isActiveInquiry(stage) ? cur.follow_up ?? addDays(todayStr(), 2) : null
  await db.run(`UPDATE mah_inquiries SET stage = ?, follow_up = ?, updated_at = ? WHERE id = ?`, [stage, followUp, now(), id])
}

/** Jadwalkan follow up berikutnya. Hanya untuk inquiry yang masih berjalan, dan tidak boleh di masa lalu. */
export async function setFollowUp(db: Db, id: string, date: string): Promise<void> {
  need(isRealDate(date), 'Tanggal tidak valid.')
  need(date >= todayStr(), 'Tanggal follow up tidak boleh di masa lalu.')
  const cur = await getInquiry(db, id)
  need(isActiveInquiry(cur.stage), 'Inquiry yang sudah deal atau batal tidak perlu follow up.')
  await db.run(`UPDATE mah_inquiries SET follow_up = ?, updated_at = ? WHERE id = ?`, [date, now(), id])
}

export async function deleteInquiry(db: Db, id: string): Promise<void> {
  await db.run(`UPDATE mah_inquiries SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now(), now(), id])
}

/* ---------- Pengingat ---------- */

const REMIND_HOUR = 9
/** Konten yang terlambat diingatkan sampai sekian hari saja, supaya ide lama yang ditinggalkan tidak mengganggu terus. */
const POST_LATE_DAYS = 7
const INQUIRY_LATE_DAYS = 14

function at9(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, REMIND_HOUR, 0).getTime()
}

export type ReminderKind = 'h1' | 'h0' | 'late'

export interface PostReminder {
  post: Pick<Post, 'id' | 'title' | 'platform' | 'format' | 'stage' | 'post_date' | 'post_time' | 'updated_at'>
  kind: ReminderKind
  key: string
  triggerAt: number
  days: number
}

/**
 * Pengingat posting yang sudah waktunya dan belum dikirim. Fungsi murni. Untuk konten yang belum terposting
 * dan punya tanggal: H-1 jam 09.00, di hari H, lalu sekali tiap hari bila terlambat (maksimal 7 hari).
 * Pengingat yang waktunya lewat sebelum konten dibuat atau diubah tidak dimunculkan.
 */
export function duePostReminders(posts: readonly PostReminder['post'][], nowMs: number, logged: ReadonlySet<string>): PostReminder[] {
  const today = toDateStr(new Date(nowMs))
  const out: PostReminder[] = []
  for (const post of posts) {
    if (post.stage === 'terposting' || !post.post_date) continue
    const days = diffDays(today, post.post_date)
    let kind: ReminderKind
    let triggerAt: number
    let key: string
    if (days < 0) {
      if (-days > POST_LATE_DAYS) continue
      kind = 'late'
      triggerAt = at9(today)
      key = `post|${post.id}|${post.post_date}|late|${today}`
    } else if (days === 0) {
      kind = 'h0'
      triggerAt = at9(post.post_date)
      key = `post|${post.id}|${post.post_date}|h0`
    } else if (days === 1) {
      kind = 'h1'
      triggerAt = at9(addDays(post.post_date, -1))
      key = `post|${post.id}|${post.post_date}|h1`
    } else {
      continue
    }
    if (triggerAt < post.updated_at || triggerAt > nowMs || logged.has(key)) continue
    out.push({ post, kind, key, triggerAt, days })
  }
  return out.sort((a, b) => (a.post.post_date ?? '').localeCompare(b.post.post_date ?? ''))
}

export function postReminderText(r: PostReminder): { title: string; body: string } {
  const what = `${r.post.title} (${platformLabel(r.post.platform)}, ${postFormatLabel(r.post.format)}). Tahap ${postStageLabel(r.post.stage)}.`
  if (r.kind === 'late') return { title: 'Posting terlambat', body: `${what} Lewat ${-r.days} hari dari jadwal, belum diposting.` }
  if (r.kind === 'h0') return { title: 'Posting hari ini', body: `${what}${r.post.post_time ? ` Jam ${r.post.post_time}.` : ''}` }
  return { title: 'Posting besok', body: `${what}${r.post.post_time ? ` Jam ${r.post.post_time}.` : ''}` }
}

export interface InquiryReminder {
  inquiry: Pick<Inquiry, 'id' | 'name' | 'stage' | 'interest' | 'event_date' | 'follow_up' | 'updated_at'>
  kind: 'h0' | 'late'
  key: string
  triggerAt: number
  days: number
}

/** Follow up inquiry: jam 09.00 di hari jadwalnya, lalu sekali tiap hari bila terlewat (maksimal 14 hari). */
export function dueInquiryReminders(
  inquiries: readonly InquiryReminder['inquiry'][], nowMs: number, logged: ReadonlySet<string>,
): InquiryReminder[] {
  const today = toDateStr(new Date(nowMs))
  const out: InquiryReminder[] = []
  for (const inquiry of inquiries) {
    if (!isActiveInquiry(inquiry.stage) || !inquiry.follow_up) continue
    const days = diffDays(today, inquiry.follow_up)
    let kind: InquiryReminder['kind']
    let triggerAt: number
    let key: string
    if (days < 0) {
      if (-days > INQUIRY_LATE_DAYS) continue
      kind = 'late'
      triggerAt = at9(today)
      key = `inq|${inquiry.id}|${inquiry.follow_up}|late|${today}`
    } else if (days === 0) {
      kind = 'h0'
      triggerAt = at9(inquiry.follow_up)
      key = `inq|${inquiry.id}|${inquiry.follow_up}|h0`
    } else {
      continue
    }
    if (triggerAt < inquiry.updated_at || triggerAt > nowMs || logged.has(key)) continue
    out.push({ inquiry, kind, key, triggerAt, days })
  }
  return out.sort((a, b) => (a.inquiry.follow_up ?? '').localeCompare(b.inquiry.follow_up ?? ''))
}

export function inquiryReminderText(r: InquiryReminder): { title: string; body: string } {
  const bits = [r.inquiry.interest, r.inquiry.event_date ? `acara ${formatShort(r.inquiry.event_date)}` : null].filter(Boolean).join(', ')
  const lead = bits ? `${bits}. ` : ''
  const title = `Follow up ${r.inquiry.name}`
  if (r.kind === 'late') return { title, body: `${lead}Lewat ${-r.days} hari dari jadwal follow up.` }
  return { title, body: `${lead}Jadwal follow up hari ini.` }
}

export interface MahesaReminders {
  posts: PostReminder[]
  inquiries: InquiryReminder[]
}

/** Ambil pengingat Mahesa yang sudah waktunya dan tandai sudah dikirim. Pemanggil yang menampilkannya. */
export async function collectMahesaReminders(db: Db, nowMs = Date.now()): Promise<MahesaReminders> {
  const today = toDateStr(new Date(nowMs))
  const posts = await db.all<PostReminder['post']>(
    `SELECT id, title, platform, format, stage, post_date, post_time, updated_at FROM mah_posts
     WHERE deleted_at IS NULL AND stage <> 'terposting' AND post_date IS NOT NULL AND post_date <= ?`,
    [addDays(today, 1)],
  )
  const inquiries = await db.all<InquiryReminder['inquiry']>(
    `SELECT id, name, stage, interest, event_date, follow_up, updated_at FROM mah_inquiries
     WHERE deleted_at IS NULL AND stage IN ('tanya','pricelist','survei') AND follow_up IS NOT NULL AND follow_up <= ?`,
    [today],
  )
  if (!posts.length && !inquiries.length) return { posts: [], inquiries: [] }
  const rows = await db.all<{ key: string }>(`SELECT key FROM reminder_log WHERE key LIKE 'post|%' OR key LIKE 'inq|%'`)
  const logged = new Set(rows.map((r) => r.key))
  const dueP = duePostReminders(posts, nowMs, logged)
  const dueI = dueInquiryReminders(inquiries, nowMs, logged)
  for (const r of [...dueP, ...dueI]) await db.run(`INSERT OR REPLACE INTO reminder_log (key, at) VALUES (?, ?)`, [r.key, nowMs])
  await db.run(`DELETE FROM reminder_log WHERE at < ?`, [nowMs - 14 * 24 * HOUR])
  return { posts: dueP, inquiries: dueI }
}

/* ---------- Ringkasan ---------- */

export interface MahesaDashboard {
  weekStart: string
  weekEnd: string
  /** Konten yang jadwalnya jatuh di minggu ini (Senin sampai Minggu). */
  weekPlanned: number
  weekPosted: number
  /** Belum terposting padahal tanggalnya sudah lewat. */
  late: Post[]
  /** Jadwal hari ini sampai 7 hari ke depan yang belum terposting. */
  upcoming: Post[]
  /** Jumlah konten yang belum terposting per tahap. */
  pipeline: Record<string, number>
  /** Inquiry berjalan yang jadwal follow up-nya hari ini atau sudah lewat. */
  followUps: Inquiry[]
  inquiryActive: number
  /** Seluruh inquiry yang berakhir deal. */
  dealsTotal: number
  /** Catatan mingguan terakhir tiap platform dan selisihnya terhadap catatan sebelumnya. */
  latestWeekly: { weekly: Weekly; change: number | null }[]
}

export async function mahesaDashboard(db: Db, today = todayStr()): Promise<MahesaDashboard> {
  const start = weekStart(today)
  const end = addDays(start, 6)
  const [week] = await db.all<{ planned: number; posted: number }>(
    `SELECT COUNT(*) AS planned, COALESCE(SUM(CASE WHEN stage = 'terposting' THEN 1 ELSE 0 END), 0) AS posted
     FROM mah_posts WHERE deleted_at IS NULL AND post_date >= ? AND post_date <= ?`,
    [start, end],
  )
  const late = await db.all<Post>(
    `${POST_SELECT} WHERE p.deleted_at IS NULL AND p.stage <> 'terposting' AND p.post_date < ? ${POST_ORDER} LIMIT 5`, [today],
  )
  const upcoming = await db.all<Post>(
    `${POST_SELECT} WHERE p.deleted_at IS NULL AND p.stage <> 'terposting' AND p.post_date >= ? AND p.post_date <= ? ${POST_ORDER} LIMIT 6`,
    [today, addDays(today, 7)],
  )
  const stages = await db.all<{ stage: string; n: number }>(
    `SELECT stage, COUNT(*) AS n FROM mah_posts WHERE deleted_at IS NULL AND stage <> 'terposting' GROUP BY stage`,
  )
  const pipeline: Record<string, number> = {}
  for (const r of stages) pipeline[r.stage] = r.n
  const followUps = await db.all<Inquiry>(
    `SELECT ${INQUIRY_COLS} FROM mah_inquiries WHERE deleted_at IS NULL AND stage IN ('tanya','pricelist','survei')
     AND follow_up IS NOT NULL AND follow_up <= ? ORDER BY follow_up, name COLLATE NOCASE LIMIT 5`,
    [today],
  )
  const [active] = await db.all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM mah_inquiries WHERE deleted_at IS NULL AND stage IN ('tanya','pricelist','survei')`,
  )
  const [deals] = await db.all<{ n: number }>(`SELECT COUNT(*) AS n FROM mah_inquiries WHERE deleted_at IS NULL AND stage = 'deal'`)
  const weekly = await listWeekly(db, 200)
  const changes = followerChanges(weekly)
  const seen = new Set<string>()
  const latestWeekly: MahesaDashboard['latestWeekly'] = []
  for (const w of weekly) {
    if (seen.has(w.platform)) continue
    seen.add(w.platform)
    latestWeekly.push({ weekly: w, change: changes.get(w.id) ?? null })
  }
  return {
    weekStart: start, weekEnd: end, weekPlanned: week.planned, weekPosted: week.posted, late, upcoming, pipeline,
    followUps, inquiryActive: active.n, dealsTotal: deals.n, latestWeekly,
  }
}

