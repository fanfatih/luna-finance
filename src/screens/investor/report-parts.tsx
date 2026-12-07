import { useMemo, useState } from 'react'
import { Copy, MessageCircle } from 'lucide-react'
import { Button, Dialog, Textarea, useToast } from '@/components/ui'
import type { Investor } from '@/db/investor'
import { copyText } from '@/lib/clipboard'
import { formatDate, monthLabel } from '@/lib/date'
import { pctLabel, reportMessage, type InvestorReport, type PayoutStatus } from '@/lib/investor'
import { buildInvestorReportPdf } from '@/lib/investorPdf'
import type { InvoiceIdentity } from '@/lib/momentum'
import { rupiah } from '@/lib/money'
import { saveBinaryFile } from '@/lib/platform'
import { errText } from '@/lib/reminders'
import { openWhatsApp, waNumber } from '@/lib/whatsapp'

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'investor'

/** Buat PDF laporan dan simpan lewat dialog simpan. Mengembalikan true bila file tersimpan. */
export async function downloadReportPdf(identity: InvoiceIdentity, report: InvestorReport, status: PayoutStatus): Promise<boolean> {
  const bytes = await buildInvestorReportPdf({ identity, report, status })
  const suffix = status === 'draf' ? '-draf' : ''
  return saveBinaryFile(`laporan-bagi-hasil-${report.month}-${slug(report.investorName)}${suffix}.pdf`, bytes, 'application/pdf')
}

