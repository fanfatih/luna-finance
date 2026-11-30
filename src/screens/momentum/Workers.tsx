import { useState } from 'react'
import { ArrowLeft, FileText, Pencil, Plus, Trash2, Undo2, Wallet } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, Money, PageHeader, Table, TD, TH, useToast,
} from '@/components/ui'
import {
  deleteWorker, getWorker, listWorkerAssignments, listWorkers, unpayAssignment, type Assignment,
} from '@/db/workers'
import { formatDate, monthLabel, todayStr } from '@/lib/date'
import { honorTotals, workerPayLines, workerRoleLabel } from '@/lib/worker'
import { rupiah } from '@/lib/money'
import { errText } from '@/lib/reminders'
import { MonthNav } from './parts'
import { PayHonorDialog, SlipDialog, WorkerDialog } from './worker-dialogs'

/** Daftar worker, atau rincian satu worker bila openId diisi. */
export function Workers({ openId }: { openId?: string }) {
  return openId ? <WorkerDetail id={openId} /> : <WorkerList />
}

function WorkerList() {
  const { db, go } = useApp()
  const [newOpen, setNewOpen] = useState(false)
  const data = useAsync(() => listWorkers(db), [])

  if (data.loading && !data.data) return <Loading />
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  const rows = data.data ?? []
  const unpaid = rows.reduce((a, w) => a + w.unpaid, 0)
  const open = (id: string) => go({ name: 'momentum', tab: 'worker', id })

  return (
    <div>
      <PageHeader
        title="Worker"
        subtitle="Tim freelance yang kamu tugaskan di project. Honor yang kamu transfer tercatat sebagai biaya project."
        actions={<Button variant="primary" onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden="true" /> Worker baru</Button>}
      />

      {rows.length === 0 ? (
        <EmptyState
          title="Belum ada worker"
          body="Catat videografer, fotografer, editor, atau asisten yang biasa kamu ajak, lengkap dengan rekeningnya. Setelah itu tugaskan mereka dari halaman project."
          action={<Button variant="primary" onClick={() => setNewOpen(true)}>Tambah worker pertama</Button>}
        />
      ) : (
        <>
          <Card className="mb-5 p-5">
            <p className="text-muted">Honor belum dibayar</p>
            <Money value={unpaid} className="mt-1 block text-2xl font-semibold" />
            <p className="mt-1 text-[13px] text-muted">
              {unpaid > 0 ? `${rows.filter((w) => w.unpaid > 0).length} worker menunggu transfer.` : 'Semua honor sudah dibayar.'}
            </p>
          </Card>
          <Table label="Daftar worker">
            <thead><tr><TH>Nama</TH><TH>Peran</TH><TH right>Pekerjaan</TH><TH right>Belum dibayar</TH></tr></thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id}>
                  <TD>
                    <button type="button" onClick={() => open(w.id)} className="text-left font-medium hover:underline">{w.name}</button>
                    {w.phone && <div className="text-[13px] text-muted">{w.phone}</div>}
                  </TD>
                  <TD>{workerRoleLabel(w.role)}</TD>
                  <TD right><span className="num">{w.jobs}</span></TD>
                  <TD right>
                    {w.unpaid > 0
                      ? <><span className="num">{rupiah(w.unpaid)}</span><div className="text-[13px] text-muted">{w.unpaid_jobs} pekerjaan</div></>
                      : <span className="text-muted">-</span>}
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
      <WorkerDialog open={newOpen} onClose={() => setNewOpen(false)} onSaved={open} />
    </div>
  )
}

function WorkerDetail({ id }: { id: string }) {
  const { db, go, bump } = useApp()
  const toast = useToast()
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [editOpen, setEditOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [payItems, setPayItems] = useState<Assignment[] | null>(null)
  const [undo, setUndo] = useState<Assignment | null>(null)
  const [slipOpen, setSlipOpen] = useState(false)

  const data = useAsync(async () => {
    const [worker, all] = await Promise.all([getWorker(db, id), listWorkerAssignments(db, id)])
    return { worker, all }
  }, [id])

  const toList = () => go({ name: 'momentum', tab: 'worker' })
  if (data.loading && !data.data) return <Loading />
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (!data.data) return null
  const { worker: w, all } = data.data
  if (!w) {
    return (
      <EmptyState
        title="Worker tidak ditemukan"
        body="Worker ini sudah dihapus, mungkin dari perangkat lain."
        action={<Button variant="primary" onClick={toList}>Kembali ke daftar worker</Button>}
      />
    )
  }

  const rows = all.filter((a) => a.date.startsWith(month))
  const monthT = honorTotals(rows.map((a) => ({ fee: a.fee, paidDate: a.paid_date })))
  const unpaidAll = all.filter((a) => !a.paid_date)
  const pay = workerPayLines({ bank: w.bank, accountNo: w.account_no, accountName: w.account_name })
  const chosen = rows.filter((a) => picked.has(a.id) && !a.paid_date)
  const unpaidRows = rows.filter((a) => !a.paid_date)
  const allPicked = unpaidRows.length > 0 && unpaidRows.every((a) => picked.has(a.id))

  const toggle = (aid: string) => setPicked((s) => {
    const n = new Set(s)
    if (n.has(aid)) n.delete(aid); else n.add(aid)
    return n
  })

  return (
    <div>
      <button type="button" onClick={toList} className="mb-3 inline-flex items-center gap-1.5 text-muted transition-colors hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden="true" /> Semua worker
      </button>
      <PageHeader
        title={w.name}
        subtitle={`${workerRoleLabel(w.role)}${w.phone ? `. ${w.phone}` : ''}`}
        actions={
          <>
            <Button onClick={() => setEditOpen(true)}><Pencil className="size-4" aria-hidden="true" /> Ubah</Button>
            <Button variant="danger" onClick={() => setDelOpen(true)}><Trash2 className="size-4" aria-hidden="true" /> Hapus</Button>
          </>
        }
      />
      {w.note && <p className="mb-4 rounded-lg bg-subtle px-4 py-3 text-muted">{w.note}</p>}

      <section aria-label="Ringkasan worker" className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-muted">Belum dibayar</p>
          <Money value={unpaidAll.reduce((a, x) => a + x.fee, 0)} className="mt-1 block text-2xl font-semibold" />
          <p className="mt-1 text-[13px] text-muted">{unpaidAll.length} pekerjaan, semua bulan.</p>
        </Card>
        <Card className="p-5">
          <p className="text-muted">Total honor {monthLabel(month)}</p>
          <Money value={monthT.total} className="mt-1 block text-2xl font-semibold" />
          <p className="mt-1 text-[13px] text-muted">{rows.length} pekerjaan, dibayar {rupiah(monthT.paid)}.</p>
        </Card>
        <Card className="p-5">
          <p className="text-muted">Rekening</p>
          {pay.length ? (
            <>
              <p className="num mt-1 text-lg font-semibold">{pay[0]}</p>
              {pay[1] && <p className="mt-0.5 text-[13px] text-muted">{pay[1]}</p>}
            </>
          ) : (
            <p className="mt-1 text-muted">Belum diisi. Tambahkan lewat tombol Ubah supaya tercantum di slip.</p>
          )}
        </Card>
      </section>

      <section aria-labelledby="wk-jobs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="wk-jobs" className="text-lg font-semibold">Pekerjaan</h2>
          <div className="flex flex-wrap items-center gap-2">
            <MonthNav month={month} onChange={(m) => { setMonth(m); setPicked(new Set()) }} />
            <Button onClick={() => setSlipOpen(true)}><FileText className="size-4" aria-hidden="true" /> Slip honor</Button>
            <Button variant="primary" disabled={chosen.length === 0} onClick={() => setPayItems(chosen)}>
              <Wallet className="size-4" aria-hidden="true" /> Tandai dibayar{chosen.length ? ` (${chosen.length})` : ''}
            </Button>
          </div>
        </div>
        {rows.length === 0 ? (
          <Card className="p-5"><p className="text-muted">Tidak ada pekerjaan di {monthLabel(month)}. Tugaskan {w.name} dari halaman project.</p></Card>
        ) : (
          <Table label={`Pekerjaan ${w.name} ${monthLabel(month)}`}>
            <thead>
              <tr>
                <TH>
                  <input
                    type="checkbox" aria-label="Pilih semua yang belum dibayar" className="size-4 accent-[var(--color-accent)]"
                    checked={allPicked} disabled={unpaidRows.length === 0}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(unpaidRows.map((a) => a.id)))}
                  />
                </TH>
                <TH>Tanggal</TH><TH>Project</TH><TH right>Honor</TH><TH>Status</TH><TH right>Aksi</TH>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <TD>
                    {!a.paid_date && (
                      <input
                        type="checkbox" aria-label={`Pilih ${a.project_name}`} className="size-4 accent-[var(--color-accent)]"
                        checked={picked.has(a.id)} onChange={() => toggle(a.id)}
                      />
                    )}
                  </TD>
                  <TD className="whitespace-nowrap">{formatDate(a.date)}</TD>
                  <TD>
                    <button type="button" onClick={() => go({ name: 'momentum', tab: 'project', id: a.project_id })} className="text-left font-medium hover:underline">{a.project_name ?? 'Project dihapus'}</button>
                    <div className="text-[13px] text-muted">{a.role}</div>
                  </TD>
                  <TD right><span className="num">{rupiah(a.fee)}</span></TD>
                  <TD>
                    {a.paid_date
                      ? <><Badge tone="success">Dibayar</Badge><div className="mt-1 text-[13px] text-muted">{formatDate(a.paid_date)}</div></>
                      : <Badge tone="warn">Belum dibayar</Badge>}
                  </TD>
                  <TD right>
                    {a.paid_date && (
                      <IconButton label={`Batalkan pembayaran ${a.project_name}`} className="size-8" onClick={() => setUndo(a)}>
                        <Undo2 className="size-4" aria-hidden="true" />
                      </IconButton>
                    )}
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <WorkerDialog open={editOpen} onClose={() => setEditOpen(false)} worker={w} />
      {payItems && <PayHonorDialog open onClose={() => setPayItems(null)} items={payItems} onDone={() => setPicked(new Set())} />}
      {slipOpen && <SlipDialog workerId={w.id} ym={month} onClose={() => setSlipOpen(false)} />}
      <ConfirmDialog
        open={delOpen} onClose={() => setDelOpen(false)} danger confirmLabel="Hapus worker"
        title="Hapus worker ini?"
        body={`${w.name} dihapus dari daftar. Worker yang masih punya penugasan tidak bisa dihapus, hapus penugasannya dari project dulu.`}
        onConfirm={async () => {
          try {
            await deleteWorker(db, w.id)
            setDelOpen(false)
            bump()
            toast('Worker dihapus.')
            toList()
          } catch (e) {
            setDelOpen(false)
            toast(errText(e), 'error')
          }
        }}
      />
      <ConfirmDialog
        open={!!undo} onClose={() => setUndo(null)} danger confirmLabel="Batalkan pembayaran"
        title="Batalkan pembayaran honor?"
        body={undo ? `Honor ${rupiah(undo.fee)} untuk ${undo.project_name} kembali jadi belum dibayar, dan catatan biayanya di project dihapus.` : ''}
        onConfirm={async () => {
          if (!undo) return
          try {
            await unpayAssignment(db, undo.id)
            setUndo(null)
            bump()
            toast('Pembayaran honor dibatalkan.')
          } catch (e) {
            setUndo(null)
            toast(errText(e), 'error')
          }
        }}
      />
    </div>
  )
}
