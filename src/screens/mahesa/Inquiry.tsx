import { useMemo, useState } from 'react'
import { CalendarClock, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, PageHeader, Segmented, Select, Table, TD, TH, useToast,
} from '@/components/ui'
import { deleteInquiry, listInquiries, setInquiryStage, type Inquiry as InquiryRow } from '@/db/mahesa'
import { diffDays, formatDate, formatShort, todayStr } from '@/lib/date'
import { followUpMessage, INQUIRY_STAGES, inquirySourceLabel, isActiveInquiry } from '@/lib/mahesa'
import { errText } from '@/lib/reminders'
import { openWhatsApp, waNumber } from '@/lib/whatsapp'
import { FollowUpDialog, InquiryDialog } from './dialogs'
import { daysText } from './parts'

type Filter = 'aktif' | 'deal' | 'batal' | 'semua'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'aktif', label: 'Berjalan' },
  { value: 'deal', label: 'Deal' },
  { value: 'batal', label: 'Batal' },
  { value: 'semua', label: 'Semua' },
]

const EMPTY: Record<Filter, { title: string; body: string }> = {
  aktif: { title: 'Tidak ada inquiry berjalan', body: 'Calon klien yang sedang tanya, menerima pricelist, atau survei muncul di sini.' },
  deal: { title: 'Belum ada yang deal', body: 'Inquiry yang tahapnya diubah ke Deal masuk ke daftar ini.' },
  batal: { title: 'Belum ada yang batal', body: 'Inquiry yang tahapnya diubah ke Batal masuk ke daftar ini.' },
  semua: { title: 'Belum ada inquiry', body: 'Catat calon klien yang tanya lewat WhatsApp supaya follow up-nya tidak terlewat.' },
}