export function ReportWaDialog({
  investor, report, identity, onClose,
}: { investor: Investor | null; report: InvestorReport; identity: InvoiceIdentity; onClose: () => void }) {
  const toast = useToast()
  const number = waNumber(investor?.phone)
  const base = useMemo(() => reportMessage(identity.name || 'Lunatopup', report), [identity.name, report])
  const [override, setOverride] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const text = override ?? base

  const copy = async () => {
    toast((await copyText(text)) ? 'Pesan disalin. Tinggal tempel di WhatsApp.' : 'Gagal menyalin. Blok teksnya lalu salin manual.')
  }
  const send = async () => {
    if (!number) return
    setBusy(true)
    setError(null)
    try {
      await copyText(text)
      const { withText } = await openWhatsApp(number, text)
      toast(withText ? 'WhatsApp dibuka dengan pesan terisi. Lampirkan PDF-nya sebelum kirim.' : 'Pesan terlalu panjang untuk dibawa lewat link. Chat dibuka, pesan sudah disalin, tinggal tempel.')
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open onClose={onClose} title={`Pesan untuk ${report.investorName}`} width="max-w-xl"
      footer={
        <>
          <Button onClick={onClose}>Tutup</Button>
          <Button onClick={send} loading={busy} disabled={!number} title={number ? undefined : 'Nomor WhatsApp investor belum diisi'}>
            <MessageCircle className="size-4" aria-hidden="true" /> Buka WhatsApp
          </Button>
          <Button variant="primary" onClick={copy}><Copy className="size-4" aria-hidden="true" /> Salin pesan</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <label htmlFor="rw-text" className="mb-1.5 block text-[13px] font-medium">Pesan</label>
          <Textarea id="rw-text" rows={14} className="font-sans text-[14px] leading-relaxed" value={text} onChange={(e) => setOverride(e.target.value)} />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
            {override !== null && <button type="button" onClick={() => setOverride(null)} className="underline underline-offset-2 hover:text-fg">Susun ulang dari data</button>}
            {!number && <span>Tombol WhatsApp aktif kalau nomor WhatsApp investor sudah diisi.</span>}
            <span>Unduh PDF-nya dulu, lalu lampirkan di chat. Kamu yang mengirim sendiri, aplikasi tidak mengirim apa pun.</span>
          </div>
        </div>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

function Row({ k, v, strong, muted }: { k: string; v: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className={muted ? 'text-muted' : undefined}>{k}</dt>
      <dd className={`num text-right ${strong ? 'font-semibold' : ''}`}>{v}</dd>
    </div>
  )
}

/** Isi laporan di layar, urutannya sama dengan PDF. */
export function ReportView({ r }: { r: InvestorReport }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-[13px] text-muted">Untuk</p>
          <p className="text-lg font-semibold">{r.investorName}</p>
        </div>
        <p className="text-[13px] text-muted">Periode {formatDate(r.periodFrom)} sampai {formatDate(r.periodTo)}</p>
      </div>

      <section aria-label="Hasil usaha" className="rounded-lg border border-line px-4 py-2">
        <h3 className="py-1 text-[13px] font-medium text-muted">Hasil usaha di periode ini</h3>
        <dl className="divide-y divide-line">
          <Row k="Profit usaha" v={rupiah(r.grossProfit)} />
          <Row k="Biaya operasional" v={`-${rupiah(r.burden)}`} />
          <Row k="Profit bersih" v={rupiah(r.netProfit)} strong />
        </dl>
        {r.periodDays > r.recordedDays && (
          <p className="py-2 text-[13px] text-warn-text">Catatan saldo harian baru ada di {r.recordedDays} dari {r.periodDays} hari. Hari tanpa catatan tidak ikut dihitung.</p>
        )}
      </section>

      <section aria-label="Hitungan bagi hasil" className="rounded-lg border border-line px-4 py-2">
        <h3 className="py-1 text-[13px] font-medium text-muted">Hitungan bagi hasil</h3>
        <dl className="divide-y divide-line">
          <Row k="Modal investor di awal bulan" v={rupiah(r.investorCapital)} />
          <Row k="Modal pengelola" v={rupiah(r.managerCapital)} />
          <Row k="Porsi modal investor" v={`${r.portionPct.toString().replace('.', ',')}%`} />
          {r.netProfit > 0 ? (
            <>
              <Row k={`Sampai ${rupiah(r.threshold)}: ${rupiah(r.base)} x ${pctLabel(r.rateLowBp)}`} v={rupiah(Math.round((r.base * r.rateLowBp) / 10_000))} muted />
              {r.excess > 0 && <Row k={`Di atas ${rupiah(r.threshold)}: ${rupiah(r.excess)} x ${pctLabel(r.rateHighBp)}`} v={rupiah(Math.round((r.excess * r.rateHighBp) / 10_000))} muted />}
              <Row k="Profit tertimbang" v={rupiah(r.weighted)} />
            </>
          ) : (
            <p className="py-2 text-muted">Bulan ini usaha tidak untung, jadi tidak ada bagi hasil. Modal investor tidak dikurangi.</p>
          )}
        </dl>
        <div className="mt-2 mb-1 flex items-center justify-between rounded-md bg-fg px-3 py-2.5 text-bg">
          <span>Bagi hasil {monthLabel(r.month)}</span>
          <span className="num text-lg font-semibold">{rupiah(r.share)}</span>
        </div>
      </section>

      <section aria-label="Modal investor" className="rounded-lg border border-line px-4 py-2">
        <h3 className="py-1 text-[13px] font-medium text-muted">Modal investor</h3>
        <dl className="divide-y divide-line">
          <Row k="Modal di awal bulan" v={rupiah(r.investorCapital)} />
          <Row k="Bagi hasil ditambahkan ke modal" v={`+${rupiah(r.share)}`} />
          {r.depositsInPeriod > 0 && <Row k="Setoran di periode ini" v={`+${rupiah(r.depositsInPeriod)}`} />}
          {r.withdrawalsInPeriod > 0 && <Row k="Penarikan di periode ini" v={`-${rupiah(r.withdrawalsInPeriod)}`} />}
          <Row k="Modal setelah bagi hasil ditambahkan" v={rupiah(r.capitalAfter)} strong />
        </dl>
      </section>
    </div>
  )
}
