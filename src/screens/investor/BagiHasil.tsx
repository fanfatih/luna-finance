import { useEffect, useState } from 'react'
import { Calculator, Download, MessageCircle, RefreshCw, Trash2, Undo2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Loading, PageHeader, Select, Table, TD, TH, useToast } from '@/components/ui'
import {
  buildReport, computePayout, deletePayout, getPayout, investorSummary, latestReportCopy, listPayouts, setPayoutStatus,
  type Investor, type Payout,
} from '@/db/investor'
import { loadIdentity } from '@/db/momentum'
import { formatDate, monthLabel, todayStr } from '@/lib/date'
import { shiftYm } from '@/lib/expense'
import type { InvestorReport } from '@/lib/investor'
import { rupiah } from '@/lib/money'
import { errText } from '@/lib/reminders'
import { StatusBadge } from './parts'
import { downloadReportPdf, ReportView, ReportWaDialog } from './report-parts'

export function BagiHasil({ investor }: { investor: Investor }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const today = todayStr()
  const [open, setOpen] = useState<string | null>(null)
  const [month, setMonth] = useState('')
  const [busy, setBusy] = useState(false)
  const data = useAsync(async () => ({ list: await listPayouts(db, investor.id), sum: await investorSummary(db, investor.id, today) }), [investor.id])

  const next = data.data?.sum.nextMonth ?? null
  useEffect(() => { if (next && !month) setMonth(next) }, [next, month])

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const { list } = data.data!
  const thisMonth = today.slice(0, 7)
  const months: string[] = []
  for (let m = shiftYm(thisMonth, -12); m <= shiftYm(thisMonth, 1); m = shiftYm(m, 1)) months.push(m)
  const pick = month || next || thisMonth

  const hitung = async () => {
    setBusy(true)
    try {
      const id = await computePayout(db, investor.id, pick)
      bump()
      setOpen(id)
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader title="Bagi hasil" subtitle="Hitungan bulanan dari profit bersih. Hasilnya berupa draf dulu, kamu cek, lalu kirim ke investor." />

      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="bh-month" className="text-[13px] font-medium">Bulan yang dihitung</label>
            <Select id="bh-month" className="w-56" value={pick} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </Select>
          </div>
          <Button variant="primary" loading={busy} onClick={hitung}><Calculator className="size-4" aria-hidden="true" /> Hitung bagi hasil</Button>
        </div>
        <p className="mt-3 text-[13px] text-muted">Profit diambil dari catatan saldo harian, dikurangi biaya operasional bulan itu. Bulan harus dihitung berurutan: bulan sebelumnya harus sudah ditambahkan ke modal.</p>
      </Card>

      {list.length === 0 ? (
        <EmptyState title="Belum ada hitungan" body="Pilih bulan di atas lalu tekan Hitung bagi hasil. Hasilnya tersimpan sebagai draf." />
      ) : (
        <Table label="Daftar hitungan bagi hasil">
          <thead>
            <tr><TH>Bulan</TH><TH right>Modal awal</TH><TH right>Profit bersih</TH><TH right>Bagi hasil</TH><TH>Status</TH><TH right><span className="sr-only">Aksi</span></TH></tr>
          </thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <TD className="font-medium">{monthLabel(p.month)}</TD>
                <TD right className="num">{rupiah(p.investor_capital)}</TD>
                <TD right className="num">{rupiah(p.net_profit)}</TD>
                <TD right className="num font-medium">{rupiah(p.share)}</TD>
                <TD><StatusBadge status={p.status} /></TD>
                <TD right><Button size="sm" onClick={() => setOpen(p.id)}>Buka</Button></TD>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {open && <PayoutDialog id={open} investor={investor} onClose={() => setOpen(null)} />}
    </div>
  )
}

type Confirm = 'kirim' | 'tambah' | 'draf' | 'dikirim' | 'hapus' | null

function PayoutDialog({ id, investor, onClose }: { id: string; investor: Investor; onClose: () => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const today = todayStr()
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [wa, setWa] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const data = useAsync(async () => {
    const p = await getPayout(db, id)
    // Draf dihitung dari data sekarang. Yang sudah dikirim memakai salinan saat dikirim, supaya tidak berubah diam-diam.
    const copy: InvestorReport | null = p.status === 'draf' ? null : await latestReportCopy(db, id)
    const report = copy ?? (await buildReport(db, id))
    return { p, report, fromCopy: copy !== null, identity: await loadIdentity(db) }
  }, [id])

  if (data.error) return <Dialog open onClose={onClose} title="Hitungan bagi hasil"><ErrorState message={data.error} onRetry={data.reload} /></Dialog>
  if (!data.data) return <Dialog open onClose={onClose} title="Hitungan bagi hasil"><Loading /></Dialog>
  const { p, report, fromCopy, identity } = data.data
  const beforeCalc = today < p.period_to

  const act = async (label: string, fn: () => Promise<void>, ok: string, close = false) => {
    setBusy(label)
    try {
      await fn()
      bump()
      data.reload()
      toast(ok)
      if (close) onClose()
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusy(null)
    }
  }
  const pdf = () => act('pdf', async () => { await downloadReportPdf(identity, report, p.status) }, p.status === 'draf' ? 'PDF draf disimpan.' : 'PDF laporan disimpan.')

  return (
    <>
      <Dialog
        open onClose={onClose} title={`Bagi hasil ${monthLabel(p.month)}`} width="max-w-2xl"
        footer={<Footer p={p} busy={busy} beforeCalc={beforeCalc} onConfirm={setConfirm} onPdf={pdf} onWa={() => setWa(true)} onRecalc={() => act('hitung', async () => { await computePayout(db, p.investor_id, p.month) }, 'Dihitung ulang dari data terbaru.')} />}
      >
        <div className="mb-4 flex flex-wrap items-center gap-2"><StatusBadge status={p.status} />
          {p.sent_date && <span className="text-[13px] text-muted">Dikirim {formatDate(p.sent_date)}</span>}
          {p.added_date && <span className="text-[13px] text-muted">Ditambahkan ke modal {formatDate(p.added_date)}</span>}
        </div>
        {p.status === 'draf' && beforeCalc && (
          <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-text">Belum tanggal hitung ({formatDate(p.period_to)}). Angka masih berubah sampai catatan harian lengkap. Laporan baru bisa ditandai terkirim setelah tanggal itu.</p>
        )}
        {fromCopy && <p className="mb-4 text-[13px] text-muted">Ini salinan laporan saat dikirim. Angkanya tidak ikut berubah kalau data berubah.</p>}
        <ReportView r={report} />
        <p className="mt-4 text-[13px] text-muted">Investor: {investor.name}. Aplikasi tidak mengirim apa pun. Kamu mengirim PDF dan pesannya sendiri lewat WhatsApp.</p>
      </Dialog>

      {wa && <ReportWaDialog investor={investor} report={report} identity={identity} onClose={() => setWa(false)} />}

      <ConfirmDialog
        open={confirm === 'kirim'} onClose={() => setConfirm(null)} confirmLabel="Tandai terkirim"
        title="Tandai laporan terkirim?"
        body={`Angka dicek ulang dan disimpan sebagai salinan laporan. Setoran, penarikan, dan transaksi yang masuk ke periode ini tidak bisa diubah lagi sampai hitungan dikembalikan ke draf. Pastikan PDF-nya sudah kamu kirim ke ${investor.name}.`}
        onConfirm={async () => { setConfirm(null); await act('kirim', () => setPayoutStatus(db, id, 'dikirim'), 'Laporan ditandai terkirim.') }}
      />
      <ConfirmDialog
        open={confirm === 'tambah'} onClose={() => setConfirm(null)} confirmLabel="Tambahkan ke modal"
        title="Tambahkan bagi hasil ke modal?"
        body={`${rupiah(p.share)} ditambahkan ke modal ${investor.name} dan ikut dihitung di bulan berikutnya. Ini hanya catatan, tidak ada uang yang masuk atau keluar, jadi saldo channel dan profit tidak berubah.`}
        onConfirm={async () => { setConfirm(null); await act('tambah', () => setPayoutStatus(db, id, 'ditambahkan'), 'Bagi hasil ditambahkan ke modal investor.') }}
      />
      <ConfirmDialog
        open={confirm === 'draf'} onClose={() => setConfirm(null)} confirmLabel="Kembali ke draf"
        title="Kembalikan ke draf?"
        body="Hitungan bisa dihitung ulang dan diubah lagi. Salinan laporan yang pernah dikirim tetap tersimpan sebagai riwayat."
        onConfirm={async () => { setConfirm(null); await act('draf', () => setPayoutStatus(db, id, 'draf'), 'Kembali jadi draf.') }}
      />
      <ConfirmDialog
        open={confirm === 'dikirim'} onClose={() => setConfirm(null)} confirmLabel="Batalkan penambahan"
        title="Batalkan penambahan ke modal?"
        body={`${rupiah(p.share)} dikeluarkan lagi dari modal ${investor.name}. Status kembali ke Dikirim.`}
        onConfirm={async () => { setConfirm(null); await act('dikirim', () => setPayoutStatus(db, id, 'dikirim'), 'Penambahan ke modal dibatalkan.') }}
      />
      <ConfirmDialog
        open={confirm === 'hapus'} onClose={() => setConfirm(null)} danger confirmLabel="Hapus hitungan"
        title="Hapus hitungan ini?"
        body={`Draf bagi hasil ${monthLabel(p.month)} dihapus. Kamu bisa menghitungnya lagi kapan saja.`}
        onConfirm={async () => { setConfirm(null); await act('hapus', () => deletePayout(db, id), 'Hitungan dihapus.', true) }}
      />
    </>
  )
}

function Footer({
  p, busy, beforeCalc, onConfirm, onPdf, onWa, onRecalc,
}: {
  p: Payout; busy: string | null; beforeCalc: boolean; onConfirm: (c: Confirm) => void; onPdf: () => void; onWa: () => void; onRecalc: () => void
}) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {p.status === 'draf' && (
        <>
          <Button onClick={() => onConfirm('hapus')}><Trash2 className="size-4" aria-hidden="true" /> Hapus</Button>
          <Button loading={busy === 'hitung'} onClick={onRecalc}><RefreshCw className="size-4" aria-hidden="true" /> Hitung ulang</Button>
        </>
      )}
      {p.status === 'dikirim' && <Button onClick={() => onConfirm('draf')}><Undo2 className="size-4" aria-hidden="true" /> Kembali ke draf</Button>}
      {p.status === 'ditambahkan' && <Button onClick={() => onConfirm('dikirim')}><Undo2 className="size-4" aria-hidden="true" /> Batalkan penambahan</Button>}
      <Button loading={busy === 'pdf'} onClick={onPdf}><Download className="size-4" aria-hidden="true" /> Unduh PDF</Button>
      {p.status !== 'draf' && <Button onClick={onWa}><MessageCircle className="size-4" aria-hidden="true" /> Pesan WhatsApp</Button>}
      {p.status === 'draf' && (
        <Button variant="primary" loading={busy === 'kirim'} disabled={beforeCalc} title={beforeCalc ? 'Belum tanggal hitung' : undefined} onClick={() => onConfirm('kirim')}>Tandai terkirim</Button>
      )}
      {p.status === 'dikirim' && <Button variant="primary" loading={busy === 'tambah'} onClick={() => onConfirm('tambah')}>Tambahkan ke modal</Button>}
    </div>
  )
}
