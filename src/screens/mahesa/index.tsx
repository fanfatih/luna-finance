import { BarChart3, CalendarDays, FolderOpen, LayoutDashboard, MessageSquareText, UserRoundSearch } from 'lucide-react'
import { useApp, type MahesaTab } from '@/app/context'
import { SidebarLayout } from '@/components/Shell'
import { Caption } from './Caption'
import { Documentation } from './Documentation'
import { Insight } from './Insight'
import { Inquiry } from './Inquiry'
import { Konten } from './Konten'
import { Ringkasan } from './Ringkasan'

const ITEMS: { id: MahesaTab; label: string; icon: React.ReactNode }[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: <LayoutDashboard className="size-4" /> },
  { id: 'konten', label: 'Konten', icon: <CalendarDays className="size-4" /> },
  { id: 'dokumentasi', label: 'Dokumentasi', icon: <FolderOpen className="size-4" /> },
  { id: 'caption', label: 'Caption dan hashtag', icon: <MessageSquareText className="size-4" /> },
  { id: 'insight', label: 'Insight', icon: <BarChart3 className="size-4" /> },
  { id: 'inquiry', label: 'Inquiry', icon: <UserRoundSearch className="size-4" /> },
]

export function Mahesa({ tab }: { tab: MahesaTab }) {
  const { go } = useApp()
  return (
    <SidebarLayout items={ITEMS} active={tab} onSelect={(id) => go({ name: 'mahesa', tab: id as MahesaTab })}>
      {tab === 'ringkasan' && <Ringkasan />}
      {tab === 'konten' && <Konten />}
      {tab === 'dokumentasi' && <Documentation />}
      {tab === 'caption' && <Caption />}
      {tab === 'insight' && <Insight />}
      {tab === 'inquiry' && <Inquiry />}
    </SidebarLayout>
  )
}
