import { describe, expect, it } from 'vitest'
import {
  agreementLines, calcDateFor, capitalCutoff, capitalFor, computeShare, DEFAULT_INVESTOR_SETTINGS, dueInvestorReminders,
  firstComputableMonth, investorCsv, parsePercentBp, parseReport, pctLabel, pendingBefore, periodFor, reportMessage,
  validateInvestorSettings, type CapitalEvents, type InvestorReport, type ShareInput,
} from './investor'

/** Angka dasar PRD bagian 5: modal pengelola Rp7.600.000, batas Rp1.000.000, 30% dan 40%. */
const base = { managerCapital: 7_600_000, threshold: 1_000_000, rateLowBp: 3000, rateHighBp: 4000 }
const share = (investorCapital: number, netProfit: number, over: Partial<ShareInput> = {}) =>
  computeShare({ ...base, investorCapital, netProfit, ...over })

describe('rumus bagi hasil: 5 contoh uji PRD bagian 5 (hasil harus persis sama)', () => {
  it('contoh 1: modal 1.000.000, profit 1.500.000 -> 58.140', () => {
    const r = share(1_000_000, 1_500_000)
    expect(r.portionPct).toBe(11.63)
    expect(r.weighted).toBe(500_000) // 300.000 + 200.000
    expect(r.share).toBe(58_140)
  })

  it('contoh 2: modal 1.000.000, profit 800.000 -> 27.907', () => {
    const r = share(1_000_000, 800_000)
    expect(r.weighted).toBe(240_000)
    expect(r.share).toBe(27_907)
  })

  it('contoh 3: modal 3.000.000, profit 1.500.000 -> 141.509', () => {
    const r = share(3_000_000, 1_500_000)
    expect(r.portionPct).toBe(28.3)
    expect(r.weighted).toBe(500_000)
    expect(r.share).toBe(141_509)
  })

  it('contoh 4: modal 3.000.000, rugi 200.000 -> 0', () => {
    const r = share(3_000_000, -200_000)
    expect(r.weighted).toBe(0)
    expect(r.share).toBe(0)
  })

  it('contoh 5: modal 2.058.140 (1jt + 1jt + 58.140), profit 1.000.000 -> 63.930', () => {
    const r = share(2_058_140, 1_000_000)
    expect(r.portionPct).toBe(21.31)
    expect(r.weighted).toBe(300_000)
    expect(r.share).toBe(63_930)
  })
})

describe('rumus bagi hasil: batas dan pembulatan', () => {
  it('profit tepat di batas memakai tingkat 1 saja, Rp1 di atasnya hanya selisihnya yang 40%', () => {
    expect(share(1_000_000, 1_000_000).weighted).toBe(300_000)
    const above = share(1_000_000, 1_000_001)
    expect(above.base).toBe(1_000_000)
    expect(above.excess).toBe(1)
    expect(above.weighted).toBe(300_000) // 300.000,4 dibulatkan
  })

  it('tidak ada lompatan: profit 999.999 dan 1.000.001 hanya beda sedikit', () => {
    const a = share(1_000_000, 999_999).share
    const b = share(1_000_000, 1_000_001).share
    expect(b - a).toBeLessThanOrEqual(1)
  })

  it('profit nol, rugi, atau modal nol memberi Rp0', () => {
    expect(share(1_000_000, 0).share).toBe(0)
    expect(share(1_000_000, -1).share).toBe(0)
    expect(share(0, 5_000_000).share).toBe(0)
  })

  it('pembulatan setengah naik ke rupiah terdekat', () => {
    // modal pengelola 1, investor 1 -> porsi 50%; profit 1 x 30% = 0,3 x 50% = 0,15 -> 0
    expect(computeShare({ ...base, managerCapital: 1, investorCapital: 1, netProfit: 1, threshold: 10, rateLowBp: 5000, rateHighBp: 5000 }).share).toBe(0)
    // 3 x 50% x 50% = 0,75 -> 1
    expect(computeShare({ ...base, managerCapital: 1, investorCapital: 1, netProfit: 3, threshold: 10, rateLowBp: 5000, rateHighBp: 5000 }).share).toBe(1)
    // tepat 0,5 -> naik ke 1: 2 x 50% x 50% = 0,5
    expect(computeShare({ ...base, managerCapital: 1, investorCapital: 1, netProfit: 2, threshold: 10, rateLowBp: 5000, rateHighBp: 5000 }).share).toBe(1)
  })

  it('angka besar tetap persis (tidak kena batas bilangan pecahan)', () => {
    const r = computeShare({ managerCapital: 9_007_199_254, investorCapital: 9_007_199_254, netProfit: 9_007_199_254, threshold: 1, rateLowBp: 3333, rateHighBp: 3333 })
    // porsi tepat 50% dan tingkat 33,33%: 9.007.199.254 x 0,3333 x 0,5 = 1.501.[...]
    expect(r.share).toBe(Math.round(9_007_199_254 * 0.3333 / 2))
  })

  it('persentase pengaturan lain ikut dipakai', () => {
    // 50% dan 60%, modal 1jt dari 8,6jt, profit 1,5jt: (500.000 + 300.000) = 800.000 x 1/8,6
    expect(share(1_000_000, 1_500_000, { rateLowBp: 5000, rateHighBp: 6000 }).share).toBe(93_023)
  })
})

