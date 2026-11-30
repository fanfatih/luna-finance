import { useEffect, useMemo, useState } from 'react'
import { Copy, Download, MessageCircle, Plus } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, Dialog, Field, Input, NominalInput, Segmented, Select, Textarea, useToast } from '@/components/ui'
import { loadIdentity } from '@/db/momentum'
import {
  honorSlipData, listWorkers, payAssignments, payMomBill, saveAssignment, saveMomBill, saveWorker,
  type Assignment, type MomBill, type WorkerRow,
} from '@/db/workers'
import { copyText } from '@/lib/clipboard'
import { formatDate, monthLabel, todayStr } from '@/lib/date'
import { periodText, type BillPeriod } from '@/lib/expense'
import { buildHonorPdf } from '@/lib/honorPdf'
import { MOM_CATEGORIES } from '@/lib/momentum'
import { rupiah } from '@/lib/money'
import { saveBinaryFile } from '@/lib/platform'
import { errText } from '@/lib/reminders'
import { openWhatsApp, waNumber } from '@/lib/whatsapp'
import { honorLineStatus, honorMessage, honorTotals, slipFileName, WORKER_ROLES, workerRoleLabel } from '@/lib/worker'

/* ---------- Worker ---------- */

/** Tambah atau ubah data worker: kontak dan rekening untuk transfer honor. */
export function WorkerDialog({
  open, onClose, worker, onSaved,
}: { open: boolean; onClose: () => void; worker?: WorkerRow | null; onSaved?: (id: string, role: string) => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [name, setName] = useState('')
  const [role, setRole] = useState('videografer')
  const [phone, setPhone] = useState('')
  const [bank, setBank] = useState('')
  const [accountNo, setAccountNo] = useState('')
  const [accountName, setAccountName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setName(worker?.name ?? ''); setRole(worker?.role ?? 'videografer'); setPhone(worker?.phone ?? '')
    setBank(worker?.bank ?? ''); setAccountNo(worker?.account_no ?? ''); setAccountName(worker?.account_name ?? ''); setNote(worker?.note ?? '')
  }, [open, worker])

  const save = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const id = await saveWorker(db, { name, role, phone, bank, accountNo, accountName, note }, worker?.id)
      bump()
      toast(worker ? 'Data worker diperbarui.' : `${name.trim()} ditambahkan.`)
      onSaved?.(id, role)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={worker ? 'Ubah worker' : 'Worker baru'} width="max-w-lg"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!name.trim()}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Nama" htmlFor="wk-name"><Input id="wk-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus /></Field>
          <Field label="Peran utama" htmlFor="wk-role">
            <Select id="wk-role" value={role} onChange={(e) => setRole(e.target.value)}>
              {WORKER_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Nomor WhatsApp (opsional)" htmlFor="wk-phone" hint="Dipakai untuk membuka chat saat mengirim rekap honor.">
          <Input id="wk-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Bank (opsional)" htmlFor="wk-bank"><Input id="wk-bank" value={bank} onChange={(e) => setBank(e.target.value)} autoComplete="off" placeholder="Contoh: BCA" /></Field>
          <Field label="Nomor rekening (opsional)" htmlFor="wk-acc"><Input id="wk-acc" inputMode="numeric" value={accountNo} onChange={(e) => setAccountNo(e.target.value)} autoComplete="off" className="num" /></Field>
        </div>
        <Field label="Nama pemilik rekening (opsional)" htmlFor="wk-accname"><Input id="wk-accname" value={accountName} onChange={(e) => setAccountName(e.target.value)} autoComplete="off" /></Field>
        <Field label="Catatan (opsional)" htmlFor="wk-note"><Input id="wk-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></Field>
        <p className="text-[13px] text-muted">Data rekening ikut tersinkron ke cloud kamu sendiri dan ke berkas cadangan.</p>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Penugasan ---------- */

/** Tugaskan worker ke satu project dengan peran dan honor. Honor baru jadi biaya project saat ditandai dibayar. */
export function AssignDialog({
  open, onClose, projectId, defaultDate, assignment,
}: { open: boolean; onClose: () => void; projectId: string; defaultDate?: string | null; assignment?: Assignment | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const workers = useAsync(() => listWorkers(db), [open])
  const [wid, setWid] = useState('')
  const [role, setRole] = useState('')
  const [roleTouched, setRoleTouched] = useState(false)
  const [raw, setRaw] = useState('')
  const [value, setValue] = useState<number | null>(null)
  const [date, setDate] = useState('')
  const [note, setNote] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (assignment) {
      setWid(assignment.worker_id); setRole(assignment.role); setRoleTouched(true)
      setRaw(String(assignment.fee)); setValue(assignment.fee); setDate(assignment.date); setNote(assignment.note ?? '')
    } else {
      setWid(''); setRole(''); setRoleTouched(false); setRaw(''); setValue(null)
      setDate(defaultDate || todayStr()); setNote('')
    }
  }, [open, assignment, defaultDate])

  const list = useMemo(() => workers.data ?? [], [workers.data])
  const pick = (id: string) => {
    setWid(id)
    const w = list.find((x) => x.id === id)
    if (w && !roleTouched) setRole(workerRoleLabel(w.role))
  }
  const canSave = wid !== '' && role.trim() !== '' && value !== null && date !== '' && !busy

  const save = async () => {
    if (!canSave || value === null) return
    setBusy(true)
    setError(null)
    try {
      await saveAssignment(db, { projectId, workerId: wid, role, fee: value, date, note }, assignment?.id)
      bump()
      toast(assignment ? 'Penugasan diperbarui.' : 'Worker ditugaskan ke project ini.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog
        open={open} onClose={onClose} title={assignment ? 'Ubah penugasan' : 'Tugaskan worker'} width="max-w-md"
        footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!canSave}>Simpan</Button></>}
      >
        <div className="flex flex-col gap-4">
          <Field label="Worker" htmlFor="as-worker">
            <div className="flex gap-2">
              <Select id="as-worker" value={wid} onChange={(e) => pick(e.target.value)} className="min-w-0 flex-1">
                <option value="">{list.length ? 'Pilih worker' : 'Belum ada worker'}</option>
                {list.map((w) => <option key={w.id} value={w.id}>{w.name} ({workerRoleLabel(w.role)})</option>)}
              </Select>
              <Button onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden="true" /> Baru</Button>
            </div>
          </Field>
          <Field label="Peran di project ini" htmlFor="as-role" hint="Contoh: Videografer utama, Drone, Asisten lighting.">
            <Input id="as-role" value={role} onChange={(e) => { setRole(e.target.value); setRoleTouched(true) }} autoComplete="off" />
          </Field>
          <NominalInput id="as-fee" label="Honor" value={raw} onChange={(r, v) => { setRaw(r); setValue(v) }} />
          <Field label="Tanggal kerja" htmlFor="as-date"><Input id="as-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Catatan (opsional)" htmlFor="as-note"><Input id="as-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" /></Field>
          {assignment?.paid_date && <p className="text-[13px] text-muted">Honor ini sudah dibayar, jadi tidak bisa diubah. Batalkan pembayarannya dulu.</p>}
          {error && <p role="alert" className="text-danger-text">{error}</p>}
        </div>
      </Dialog>
      <WorkerDialog open={newOpen} onClose={() => setNewOpen(false)} onSaved={(id, r) => { setWid(id); if (!roleTouched) setRole(workerRoleLabel(r)); workers.reload() }} />
    </>
  )
}

