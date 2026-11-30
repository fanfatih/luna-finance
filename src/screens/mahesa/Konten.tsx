import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import {
  Badge, Button, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, PageHeader, Segmented, Select, Table, TD, TH, useToast,
} from '@/components/ui'
import { deletePost, listAllPosts, listPillars, setPostStage, type Post } from '@/db/mahesa'
import { addDays, formatDateLong, monthLabel, toDateStr, todayStr } from '@/lib/date'
import { platformLabel, PLATFORMS, postFormatLabel, POST_STAGES } from '@/lib/mahesa'
import { errText } from '@/lib/reminders'
import { cn } from '@/lib/cn'
import { MonthNav } from '@/screens/momentum/parts'
import { PillarsDialog, PostDialog } from './dialogs'
import { PostStageBadge, postWhen } from './parts'

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

function monthGrid(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const offset = (first.getDay() + 6) % 7
  const days = new Date(y, m, 0).getDate()
  const weeks = Math.ceil((offset + days) / 7)
  const start = addDays(toDateStr(first), -offset)
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))
}

const isLate = (p: Post, today: string) => p.stage !== 'terposting' && p.post_date !== null && p.post_date < today

export function Konten() {
  const { db, bump } = useApp()
  const toast = useToast()
  const today = todayStr()
  const [view, setView] = useState<'kalender' | 'daftar'>('kalender')
  const [ym, setYm] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const [pillar, setPillar] = useState('')
  const [platform, setPlatform] = useState('')
  const [stage, setStage] = useState('')
  const [edit, setEditState] = useState<{ post?: Post; date?: string }>({})
  const [editOpen, setEditOpen] = useState(false)
  const setEdit = (e: { post?: Post; date?: string } | null) => {
    if (e) setEditState(e)
    setEditOpen(e !== null)
  }
  const [del, setDel] = useState<Post | null>(null)
  const [pillarsOpen, setPillarsOpen] = useState(false)

  const data = useAsync(async () => ({ posts: await listAllPosts(db), pillars: await listPillars(db) }), [])
  const cells = useMemo(() => monthGrid(ym), [ym])

  // Ganti bulan: tanggal terpilih ikut pindah ke bulan itu supaya panel hari tidak kosong makna.
  useEffect(() => {
    if (!selected.startsWith(ym)) setSelected(today.startsWith(ym) ? today : `${ym}-01`)
    // hanya saat bulan berganti
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ym])

  const all = data.data?.posts ?? []
  const posts = all.filter((p) => (!pillar || p.pillar_id === pillar) && (!platform || p.platform === platform) && (!stage || p.stage === stage))
  const byDate = useMemo(() => {
    const m = new Map<string, Post[]>()
    for (const p of posts) if (p.post_date) m.set(p.post_date, [...(m.get(p.post_date) ?? []), p])
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data, pillar, platform, stage])
  const dayPosts = byDate.get(selected) ?? []

  const changeStage = async (p: Post, next: string) => {
    try {
      await setPostStage(db, p.id, next)
      bump()
      toast(next === 'terposting' ? 'Ditandai terposting.' : `Tahap diubah ke ${POST_STAGES.find((s) => s.id === next)?.label.toLowerCase()}.`)
    } catch (e) {
      toast(errText(e), 'error')
    }
  }

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const pillars = data.data?.pillars ?? []

  const groups = (() => {
    const g = new Map<string, { name: string; posts: Post[] }>()
    for (const p of posts) {
      const key = p.pillar_id ?? ''
      if (!g.has(key)) g.set(key, { name: p.pillar_name ?? 'Tanpa pilar', posts: [] })
      g.get(key)!.posts.push(p)
    }
    return [...g.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[1].name.localeCompare(b[1].name, 'id'))).map(([, v]) => v)
  })()

  const actions = (p: Post) => (
    <span className="flex justify-end">
      <IconButton label={`Ubah ${p.title}`} className="size-8" onClick={() => setEdit({ post: p })}><Pencil className="size-4" aria-hidden="true" /></IconButton>
      <IconButton label={`Hapus ${p.title}`} className="size-8" onClick={() => setDel(p)}><Trash2 className="size-4" aria-hidden="true" /></IconButton>
    </span>
  )

  return (
    <div>
      <PageHeader
        title="Konten"
        subtitle="Dari ide sampai terposting, per pilar dan platform. Pengingat H-1 dan hari H muncul jam 09.00."
        actions={
          <>
            <Button onClick={() => setPillarsOpen(true)}>Pilar</Button>
            <Button variant="primary" onClick={() => setEdit({ date: view === 'kalender' ? selected : undefined })}>
              <Plus className="size-4" aria-hidden="true" /> Tambah konten
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Segmented
          label="Tampilan" value={view} onChange={setView}
          options={[{ value: 'kalender', label: 'Kalender' }, { value: 'daftar', label: 'Daftar' }]}
        />
        <Select aria-label="Filter pilar" value={pillar} onChange={(e) => setPillar(e.target.value)} className="w-44">
          <option value="">Semua pilar</option>
          {pillars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select aria-label="Filter platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className="w-48">
          <option value="">Semua platform</option>
          {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
        <Select aria-label="Filter tahap" value={stage} onChange={(e) => setStage(e.target.value)} className="w-44">
          <option value="">Semua tahap</option>
          {POST_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </div>

      {all.length === 0 ? (
        <EmptyState
          title="Belum ada konten"
          body="Catat ide dulu, tanggalnya bisa menyusul. Konten yang sudah punya tanggal muncul di kalender, dan pengingat H-1 jalan sendiri."
          action={<Button variant="primary" onClick={() => setEdit({})}>Catat ide pertama</Button>}
        />
      ) : view === 'kalender' ? (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <MonthNav month={ym} onChange={setYm} />
            <Button size="sm" onClick={() => { setYm(today.slice(0, 7)); setSelected(today) }}>Hari ini</Button>
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <section aria-label={`Kalender konten ${monthLabel(ym)}`}>
              <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line">
                {WEEKDAYS.map((d) => (
                  <div key={d} className="bg-surface px-2 py-1.5 text-center text-[12px] font-medium text-muted">{d}</div>
                ))}
                {cells.map((d) => {
                  const inMonth = d.startsWith(ym)
                  const list = byDate.get(d) ?? []
                  const isSel = d === selected
                  return (
                    <button
                      key={d} type="button"
                      onClick={() => setSelected(d)}
                      onDoubleClick={() => setEdit({ date: d })}
                      aria-pressed={isSel}
                      aria-label={`${formatDateLong(d)}, ${list.length ? `${list.length} konten` : 'tidak ada konten'}`}
                      className={cn(
                        'flex min-h-24 flex-col gap-1 p-1.5 text-left transition-colors duration-150 focus-visible:z-10',
                        inMonth ? 'bg-bg hover:bg-subtle' : 'bg-surface text-muted hover:bg-subtle',
                        isSel && 'z-[1] outline-2 -outline-offset-2 outline-accent-text',
                      )}
                    >
                      <span className={cn('num flex size-6 items-center justify-center rounded-full text-[13px] font-medium', d === today && 'bg-accent text-white')}>
                        {Number(d.slice(8))}
                      </span>
                      {list.slice(0, 3).map((p) => (
                        <span
                          key={p.id}
                          className={cn(
                            'truncate rounded px-1.5 py-0.5 text-[12px] leading-tight',
                            p.stage === 'terposting' ? 'bg-success-soft text-success-text' : isLate(p, today) ? 'bg-danger-soft text-danger-text' : 'bg-subtle text-fg',
                          )}
                        >
                          {p.title}
                        </span>
                      ))}
                      {list.length > 3 && <span className="px-1 text-[12px] text-muted">+{list.length - 3} lagi</span>}
                    </button>
                  )
                })}
              </div>
            </section>

            <aside aria-label="Konten hari terpilih" className="h-fit rounded-xl border border-line bg-bg p-4 shadow-card">
              <h3 className="text-[15px] font-semibold">{formatDateLong(selected)}</h3>
              {dayPosts.length === 0 ? (
                <p className="mt-3 text-muted">Belum ada konten di tanggal ini.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {dayPosts.map((p) => (
                    <li key={p.id} className="rounded-lg border border-line p-3">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium break-words">{p.title}</p>
                          <p className="mt-0.5 text-[13px] text-muted">
                            {platformLabel(p.platform)}, {postFormatLabel(p.format)}{p.post_time ? `, ${p.post_time}` : ''}
                          </p>
                          <p className="mt-0.5 text-[13px] text-muted">{p.pillar_name ?? 'Tanpa pilar'}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <PostStageBadge stage={p.stage} />
                            {isLate(p, today) && <Badge tone="danger">Terlambat</Badge>}
                          </div>
                        </div>
                        {actions(p)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Button className="mt-3 w-full" onClick={() => setEdit({ date: selected })}><Plus className="size-4" aria-hidden="true" /> Tambah konten</Button>
            </aside>
          </div>
        </div>
      ) : posts.length === 0 ? (
        <EmptyState title="Tidak ada konten yang cocok" body="Ubah atau kosongkan filter di atas." />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.name} aria-label={`Pilar ${g.name}`}>
              <h2 className="mb-2 text-lg font-semibold">{g.name} <span className="num ml-1 text-[15px] font-normal text-muted">{g.posts.length}</span></h2>
              <Table label={`Konten pilar ${g.name}`}>
                <thead>
                  <tr>
                    <TH>Konten</TH>
                    <TH>Platform</TH>
                    <TH>Jadwal</TH>
                    <TH>Tahap</TH>
                    <TH right><span className="sr-only">Aksi</span></TH>
                  </tr>
                </thead>
                <tbody>
                  {g.posts.map((p) => (
                    <tr key={p.id}>
                      <TD className="max-w-80"><span className="block truncate font-medium">{p.title}</span></TD>
                      <TD>{platformLabel(p.platform)}, {postFormatLabel(p.format)}</TD>
                      <TD>
                        <span className="flex items-center gap-2">
                          <span>{postWhen(p.post_date, p.post_time)}</span>
                          {isLate(p, today) && <Badge tone="danger">Terlambat</Badge>}
                        </span>
                      </TD>
                      <TD>
                        <Select aria-label={`Tahap ${p.title}`} value={p.stage} onChange={(e) => changeStage(p, e.target.value)} className="h-9 w-36">
                          {POST_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </Select>
                      </TD>
                      <TD right>{actions(p)}</TD>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </section>
          ))}
        </div>
      )}

      <PostDialog
        open={editOpen} onClose={() => setEdit(null)} post={edit.post} defaultDate={edit.date}
        onSaved={() => { /* data otomatis dimuat ulang lewat bump */ }}
      />
      <PillarsDialog open={pillarsOpen} onClose={() => setPillarsOpen(false)} />
      <ConfirmDialog
        open={!!del} onClose={() => setDel(null)} danger confirmLabel="Hapus konten"
        title={`Hapus ${del?.title ?? ''}?`} body="Konten ini dihapus dari kalender dan daftar. Angka insight-nya ikut hilang."
        onConfirm={async () => {
          if (!del) return
          try {
            await deletePost(db, del.id)
            bump()
            toast('Konten dihapus.')
          } catch (e) {
            toast(errText(e), 'error')
          }
          setDel(null)
        }}
      />
    </div>
  )
}