export function Inquiry() {
  const { db, bump } = useApp()
  const toast = useToast()
  const today = todayStr()
  const [filter, setFilter] = useState<Filter>('aktif')
  const [edit, setEditState] = useState<InquiryRow | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [fu, setFuState] = useState<InquiryRow | null>(null)
  const [fuOpen, setFuOpen] = useState(false)
  const [del, setDel] = useState<InquiryRow | null>(null)
  const data = useAsync(() => listInquiries(db, 'semua'), [])

  const all = useMemo(() => data.data ?? [], [data.data])
  const active = all.filter((i) => isActiveInquiry(i.stage))
  const due = active.filter((i) => i.follow_up !== null && i.follow_up <= today)
  const deals = all.filter((i) => i.stage === 'deal')

  const rows = useMemo(() => {
    if (filter === 'semua') return all
    if (filter === 'aktif') {
      return [...active].sort((a, b) => {
        if (a.follow_up === b.follow_up) return a.name.localeCompare(b.name, 'id')
        if (a.follow_up === null) return 1
        if (b.follow_up === null) return -1
        return a.follow_up.localeCompare(b.follow_up)
      })
    }
    return all.filter((i) => i.stage === filter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, filter])

  const openEdit = (i: InquiryRow | null) => { setEditState(i); setEditOpen(true) }

  const changeStage = async (i: InquiryRow, stage: string) => {
    try {
      await setInquiryStage(db, i.id, stage)
      bump()
      toast(`${i.name} dipindah ke ${INQUIRY_STAGES.find((s) => s.id === stage)?.label.toLowerCase()}.`)
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  const whatsapp = async (i: InquiryRow) => {
    const number = waNumber(i.phone)
    if (!number) return
    try {
      const r = await openWhatsApp(number, followUpMessage(i.name))
      toast(r.withText ? 'WhatsApp dibuka dengan pesan follow up.' : 'WhatsApp dibuka. Pesannya terlalu panjang untuk dibawa, ketik manual.')
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />

  return (
    <div>
      <PageHeader
        title="Inquiry"
        subtitle="Calon klien yang tanya lewat WhatsApp, dari tanya sampai deal."
        actions={<Button variant="primary" onClick={() => openEdit(null)}><Plus className="size-4" aria-hidden="true" /> Inquiry baru</Button>}
      />

      <section aria-label="Ringkasan inquiry" className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-muted">Berjalan</p>
          <span className="num mt-1 block text-2xl font-semibold">{active.length}</span>
          <p className="mt-1 text-[13px] text-muted">Tanya, pricelist terkirim, atau survei.</p>
        </Card>
        <Card className="p-5">
          <p className="text-muted">Perlu follow up</p>
          <span className="num mt-1 block text-2xl font-semibold">{due.length}</span>
          <p className="mt-1 text-[13px] text-muted">Jadwal follow up hari ini atau sudah lewat.</p>
        </Card>
        <Card className="p-5">
          <p className="text-muted">Deal</p>
          <span className="num mt-1 block text-2xl font-semibold">{deals.length}</span>
          <p className="mt-1 text-[13px] text-muted">Seluruh inquiry yang berakhir deal.</p>
        </Card>
      </section>

      <div className="mb-4">
        <Segmented label="Tampilkan" value={filter} onChange={setFilter} options={FILTERS} />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={(all.length === 0 ? EMPTY.semua : EMPTY[filter]).title} body={(all.length === 0 ? EMPTY.semua : EMPTY[filter]).body}
          action={all.length === 0 ? <Button variant="primary" onClick={() => openEdit(null)}>Catat inquiry pertama</Button> : undefined}
        />
      ) : (
        <Table label="Daftar inquiry">
          <thead>
            <tr>
              <TH>Calon klien</TH>
              <TH>Acara</TH>
              <TH>Tahap</TH>
              <TH>Follow up</TH>
              <TH right><span className="sr-only">Aksi</span></TH>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const days = i.follow_up ? diffDays(today, i.follow_up) : null
              const canWa = waNumber(i.phone) !== null
              return (
                <tr key={i.id}>
                  <TD className="max-w-72">
                    <span className="block truncate font-medium">{i.name}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {inquirySourceLabel(i.source)}{i.phone ? `. ${i.phone}` : ''}
                    </span>
                    {i.interest && <span className="block truncate text-[13px] text-muted">{i.interest}</span>}
                  </TD>
                  <TD>{i.event_date ? formatDate(i.event_date) : '-'}</TD>
                  <TD>
                    <Select aria-label={`Tahap ${i.name}`} value={i.stage} onChange={(e) => changeStage(i, e.target.value)} className="h-9 w-44">
                      {INQUIRY_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                  </TD>
                  <TD>
                    {!isActiveInquiry(i.stage) || i.follow_up === null || days === null ? (
                      <span className="text-muted">-</span>
                    ) : days < 0 ? (
                      <span className="flex items-center gap-2"><span>{formatShort(i.follow_up)}</span><Badge tone="danger">Terlambat</Badge></span>
                    ) : days === 0 ? (
                      <span className="flex items-center gap-2"><span>{formatShort(i.follow_up)}</span><Badge tone="warn">Hari ini</Badge></span>
                    ) : (
                      <span title={daysText(days)}>{formatShort(i.follow_up)}</span>
                    )}
                  </TD>
                  <TD right>
                    <span className="flex justify-end">
                      <IconButton
                        label={canWa ? `WhatsApp ${i.name}` : `WhatsApp ${i.name} tidak tersedia, nomor belum valid`}
                        className="size-8" disabled={!canWa} onClick={() => whatsapp(i)}
                      >
                        <MessageCircle className="size-4" aria-hidden="true" />
                      </IconButton>
                      {isActiveInquiry(i.stage) && (
                        <IconButton label={`Jadwalkan follow up ${i.name}`} className="size-8" onClick={() => { setFuState(i); setFuOpen(true) }}>
                          <CalendarClock className="size-4" aria-hidden="true" />
                        </IconButton>
                      )}
                      <IconButton label={`Ubah ${i.name}`} className="size-8" onClick={() => openEdit(i)}><Pencil className="size-4" aria-hidden="true" /></IconButton>
                      <IconButton label={`Hapus ${i.name}`} className="size-8" onClick={() => setDel(i)}><Trash2 className="size-4" aria-hidden="true" /></IconButton>
                    </span>
                  </TD>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}

      <InquiryDialog open={editOpen} onClose={() => setEditOpen(false)} inquiry={edit} />
      <FollowUpDialog open={fuOpen} onClose={() => setFuOpen(false)} inquiry={fu} />
      <ConfirmDialog
        open={!!del} onClose={() => setDel(null)} danger confirmLabel="Hapus inquiry"
        title={`Hapus ${del?.name ?? ''}?`} body="Catatan calon klien ini dihapus dan pengingat follow up-nya berhenti."
        onConfirm={async () => {
          if (!del) return
          try {
            await deleteInquiry(db, del.id)
            bump()
            toast('Inquiry dihapus.')
          } catch (e) {
            toast(errText(e), 'error')
          }
          setDel(null)
        }}
      />
    </div>
  )
}
