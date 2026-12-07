import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './adapter'
import { createSqlJsDb } from './sqljs'
import { migrate } from './schema'
import { dumpAll, restoreAll } from './backup'
import { syncNow } from './sync'
import { addDays, todayStr } from '@/lib/date'
import {
  collectMahesaReminders, deleteInquiry, deletePillar, deletePost, deleteSnippet, deleteWeekly, dueInquiryReminders, duePostReminders,
  duplicatePost, getInquiry, getPost, inquiryReminderText, listAllPosts, listInquiries, listPillars, listPosts, listPostedInMonth,
  listSnippets, listWeekly, mahesaDashboard, postReminderText, saveInquiry, saveInsight, savePillar, savePost, saveSnippet,
  saveWeekly, setFollowUp, setInquiryStage, setPostStage, type InquiryInput, type PostInput,
} from './mahesa'

let db: Db
beforeEach(async () => {
  db = await createSqlJsDb({ persistKey: null })
  await migrate(db)
})

const TODAY = todayStr()
const post = (over: Partial<PostInput> = {}): PostInput => ({
  title: 'Behind the scene akad', platform: 'instagram', format: 'reel', stage: 'ide', ...over,
})
const inq = (over: Partial<InquiryInput> = {}): InquiryInput => ({
  name: 'Rina', phone: '0812-3456-7890', source: 'wa', stage: 'tanya', interest: 'Paket resepsi', ...over,
})

describe('pilar konten', () => {
  it('menyimpan, mengubah, dan menampilkan berurut nama dengan jumlah konten', async () => {
    const edu = await savePillar(db, { name: 'Edukasi', note: 'Tips persiapan' })
    await savePillar(db, { name: 'Behind the scene' })
    await savePost(db, post({ pillarId: edu }))
    const list = await listPillars(db)
    expect(list.map((p) => p.name)).toEqual(['Behind the scene', 'Edukasi'])
    expect(list.find((p) => p.id === edu)!.posts).toBe(1)
    await savePillar(db, { name: 'Edukasi pernikahan' }, edu)
    expect((await listPillars(db)).some((p) => p.name === 'Edukasi pernikahan')).toBe(true)
  })

  it('menolak nama kosong, kepanjangan, dan kembar tanpa memandang huruf besar', async () => {
    await savePillar(db, { name: 'Testimoni' })
    await expect(savePillar(db, { name: '  ' })).rejects.toThrow('wajib')
    await expect(savePillar(db, { name: 'x'.repeat(41) })).rejects.toThrow('40')
    await expect(savePillar(db, { name: 'TESTIMONI' })).rejects.toThrow('sudah ada')
    const other = await savePillar(db, { name: 'Promo' })
    await expect(savePillar(db, { name: 'testimoni' }, other)).rejects.toThrow('sudah ada')
    await expect(savePillar(db, { name: 'Promo' }, other)).resolves.toBe(other)
  })

  it('pilar yang masih dipakai konten tidak dihapus', async () => {
    const p = await savePillar(db, { name: 'Promo' })
    const c = await savePost(db, post({ pillarId: p }))
    await expect(deletePillar(db, p)).rejects.toThrow('dipakai 1 konten')
    await deletePost(db, c)
    await deletePillar(db, p)
    expect(await listPillars(db)).toHaveLength(0)
  })
})

