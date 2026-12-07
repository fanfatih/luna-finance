import { useMemo, useState } from 'react'
import { Download, FileSpreadsheet, MessageCircle } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, EmptyState, ErrorState, Loading, PageHeader, Table, TD, TH, useToast } from '@/components/ui'
import { historyEvents, listReports, type Investor } from '@/db/investor'
import { loadIdentity } from '@/db/momentum'
import { formatDate, monthLabel, todayStr } from '@/lib/date'
import { investorCsv, parseReport, type InvestorReport } from '@/lib/investor'
import { rupiah } from '@/lib/money'
import { saveTextFile } from '@/lib/platform'
import { errText } from '@/lib/reminders'
import { downloadReportPdf, ReportWaDialog } from './report-parts'

export function Laporan({ investor }: { investor: Investor }) {
  const { db } = useApp()
  const toast = useToast()
  const [wa, setWa] = useState<InvestorReport | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const data = useAsync(async () => ({ copies: await listReports(db, investor.id), identity: await loadIdentity(db) }), [investor.id])

  const rows = useMemo(
    () => (data.data?.copies ?? []).flatMap((c) => { const r = parseReport(c.snapshot); return r ? [{ id: c.id, created: c.created_date, r }] : [] }),
    [data.data],
  )

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const identity = data.data!.identity

  const exportCsv = async () => {
    setBusy('csv')
    try {
      const csv = investorCsv(await historyEvents(db, investor.id))
      const name = investor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'investor'
      if (await saveTextFile(`riwayat-investor-${name}-${todayStr()}.csv`, csv, 'text/csv')) toast('Riwayat dana disimpan sebagai CSV.')
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  const pdf = async (id: string, r: InvestorReport) => {
    setBusy(id)
    try {
      if (await downloadReportPdf(identity, r, 'dikirim')) toast('PDF laporan disimpan.')
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Laporan"
        subtitle="Salinan laporan yang sudah ditandai terkirim. Angkanya tetap seperti saat dikirim."
        actions={<Button loading={busy === 'csv'} onClick={exportCsv}><FileSpreadsheet className="size-4" aria-hidden="true" /> Ekspor riwayat dana (CSV)</Button>}
      />
      {rows.length === 0 ? (
        <EmptyState title="Belum ada laporan terkirim" body="Laporan muncul di sini setelah kamu menandai hitungan bagi hasil sebagai terkirim di tab Bagi hasil." />
      ) : (
        <Table label="Laporan yang sudah dikirim">
          <thead>
            <tr><TH>Bulan</TH><TH>Dikirim</TH><TH right>Profit bersih</TH><TH right>Bagi hasil</TH><TH right><span className="sr-only">Aksi</span></TH></tr>
          </thead>
          <tbody>
            {rows.map(({ id, created, r }) => (
              <tr key={id}>
                <TD className="font-medium">{monthLabel(r.month)}</TD>
                <TD>{formatDate(created)}</TD>
                <TD right className="num">{rupiah(r.netProfit)}</TD>
                <TD right className="num font-medium">{rupiah(r.share)}</TD>
                <TD right>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" loading={busy === id} onClick={() => pdf(id, r)}><Download className="size-4" aria-hidden="true" /> PDF</Button>
                    <Button size="sm" onClick={() => setWa(r)}><MessageCircle className="size-4" aria-hidden="true" /> Pesan</Button>
                  </div>
                </TD>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {wa && <ReportWaDialog investor={investor} report={wa} identity={identity} onClose={() => setWa(null)} />}
    </div>
  )
}
