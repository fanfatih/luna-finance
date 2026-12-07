import { formatDate, monthLabel } from './date'
import { fitLogo, pdfSafe } from './invoicePdf'
import {
  AGREEMENT_DISCLAIMER, agreementLines, pctLabel, type InvestorReport, type InvestorSettings, type PayoutStatus,
} from './investor'
import type { InvoiceIdentity } from './momentum'
import { rupiah } from './money'

type Rgb = [number, number, number]
const INK: Rgb = [17, 24, 39]
const GRAY: Rgb = [107, 114, 128]
const LINE: Rgb = [209, 213, 219]
const BAND: Rgb = [243, 244, 246]

const PAGE_H = 297
const LEFT = 18
const RIGHT = 192
const WIDTH = RIGHT - LEFT
const BOTTOM = 270

type Identity = Pick<InvoiceIdentity, 'name' | 'address' | 'contact' | 'logo' | 'logoW' | 'logoH' | 'footer'>

/** Alat gambar bersama: font, garis, teks, dan halaman baru. Dipakai kedua PDF. */
async function startDoc() {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const font = (size: number, bold = false, c: Rgb = INK) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(c[0], c[1], c[2])
  }
  const wrap = (t: string, w: number): string[] => doc.splitTextToSize(pdfSafe(t), w) as string[]
  const text = (t: string, x: number, y: number, align: 'left' | 'right' = 'left') => doc.text(pdfSafe(t), x, y, { align })
  const rule = (y: number, c: Rgb = LINE, w = 0.2) => {
    doc.setDrawColor(c[0], c[1], c[2])
    doc.setLineWidth(w)
    doc.line(LEFT, y, RIGHT, y)
  }
  const pageNumbers = () => {
    const pages = doc.getNumberOfPages()
    if (pages < 2) return
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p)
      font(8, false, GRAY)
      text(`Halaman ${p} dari ${pages}`, 105, PAGE_H - 10)
    }
  }
  return { doc, font, wrap, text, rule, pageNumbers }
}