describe('konten', () => {
  it('menyimpan dan membaca kembali semua isian', async () => {
    const pl = await savePillar(db, { name: 'Edukasi' })
    const id = await savePost(db, post({
      title: '  5 tanda vendor bisa dipercaya ', pillarId: pl, platform: 'tiktok', format: 'video', stage: 'terjadwal',
      postDate: addDays(TODAY, 3), postTime: '19:30', brief: 'Hook di 3 detik pertama', caption: 'Simak ya', hashtags: '#wedding #bogor',
      link: null, note: 'pakai musik tren',
    }))
    const p = await getPost(db, id)
    expect(p).toMatchObject({
      title: '5 tanda vendor bisa dipercaya', pillar_name: 'Edukasi', platform: 'tiktok', format: 'video', stage: 'terjadwal',
      post_time: '19:30', brief: 'Hook di 3 detik pertama', hashtags: '#wedding #bogor', views: null, saves: null,
    })
  })

  it('validasi: judul, enum, tanggal, jam, link, dan pilar', async () => {
    await expect(savePost(db, post({ title: ' ' }))).rejects.toThrow('Judul')
    await expect(savePost(db, post({ title: 'x'.repeat(121) }))).rejects.toThrow('120')
    await expect(savePost(db, post({ platform: 'youtube' }))).rejects.toThrow('Platform')
    await expect(savePost(db, post({ format: 'podcast' }))).rejects.toThrow('Format')
    await expect(savePost(db, post({ stage: 'selesai' }))).rejects.toThrow('Tahap')
    await expect(savePost(db, post({ postDate: '2026-02-31' }))).rejects.toThrow('Tanggal posting')
    await expect(savePost(db, post({ postTime: '19:30' }))).rejects.toThrow('tanggal posting')
    await expect(savePost(db, post({ postDate: TODAY, postTime: '25:00' }))).rejects.toThrow('Jam')
    await expect(savePost(db, post({ link: 'instagram.com/p/abc' }))).rejects.toThrow('http')
    await expect(savePost(db, post({ pillarId: 'tidak-ada' }))).rejects.toThrow('Pilar')
    await expect(savePost(db, post({ stage: 'terjadwal' }))).rejects.toThrow('butuh tanggal')
    await expect(savePost(db, post({ stage: 'terposting', postDate: addDays(TODAY, 2) }))).rejects.toThrow('masa depan')
    await expect(savePost(db, post({ stage: 'terposting', postDate: addDays(TODAY, -2) }))).resolves.toBeTruthy()
  })

  it('daftar menurut rentang tanggal, urut tanggal lalu jam, dan konten tanpa tanggal ikut di daftar lengkap', async () => {
    await savePost(db, post({ title: 'C', stage: 'terjadwal', postDate: '2026-12-02', postTime: '20:00' }))
    await savePost(db, post({ title: 'B', stage: 'terjadwal', postDate: '2026-12-02', postTime: '08:00' }))
    await savePost(db, post({ title: 'A', stage: 'brief', postDate: '2026-12-01' }))
    await savePost(db, post({ title: 'Z', stage: 'ide', postDate: '2027-01-15' }))
    await savePost(db, post({ title: 'Tanpa tanggal' }))
    const dec = await listPosts(db, '2026-12-01', '2026-12-31')
    expect(dec.map((p) => p.title)).toEqual(['A', 'B', 'C'])
    expect((await listAllPosts(db)).map((p) => p.title)).toEqual(['A', 'B', 'C', 'Z', 'Tanpa tanggal'])
  })

  it('mengubah konten tidak menghapus angka insight', async () => {
    const id = await savePost(db, post({ stage: 'terposting', postDate: addDays(TODAY, -1) }))
    await saveInsight(db, id, { views: 1200, reach: 900, likes: 80, saves: 12 })
    await savePost(db, post({ title: 'Judul baru', stage: 'terposting', postDate: addDays(TODAY, -1) }), id)
    expect(await getPost(db, id)).toMatchObject({ title: 'Judul baru', views: 1200, reach: 900, likes: 80, saves: 12, comments: null })
  })

  it('hapus lunak', async () => {
    const id = await savePost(db, post())
    await deletePost(db, id)
    expect(await listAllPosts(db)).toHaveLength(0)
    await expect(getPost(db, id)).rejects.toThrow('tidak ditemukan')
  })

  it('pindah tahap: terposting memberi tanggal hari ini bila kosong atau di masa depan', async () => {
    const a = await savePost(db, post())
    await setPostStage(db, a, 'terposting')
    expect(await getPost(db, a)).toMatchObject({ stage: 'terposting', post_date: TODAY })
    const b = await savePost(db, post({ stage: 'terjadwal', postDate: addDays(TODAY, 4) }))
    await setPostStage(db, b, 'terposting')
    expect((await getPost(db, b)).post_date).toBe(TODAY)
    const c = await savePost(db, post({ stage: 'terjadwal', postDate: addDays(TODAY, -3) }))
    await setPostStage(db, c, 'terposting')
    expect((await getPost(db, c)).post_date).toBe(addDays(TODAY, -3))
  })

  it('pindah ke terjadwal tanpa tanggal ditolak, tahap tak dikenal ditolak, kembali dari terposting menjaga insight', async () => {
    const a = await savePost(db, post())
    await expect(setPostStage(db, a, 'terjadwal')).rejects.toThrow('tanggal')
    await expect(setPostStage(db, a, 'selesai')).rejects.toThrow('Tahap')
    await setPostStage(db, a, 'terposting')
    await saveInsight(db, a, { views: 50 })
    await setPostStage(db, a, 'review')
    expect(await getPost(db, a)).toMatchObject({ stage: 'review', views: 50 })
  })

  it('menggandakan ke platform lain tanpa link dan insight, terposting menjadi terjadwal', async () => {
    const id = await savePost(db, post({
      title: 'Teaser', stage: 'terposting', postDate: addDays(TODAY, -1), caption: 'cap', hashtags: '#a', link: 'https://instagram.com/p/x',
    }))
    await saveInsight(db, id, { views: 999 })
    const copy = await duplicatePost(db, id, 'tiktok')
    const c = await getPost(db, copy)
    expect(c).toMatchObject({ title: 'Teaser', platform: 'tiktok', stage: 'terjadwal', caption: 'cap', hashtags: '#a', link: null, views: null })
    await expect(duplicatePost(db, id, 'youtube')).rejects.toThrow('Platform')
  })

  it('insight hanya untuk konten terposting, angka valid, dan bisa mengubah link', async () => {
    const draft = await savePost(db, post())
    await expect(saveInsight(db, draft, { views: 1 })).rejects.toThrow('terposting')
    const id = await savePost(db, post({ stage: 'terposting', postDate: TODAY }))
    await expect(saveInsight(db, id, { likes: -1 })).rejects.toThrow('bilangan bulat')
    await expect(saveInsight(db, id, { likes: 1.5 })).rejects.toThrow('bilangan bulat')
    await expect(saveInsight(db, id, { link: 'nope' })).rejects.toThrow('http')
    await saveInsight(db, id, { views: 0, reach: 10, link: 'https://tiktok.com/@a/video/1' })
    expect(await getPost(db, id)).toMatchObject({ views: 0, reach: 10, likes: null, link: 'https://tiktok.com/@a/video/1' })
    await saveInsight(db, id, { views: 5 })
    expect(await getPost(db, id)).toMatchObject({ views: 5, reach: null, link: 'https://tiktok.com/@a/video/1' })
  })

  it('daftar terposting per bulan', async () => {
    await savePost(db, post({ title: 'Nov', stage: 'terposting', postDate: '2026-11-05' }))
    await savePost(db, post({ title: 'Nov 2', stage: 'terposting', postDate: '2026-11-20' }))
    await savePost(db, post({ title: 'Okt', stage: 'terposting', postDate: '2026-10-31' }))
    await savePost(db, post({ title: 'Belum', stage: 'terjadwal', postDate: '2026-11-25' }))
    expect((await listPostedInMonth(db, '2026-11')).map((p) => p.title)).toEqual(['Nov', 'Nov 2'])
  })
})

