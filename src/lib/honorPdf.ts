import { formatDate } from './date'
import { fitLogo, pdfSafe } from './invoicePdf'
import type { InvoiceIdentity } from './momentum'
import { rupiah } from './money'
import { honorLineStatus, honorTotals, workerPayLines, type HonorSlip } from './worker'

export interface HonorPdfInput {
  identity: InvoiceIdentity
  slip: HonorSlip
}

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

/** Slip honor A4 untuk satu worker dan satu periode. Dibuat di perangkat ini, gayanya sama dengan invoice klien. */
export async function buildHonorPdf(input: HonorPdfInput): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const { identity: id, slip } = input
  const w = slip.worker
  const totals = honorTotals(slip.lines)
  const allPaid = slip.lines.length > 0 && totals.unpaid === 0

  const color = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2])
  const font = (size: number, bold = false, c: Rgb = INK) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    color(c)
  }
  const wrap = (t: string, width: number): string[] => doc.splitTextToSize(pdfSafe(t), width) as string[]
  const text = (t: string, x: number, y: number, align: 'left' | 'right' | 'center' = 'left') => doc.text(pdfSafe(t), x, y, { align })
  const rule = (y: number) => {
    doc.setDrawColor(LINE[0], LINE[1], LINE[2])
    doc.setLineWidth(0.2)
    doc.line(LEFT, y, RIGHT, y)
  }

  /* ----- Kepala ----- */
  let y = 18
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

  font(24, true)
  text('SLIP HONOR', RIGHT, 25, 'right')
  font(10, false, GRAY)
  text(slip.periodLabel, RIGHT, 32, 'right')
  if (allPaid) {
    font(11, true)
    const label = 'LUNAS'
    const bw = doc.getTextWidth(label) + 8
    doc.setDrawColor(INK[0], INK[1], INK[2])
    doc.setLineWidth(0.5)
    doc.rect(RIGHT - bw, 36, bw, 8.5)
    text(label, RIGHT - bw / 2, 41.9, 'center')
  }

  y = Math.max(leftEnd, 48) + 4
  rule(y)
  y += 9

  /* ----- Penerima dan keterangan ----- */
  const top = y
  font(8.5, false, GRAY)
  text('Dibayarkan kepada', LEFT, y)
  font(12, true)
  let ly = y + 6
  for (const l of wrap(w.name, 86)) { text(l, LEFT, ly); ly += 5.4 }
  font(9.5, false, INK)
  for (const l of [w.role, w.phone ?? ''].filter(Boolean)) { text(l, LEFT, ly); ly += 4.6 }

  const meta: [string, string][] = [
    ['Periode', slip.periodLabel],
    ['Tanggal dibuat', formatDate(slip.issueDate)],
    ['Jumlah pekerjaan', String(slip.lines.length)],
  ]
  let ry = top
  for (const [k, v] of meta) {
    font(9.5, false, GRAY)
    text(k, 122, ry)
    font(9.5, true)
    text(v, RIGHT, ry, 'right')
    ry += 5.6
  }
  y = Math.max(ly, ry) + 8

  /* ----- Tabel pekerjaan ----- */
  const header = () => {
    doc.setFillColor(BAND[0], BAND[1], BAND[2])
    doc.rect(LEFT, y, WIDTH, 8, 'F')
    font(9, true, GRAY)
    text('Tanggal', LEFT + 3, y + 5.4)
    text('Project dan peran', LEFT + 30, y + 5.4)
    text('Honor', 146, y + 5.4, 'right')
    text('Status', RIGHT - 3, y + 5.4, 'right')
    y += 8
  }
  header()
  for (const l of slip.lines) {
    const desc = wrap(l.project, 72)
    const h = (desc.length + 1) * 4.7 + 3.6
    if (y + h > BOTTOM) {
      doc.addPage()
      y = 20
      header()
    }
    font(9.5)
    text(l.date ? formatDate(l.date) : '-', LEFT + 3, y + 5.2)
    font(10, true)
    desc.forEach((d, n) => text(d, LEFT + 30, y + 5.2 + n * 4.7))
    font(9, false, GRAY)
    text(l.role, LEFT + 30, y + 5.2 + desc.length * 4.7)
    font(10)
    text(rupiah(l.fee), 146, y + 5.2, 'right')
    font(9, false, l.paidDate ? INK : GRAY)
    text(honorLineStatus(l), RIGHT - 3, y + 5.2, 'right')
    y += h
    rule(y)
  }
  if (!slip.lines.length) {
    font(10, false, GRAY)
    text('Tidak ada pekerjaan di periode ini.', LEFT + 3, y + 5.2)
    y += 9
    rule(y)
  }
  y += 7

  /* ----- Ringkasan ----- */
  const sums: [string, string, boolean][] = [['Total honor', rupiah(totals.total), true]]
  if (totals.paid > 0) sums.push(['Sudah dibayar', rupiah(totals.paid), false])
  const blockH = sums.length * 6 + 3 + 17 + 8
  if (y + blockH > BOTTOM) {
    doc.addPage()
    y = 20
  }
  const sTop = y

  let py = sTop
  const pay = workerPayLines(w)
  if (pay.length && totals.unpaid > 0) {
    font(8.5, false, GRAY)
    text('Ditransfer ke', LEFT, py)
    py += 6
    font(11, true)
    text(pay[0], LEFT, py)
    py += 5.4
    if (pay[1]) {
      font(10, false)
      text(pay[1], LEFT, py)
      py += 5
    }
  }

  let sy = sTop
  for (const [k, v, bold] of sums) {
    font(10, bold, bold ? INK : GRAY)
    text(k, 124, sy)
    font(10, bold)
    text(v, RIGHT, sy, 'right')
    sy += 6
  }
  sy += 1
  doc.setFillColor(INK[0], INK[1], INK[2])
  doc.rect(112, sy, RIGHT - 112, 20, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  text(allPaid ? 'Seluruhnya sudah dibayar' : 'Belum dibayar', 116, sy + 6.4)
  doc.setFontSize(8.5)
  text(slip.periodLabel, 116, sy + 15.2)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  text(rupiah(allPaid ? totals.total : totals.unpaid), RIGHT - 4, sy + 15.6, 'right')
  sy += 20

  y = Math.max(py, sy) + 10

  const footer = id.footer.trim()
  if (footer) {
    const lines = wrap(footer, WIDTH)
    if (y + lines.length * 4.4 > BOTTOM) { doc.addPage(); y = 20 }
    font(9, false, GRAY)
    for (const l of lines) { text(l, LEFT, y); y += 4.4 }
  }

  const pages = doc.getNumberOfPages()
  if (pages > 1) {
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p)
      font(8, false, GRAY)
      text(`Halaman ${p} dari ${pages}`, 105, PAGE_H - 10, 'center')
    }
  }
  return new Uint8Array(doc.output('arraybuffer'))
}