/** Tandai honor terpilih sudah ditransfer. Tiap honor jadi biaya Honor crew di project-nya. */
export function PayHonorDialog({
  open, onClose, items, onDone,
}: { open: boolean; onClose: () => void; items: Assignment[]; onDone?: () => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setDate(todayStr()); setError(null) } }, [open])
  const total = items.reduce((a, i) => a + i.fee, 0)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      const n = await payAssignments(db, items.map((i) => i.id), date)
      bump()
      toast(`${n} honor ditandai dibayar, biayanya tercatat di project.`)
      onDone?.()
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title="Tandai honor dibayar" width="max-w-md"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={confirm} loading={busy} disabled={!date || items.length === 0}>Tandai dibayar</Button></>}
    >
      <div className="flex flex-col gap-4">
        <p>
          {items.length} honor senilai <span className="num font-semibold">{rupiah(total)}</span> dicatat sebagai biaya Honor crew di project masing-masing, dan mengurangi laba project.
        </p>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.worker_name}</span>
                <span className="block truncate text-[13px] text-muted">{i.project_name}, {i.role}</span>
              </span>
              <span className="num shrink-0">{rupiah(i.fee)}</span>
            </li>
          ))}
        </ul>
        <Field label="Tanggal transfer" htmlFor="ph-date"><Input id="ph-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={todayStr()} /></Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Slip honor ---------- */