describe('bank caption dan hashtag', () => {
  it('menyimpan, menyaring per jenis, mengubah, dan menghapus', async () => {
    const a = await saveSnippet(db, { kind: 'caption', title: 'Penutup ajakan', body: 'Simpan postingan ini ya.' })
    await saveSnippet(db, { kind: 'hashtag', title: 'Wedding Bogor', body: '#weddingbogor #weddingorganizer' })
    expect((await listSnippets(db)).map((s) => s.title)).toEqual(['Penutup ajakan', 'Wedding Bogor'])
    expect((await listSnippets(db, 'hashtag')).map((s) => s.title)).toEqual(['Wedding Bogor'])
    await saveSnippet(db, { kind: 'caption', title: 'Penutup', body: 'Baru' }, a)
    expect((await listSnippets(db, 'caption'))[0]).toMatchObject({ title: 'Penutup', body: 'Baru' })
    await deleteSnippet(db, a)
    expect(await listSnippets(db, 'caption')).toHaveLength(0)
  })

  it('validasi', async () => {
    await expect(saveSnippet(db, { kind: 'x', title: 'a', body: 'b' })).rejects.toThrow('Jenis')
    await expect(saveSnippet(db, { kind: 'caption', title: ' ', body: 'b' })).rejects.toThrow('Judul')
    await expect(saveSnippet(db, { kind: 'caption', title: 'a', body: ' ' })).rejects.toThrow('Isi')
    await expect(saveSnippet(db, { kind: 'caption', title: 'a'.repeat(61), body: 'b' })).rejects.toThrow('60')
  })
})

