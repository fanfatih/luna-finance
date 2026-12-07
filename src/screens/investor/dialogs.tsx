import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, Dialog, Field, Input, NominalInput, Select, Textarea, useToast } from '@/components/ui'
import { listChannels } from '@/db/finance'
import {
  addDeposit, addWithdrawal, investorCapitalNow, loadInvestorSettings, payWithdrawal, saveInvestor, updateDeposit, updateWithdrawal,
  type Deposit, type Investor, type Withdrawal,
} from '@/db/investor'
import { loadIdentity } from '@/db/momentum'
import { addDays, todayStr } from '@/lib/date'
import { AGREEMENT_DISCLAIMER, agreementLines } from '@/lib/investor'
import { buildAgreementPdf } from '@/lib/investorPdf'
import { rupiah } from '@/lib/money'
import { saveBinaryFile } from '@/lib/platform'
import { errText } from '@/lib/reminders'

/** Tombol simpan dan batal yang sama di semua formulir. */
function SaveFooter({ onClose, onSave, busy, disabled, label = 'Simpan' }: {
  onClose: () => void; onSave: () => void; busy: boolean; disabled?: boolean; label?: string
}) {
  return (
    <>
      <Button onClick={onClose}>Batal</Button>
      <Button variant="primary" loading={busy} disabled={disabled} onClick={onSave}>{label}</Button>
    </>
  )
}

/* ---------- Investor ---------- */

