import { useState } from 'react'
import { Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, PageHeader, Table, TD, TH, useToast } from '@/components/ui'
import {
  deleteDeposit, deleteWithdrawal, listDeposits, listWithdrawals, unpayWithdrawal, type Deposit, type Investor, type Withdrawal,
} from '@/db/investor'
import { formatDate, todayStr } from '@/lib/date'
import { rupiah } from '@/lib/money'
import { errText } from '@/lib/reminders'
import { DepositDialog, PayWithdrawalDialog, WithdrawalDialog } from './dialogs'

export function Dana({ investor }: { investor: Investor }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const today = todayStr()
  const [dep, setDep] = useState<{ open: boolean; edit: Deposit | null }>({ open: false, edit: null })
  const [wd, setWd] = useState<{ open: boolean; edit: Withdrawal | null }>({ open: false, edit: null })
  const [pay, setPay] = useState<Withdrawal | null>(null)
  const [delDep, setDelDep] = useState<Deposit | null>(null)
  const [delWd, setDelWd] = useState<Withdrawal | null>(null)
  const data = useAsync(async () => ({ deps: await listDeposits(db, investor.id), wds: await listWithdrawals(db, investor.id) }), [investor.id])

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const { deps, wds } = data.data!

  const run = async (fn: () => Promise<void>, ok: string) => {
    try {
      await fn()
      bump()
      toast(ok)
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <section aria-label="Setoran">
        <PageHeader
          title="Setoran"
          subtitle={`Uang yang ${investor.name} masukkan ke usaha. Tercatat sebagai modal masuk, bukan profit.`}
          actions={<Button variant="primary" onClick={() => setDep({ open: true, edit: null })}><Plus className="size-4" aria-hidden="true" /> Catat setoran</Button>}
        />
        {deps.length === 0 ? (
          <EmptyState title="Belum ada setoran" body="Catat setoran pertama. Modal baru ikut dihitung bagi hasil mulai bulan setelah tanggal hitung." />
        ) : (
          <Table label="Daftar setoran">
            <thead>
              <tr><TH>Tanggal</TH><TH right>Nominal</TH><TH>Channel</TH><TH>Catatan</TH><TH right><span className="sr-only">Aksi</span></TH></tr>
            </thead>
            <tbody>
              {deps.map((d) => (
                <tr key={d.id}>
                  <TD>{formatDate(d.date)}</TD>
                  <TD right className="num font-medium">{rupiah(d.amount)}</TD>
                  <TD className="text-muted">{d.channel_name ?? '-'}</TD>
                  <TD className="max-w-64 truncate text-muted">{d.note ?? ''}</TD>
                  <TD right>
                    <div className="flex justify-end">
                      <IconButton label="Ubah setoran" onClick={() => setDep({ open: true, edit: d })}><Pencil className="size-4" aria-hidden="true" /></IconButton>
                      <IconButton label="Hapus setoran" onClick={() => setDelDep(d)}><Trash2 className="size-4" aria-hidden="true" /></IconButton>
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <section aria-label="Penarikan">
        <PageHeader
          title="Penarikan"
          subtitle="Permintaan tarik dana. Modal berkurang sejak tanggal berlaku, uangnya tercatat keluar saat ditandai dibayar."
          actions={<Button onClick={() => setWd({ open: true, edit: null })}><Plus className="size-4" aria-hidden="true" /> Catat penarikan</Button>}
        />
        {wds.length === 0 ? (
          <EmptyState title="Belum ada penarikan" body="Kalau investor minta tarik dana, catat di sini dengan tanggal berlakunya." />
        ) : (
          <Table label="Daftar penarikan">
            <thead>
              <tr><TH>Diminta</TH><TH>Berlaku</TH><TH right>Nominal</TH><TH>Status</TH><TH right><span className="sr-only">Aksi</span></TH></tr>
            </thead>
            <tbody>
              {wds.map((w) => (
                <tr key={w.id}>
                  <TD>{formatDate(w.request_date)}</TD>
                  <TD>{formatDate(w.effective_date)}</TD>
                  <TD right className="num font-medium">{rupiah(w.amount)}</TD>
                  <TD>
                    {w.paid_date ? <Badge tone="success">Dibayar {formatDate(w.paid_date)}</Badge>
                      : w.effective_date <= today ? <Badge tone="warn">Perlu dibayar</Badge>
                      : <Badge>Menunggu tanggal berlaku</Badge>}
                  </TD>
                  <TD right>
                    <div className="flex items-center justify-end gap-1">
                      {w.paid_date ? (
                        <IconButton label="Batalkan status dibayar" onClick={() => run(() => unpayWithdrawal(db, w.id), 'Status dibayar dibatalkan dan modal keluarnya dihapus.')}><Undo2 className="size-4" aria-hidden="true" /></IconButton>
                      ) : (
                        <>
                          <Button size="sm" onClick={() => setPay(w)}>Tandai dibayar</Button>
                          <IconButton label="Ubah penarikan" onClick={() => setWd({ open: true, edit: w })}><Pencil className="size-4" aria-hidden="true" /></IconButton>
                        </>
                      )}
                      <IconButton label="Hapus penarikan" onClick={() => setDelWd(w)}><Trash2 className="size-4" aria-hidden="true" /></IconButton>
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <DepositDialog open={dep.open} onClose={() => setDep((x) => ({ ...x, open: false }))} investor={investor} edit={dep.edit} />
      <WithdrawalDialog open={wd.open} onClose={() => setWd((x) => ({ ...x, open: false }))} investor={investor} edit={wd.edit} />
      <PayWithdrawalDialog open={pay !== null} onClose={() => setPay(null)} withdrawal={pay} />
      <ConfirmDialog
        open={delDep !== null} onClose={() => setDelDep(null)} danger confirmLabel="Hapus setoran"
        title="Hapus setoran ini?"
        body={delDep ? `Setoran ${rupiah(delDep.amount)} tanggal ${formatDate(delDep.date)} dihapus, begitu juga modal masuknya di Data Keuangan.` : ''}
        onConfirm={async () => { const d = delDep; setDelDep(null); if (d) await run(() => deleteDeposit(db, d.id), 'Setoran dihapus.') }}
      />
      <ConfirmDialog
        open={delWd !== null} onClose={() => setDelWd(null)} danger confirmLabel="Hapus penarikan"
        title="Hapus penarikan ini?"
        body={delWd ? `Penarikan ${rupiah(delWd.amount)} dihapus${delWd.paid_date ? ', dan modal keluarnya di Data Keuangan ikut dihapus' : ''}. Modal investor kembali seperti sebelum penarikan.` : ''}
        onConfirm={async () => { const w = delWd; setDelWd(null); if (w) await run(() => deleteWithdrawal(db, w.id), 'Penarikan dihapus.') }}
      />
    </div>
  )
}