/** Kepala surat: logo atau nama usaha di kiri, judul di kanan. Mengembalikan posisi y berikutnya. */
function header(
  t: Awaited<ReturnType<typeof startDoc>>, id: Identity, title: string, sub: string, y = 18,
): number {
  const { doc, font, wrap, text, rule } = t
  let leftEnd = y
  if (id.logo) {
    const box = fitLogo(id.logoW, id.logoH, 46, 18)
    try {
      doc.addImage(id.logo, id.logo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', LEFT, y, box.w, box.h)
      leftEnd = y + box.h + 5
    } catch {
      leftEnd = y
    }
  }
  font(id.logo && leftEnd > y ? 10 : 15, true)
  text(id.name, LEFT, leftEnd > y ? leftEnd + 1 : y + 6)
  leftEnd = Math.max(leftEnd, y) + (id.logo && leftEnd > y ? 5 : 11)
  font(9, false, GRAY)
  for (const line of [...wrap(id.address, 78), ...wrap(id.contact, 78)].filter(Boolean)) {
    text(line, LEFT, leftEnd)
    leftEnd += 4.2
  }
  font(17, true)
  text(title, RIGHT, 25, 'right')
  font(10, false, GRAY)
  text(sub, RIGHT, 32, 'right')
  const bottom = Math.max(leftEnd, 40) + 4
  rule(bottom)
  return bottom + 9
}

export interface InvestorPdfInput {
  identity: Identity
  report: InvestorReport
  /** Draf diberi tanda "DRAF" supaya tidak terkirim tanpa sengaja. */
  status: PayoutStatus
}

/** Buat PDF laporan bagi hasil investor A4 sepenuhnya di perangkat ini. */
export async function buildInvestorReportPdf(i: InvestorPdfInput): Promise<Uint8Array> {
  const t = await startDoc()
  const { doc, font, wrap, text, rule, pageNumbers } = t
  const r = i.report
  let y = header(t, i.identity, 'LAPORAN BAGI HASIL', monthLabel(r.month))

  if (i.status === 'draf') {
    font(11, true)
    const w = doc.getTextWidth('DRAF') + 8
    doc.setDrawColor(INK[0], INK[1], INK[2])
    doc.setLineWidth(0.5)
    doc.rect(RIGHT - w, 36, w, 8.5)
    text('DRAF', RIGHT - w / 2, 41.9)
  }

  const ensure = (h: number) => {
    if (y + h > BOTTOM) { doc.addPage(); y = 20 }
  }
  const section = (title: string) => {
    ensure(16)
    doc.setFillColor(BAND[0], BAND[1], BAND[2])
    doc.rect(LEFT, y, WIDTH, 7.5, 'F')
    font(9, true, GRAY)
    text(title.toUpperCase(), LEFT + 3, y + 5.1)
    y += 7.5 + 2
  }
  const row = (k: string, v: string, o: { bold?: boolean; muted?: boolean } = {}) => {
    ensure(7)
    font(10, false, o.muted ? GRAY : INK)
    const lines = wrap(k, 112)
    lines.forEach((l, n) => text(l, LEFT + 3, y + 5 + n * 4.6))
    font(10, !!o.bold)
    text(v, RIGHT - 3, y + 5, 'right')
    y += Math.max(7, lines.length * 4.6 + 2.4)
  }

  font(8.5, false, GRAY)
  text('Untuk', LEFT, y)
  font(13, true)
  text(r.investorName, LEFT, y + 6)
  font(9.5, false, GRAY)
  text(`Periode ${formatDate(r.periodFrom)} sampai ${formatDate(r.periodTo)}`, RIGHT, y + 6, 'right')
  y += 14

  section('Hasil usaha di periode ini')
  row('Profit usaha', rupiah(r.grossProfit))
  row('Biaya operasional', `-${rupiah(r.burden)}`)
  rule(y, LINE)
  row('Profit bersih', rupiah(r.netProfit), { bold: true })
  if (r.periodDays > r.recordedDays) {
    row(`Catatan saldo harian ada di ${r.recordedDays} dari ${r.periodDays} hari. Hari tanpa catatan tidak ikut dihitung.`, '', { muted: true })
  }
  y += 3

  section('Hitungan bagi hasil')
  row('Modal investor di awal bulan', rupiah(r.investorCapital))
  row('Modal pengelola', rupiah(r.managerCapital))
  row('Porsi modal investor', `${r.portionPct.toString().replace('.', ',')}%`)
  if (r.netProfit > 0) {
    row(`Profit bersih sampai ${rupiah(r.threshold)}: ${rupiah(r.base)} x ${pctLabel(r.rateLowBp)}`, rupiah(Math.round((r.base * r.rateLowBp) / 10_000)))
    if (r.excess > 0) row(`Profit di atas ${rupiah(r.threshold)}: ${rupiah(r.excess)} x ${pctLabel(r.rateHighBp)}`, rupiah(Math.round((r.excess * r.rateHighBp) / 10_000)))
    row('Profit tertimbang', rupiah(r.weighted))
  } else {
    row('Bulan ini usaha tidak untung, jadi tidak ada bagi hasil. Modal investor tidak dikurangi.', '', { muted: true })
  }
  y += 2
  ensure(18)
  doc.setFillColor(INK[0], INK[1], INK[2])
  doc.rect(LEFT, y, WIDTH, 14, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  text('Bagi hasil bulan ini', LEFT + 4, y + 8.8)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  text(rupiah(r.share), RIGHT - 4, y + 9.2, 'right')
  y += 14 + 6

  section('Modal investor')
  row('Modal di awal bulan', rupiah(r.investorCapital))
  row('Bagi hasil ditambahkan ke modal', `+${rupiah(r.share)}`)
  if (r.depositsInPeriod > 0) row('Setoran di periode ini', `+${rupiah(r.depositsInPeriod)}`)
  if (r.withdrawalsInPeriod > 0) row('Penarikan di periode ini', `-${rupiah(r.withdrawalsInPeriod)}`)
  rule(y, LINE)
  row('Modal setelah bagi hasil ditambahkan', rupiah(r.capitalAfter), { bold: true })
  y += 3

  if (r.history.length) {
    section('Riwayat bulan sebelumnya')
    font(8.5, true, GRAY)
    text('Bulan', LEFT + 3, y + 4)
    text('Modal awal', 98, y + 4, 'right')
    text('Profit bersih', 140, y + 4, 'right')
    text('Bagi hasil', RIGHT - 3, y + 4, 'right')
    y += 6.5
    for (const h of r.history) {
      ensure(7)
      font(9.5)
      text(monthLabel(h.month), LEFT + 3, y + 4.6)
      text(rupiah(h.capitalStart), 98, y + 4.6, 'right')
      text(rupiah(h.netProfit), 140, y + 4.6, 'right')
      text(rupiah(h.share), RIGHT - 3, y + 4.6, 'right')
      y += 7
      rule(y)
    }
    y += 4
  }

  const footer = i.identity.footer.trim()
  if (footer) {
    const lines = wrap(footer, WIDTH)
    ensure(lines.length * 4.4 + 2)
    font(9, false, GRAY)
    for (const l of lines) { text(l, LEFT, y); y += 4.4 }
  }
  pageNumbers()
  return new Uint8Array(doc.output('arraybuffer'))
}

/** PDF ringkasan kesepakatan (F1) dari angka di Pengaturan Investor. Bukan perjanjian resmi. */
export async function buildAgreementPdf(identity: Identity, settings: InvestorSettings, investorName: string, today: string): Promise<Uint8Array> {
  const t = await startDoc()
  const { doc, font, wrap, text, pageNumbers } = t
  let y = header(t, identity, 'RINGKASAN KESEPAKATAN', `Bagi hasil investor. Dibuat ${formatDate(today)}`)
  const lines = agreementLines(settings, investorName)
  lines.forEach((l, n) => {
    const w = wrap(l, WIDTH - 9)
    if (y + w.length * 4.9 + 3 > BOTTOM) { doc.addPage(); y = 20 }
    font(10, true)
    text(`${n + 1}.`, LEFT, y + 4.6)
    font(10)
    w.forEach((x, k) => text(x, LEFT + 8, y + 4.6 + k * 4.9))
    y += w.length * 4.9 + 3.4
  })
  y += 4
  const warn = wrap(AGREEMENT_DISCLAIMER, WIDTH - 8)
  if (y + warn.length * 4.4 + 8 > BOTTOM) { doc.addPage(); y = 20 }
  doc.setFillColor(BAND[0], BAND[1], BAND[2])
  doc.rect(LEFT, y, WIDTH, warn.length * 4.4 + 7, 'F')
  font(9, true)
  text('Penting', LEFT + 4, y + 5.2)
  font(9, false, GRAY)
  warn.forEach((l, k) => text(l, LEFT + 4, y + 10 + k * 4.4))
  y += warn.length * 4.4 + 7 + 14
  if (y + 24 > BOTTOM) { doc.addPage(); y = 20 }
  font(9.5)
  text('Pengelola', LEFT + 12, y)
  text('Investor', RIGHT - 12, y, 'right')
  doc.setDrawColor(INK[0], INK[1], INK[2])
  doc.setLineWidth(0.2)
  doc.line(LEFT, y + 20, LEFT + 60, y + 20)
  doc.line(RIGHT - 60, y + 20, RIGHT, y + 20)
  pageNumbers()
  return new Uint8Array(doc.output('arraybuffer'))
}