describe('insight akun mingguan', () => {
  const MON = '2026-11-23'

  it('menyimpan di hari Senin minggunya, dari tanggal apa pun di minggu itu', async () => {
    const id = await saveWeekly(db, { date: '2026-11-26', platform: 'instagram', followers: 1000, reach: 5000 })
    expect((await listWeekly(db))[0]).toMatchObject({ id, week_start: MON, followers: 1000, reach: 5000 })
  })

  it('satu catatan per platform per minggu: menyimpan lagi memperbarui catatan yang sama', async () => {
    const a = await saveWeekly(db, { date: MON, platform: 'instagram', followers: 1000 })
    const b = await saveWeekly(db, { date: '2026-11-29', platform: 'instagram', followers: 1010, note: 'revisi' })
    expect(b).toBe(a)
    expect(await listWeekly(db)).toHaveLength(1)
    await saveWeekly(db, { date: MON, platform: 'tiktok', followers: 200 })
    expect(await listWeekly(db)).toHaveLength(2)
  })

  it('mengubah catatan ke minggu yang sudah terisi ditolak', async () => {
    const a = await saveWeekly(db, { date: MON, platform: 'instagram', followers: 1000 })
    await saveWeekly(db, { date: '2026-11-16', platform: 'instagram', followers: 990 })
    await expect(saveWeekly(db, { date: '2026-11-16', platform: 'instagram', followers: 1 }, a)).rejects.toThrow('sudah punya')
  })

  it('validasi: platform, angka, minggu depan, dan wajib ada satu angka', async () => {
    await expect(saveWeekly(db, { date: MON, platform: 'x', followers: 1 })).rejects.toThrow('Platform')
    await expect(saveWeekly(db, { date: MON, platform: 'tiktok' })).rejects.toThrow('Isi pengikut')
    await expect(saveWeekly(db, { date: MON, platform: 'tiktok', followers: -5 })).rejects.toThrow('bilangan bulat')
    await expect(saveWeekly(db, { date: addDays(TODAY, 14), platform: 'tiktok', followers: 5 })).rejects.toThrow('belum tiba')
    await expect(saveWeekly(db, { date: '2026-02-31', platform: 'tiktok', followers: 5 })).rejects.toThrow('Tanggal')
  })

  it('urut minggu terbaru dulu, dan hapus lunak', async () => {
    const a = await saveWeekly(db, { date: '2026-11-09', platform: 'instagram', followers: 900 })
    await saveWeekly(db, { date: MON, platform: 'instagram', followers: 1000 })
    expect((await listWeekly(db)).map((w) => w.week_start)).toEqual([MON, '2026-11-09'])
    await deleteWeekly(db, a)
    expect(await listWeekly(db)).toHaveLength(1)
  })
})