/** Slip honor satu worker untuk satu bulan: unduh PDF dan kirim rekapnya lewat WhatsApp. */
export function SlipDialog({ workerId, ym, onClose }: { workerId: string; ym: string; onClose: () => void }) {
  const { db } = useApp()
  const toast = useToast()
  const data = useAsync(async () => ({ slip: await honorSlipData(db, workerId, ym), identity: await loadIdentity(db) }), [workerId, ym])
  const [override, setOverride] = useState<string | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'wa' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const slip = data.data?.slip
  const identity = data.data?.identity
  const base = useMemo(() => (slip && identity ? honorMessage(identity, slip) : ''), [slip, identity])
  const text = override ?? base
  const number = waNumber(slip?.worker.phone ?? null)
  const totals = slip ? honorTotals(slip.lines) : null

  const pdf = async () => {
    if (!slip || !identity) return
    setBusy('pdf')
    setError(null)
    try {
      const bytes = await buildHonorPdf({ identity, slip })
      const ok = await saveBinaryFile(slipFileName(slip.worker.name, ym), bytes, 'application/pdf')
      if (ok) toast('PDF slip honor disimpan.')
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(null)
    }
  }
  const copy = async () => {
    toast((await copyText(text)) ? 'Pesan disalin. Tinggal tempel di WhatsApp.' : 'Gagal menyalin. Blok teksnya lalu salin manual.')
  }
  const send = async () => {
    if (!number) return
    setBusy('wa')
    setError(null)
    try {
      await copyText(text)
      const { withText } = await openWhatsApp(number, text)
      toast(withText ? 'WhatsApp dibuka dengan pesan terisi. Lampirkan PDF-nya sebelum kirim.' : 'Pesan terlalu panjang untuk dibawa lewat link. Chat dibuka, pesan sudah disalin, tinggal tempel.')
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog
      open onClose={onClose} title={slip ? `Slip honor ${slip.worker.name}` : 'Slip honor'} width="max-w-2xl"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Tutup</Button>
          <Button onClick={send} loading={busy === 'wa'} disabled={!number || !slip?.lines.length} title={number ? undefined : 'Worker belum punya nomor WhatsApp'}>
            <MessageCircle className="size-4" aria-hidden="true" /> Buka WhatsApp
          </Button>
          <Button onClick={copy} disabled={!slip?.lines.length}><Copy className="size-4" aria-hidden="true" /> Salin pesan</Button>
          <Button variant="primary" onClick={pdf} loading={busy === 'pdf'} disabled={!slip}><Download className="size-4" aria-hidden="true" /> Unduh PDF</Button>
        </div>
      }
    >
      {data.loading && !data.data ? <p className="text-muted">Memuat slip.</p> : data.error ? <p role="alert" className="text-danger-text">{data.error}</p> : slip && totals && (
        <div className="flex flex-col gap-4">
          <p className="text-muted">Periode {monthLabel(ym)}, berdasarkan tanggal kerja. {slip.lines.length} pekerjaan.</p>
          {slip.lines.length === 0 ? (
            <p className="rounded-lg bg-subtle px-4 py-3 text-muted">Tidak ada pekerjaan di bulan ini. Pilih bulan lain di halaman worker.</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-line">
              <ul className="divide-y divide-line">
                {slip.lines.map((l, n) => (
                  <li key={n} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{l.project}</span>
                      <span className="block truncate text-[13px] text-muted">{l.date ? formatDate(l.date) : '-'}, {l.role}. {honorLineStatus(l)}</span>
                    </span>
                    <span className="num shrink-0">{rupiah(l.fee)}</span>
                  </li>
                ))}
              </ul>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-line bg-subtle px-3 py-2">
                <dt className="text-muted">Total honor</dt><dd className="num text-right font-semibold">{rupiah(totals.total)}</dd>
                <dt className="text-muted">Sudah dibayar</dt><dd className="num text-right">{rupiah(totals.paid)}</dd>
                <dt className="text-muted">Belum dibayar</dt><dd className="num text-right">{rupiah(totals.unpaid)}</dd>
              </dl>
            </div>
          )}
          <div>
            <label htmlFor="sl-text" className="mb-1.5 block text-[13px] font-medium">Pesan WhatsApp</label>
            <Textarea id="sl-text" rows={9} className="font-sans text-[14px] leading-relaxed" value={text} onChange={(e) => setOverride(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              {override !== null && <button type="button" onClick={() => setOverride(null)} className="underline underline-offset-2 hover:text-fg">Susun ulang dari data</button>}
              {!number && <span>Tombol WhatsApp aktif kalau worker punya nomor WhatsApp.</span>}
              <span>Unduh PDF-nya dulu, lalu lampirkan di chat.</span>
            </div>
          </div>
          {error && <p role="alert" className="text-danger-text">{error}</p>}
        </div>
      )}
    </Dialog>
  )
}

/* ---------- Tagihan rutin Momentum ---------- */

/** Tambah atau ubah tagihan rutin Momentum, misalnya langganan software atau domain. */
export function MomBillDialog({ open, onClose, bill }: { open: boolean; onClose: () => void; bill?: MomBill | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [name, setName] = useState('')
  const [category, setCategory] = useState('software')
  const [raw, setRaw] = useState('')
  const [value, setValue] = useState<number | null>(null)
  const [period, setPeriod] = useState<BillPeriod>('bulanan')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (bill) {
      setName(bill.name); setCategory(bill.category); setRaw(String(bill.amount)); setValue(bill.amount); setPeriod(bill.period); setDue(bill.next_due)
    } else {
      setName(''); setCategory('software'); setRaw(''); setValue(null); setPeriod('bulanan'); setDue(todayStr())
    }
  }, [open, bill])

  const canSave = name.trim() !== '' && value !== null && due !== '' && !busy
  const save = async () => {
    if (!canSave || value === null) return
    setBusy(true)
    setError(null)
    try {
      await saveMomBill(db, { name, category, amount: value, period, nextDue: due }, bill?.id)
      bump()
      toast(bill ? 'Tagihan rutin diperbarui.' : `Tagihan ${name.trim()} disimpan.`)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={bill ? 'Ubah tagihan rutin' : 'Tagihan rutin baru'} width="max-w-md"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!canSave}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <Field label="Nama tagihan" htmlFor="mb-name" hint="Contoh: Langganan editing, Domain, Cloud storage.">
          <Input id="mb-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        <Field label="Kategori" htmlFor="mb-cat">
          <Select id="mb-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            {MOM_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
        <NominalInput id="mb-amount" label="Nominal" value={raw} onChange={(r, v) => { setRaw(r); setValue(v) }} />
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Siklus</span>
          <Segmented
            label="Siklus tagihan" value={period} onChange={setPeriod}
            options={[{ value: 'bulanan', label: 'Bulanan' }, { value: 'tahunan', label: 'Tahunan' }]}
          />
        </div>
        <Field label="Jatuh tempo berikutnya" htmlFor="mb-due">
          <Input id="mb-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        {due && <p className="text-[13px] text-muted">{periodText(period, due, Number(due.slice(8, 10)))}. {period === 'tahunan' ? 'Biaya tahunan dibagi rata ke 12 bulan di laporan.' : 'Dihitung di bulan dibayar.'}</p>}
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/** Catat satu putaran tagihan sudah dibayar. Jatuh tempo maju otomatis. */
export function PayMomBillDialog({ bill, onClose }: { bill: MomBill; onClose: () => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [raw, setRaw] = useState(String(bill.amount))
  const [value, setValue] = useState<number | null>(bill.amount)
  const [date, setDate] = useState(todayStr())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    if (value === null) return
    setBusy(true)
    setError(null)
    try {
      await payMomBill(db, bill.id, { date, amount: value })
      bump()
      toast(`${bill.name} ${rupiah(value)} dicatat sebagai biaya.`)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open onClose={onClose} title={`Bayar ${bill.name}`} width="max-w-sm"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={confirm} loading={busy} disabled={value === null || !date}>Catat dibayar</Button></>}
    >
      <div className="flex flex-col gap-4">
        <NominalInput id="pb-amount" label="Nominal dibayar" value={raw} onChange={(r, v) => { setRaw(r); setValue(v) }} />
        <Field label="Tanggal dibayar" htmlFor="pb-date"><Input id="pb-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={todayStr()} /></Field>
        <p className="text-[13px] text-muted">Dicatat sebagai biaya umum Momentum. Jatuh tempo berikutnya maju satu {bill.period === 'tahunan' ? 'tahun' : 'bulan'}.</p>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}
