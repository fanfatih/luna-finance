import { describe, expect, it } from 'vitest'
import {
  engagementRate, followerChanges, followUpMessage, hasInsight, inquiryStageLabel, interactions, isActiveInquiry, isRealDate,
  parseCount, postStageLabel, stageNeedsDate, weekLabel, weekStart, type PostMetrics,
} from './mahesa'

const m = (over: Partial<PostMetrics> = {}): PostMetrics => ({
  views: null, reach: null, likes: null, comments: null, shares: null, saves: null, ...over,
})

describe('parseCount', () => {
  it('kosong berarti belum diisi, nol tetap nol', () => {
    expect(parseCount('')).toEqual({ ok: true, value: null })
    expect(parseCount('   ')).toEqual({ ok: true, value: null })
    expect(parseCount('0')).toEqual({ ok: true, value: 0 })
  })

  it('membaca angka biasa, pemisah ribuan, dan satuan', () => {
    expect(parseCount('340')).toEqual({ ok: true, value: 340 })
    expect(parseCount('1.250')).toEqual({ ok: true, value: 1250 })
    expect(parseCount('12rb')).toEqual({ ok: true, value: 12_000 })
    expect(parseCount('1,2jt')).toEqual({ ok: true, value: 1_200_000 })
  })

  it('menolak yang tidak terbaca atau ambigu', () => {
    expect(parseCount('abc').ok).toBe(false)
    expect(parseCount('1,5').ok).toBe(false)
    expect(parseCount('-3').ok).toBe(false)
  })
})

describe('insight', () => {
  it('interaksi menjumlah suka, komentar, dibagikan, dan disimpan', () => {
    expect(interactions(m({ likes: 10, comments: 2, shares: 3, saves: 5 }))).toBe(20)
    expect(interactions(m({ likes: 10 }))).toBe(10)
    expect(interactions(m())).toBe(0)
  })

  it('persen interaksi memakai jangkauan, lalu tayangan bila jangkauan kosong', () => {
    expect(engagementRate(m({ reach: 1000, views: 5000, likes: 80, comments: 10, shares: 5, saves: 5 }))).toBe(10)
    expect(engagementRate(m({ views: 400, likes: 30, saves: 10 }))).toBe(10)
    expect(engagementRate(m({ reach: 333, likes: 10 }))).toBe(3)
  })

  it('kosong bila tidak ada pembagi atau tidak ada angka interaksi', () => {
    expect(engagementRate(m({ likes: 10 }))).toBeNull()
    expect(engagementRate(m({ reach: 0, views: 0, likes: 10 }))).toBeNull()
    expect(engagementRate(m({ reach: 1000 }))).toBeNull()
    expect(engagementRate(m({ reach: 1000, likes: 0 }))).toBe(0)
  })

  it('hasInsight true bila ada satu angka terisi, termasuk nol', () => {
    expect(hasInsight(m())).toBe(false)
    expect(hasInsight(m({ saves: 0 }))).toBe(true)
  })
})

describe('minggu', () => {
  it('weekStart mengembalikan Senin dari tanggal apa pun di minggu itu', () => {
    expect(weekStart('2026-11-30')).toBe('2026-11-30') // Senin
    expect(weekStart('2026-12-02')).toBe('2026-11-30') // Rabu
    expect(weekStart('2026-12-06')).toBe('2026-11-30') // Minggu
    expect(weekStart('2026-12-07')).toBe('2026-12-07')
    expect(weekStart('2027-01-01')).toBe('2026-12-28') // lintas tahun
  })

  it('weekLabel menulis rentang Senin sampai Minggu', () => {
    expect(weekLabel('2026-11-30')).toBe('30 Nov sampai 6 Des 2026')
    expect(weekLabel('2026-12-28')).toBe('28 Des sampai 3 Jan 2027')
  })

  it('selisih pengikut dihitung per platform terhadap catatan sebelumnya', () => {
    const rows = [
      { id: 'a', week_start: '2026-11-09', platform: 'instagram', followers: 1000 },
      { id: 'b', week_start: '2026-11-16', platform: 'instagram', followers: 1040 },
      { id: 'c', week_start: '2026-11-23', platform: 'instagram', followers: null },
      { id: 'd', week_start: '2026-11-30', platform: 'instagram', followers: 1030 },
      { id: 'e', week_start: '2026-11-16', platform: 'tiktok', followers: 200 },
      { id: 'f', week_start: '2026-11-30', platform: 'tiktok', followers: 260 },
    ]
    const ch = followerChanges(rows)
    expect(ch.get('a')).toBeNull()
    expect(ch.get('b')).toBe(40)
    expect(ch.get('c')).toBeNull()
    expect(ch.get('d')).toBe(-10) // dibanding 1040, minggu kosong dilewati
    expect(ch.get('e')).toBeNull()
    expect(ch.get('f')).toBe(60)
  })
})

describe('lain-lain', () => {
  it('isRealDate menolak tanggal yang tidak ada', () => {
    expect(isRealDate('2026-02-28')).toBe(true)
    expect(isRealDate('2026-02-31')).toBe(false)
    expect(isRealDate('2026-13-01')).toBe(false)
    expect(isRealDate('26-1-1')).toBe(false)
  })

  it('terjadwal dan terposting butuh tanggal', () => {
    expect(stageNeedsDate('terjadwal')).toBe(true)
    expect(stageNeedsDate('terposting')).toBe(true)
    expect(stageNeedsDate('ide')).toBe(false)
    expect(stageNeedsDate('review')).toBe(false)
  })

  it('label tahap dan inquiry aktif', () => {
    expect(postStageLabel('terposting')).toBe('Terposting')
    expect(inquiryStageLabel('pricelist')).toBe('Pricelist terkirim')
    expect(['tanya', 'pricelist', 'survei'].every(isActiveInquiry)).toBe(true)
    expect(isActiveInquiry('deal') || isActiveInquiry('batal')).toBe(false)
  })

  it('pesan follow up memakai nama tanpa spasi berlebih', () => {
    expect(followUpMessage('  Rina ')).toContain('Halo Kak Rina,')
  })
})