describe('inquiry', () => {
  it('menyimpan dan membaca kembali', async () => {
    const id = await saveInquiry(db, inq({ eventDate: '2027-03-14', followUp: addDays(TODAY, 2), note: 'tanya DP' }))
    expect(await getInquiry(db, id)).toMatchObject({
      name: 'Rina', phone: '0812-3456-7890', source: 'wa', stage: 'tanya', event_date: '2027-03-14', follow_up: addDays(TODAY, 2),
    })
  })

  it('validasi: nama, sumber, tahap, nomor WhatsApp, dan tanggal', async () => {
    await expect(saveInquiry(db, inq({ name: ' ' }))).rejects.toThrow('Nama')
    await expect(saveInquiry(db, inq({ source: 'email' }))).rejects.toThrow('Sumber')
    await expect(saveInquiry(db, inq({ stage: 'lunas' }))).rejects.toThrow('Tahap')
    await expect(saveInquiry(db, inq({ phone: 'ig: @rina' }))).rejects.toThrow('WhatsApp')
    await expect(saveInquiry(db, inq({ eventDate: '2027-02-30' }))).rejects.toThrow('Tanggal acara')
    await expect(saveInquiry(db, inq({ followUp: '2026-13-01' }))).rejects.toThrow('follow up')
    await expect(saveInquiry(db, inq({ phone: null }))).resolves.toBeTruthy()
  })

  it('deal dan batal tidak menyimpan jadwal follow up', async () => {
    const id = await saveInquiry(db, inq({ stage: 'deal', followUp: addDays(TODAY, 3) }))
    expect((await getInquiry(db, id)).follow_up).toBeNull()
  })

  it('pindah tahap: deal menghapus follow up, kembali berjalan memberi jadwal 2 hari lagi', async () => {
    const id = await saveInquiry(db, inq({ followUp: addDays(TODAY, 5) }))
    await setInquiryStage(db, id, 'pricelist')
    expect(await getInquiry(db, id)).toMatchObject({ stage: 'pricelist', follow_up: addDays(TODAY, 5) })
    await setInquiryStage(db, id, 'deal')
    expect(await getInquiry(db, id)).toMatchObject({ stage: 'deal', follow_up: null })
    await setInquiryStage(db, id, 'survei')
    expect(await getInquiry(db, id)).toMatchObject({ stage: 'survei', follow_up: addDays(TODAY, 2) })
    await expect(setInquiryStage(db, id, 'ghosting')).rejects.toThrow('Tahap')
  })

  it('jadwal follow up: tidak di masa lalu dan hanya untuk yang berjalan', async () => {
    const id = await saveInquiry(db, inq())
    await setFollowUp(db, id, addDays(TODAY, 3))
    expect((await getInquiry(db, id)).follow_up).toBe(addDays(TODAY, 3))
    await expect(setFollowUp(db, id, addDays(TODAY, -1))).rejects.toThrow('masa lalu')
    await expect(setFollowUp(db, id, '2026-02-31')).rejects.toThrow('tidak valid')
    await setInquiryStage(db, id, 'batal')
    await expect(setFollowUp(db, id, addDays(TODAY, 3))).rejects.toThrow('deal atau batal')
  })

  it('daftar: berjalan urut follow up terdekat (kosong paling akhir), deal dan batal terpisah', async () => {
    await saveInquiry(db, inq({ name: 'Tanpa jadwal' }))
    await saveInquiry(db, inq({ name: 'Lusa', followUp: addDays(TODAY, 2) }))
    await saveInquiry(db, inq({ name: 'Besok', stage: 'survei', followUp: addDays(TODAY, 1) }))
    await saveInquiry(db, inq({ name: 'Sudah deal', stage: 'deal' }))
    await saveInquiry(db, inq({ name: 'Mundur', stage: 'batal' }))
    expect((await listInquiries(db, 'aktif')).map((i) => i.name)).toEqual(['Besok', 'Lusa', 'Tanpa jadwal'])
    expect((await listInquiries(db, 'deal')).map((i) => i.name)).toEqual(['Sudah deal'])
    expect((await listInquiries(db, 'batal')).map((i) => i.name)).toEqual(['Mundur'])
    expect(await listInquiries(db, 'semua')).toHaveLength(5)
  })

  it('hapus lunak', async () => {
    const id = await saveInquiry(db, inq())
    await deleteInquiry(db, id)
    expect(await listInquiries(db, 'semua')).toHaveLength(0)
  })
})