describe('tanggal hitung dan periode', () => {
  it('tanggal 30, dan hari terakhir di bulan yang lebih pendek', () => {
    expect(calcDateFor('2026-12', 30)).toBe('2026-12-30')
    expect(calcDateFor('2027-02', 30)).toBe('2027-02-28')
    expect(calcDateFor('2028-02', 30)).toBe('2028-02-29')
    expect(calcDateFor('2026-11', 31)).toBe('2026-11-30')
  })

  it('periode bulan = sehari setelah tanggal hitung bulan lalu sampai tanggal hitung bulan ini', () => {
    expect(periodFor('2027-01', 30)).toEqual({ from: '2026-12-31', to: '2027-01-30' })
    expect(periodFor('2027-03', 30)).toEqual({ from: '2027-03-01', to: '2027-03-30' })
    expect(periodFor('2027-02', 30)).toEqual({ from: '2027-01-31', to: '2027-02-28' })
  })

  it('periode berurutan tidak tumpang tindih dan tidak berlubang sepanjang tahun', () => {
    let prevTo = periodFor('2026-01', 30).to
    for (let m = 2; m <= 14; m++) {
      const ym = m <= 12 ? `2026-${String(m).padStart(2, '0')}` : `2027-${String(m - 12).padStart(2, '0')}`
      const p = periodFor(ym, 30)
      const next = new Date(prevTo + 'T00:00:00')
      next.setDate(next.getDate() + 1)
      expect(p.from).toBe(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`)
      prevTo = p.to
    }
  })
})

describe('modal investor per bulan', () => {
  const calc = 30
  const ev = (over: Partial<CapitalEvents> = {}): CapitalEvents => ({ deposits: [], withdrawals: [], payouts: [], ...over })

  it('setoran bulan berjalan baru berlaku bulan berikutnya', () => {
    const e = ev({ deposits: [{ date: '2026-12-15', amount: 1_000_000 }] })
    expect(capitalFor('2026-12', calc, e)).toBe(0)
    expect(capitalFor('2027-01', calc, e)).toBe(1_000_000)
  })

  it('setoran sesudah tanggal hitung (tanggal 31) menunggu satu bulan lagi', () => {
    const e = ev({ deposits: [{ date: '2026-12-31', amount: 1_000_000 }] })
    expect(capitalCutoff('2027-01', calc)).toBe('2026-12-30')
    expect(capitalFor('2027-01', calc, e)).toBe(0)
    expect(capitalFor('2027-02', calc, e)).toBe(1_000_000)
    expect(firstComputableMonth(calc, e)).toBe('2027-02')
  })

  it('hanya bagi hasil berstatus ditambahkan yang menambah modal, dan baru bulan berikutnya', () => {
    const e = ev({
      deposits: [{ date: '2026-12-10', amount: 1_000_000 }],
      payouts: [{ month: '2027-01', share: 58_140, status: 'dikirim' }],
    })
    expect(capitalFor('2027-02', calc, e)).toBe(1_000_000)
    e.payouts[0].status = 'ditambahkan'
    expect(capitalFor('2027-01', calc, e)).toBe(1_000_000)
    expect(capitalFor('2027-02', calc, e)).toBe(1_058_140)
  })

  it('penarikan mengurangi modal sejak tanggal efektifnya', () => {
    const e = ev({
      deposits: [{ date: '2026-12-10', amount: 3_000_000 }],
      withdrawals: [{ effectiveDate: '2027-01-20', amount: 1_000_000 }],
    })
    expect(capitalFor('2027-01', calc, e)).toBe(3_000_000)
    expect(capitalFor('2027-02', calc, e)).toBe(2_000_000)
  })

  it('bulan yang modalnya final harus sudah ditambahkan sebelum bulan sesudahnya boleh dihitung', () => {
    const e = ev({ deposits: [{ date: '2026-12-10', amount: 1_000_000 }] })
    expect(pendingBefore('2027-01', calc, e)).toBeNull()
    expect(pendingBefore('2027-02', calc, e)).toBe('2027-01')
    e.payouts.push({ month: '2027-01', share: 58_140, status: 'dikirim' })
    expect(pendingBefore('2027-02', calc, e)).toBe('2027-01')
    e.payouts[0].status = 'ditambahkan'
    expect(pendingBefore('2027-02', calc, e)).toBeNull()
    expect(pendingBefore('2027-04', calc, e)).toBe('2027-02')
  })

  it('belum ada setoran: tidak ada bulan yang bisa dihitung', () => {
    expect(firstComputableMonth(calc, ev())).toBeNull()
    expect(pendingBefore('2027-05', calc, ev())).toBeNull()
  })
})

describe('pengaturan', () => {
  it('nilai bawaan sesuai PRD dan valid', () => {
    expect(DEFAULT_INVESTOR_SETTINGS).toEqual({
      managerCapital: 7_600_000, threshold: 1_000_000, rateLowBp: 3000, rateHighBp: 4000, calcDay: 30, noticeDays: 3, defaultDeposit: 1_000_000,
    })
    expect(validateInvestorSettings(DEFAULT_INVESTOR_SETTINGS)).toBeNull()
  })

  it('menolak angka yang tidak masuk akal', () => {
    const s = DEFAULT_INVESTOR_SETTINGS
    expect(validateInvestorSettings({ ...s, managerCapital: 0 })).toMatch(/Modal pengelola/)
    expect(validateInvestorSettings({ ...s, threshold: -1 })).toMatch(/Batas/)
    expect(validateInvestorSettings({ ...s, rateLowBp: 10_001 })).toMatch(/tingkat 1/)
    expect(validateInvestorSettings({ ...s, rateHighBp: -1 })).toMatch(/tingkat 2/)
    expect(validateInvestorSettings({ ...s, calcDay: 0 })).toMatch(/Tanggal hitung/)
    expect(validateInvestorSettings({ ...s, calcDay: 32 })).toMatch(/Tanggal hitung/)
    expect(validateInvestorSettings({ ...s, noticeDays: 1.5 })).toMatch(/pemberitahuan/)
  })

  it('persen diketik bebas dan ditampilkan rapi', () => {
    expect(parsePercentBp('30')).toBe(3000)
    expect(parsePercentBp('37,5')).toBe(3750)
    expect(parsePercentBp('40%')).toBe(4000)
    expect(parsePercentBp('12.25')).toBe(1225)
    expect(parsePercentBp('101')).toBeNull()
    expect(parsePercentBp('abc')).toBeNull()
    expect(parsePercentBp('1,234')).toBeNull()
    expect(pctLabel(3000)).toBe('30%')
    expect(pctLabel(3750)).toBe('37,5%')
  })

  it('ringkasan kesepakatan memuat angka dari pengaturan, termasuk peringatan bukan nasihat hukum', () => {
    const lines = agreementLines({ ...DEFAULT_INVESTOR_SETTINGS, rateLowBp: 3500 }, 'Temanku').join('\n')
    expect(lines).toContain('Temanku')
    expect(lines).toContain('35%')
    expect(lines).toContain('40%')
    expect(lines).toContain('Rp1.000.000')
    expect(lines).toContain('Rp7.600.000')
    expect(lines).toContain('tanggal 30')
    expect(lines).toContain('Rp0')
  })
})

const report: InvestorReport = {
  version: 1, investorName: 'Temanku', month: '2027-01', periodFrom: '2026-12-31', periodTo: '2027-01-30', createdDate: '2027-01-30',
  managerCapital: 7_600_000, investorCapital: 1_000_000, portionPct: 11.63, grossProfit: 1_650_000, burden: 150_000, netProfit: 1_500_000,
  threshold: 1_000_000, rateLowBp: 3000, rateHighBp: 4000, base: 1_000_000, excess: 500_000, weighted: 500_000, share: 58_140,
  depositsInPeriod: 1_000_000, withdrawalsInPeriod: 0, capitalAfter: 2_058_140, recordedDays: 20, periodDays: 31, history: [],
}

describe('laporan dan CSV', () => {
  it('pesan WhatsApp memuat angka penting dan catatan hari tanpa catatan', () => {
    const t = reportMessage('Lunatopup', report)
    expect(t).toContain('Halo Temanku')
    expect(t).toContain('Januari 2027')
    expect(t).toContain('Profit bersih: Rp1.500.000')
    expect(t).toContain('Bagi hasil: Rp58.140')
    expect(t).toContain('11,63%')
    expect(t).toContain('Modal setelah bagi hasil ditambahkan: Rp2.058.140')
    expect(t).toContain('11 dari 31 hari')
  })

  it('bulan rugi dijelaskan: bagi hasil Rp0 dan modal tidak berkurang', () => {
    const t = reportMessage('Lunatopup', { ...report, netProfit: -200_000, share: 0, grossProfit: -50_000, capitalAfter: 1_000_000, depositsInPeriod: 0, recordedDays: 31 })
    expect(t).toContain('bagi hasil Rp0')
    expect(t).toContain('Modalmu tidak berkurang')
    expect(t).not.toContain('Catatan:')
  })

  it('salinan laporan dibaca balik, dan teks rusak ditolak', () => {
    expect(parseReport(JSON.stringify(report))?.share).toBe(58_140)
    expect(parseReport('bukan json')).toBeNull()
    expect(parseReport(JSON.stringify({ version: 2 }))).toBeNull()
    expect(parseReport(null)).toBeNull()
  })

  it('CSV urut tanggal, saldo berjalan benar, dan teks berawalan = diberi petik', () => {
    const csv = investorCsv([
      { date: '2027-01-30', kind: 'bagi-hasil', label: 'Januari 2027', amount: 58_140, note: '' },
      { date: '2026-12-15', kind: 'setoran', label: 'Setoran', amount: 1_000_000, note: '=HYPERLINK("x")' },
      { date: '2027-02-10', kind: 'penarikan', label: 'Penarikan', amount: -500_000, note: 'a,b' },
    ])
    const rows = csv.replace('﻿', '').split('\n')
    expect(rows[0]).toBe('Tanggal,Jenis,Keterangan,Nominal,Modal investor setelahnya,Catatan')
    expect(rows[1]).toBe(`2026-12-15,Setoran,Setoran,1000000,1000000,"'=HYPERLINK(""x"")"`)
    expect(rows[2]).toBe('2027-01-30,Bagi hasil,Januari 2027,58140,1058140,')
    expect(rows[3]).toBe('2027-02-10,Penarikan,Penarikan,-500000,558140,"a,b"')
  })
})

describe('pengingat', () => {
  const at = (s: string) => new Date(s).getTime()
  const m = (over: object = {}) => ({ month: '2027-01', calcDate: '2027-01-30', investorName: 'Temanku', status: null, ...over }) as never
  const w = (over: object = {}) => ({ id: 'w1', investorName: 'Temanku', effectiveDate: '2027-02-10', amount: 500_000, updatedAt: at('2027-02-01T08:00:00'), ...over }) as never

  it('pengingat hitung muncul di tanggal hitung jam 09.00, tidak sebelumnya', () => {
    expect(dueInvestorReminders([m()], [], at('2027-01-30T08:59:00'), new Set())).toHaveLength(0)
    const r = dueInvestorReminders([m()], [], at('2027-01-30T09:00:00'), new Set())
    expect(r).toHaveLength(1)
    expect(r[0].key).toBe('inv|hitung|2027-01')
    expect(r[0].title).toContain('Januari 2027')
    expect(dueInvestorReminders([m()], [], at('2027-01-29T12:00:00'), new Set())).toHaveLength(0)
  })

  it('tidak diulang bila sudah tercatat, lalu diulang tiap hari sampai 7 hari, lalu berhenti', () => {
    const logged = new Set(['inv|hitung|2027-01'])
    expect(dueInvestorReminders([m()], [], at('2027-01-30T12:00:00'), logged)).toHaveLength(0)
    const next = dueInvestorReminders([m()], [], at('2027-01-31T10:00:00'), logged)
    expect(next).toHaveLength(1)
    expect(next[0].key).toBe('inv|hitung|2027-01|2027-01-31')
    expect(dueInvestorReminders([m()], [], at('2027-02-06T10:00:00'), logged)).toHaveLength(1)
    expect(dueInvestorReminders([m()], [], at('2027-02-07T10:00:00'), logged)).toHaveLength(0)
  })

  it('bulan yang sudah ditambahkan ke modal tidak diingatkan, bulan yang baru dikirim diingatkan konfirmasi', () => {
    expect(dueInvestorReminders([m({ status: 'ditambahkan' })], [], at('2027-01-30T12:00:00'), new Set())).toHaveLength(0)
    const r = dueInvestorReminders([m({ status: 'dikirim' })], [], at('2027-01-30T12:00:00'), new Set())
    expect(r[0].body).toContain('konfirmasi')
  })

  it('penarikan: pengingat di tanggal efektif, lalu tiap hari sampai dibayar', () => {
    expect(dueInvestorReminders([], [w()], at('2027-02-09T12:00:00'), new Set())).toHaveLength(0)
    const h0 = dueInvestorReminders([], [w()], at('2027-02-10T09:30:00'), new Set())
    expect(h0).toHaveLength(1)
    expect(h0[0].kind).toBe('tarik-h0')
    expect(h0[0].body).toContain('Rp500.000')
    const late = dueInvestorReminders([], [w()], at('2027-02-12T09:30:00'), new Set())
    expect(late[0].kind).toBe('tarik-late')
    expect(late[0].body).toContain('2 hari')
    expect(dueInvestorReminders([], [w()], at('2027-02-12T09:30:00'), new Set([late[0].key]))).toHaveLength(0)
  })

  it('penarikan yang dicatat setelah waktu pengingatnya lewat tidak memunculkan pengingat lama', () => {
    expect(dueInvestorReminders([], [w({ updatedAt: at('2027-02-10T15:00:00') })], at('2027-02-10T16:00:00'), new Set())).toHaveLength(0)
  })
})