export function InvestorDialog({
  open, onClose, investor, onSaved,
}: { open: boolean; onClose: () => void; investor: Investor | null; onSaved?: (id: string) => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [f, setF] = useState({ name: '', phone: '', bank: '', accountNo: '', accountName: '', joinedDate: '', note: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setF({
      name: investor?.name ?? '', phone: investor?.phone ?? '', bank: investor?.bank ?? '', accountNo: investor?.account_no ?? '',
      accountName: investor?.account_name ?? '', joinedDate: investor?.joined_date ?? todayStr(), note: investor?.note ?? '',
    })
  }, [open, investor])

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const id = await saveInvestor(db, { ...f, joinedDate: f.joinedDate || null }, investor?.id)
      bump()
      toast(investor ? 'Data investor disimpan.' : 'Investor ditambahkan.')
      onSaved?.(id)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={investor ? 'Ubah data investor' : 'Tambah investor'}
      footer={<SaveFooter onClose={onClose} onSave={save} busy={busy} disabled={!f.name.trim()} />}
    >
      <div className="flex flex-col gap-4">
        <Field label="Nama" htmlFor="iv-name"><Input id="iv-name" value={f.name} onChange={set('name')} maxLength={80} /></Field>
        <Field label="Nomor WhatsApp" htmlFor="iv-phone" hint="Dipakai untuk membuka chat laporan. Boleh dikosongkan.">
          <Input id="iv-phone" value={f.phone} onChange={set('phone')} inputMode="tel" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bank atau e-wallet" htmlFor="iv-bank"><Input id="iv-bank" value={f.bank} onChange={set('bank')} /></Field>
          <Field label="Nomor rekening" htmlFor="iv-acc"><Input id="iv-acc" value={f.accountNo} onChange={set('accountNo')} inputMode="numeric" /></Field>
        </div>
        <Field label="Nama pemilik rekening" htmlFor="iv-accname"><Input id="iv-accname" value={f.accountName} onChange={set('accountName')} /></Field>
        <Field label="Tanggal bergabung" htmlFor="iv-join"><Input id="iv-join" type="date" value={f.joinedDate} onChange={set('joinedDate')} /></Field>
        <Field label="Catatan" htmlFor="iv-note"><Textarea id="iv-note" rows={2} value={f.note} onChange={set('note')} maxLength={300} /></Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Setoran ---------- */

function ChannelSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const { db } = useApp()
  const ch = useAsync(() => listChannels(db), [])
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Tidak dipilih</option>
      {(ch.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Select>
  )
}

export function DepositDialog({
  open, onClose, investor, edit,
}: { open: boolean; onClose: () => void; investor: Investor; edit: Deposit | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [amountRaw, setAmountRaw] = useState('')
  const [amount, setAmount] = useState<number | null>(null)
  const [channel, setChannel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setError(null)
    setDate(edit?.date ?? todayStr())
    setChannel(edit?.channel_id ?? '')
    setNote(edit?.note ?? '')
    if (edit) {
      setAmountRaw(String(edit.amount))
      setAmount(edit.amount)
    } else {
      setAmountRaw('')
      setAmount(null)
      // Usulan nominal dari Pengaturan Investor. Hanya isian awal, boleh diganti.
      loadInvestorSettings(db).then((s) => {
        if (alive && s.defaultDeposit > 0) { setAmountRaw(String(s.defaultDeposit)); setAmount(s.defaultDeposit) }
      })
    }
    return () => { alive = false }
  }, [open, edit, db])

  const save = async () => {
    if (amount === null) return
    setBusy(true)
    setError(null)
    try {
      if (edit) await updateDeposit(db, edit.id, { date, amount, channelId: channel || null, note })
      else await addDeposit(db, { investorId: investor.id, date, amount, channelId: channel || null, note })
      bump()
      toast(edit ? 'Setoran diperbarui.' : 'Setoran dicatat dan masuk sebagai modal masuk, bukan profit.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={edit ? 'Ubah setoran' : `Setoran dari ${investor.name}`}
      footer={<SaveFooter onClose={onClose} onSave={save} busy={busy} disabled={amount === null || !date} />}
    >
      <div className="flex flex-col gap-4">
        <NominalInput label="Nominal setoran" value={amountRaw} onChange={(raw, n) => { setAmountRaw(raw); setAmount(n) }} autoFocus />
        <Field label="Tanggal uang masuk" htmlFor="dp-date"><Input id="dp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Masuk ke channel" htmlFor="dp-ch" hint="Hanya catatan asal uang. Saldo channel tetap mengikuti catatan harian.">
          <ChannelSelect id="dp-ch" value={channel} onChange={setChannel} />
        </Field>
        <Field label="Catatan" htmlFor="dp-note"><Input id="dp-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <p className="text-[13px] text-muted">Setoran otomatis tercatat sebagai modal masuk di Data Keuangan, jadi tidak dihitung sebagai profit. Setoran baru ikut dihitung bagi hasil mulai bulan setelah tanggal hitung.</p>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Penarikan ---------- */

export function WithdrawalDialog({
  open, onClose, investor, edit,
}: { open: boolean; onClose: () => void; investor: Investor; edit: Withdrawal | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [requestDate, setRequestDate] = useState(todayStr())
  const [effective, setEffective] = useState(todayStr())
  const [effectiveTouched, setEffectiveTouched] = useState(false)
  const [amountRaw, setAmountRaw] = useState('')
  const [amount, setAmount] = useState<number | null>(null)
  const [channel, setChannel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const info = useAsync(
    async () => ({ s: await loadInvestorSettings(db), cap: await investorCapitalNow(db, investor.id, edit?.id) }),
    [open, investor.id, edit?.id],
  )
  const notice = info.data?.s.noticeDays ?? 3

  useEffect(() => {
    if (!open) return
    setError(null)
    setNote(edit?.note ?? '')
    setChannel(edit?.channel_id ?? '')
    setAmountRaw(edit ? String(edit.amount) : '')
    setAmount(edit ? edit.amount : null)
    setRequestDate(edit?.request_date ?? todayStr())
    setEffective(edit?.effective_date ?? addDays(todayStr(), notice))
    setEffectiveTouched(!!edit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit])

  // Tanggal efektif mengikuti tanggal permintaan + lama pemberitahuan sampai diubah sendiri.
  useEffect(() => {
    if (open && !effectiveTouched) setEffective(addDays(requestDate, notice))
  }, [open, requestDate, notice, effectiveTouched])

  const short = effective < addDays(requestDate, notice)
  const cap = info.data?.cap ?? 0

  const save = async () => {
    if (amount === null) return
    setBusy(true)
    setError(null)
    try {
      const w = { requestDate, effectiveDate: effective, amount, channelId: channel || null, note }
      if (edit) await updateWithdrawal(db, edit.id, w)
      else await addWithdrawal(db, { ...w, investorId: investor.id })
      bump()
      toast(edit ? 'Penarikan diperbarui.' : 'Permintaan tarik dana dicatat. Tandai dibayar setelah uangnya ditransfer.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={edit ? 'Ubah penarikan' : `Tarik dana ${investor.name}`}
      footer={<SaveFooter onClose={onClose} onSave={save} busy={busy} disabled={amount === null || !requestDate || !effective} />}
    >
      <div className="flex flex-col gap-4">
        <p className="rounded-lg bg-subtle px-3 py-2 text-[13px]">Modal investor saat ini <span className="num font-semibold">{rupiah(Math.max(cap, 0))}</span>. Penarikan tidak bisa melebihi angka ini.</p>
        <NominalInput label="Nominal penarikan" value={amountRaw} onChange={(raw, n) => { setAmountRaw(raw); setAmount(n) }} autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tanggal permintaan" htmlFor="wd-req"><Input id="wd-req" type="date" value={requestDate} onChange={(e) => setRequestDate(e.target.value)} /></Field>
          <Field label="Tanggal berlaku" htmlFor="wd-eff" hint={`Bawaannya ${notice} hari setelah permintaan.`}>
            <Input id="wd-eff" type="date" value={effective} onChange={(e) => { setEffective(e.target.value); setEffectiveTouched(true) }} />
          </Field>
        </div>
        {short && (
          <p className="rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-text">
            Tanggal berlaku lebih cepat dari lama pemberitahuan {notice} hari. Boleh dilanjutkan kalau kalian sudah sepakat.
          </p>
        )}
        <Field label="Dibayar dari channel" htmlFor="wd-ch" hint="Hanya catatan. Saldo channel tetap mengikuti catatan harian.">
          <ChannelSelect id="wd-ch" value={channel} onChange={setChannel} />
        </Field>
        <Field label="Catatan" htmlFor="wd-note"><Input id="wd-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <p className="text-[13px] text-muted">Modal investor berkurang sejak tanggal berlaku. Uangnya baru tercatat keluar di Data Keuangan saat kamu menandai penarikan dibayar.</p>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

export function PayWithdrawalDialog({
  open, onClose, withdrawal,
}: { open: boolean; onClose: () => void; withdrawal: Withdrawal | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (open) { setDate(todayStr()); setError(null) } }, [open])
  if (!withdrawal) return null

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await payWithdrawal(db, withdrawal.id, date)
      bump()
      toast('Penarikan ditandai dibayar dan tercatat sebagai modal keluar.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title="Tandai penarikan dibayar" width="max-w-sm"
      footer={<SaveFooter onClose={onClose} onSave={save} busy={busy} disabled={!date} label="Tandai dibayar" />}
    >
      <div className="flex flex-col gap-4">
        <p>Transfer <span className="num font-semibold">{rupiah(withdrawal.amount)}</span> ke investor dicatat sebagai modal keluar, bukan biaya.</p>
        <Field label="Tanggal uang ditransfer" htmlFor="pw-date"><Input id="pw-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={todayStr()} /></Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Ringkasan kesepakatan (F1) ---------- */

export function AgreementDialog({ open, onClose, investor }: { open: boolean; onClose: () => void; investor: Investor }) {
  const { db } = useApp()
  const toast = useToast()
  const data = useAsync(async () => ({ s: await loadInvestorSettings(db), identity: await loadIdentity(db) }), [open])
  const [busy, setBusy] = useState(false)
  const lines = data.data ? agreementLines(data.data.s, investor.name) : []

  const download = async () => {
    if (!data.data) return
    setBusy(true)
    try {
      const bytes = await buildAgreementPdf(data.data.identity, data.data.s, investor.name, todayStr())
      const ok = await saveBinaryFile(`ringkasan-kesepakatan-${investor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'investor'}.pdf`, bytes, 'application/pdf')
      if (ok) toast('PDF ringkasan kesepakatan disimpan.')
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title="Ringkasan kesepakatan" width="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose}>Tutup</Button>
          <Button variant="primary" loading={busy} disabled={!data.data} onClick={download}><Download className="size-4" aria-hidden="true" /> Unduh PDF</Button>
        </>
      }
    >
      <ol className="flex list-decimal flex-col gap-2 pl-5">
        {lines.map((l, i) => <li key={i}>{l}</li>)}
      </ol>
      <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn-text">{AGREEMENT_DISCLAIMER}</p>
      <p className="mt-2 text-[13px] text-muted">Angkanya mengikuti Pengaturan Investor. Ubah di sana kalau kesepakatan kalian berbeda.</p>
    </Dialog>
  )
}