describe('pengingat posting', () => {
  const at = (d: number, h: number, mo = 11) => new Date(2026, mo - 1, d, h, 0).getTime()
  const p = (over: Partial<Parameters<typeof duePostReminders>[0][number]> = {}) => ({
    id: 'p1', title: 'Teaser akad', platform: 'instagram' as const, format: 'reel' as const, stage: 'produksi' as const,
    post_date: '2026-12-10', post_time: null, updated_at: new Date(2026, 10, 1).getTime(), ...over,
  })

  it('H-1 jam 09.00, hari H, lalu tiap hari bila terlambat', () => {
    expect(duePostReminders([p()], at(8, 12, 12), new Set())).toHaveLength(0)
    expect(duePostReminders([p()], at(9, 8, 12), new Set())).toHaveLength(0)
    const h1 = duePostReminders([p()], at(9, 9, 12), new Set())
    expect(h1).toHaveLength(1)
    expect(h1[0]).toMatchObject({ kind: 'h1', days: 1, key: 'post|p1|2026-12-10|h1' })
    expect(duePostReminders([p()], at(10, 9, 12), new Set())[0]).toMatchObject({ kind: 'h0', key: 'post|p1|2026-12-10|h0' })
    const late = duePostReminders([p()], at(12, 10, 12), new Set())
    expect(late[0]).toMatchObject({ kind: 'late', days: -2, key: 'post|p1|2026-12-10|late|2026-12-12' })
  })

  it('tidak mengingatkan yang terposting, tanpa tanggal, sudah dicatat, atau dibuat setelah waktunya', () => {
    expect(duePostReminders([p({ stage: 'terposting' })], at(10, 9, 12), new Set())).toHaveLength(0)
    expect(duePostReminders([p({ post_date: null })], at(10, 9, 12), new Set())).toHaveLength(0)
    expect(duePostReminders([p()], at(10, 9, 12), new Set(['post|p1|2026-12-10|h0']))).toHaveLength(0)
    // dibuat jam 15.00 sehari sebelumnya: H-1 jam 09.00 sudah lewat, tidak dikirim mundur
    expect(duePostReminders([p({ updated_at: at(9, 15, 12) })], at(9, 16, 12), new Set())).toHaveLength(0)
    expect(duePostReminders([p({ updated_at: at(9, 15, 12) })], at(10, 9, 12), new Set())).toHaveLength(1)
  })

  it('terlambat hanya diingatkan sampai 7 hari', () => {
    expect(duePostReminders([p()], at(17, 10, 12), new Set())).toHaveLength(1)
    expect(duePostReminders([p()], at(18, 10, 12), new Set())).toHaveLength(0)
  })

  it('teks pengingat memuat judul, platform, format, tahap, dan jam', () => {
    const [r] = duePostReminders([p({ post_time: '19:30' })], at(9, 9, 12), new Set())
    const t = postReminderText(r)
    expect(t.title).toBe('Posting besok')
    expect(t.body).toBe('Teaser akad (Instagram, Reel). Tahap Produksi. Jam 19:30.')
    const late = postReminderText(duePostReminders([p()], at(12, 10, 12), new Set())[0])
    expect(late.title).toBe('Posting terlambat')
    expect(late.body).toContain('Lewat 2 hari')
  })

  it('collectMahesaReminders mencatat yang dikirim sehingga tidak muncul dua kali', async () => {
    const created = Date.now()
    const id = await savePost(db, post({ title: 'Teaser', stage: 'brief', postDate: addDays(TODAY, 1) }))
    await db.run(`UPDATE mah_posts SET updated_at = ? WHERE id = ?`, [created - 3 * 86_400_000, id])
    const [y, m, d] = addDays(TODAY, 0).split('-').map(Number)
    const nine = new Date(y, m - 1, d, 10, 0).getTime()
    const first = await collectMahesaReminders(db, nine)
    expect(first.posts).toHaveLength(1)
    expect(first.posts[0].kind).toBe('h1')
    expect((await collectMahesaReminders(db, nine + 60_000)).posts).toHaveLength(0)
  })
})

