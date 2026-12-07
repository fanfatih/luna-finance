import { useState } from 'react'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Badge, Button, Card, ConfirmDialog, ErrorState, Loading, PageHeader, useToast } from '@/components/ui'
import { deleteInvestor, investorSummary, loadInvestorSettings, type Investor } from '@/db/investor'
import { diffDays, formatDate, monthLabel, todayStr } from '@/lib/date'
import { pctLabel } from '@/lib/investor'
import { rupiah } from '@/lib/money'
import { errText } from '@/lib/reminders'
import { useGo } from './parts'
import { AgreementDialog, InvestorDialog } from './dialogs'

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-5">
      <p className="text-muted">{label}</p>
      <span className="num mt-1 block text-2xl font-semibold">{value}</span>
      {note && <p className="mt-1 text-[13px] text-muted">{note}</p>}
    </Card>
  )
}

export function Ringkasan({
  investor, onAdd, onPick,
}: { investor: Investor; onAdd: () => void; onPick: (id: string) => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const go = useGo()
  const today = todayStr()
  const [edit, setEdit] = useState(false)
  const [agree, setAgree] = useState(false)
  const [del, setDel] = useState(false)
  const data = useAsync(async () => ({ sum: await investorSummary(db, investor.id, today), s: await loadInvestorSettings(db) }), [investor.id])

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const { sum, s } = data.data!
  const days = sum.nextCalcDate ? diffDays(today, sum.nextCalcDate) : null

  return (
    <div>
      <PageHeader
        title={investor.name}
        subtitle={investor.joined_date ? `Investor sejak ${formatDate(investor.joined_date)}` : 'Investor'}
        actions={
          <>
            <Button onClick={() => setAgree(true)}><FileText className="size-4" aria-hidden="true" /> Ringkasan kesepakatan</Button>
            <Button onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden="true" /> Ubah data</Button>
            <Button onClick={onAdd}><Plus className="size-4" aria-hidden="true" /> Investor lain</Button>
          </>
        }
      />

      <section aria-label="Ringkasan modal" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Modal investor sekarang" value={rupiah(Math.max(sum.capital, 0))} note={`Porsi ${sum.portionPct.toString().replace('.', ',')}% dari modal pengelola ${rupiah(s.managerCapital)} dan modal investor.`} />
        <Stat label="Total setoran" value={rupiah(sum.totalDeposits)} />
        <Stat label="Total penarikan" value={rupiah(sum.totalWithdrawn)} note="Termasuk yang belum dibayar." />
        <Stat label="Bagi hasil sudah ditambahkan" value={rupiah(sum.totalShare)} note={sum.lastPayout ? `Terakhir ${monthLabel(sum.lastPayout.month)}: ${rupiah(sum.lastPayout.share)}` : 'Belum ada.'} />
      </section>

      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold">Hitungan berikutnya</p>
            {sum.nextMonth && sum.nextCalcDate ? (
              <p className="mt-1 text-muted">
                {monthLabel(sum.nextMonth)}, tanggal hitung {formatDate(sum.nextCalcDate)}
                {days !== null && (days > 0 ? ` (${days} hari lagi)` : days === 0 ? ' (hari ini)' : ` (lewat ${-days} hari)`)}.
              </p>
            ) : (
              <p className="mt-1 text-muted">Belum ada modal yang dihitung. Catat setoran dulu. Setoran mulai dihitung di bulan setelah tanggal {s.calcDay}.</p>
            )}
          </div>
          {sum.nextMonth && <Button variant="primary" onClick={() => go('bagihasil')}>Buka hitungan</Button>}
        </div>
      </Card>

      <Card className="p-5">
        <p className="mb-2 font-semibold">Aturan yang dipakai</p>
        <ul className="flex flex-col gap-1 text-[14px]">
          <li>Profit bersih sampai {rupiah(s.threshold)}: <Badge tone="accent">{pctLabel(s.rateLowBp)}</Badge>, di atasnya <Badge tone="accent">{pctLabel(s.rateHighBp)}</Badge>, dikali porsi modal investor.</li>
          <li>Dihitung tiap tanggal {s.calcDay}. Penarikan diberitahukan {s.noticeDays} hari sebelumnya. Bulan rugi: Rp0.</li>
          <li>Bagi hasil ditambahkan ke modal investor, bukan dibayar tunai.</li>
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-[13px] text-muted">
          <span>{investor.phone ? `WhatsApp ${investor.phone}` : 'Nomor WhatsApp belum diisi.'}</span>
          {investor.bank && <span>{investor.bank} {investor.account_no} {investor.account_name ? `a.n. ${investor.account_name}` : ''}</span>}
          <button type="button" onClick={() => setDel(true)} className="ml-auto inline-flex items-center gap-1 text-danger-text underline-offset-2 hover:underline">
            <Trash2 className="size-3.5" aria-hidden="true" /> Hapus investor
          </button>
        </div>
      </Card>

      <InvestorDialog open={edit} onClose={() => setEdit(false)} investor={investor} onSaved={onPick} />
      <AgreementDialog open={agree} onClose={() => setAgree(false)} investor={investor} />
      <ConfirmDialog
        open={del} onClose={() => setDel(false)} danger confirmLabel="Hapus investor"
        title={`Hapus ${investor.name}?`}
        body="Hanya bisa kalau investor belum punya setoran, penarikan, atau hitungan bagi hasil. Data yang sudah ada tidak dihapus lewat sini supaya riwayat dana tetap utuh."
        onConfirm={async () => {
          setDel(false)
          try {
            await deleteInvestor(db, investor.id)
            bump()
            toast('Investor dihapus.')
          } catch (e) {
            toast(errText(e), 'error')
          }
        }}
      />
    </div>
  )
}
