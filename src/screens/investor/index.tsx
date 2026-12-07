import { useEffect, useState } from 'react'
import { FileText, LayoutDashboard, PiggyBank, Settings2, TrendingUp, Wallet } from 'lucide-react'
import { useApp, useAsync, type InvestorTab } from '@/app/context'
import { SidebarLayout } from '@/components/Shell'
import { Button, EmptyState, ErrorState, Loading, Select } from '@/components/ui'
import { listInvestors, type Investor as InvestorRow } from '@/db/investor'
import { BagiHasil } from './BagiHasil'
import { Dana } from './Dana'
import { InvestorDialog } from './dialogs'
import { Laporan } from './Laporan'
import { Pengaturan } from './Pengaturan'
import { Ringkasan } from './Ringkasan'

const ITEMS: { id: InvestorTab; label: string; icon: React.ReactNode }[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: <LayoutDashboard className="size-4" /> },
  { id: 'dana', label: 'Setoran dan penarikan', icon: <Wallet className="size-4" /> },
  { id: 'bagihasil', label: 'Bagi hasil', icon: <TrendingUp className="size-4" /> },
  { id: 'laporan', label: 'Laporan', icon: <FileText className="size-4" /> },
  { id: 'pengaturan', label: 'Pengaturan', icon: <Settings2 className="size-4" /> },
]

export function Investor({ tab }: { tab: InvestorTab }) {
  const { db, go } = useApp()
  const list = useAsync(() => listInvestors(db), [])
  return <InvestorBody tab={tab} go={(t) => go({ name: 'investor', tab: t })} list={list} />
}

function InvestorBody({
  tab, go, list,
}: { tab: InvestorTab; go: (t: InvestorTab) => void; list: ReturnType<typeof useAsync<InvestorRow[]>> }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const rows = list.data ?? []
  const current = rows.find((i) => i.id === picked) ?? rows[0] ?? null

  useEffect(() => {
    if (current && picked !== current.id) setPicked(current.id)
  }, [current, picked])

  let body: React.ReactNode
  if (tab === 'pengaturan') {
    body = <Pengaturan />
  } else if (list.error) {
    body = <ErrorState message={list.error} onRetry={list.reload} />
  } else if (list.loading && !list.data) {
    body = <Loading />
  } else if (!current) {
    body = (
      <EmptyState
        title="Belum ada investor"
        body="Catat investor dulu, lalu setoran, penarikan, dan bagi hasil bulanannya muncul di sini. Semua data ini hanya tersimpan di perangkat dan cadangan milikmu."
        action={<Button variant="primary" onClick={() => setAddOpen(true)}><PiggyBank className="size-4" aria-hidden="true" /> Tambah investor</Button>}
      />
    )
  } else {
    body = (
      <div>
        {rows.length > 1 && (
          <div className="mb-4 flex items-center gap-2">
            <label htmlFor="inv-pick" className="text-[13px] font-medium">Investor</label>
            <Select id="inv-pick" className="max-w-64" value={current.id} onChange={(e) => setPicked(e.target.value)}>
              {rows.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select>
          </div>
        )}
        {tab === 'ringkasan' && <Ringkasan investor={current} onAdd={() => setAddOpen(true)} onPick={setPicked} />}
        {tab === 'dana' && <Dana investor={current} />}
        {tab === 'bagihasil' && <BagiHasil investor={current} />}
        {tab === 'laporan' && <Laporan investor={current} />}
      </div>
    )
  }

  return (
    <SidebarLayout items={ITEMS} active={tab} onSelect={(id) => go(id as InvestorTab)}>
      {body}
      <InvestorDialog open={addOpen} onClose={() => setAddOpen(false)} investor={null} onSaved={(id) => { setPicked(id); list.reload() }} />
    </SidebarLayout>
  )
}