describe('pengingat inquiry', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime()
  const i = (over: Partial<Parameters<typeof dueInquiryReminders>[0][number]> = {}) => ({
    id: 'q1', name: 'Rina', stage: 'pricelist' as const, interest: 'Paket resepsi', event_date: '2027-03-14',
    follow_up: '2026-12-10', updated_at: new Date(2026, 10, 1).getTime(), ...over,
  })

  it('jam 09.00 di hari jadwal, lalu tiap hari bila terlewat sampai 14 hari', () => {
    expect(dueInquiryReminders([i()], at(9, 12), new Set())).toHaveLength(0)
    expect(dueInquiryReminders([i()], at(10, 8), new Set())).toHaveLength(0)
    expect(dueInquiryReminders([i()], at(10, 9), new Set())[0]).toMatchObject({ kind: 'h0', key: 'inq|q1|2026-12-10|h0' })
    expect(dueInquiryReminders([i()], at(13, 10), new Set())[0]).toMatchObject({ kind: 'late', days: -3 })
    expect(dueInquiryReminders([i()], at(24, 10), new Set())).toHaveLength(1)
    expect(dueInquiryReminders([i()], at(25, 10), new Set())).toHaveLength(0)
  })

  it('tidak mengingatkan yang sudah deal atau batal, tanpa jadwal, atau sudah dicatat', () => {
    expect(dueInquiryReminders([i({ stage: 'deal' })], at(10, 9), new Set())).toHaveLength(0)
    expect(dueInquiryReminders([i({ stage: 'batal' })], at(10, 9), new Set())).toHaveLength(0)
    expect(dueInquiryReminders([i({ follow_up: null })], at(10, 9), new Set())).toHaveLength(0)
    expect(dueInquiryReminders([i()], at(10, 9), new Set(['inq|q1|2026-12-10|h0']))).toHaveLength(0)
  })

  it('teks memuat nama, minat, dan tanggal acara', () => {
    const t = inquiryReminderText(dueInquiryReminders([i()], at(10, 9), new Set())[0])
    expect(t.title).toBe('Follow up Rina')
    expect(t.body).toBe('Paket resepsi, acara 14 Mar. Jadwal follow up hari ini.')
    expect(inquiryReminderText(dueInquiryReminders([i()], at(12, 9), new Set())[0]).body).toContain('Lewat 2 hari')
  })

  it('collectMahesaReminders memuat inquiry dan tidak mengulang', async () => {
    const id = await saveInquiry(db, inq({ followUp: TODAY }))
    await db.run(`UPDATE mah_inquiries SET updated_at = ? WHERE id = ?`, [Date.now() - 3 * 86_400_000, id])
    const [y, m, d] = TODAY.split('-').map(Number)
    const t = new Date(y, m - 1, d, 10, 0).getTime()
    expect((await collectMahesaReminders(db, t)).inquiries).toHaveLength(1)
    expect((await collectMahesaReminders(db, t + 60_000)).inquiries).toHaveLength(0)
  })
})

describe('ringkasan', () => {
  it('menghitung minggu ini, terlambat, mendatang, alur tahap, follow up, dan pengikut', async () => {
    const today = '2026-12-02' // Rabu, minggu 30 Nov sampai 6 Des
    await savePost(db, post({ title: 'Terposting Senin', stage: 'terposting', postDate: '2026-11-30' }))
    await savePost(db, post({ title: 'Hari ini', stage: 'produksi', postDate: '2026-12-02' }))
    await savePost(db, post({ title: 'Jumat', stage: 'terjadwal', postDate: '2026-12-04' }))
    await savePost(db, post({ title: 'Terlambat', stage: 'review', postDate: '2026-11-28' }))
    await savePost(db, post({ title: 'Minggu depan jauh', stage: 'terjadwal', postDate: '2026-12-20' }))
    await savePost(db, post({ title: 'Ide 1' }))
    await savePost(db, post({ title: 'Ide 2' }))
    await saveWeekly(db, { date: '2026-11-23', platform: 'instagram', followers: 1000 })
    await saveWeekly(db, { date: '2026-11-30', platform: 'instagram', followers: 1040 })
    await saveWeekly(db, { date: '2026-11-30', platform: 'tiktok', followers: 300 })
    await saveInquiry(db, inq({ name: 'Telat', followUp: '2026-12-01' }))
    await saveInquiry(db, inq({ name: 'Hari ini', followUp: '2026-12-02' }))
    await saveInquiry(db, inq({ name: 'Nanti', followUp: '2026-12-09' }))
    await saveInquiry(db, inq({ name: 'Deal', stage: 'deal' }))

    const d = await mahesaDashboard(db, today)
    expect(d).toMatchObject({ weekStart: '2026-11-30', weekEnd: '2026-12-06', weekPlanned: 3, weekPosted: 1, inquiryActive: 3, dealsTotal: 1 })
    expect(d.late.map((p) => p.title)).toEqual(['Terlambat'])
    expect(d.upcoming.map((p) => p.title)).toEqual(['Hari ini', 'Jumat'])
    expect(d.pipeline).toEqual({ ide: 2, produksi: 1, review: 1, terjadwal: 2 })
    expect(d.followUps.map((q) => q.name)).toEqual(['Telat', 'Hari ini'])
    const ig = d.latestWeekly.find((w) => w.weekly.platform === 'instagram')!
    expect(ig).toMatchObject({ change: 40 })
    expect(ig.weekly.followers).toBe(1040)
    expect(d.latestWeekly.find((w) => w.weekly.platform === 'tiktok')!.change).toBeNull()
  })

  it('data kosong tidak error', async () => {
    const d = await mahesaDashboard(db, '2026-12-02')
    expect(d).toMatchObject({ weekPlanned: 0, weekPosted: 0, inquiryActive: 0, dealsTotal: 0, late: [], upcoming: [], followUps: [], latestWeekly: [] })
  })
})

