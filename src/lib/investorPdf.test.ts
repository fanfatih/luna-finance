import { describe, expect, it } from 'vitest'
import { buildAgreementPdf, buildInvestorReportPdf } from './investorPdf'
import { DEFAULT_INVESTOR_SETTINGS, type InvestorReport } from './investor'
import { DEFAULT_IDENTITY } from './momentum'

const report: InvestorReport = {
  version: 1, investorName: 'Temanku', month: '2027-01', periodFrom: '2026-12-31', periodTo: '2027-01-30', createdDate: '2027-01-30',
  managerCapital: 7_600_000, investorCapital: 1_000_000, portionPct: 11.63, grossProfit: 1_650_000, burden: 150_000, netProfit: 1_500_000,
  threshold: 1_000_000, rateLowBp: 3000, rateHighBp: 4000, base: 1_000_000, excess: 500_000, weighted: 500_000, share: 58_140,
  depositsInPeriod: 1_000_000, withdrawalsInPeriod: 200_000, capitalAfter: 1_858_140, recordedDays: 20, periodDays: 31,
  history: [{ month: '2026-12', capitalStart: 1_000_000, netProfit: 900_000, share: 40_000 }],
}
const identity = { ...DEFAULT_IDENTITY, name: 'Lunatopup', footer: 'Terima kasih sudah mempercayakan dana ke Lunatopup.' }

const header = (b: Uint8Array) => String.fromCharCode(...b.slice(0, 5))
const pageCount = (b: Uint8Array) => (Buffer.from(b).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length

describe('PDF laporan investor', () => {
  it('menghasilkan PDF satu halaman untuk laporan biasa, draf maupun terkirim', async () => {
    for (const status of ['draf', 'dikirim', 'ditambahkan'] as const) {
      const bytes = await buildInvestorReportPdf({ identity, report, status })
      expect(header(bytes)).toBe('%PDF-')
      expect(bytes.length).toBeGreaterThan(1500)
      expect(pageCount(bytes)).toBe(1)
    }
  })

  it('bulan rugi, tanpa setoran/penarikan, dan tanpa riwayat tetap terbentuk', async () => {
    const loss: InvestorReport = { ...report, netProfit: -200_000, grossProfit: -50_000, share: 0, weighted: 0, base: 0, excess: 0, depositsInPeriod: 0, withdrawalsInPeriod: 0, history: [], capitalAfter: 1_000_000 }
    const bytes = await buildInvestorReportPdf({ identity, report: loss, status: 'dikirim' })
    expect(header(bytes)).toBe('%PDF-')
    expect(pageCount(bytes)).toBe(1)
  })

  it('profit tepat di batas (tanpa tingkat 2) dan tingkat dengan desimal tidak merusak PDF', async () => {
    const r: InvestorReport = { ...report, netProfit: 1_000_000, excess: 0, rateLowBp: 3350, weighted: 335_000 }
    expect(header(await buildInvestorReportPdf({ identity, report: r, status: 'dikirim' }))).toBe('%PDF-')
  })

  it('riwayat panjang membuat halaman bertambah dan tidak terpotong', async () => {
    const history = Array.from({ length: 60 }, (_, i) => ({ month: `2022-${String((i % 12) + 1).padStart(2, '0')}`, capitalStart: 1_000_000 + i, netProfit: 500_000, share: 20_000 }))
    const bytes = await buildInvestorReportPdf({ identity, report: { ...report, history }, status: 'dikirim' })
    expect(pageCount(bytes)).toBeGreaterThanOrEqual(2)
  })

  it('nama panjang, emoji, dan aksara lain tidak merusak PDF', async () => {
    const long = 'Nama investor yang sangat panjang sekali '.repeat(6)
    const bytes = await buildInvestorReportPdf({
      identity: { ...identity, name: 'Lunatopup 🚀', footer: long },
      report: { ...report, investorName: `${long} 日本語 🎉` }, status: 'dikirim',
    })
    expect(header(bytes)).toBe('%PDF-')
  })
})

describe('PDF ringkasan kesepakatan', () => {
  it('terbentuk dengan angka dari pengaturan, termasuk nama investor kosong', async () => {
    const a = await buildAgreementPdf(identity, DEFAULT_INVESTOR_SETTINGS, 'Temanku', '2026-12-07')
    expect(header(a)).toBe('%PDF-')
    expect(pageCount(a)).toBe(1)
    const b = await buildAgreementPdf(identity, { ...DEFAULT_INVESTOR_SETTINGS, rateLowBp: 3350 }, '', '2026-12-07')
    expect(header(b)).toBe('%PDF-')
  })
})
