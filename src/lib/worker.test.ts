import { describe, expect, it } from 'vitest'
import { buildHonorPdf } from './honorPdf'
import { DEFAULT_IDENTITY } from './momentum'
import {
  honorLineStatus, honorMessage, honorTotals, isWorkerRole, slipFileName, workerPayLines, workerRoleLabel, type HonorSlip,
} from './worker'

const slip: HonorSlip = {
  worker: { name: 'Budi Santoso', role: 'Videografer', phone: '0812', bank: 'BCA', accountNo: '1234567890', accountName: 'Budi S' },
  periodLabel: 'Desember 2026',
  issueDate: '2026-12-24',
  lines: [
    { project: 'Pernikahan Andi dan Sari', date: '2026-12-20', role: 'Videografer', fee: 750_000, paidDate: '2026-12-23' },
    { project: 'Prewed Dina', date: '2026-12-05', role: 'Drone', fee: 250_000, paidDate: null },
  ],
}

describe('peran dan total honor', () => {
  it('mengenali peran dan memberi label cadangan', () => {
    expect(isWorkerRole('editor')).toBe(true)
    expect(isWorkerRole('dukun')).toBe(false)
    expect(workerRoleLabel('drone')).toBe('Operator drone')
    expect(workerRoleLabel('apa-saja')).toBe('Lainnya')
  })

  it('menjumlah total, sudah dibayar, dan belum dibayar', () => {
    expect(honorTotals(slip.lines)).toEqual({ total: 1_000_000, paid: 750_000, unpaid: 250_000 })
    expect(honorTotals([])).toEqual({ total: 0, paid: 0, unpaid: 0 })
  })

  it('status baris dan baris rekening', () => {
    expect(honorLineStatus(slip.lines[0])).toBe('Dibayar 23 Des 2026')
    expect(honorLineStatus(slip.lines[1])).toBe('Belum dibayar')
    expect(workerPayLines(slip.worker)).toEqual(['BCA 1234567890', 'a.n. Budi S'])
    expect(workerPayLines({ bank: null, accountNo: '99', accountName: null })).toEqual(['99'])
    expect(workerPayLines({ bank: 'BCA', accountNo: null, accountName: null })).toEqual([])
  })
})

describe('teks WhatsApp rekap honor', () => {
  it('memuat rincian, total, dan rekening bila masih ada yang belum dibayar', () => {
    const t = honorMessage({ name: 'Momentum by Luna' }, slip)
    expect(t).toContain('Halo Budi Santoso, berikut rekap honor Desember 2026 dari Momentum by Luna.')
    expect(t).toContain('- 20 Des 2026, Pernikahan Andi dan Sari (Videografer): Rp750.000, sudah dibayar 23 Des 2026')
    expect(t).toContain('- 5 Des 2026, Prewed Dina (Drone): Rp250.000, belum dibayar')
    expect(t).toContain('Total honor: Rp1.000.000')
    expect(t).toContain('Sudah dibayar: Rp750.000')
    expect(t).toContain('Belum dibayar: Rp250.000')
    expect(t).toContain('Akan ditransfer ke:\nBCA 1234567890\na.n. Budi S')
    expect(t).not.toContain('—')
  })

  it('tanpa bagian rekening dan belum dibayar bila semuanya lunas', () => {
    const t = honorMessage({ name: 'Momentum' }, { ...slip, lines: [slip.lines[0]] })
    expect(t).not.toContain('Belum dibayar:')
    expect(t).not.toContain('Akan ditransfer')
    expect(t).toContain('Total honor: Rp750.000')
  })
})

describe('nama berkas', () => {
  it('membuang karakter yang dilarang', () => {
    expect(slipFileName('Budi/Santoso: "Cam"', '2026-12')).toBe('Slip honor Budi-Santoso- -Cam- 2026-12.pdf')
  })
})

const header = (b: Uint8Array) => String.fromCharCode(...b.slice(0, 5))
const pageCount = (b: Uint8Array) => (Buffer.from(b).toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length

describe('PDF slip honor', () => {
  const identity = { ...DEFAULT_IDENTITY, footer: 'Terima kasih sudah bekerja sama.' }

  it('menghasilkan satu halaman PDF', async () => {
    const bytes = await buildHonorPdf({ identity, slip })
    expect(header(bytes)).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1500)
    expect(pageCount(bytes)).toBe(1)
  })

  it('slip kosong, lunas semua, dan tanpa rekening tetap terbentuk', async () => {
    expect(header(await buildHonorPdf({ identity, slip: { ...slip, lines: [] } }))).toBe('%PDF-')
    expect(header(await buildHonorPdf({ identity, slip: { ...slip, lines: [slip.lines[0]] } }))).toBe('%PDF-')
    expect(header(await buildHonorPdf({ identity, slip: { ...slip, worker: { ...slip.worker, bank: null, accountNo: null, accountName: null, phone: null } } }))).toBe('%PDF-')
  })

  it('pekerjaan yang banyak membuat halaman bertambah', async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({ project: `Project nomor ${i + 1} dengan nama panjang`, date: '2026-12-10', role: 'Asisten', fee: 100_000, paidDate: null }))
    expect(pageCount(await buildHonorPdf({ identity, slip: { ...slip, lines } }))).toBeGreaterThanOrEqual(2)
  })

  it('emoji dan teks sangat panjang tidak merusak PDF', async () => {
    const long = 'Nama yang sangat panjang sekali '.repeat(8)
    const bytes = await buildHonorPdf({
      identity: { ...identity, name: 'Momentum 🎬', footer: long },
      slip: { ...slip, worker: { ...slip.worker, name: long }, lines: [{ ...slip.lines[1], project: `${long} 🎉` }] },
    })
    expect(header(bytes)).toBe('%PDF-')
  })
})