describe('cadangan dan sinkron', () => {
  async function seed(d: Db) {
    const pl = await savePillar(d, { name: 'Edukasi' })
    const pid = await savePost(d, post({ pillarId: pl, stage: 'terposting', postDate: addDays(TODAY, -1) }))
    await saveInsight(d, pid, { views: 1000, likes: 50 })
    const sid = await saveSnippet(d, { kind: 'hashtag', title: 'Dasar', body: '#wedding' })
    const wid = await saveWeekly(d, { date: TODAY, platform: 'tiktok', followers: 250 })
    const qid = await saveInquiry(d, inq({ followUp: addDays(TODAY, 2) }))
    return { pl, pid, sid, wid, qid }
  }

  it('cadangan dan pemulihan membawa semua tabel Mahesa', async () => {
    const { pid, qid } = await seed(db)
    const dump = await dumpAll(db)
    const other = await createSqlJsDb({ persistKey: null })
    await migrate(other)
    await restoreAll(other, JSON.parse(JSON.stringify(dump)))
    expect(await getPost(other, pid)).toEqual(await getPost(db, pid))
    expect(await getInquiry(other, qid)).toEqual(await getInquiry(db, qid))
    expect(await listPillars(other)).toEqual(await listPillars(db))
    expect(await listSnippets(other)).toEqual(await listSnippets(db))
    expect(await listWeekly(other)).toEqual(await listWeekly(db))
  })

  it('cadangan lama tanpa tabel Mahesa tetap bisa dipulihkan', async () => {
    const dump = await dumpAll(db)
    for (const t of ['mah_pillars', 'mah_posts', 'mah_snippets', 'mah_weekly', 'mah_inquiries']) delete (dump.tables as Record<string, unknown>)[t]
    await expect(restoreAll(db, dump)).resolves.toBeUndefined()
  })

  it('perangkat kedua mendapat data Mahesa yang sama lewat sinkron', async () => {
    const tables: Record<string, Map<string, Record<string, unknown>>> = {}
    let clock = 1000
    const fetchFake = (async (_u: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { v: number; push: Record<string, Record<string, unknown>[]>; since: Record<string, string> }
      expect(body.v).toBe(9)
      clock += 1
      for (const [t, rows] of Object.entries(body.push)) {
        tables[t] ??= new Map()
        for (const r of rows) {
          const cur = tables[t].get(String(r.id))
          if (!cur || Number(cur.updated_at) < Number(r.updated_at)) tables[t].set(String(r.id), { ...r, synced_at: clock })
        }
      }
      const pull: Record<string, unknown> = {}
      for (const t of Object.keys(body.since)) {
        const [ts, id = '0'] = body.since[t].split('|')
        const rows = [...(tables[t]?.values() ?? [])]
          .filter((r) => Number(r.synced_at) > Number(ts) || (Number(r.synced_at) === Number(ts) && String(r.id) > id))
          .sort((a, b) => Number(a.synced_at) - Number(b.synced_at) || String(a.id).localeCompare(String(b.id)))
        const last = rows[rows.length - 1]
        pull[t] = { rows, next: last ? `${last.synced_at}|${last.id}` : null }
      }
      return new Response(JSON.stringify({ pull, more: false }), { status: 200 })
    }) as unknown as typeof fetch
    const cfg = { url: 'https://x.test', key: 'k' }

    const { pid, qid } = await seed(db)
    await syncNow(db, cfg, fetchFake)
    expect(Object.keys(tables).filter((t) => t.startsWith('mah_')).sort()).toEqual(
      ['mah_inquiries', 'mah_pillars', 'mah_posts', 'mah_snippets', 'mah_weekly'],
    )
    const b = await createSqlJsDb({ persistKey: null })
    await migrate(b)
    await syncNow(b, cfg, fetchFake)
    expect(await getPost(b, pid)).toEqual(await getPost(db, pid))
    expect(await getInquiry(b, qid)).toEqual(await getInquiry(db, qid))
    expect(await listWeekly(b)).toEqual(await listWeekly(db))
  })
})
