import { useApp, type InvestorTab } from '@/app/context'
import { Badge } from '@/components/ui'
import { payoutStatusLabel, type PayoutStatus } from '@/lib/investor'

/** Pindah antartab Investor. */
export function useGo(): (tab: InvestorTab) => void {
  const { go } = useApp()
  return (tab) => go({ name: 'investor', tab })
}

export function StatusBadge({ status }: { status: PayoutStatus }) {
  return <Badge tone={status === 'ditambahkan' ? 'success' : status === 'dikirim' ? 'accent' : 'neutral'}>{payoutStatusLabel(status)}</Badge>
}
