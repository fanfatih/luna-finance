import { useEffect, useState } from 'react'
import { useApp, useAsync } from '@/app/context'
import { Button, Card, ErrorState, Field, Input, Loading, NominalInput, PageHeader, useToast } from '@/components/ui'
import { loadInvestorSettings, saveInvestorSettings } from '@/db/investor'
import { DEFAULT_INVESTOR_SETTINGS, parsePercentBp, pctLabel, validateInvestorSettings, type InvestorSettings } from '@/lib/investor'
import { rupiah } from '@/lib/money'
import { errText } from '@/lib/reminders'

interface Form {
  manager: string; managerN: number | null
  threshold: string; thresholdN: number | null
  low: string; high: string
  calcDay: string; notice: string
  deposit: string; depositN: number | null
}

const toForm = (s: InvestorSettings): Form => ({
  manager: String(s.managerCapital), managerN: s.managerCapital,
  threshold: String(s.threshold), thresholdN: s.threshold,
  low: pctLabel(s.rateLowBp).replace('%', ''), high: pctLabel(s.rateHighBp).replace('%', ''),
  calcDay: String(s.calcDay), notice: String(s.noticeDays),
  deposit: String(s.defaultDeposit), depositN: s.defaultDeposit,
})

const int = (raw: string): number | null => (/^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : null)

export function Pengaturan() {
  const { db, bump } = useApp()
  const toast = useToast()
  const data = useAsync(() => loadInvestorSettings(db), [])
  const [f, setF] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (data.data) setF(toForm(data.data)) }, [data.data])

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (!f) return <Loading />

  const parsed = (): InvestorSettings | null => {
    const low = parsePercentBp(f.low)
    const high = parsePercentBp(f.high)
    const calcDay = int(f.calcDay)
    const notice = int(f.notice)
    if (f.managerN === null || f.thresholdN === null || f.depositN === null || low === null || high === null || calcDay === null || notice === null) return null
    return { managerCapital: f.managerN, threshold: f.thresholdN, rateLowBp: low, rateHighBp: high, calcDay, noticeDays: notice, defaultDeposit: f.depositN }
  }
  const s = parsed()
  const invalid = s ? validateInvestorSettings(s) : 'Ada isian yang belum terbaca. Cek kolom yang bertanda merah.'

  const save = async () => {
    if (!s) return
    setBusy(true)
    setError(null)
    try {
      await saveInvestorSettings(db, s)
      bump()
      toast('Pengaturan investor disimpan. Berlaku untuk hitungan berikutnya.')
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x))

  return (
    <div>
      <PageHeader title="Pengaturan investor" subtitle="Angka kesepakatan yang dipakai hitungan bagi hasil. Semua bisa diubah kalau kesepakatan kalian berubah." />
      <Card className="max-w-2xl p-5">
        <div className="flex flex-col gap-4">
          <NominalInput label="Modal pengelola" value={f.manager} onChange={(raw, n) => setF((x) => (x ? { ...x, manager: raw, managerN: n } : x))} />
          <NominalInput label="Batas profit tingkat 1" value={f.threshold} onChange={(raw, n) => setF((x) => (x ? { ...x, threshold: raw, thresholdN: n } : x))} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Persen sampai batas (tingkat 1)" htmlFor="ps-low" hint="Contoh: 30 atau 37,5" error={parsePercentBp(f.low) === null ? 'Isi angka 0 sampai 100.' : null}>
              <Input id="ps-low" inputMode="decimal" value={f.low} onChange={(e) => set('low', e.target.value)} />
            </Field>
            <Field label="Persen di atas batas (tingkat 2)" htmlFor="ps-high" hint="Contoh: 40" error={parsePercentBp(f.high) === null ? 'Isi angka 0 sampai 100.' : null}>
              <Input id="ps-high" inputMode="decimal" value={f.high} onChange={(e) => set('high', e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal hitung tiap bulan" htmlFor="ps-day" hint="Di bulan yang lebih pendek dipakai hari terakhir bulan." error={int(f.calcDay) === null ? 'Isi angka 1 sampai 31.' : null}>
              <Input id="ps-day" inputMode="numeric" value={f.calcDay} onChange={(e) => set('calcDay', e.target.value)} />
            </Field>
            <Field label="Pemberitahuan tarik dana (hari)" htmlFor="ps-notice" hint="Dasar usulan tanggal berlaku penarikan." error={int(f.notice) === null ? 'Isi angka hari.' : null}>
              <Input id="ps-notice" inputMode="numeric" value={f.notice} onChange={(e) => set('notice', e.target.value)} />
            </Field>
          </div>
          <NominalInput label="Usulan setoran bulanan" allowEmpty value={f.deposit} onChange={(raw, n) => setF((x) => (x ? { ...x, deposit: raw, depositN: n } : x))} />
          {s && invalid && <p role="alert" className="text-danger-text">{invalid}</p>}
          {error && <p role="alert" className="text-danger-text">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" loading={busy} disabled={!s || !!invalid} onClick={save}>Simpan</Button>
            <Button onClick={() => setF(toForm(DEFAULT_INVESTOR_SETTINGS))}>Isi dengan kesepakatan awal</Button>
          </div>
        </div>
      </Card>
      <p className="mt-4 max-w-2xl text-[13px] text-muted">
        Kesepakatan awal: modal pengelola {rupiah(DEFAULT_INVESTOR_SETTINGS.managerCapital)}, {pctLabel(DEFAULT_INVESTOR_SETTINGS.rateLowBp)} sampai {rupiah(DEFAULT_INVESTOR_SETTINGS.threshold)} dan {pctLabel(DEFAULT_INVESTOR_SETTINGS.rateHighBp)} di atasnya, hitung tanggal {DEFAULT_INVESTOR_SETTINGS.calcDay}.
        Hitungan yang sudah ditandai terkirim memakai angka saat dikirim, jadi tidak ikut berubah.
      </p>
    </div>
  )
}
