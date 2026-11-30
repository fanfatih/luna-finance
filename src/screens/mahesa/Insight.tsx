import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import {
  Button, Card, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, PageHeader, Table, TD, TH, useToast,
} from '@/components/ui'
import { deleteWeekly, listPostedInMonth, listWeekly, type Post, type Weekly } from '@/db/mahesa'
import { formatShort, todayStr } from '@/lib/date'
import {
  engagementRate, followerChanges, hasInsight, interactions, platformLabel, postFormatLabel, weekLabel,
} from '@/lib/mahesa'
import { errText } from '@/lib/reminders'
import { MonthNav } from '@/screens/momentum/parts'
import { InsightDialog, WeeklyDialog } from './dialogs'
import { num, pct } from './parts'

export function Insight() {
  const { db, bump } = useApp()
  const toast = useToast()
  const [ym, setYm] = useState(todayStr().slice(0, 7))
  const [post, setPost] = useState<Post | null>(null)
  const [postOpen, setPostOpen] = useState(false)
  const [week, setWeek] = useState<Weekly | null>(null)
  const [weekOpen, setWeekOpen] = useState(false)
  const [del, setDel] = useState<Weekly | null>(null)
  const data = useAsync(async () => ({ posts: await listPostedInMonth(db, ym), weekly: await listWeekly(db, 40) }), [ym])

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const posts = data.data?.posts ?? []
  const weekly = data.data?.weekly ?? []
  const changes = followerChanges(weekly)

  const filled = posts.filter(hasInsight)
  const totalViews = filled.reduce((a, p) => a + (p.views ?? 0), 0)
  const rates = filled.map(engagementRate).filter((r): r is number => r !== null)
  const avgRate = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null

  return (
    <div>
      <PageHeader
        title="Insight"
        subtitle="Angka disalin manual dari insight TikTok dan Instagram. Tidak ada koneksi otomatis ke akun."
        actions={<Button onClick={() => { setWeek(null); setWeekOpen(true) }}><Plus className="size-4" aria-hidden="true" /> Catatan mingguan</Button>}
      />

      <section aria-labelledby="ins-post" className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="ins-post" className="text-lg font-semibold">Per konten</h2>
          <MonthNav month={ym} onChange={setYm} />
        </div>

        {posts.length === 0 ? (
          <EmptyState
            title="Belum ada konten terposting bulan ini"
            body="Konten yang sudah ditandai terposting di bulan ini muncul di sini, lalu angka insight-nya bisa diisi."
          />
        ) : (
          <>
            <div className="mb-3 grid gap-3 sm:grid-cols-3">
              <Card className="p-4">
                <p className="text-muted">Konten terposting</p>
                <span className="num mt-1 block text-2xl font-semibold">{posts.length}</span>
                <p className="mt-1 text-[13px] text-muted">{filled.length} sudah diisi insight-nya.</p>
              </Card>
              <Card className="p-4">
                <p className="text-muted">Total tayangan</p>
                <span className="num mt-1 block text-2xl font-semibold">{filled.length ? num(totalViews) : '-'}</span>
                <p className="mt-1 text-[13px] text-muted">Dari konten yang angkanya sudah diisi.</p>
              </Card>
              <Card className="p-4">
                <p className="text-muted">Rata-rata interaksi</p>
                <span className="num mt-1 block text-2xl font-semibold">{pct(avgRate)}</span>
                <p className="mt-1 text-[13px] text-muted">Interaksi dibagi jangkauan, atau tayangan bila jangkauan kosong.</p>
              </Card>
            </div>
            <Table label="Insight per konten">
              <thead>
                <tr>
                  <TH>Konten</TH>
                  <TH right>Tayangan</TH>
                  <TH right>Jangkauan</TH>
                  <TH right>Interaksi</TH>
                  <TH right>Persen interaksi</TH>
                  <TH right><span className="sr-only">Aksi</span></TH>
                </tr>
              </thead>
              <tbody>
                {posts.map((p) => {
                  const has = hasInsight(p)
                  return (
                    <tr key={p.id}>
                      <TD className="max-w-72">
                        <span className="block truncate font-medium">{p.title}</span>
                        <span className="block truncate text-[13px] text-muted">
                          {platformLabel(p.platform)}, {postFormatLabel(p.format)}. {p.post_date ? formatShort(p.post_date) : ''}
                        </span>
                      </TD>
                      <TD right className="num">{num(p.views)}</TD>
                      <TD right className="num">{num(p.reach)}</TD>
                      <TD right className="num">{has ? num(interactions(p)) : '-'}</TD>
                      <TD right className="num">{pct(engagementRate(p))}</TD>
                      <TD right>
                        <Button size="sm" aria-label={`${has ? 'Ubah' : 'Isi'} insight ${p.title}`} onClick={() => { setPost(p); setPostOpen(true) }}>
                          {has ? 'Ubah angka' : 'Isi angka'}
                        </Button>
                      </TD>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </>
        )}
      </section>

      <section aria-labelledby="ins-week">
        <h2 id="ins-week" className="mb-3 text-lg font-semibold">Akun per minggu</h2>
        {weekly.length === 0 ? (
          <EmptyState
            title="Belum ada catatan mingguan"
            body="Catat jumlah pengikut dan jangkauan akun seminggu sekali, misalnya tiap Senin, untuk melihat perkembangannya."
            action={<Button variant="primary" onClick={() => { setWeek(null); setWeekOpen(true) }}>Catat minggu ini</Button>}
          />
        ) : (
          <Table label="Catatan akun per minggu">
            <thead>
              <tr>
                <TH>Minggu</TH>
                <TH>Platform</TH>
                <TH right>Pengikut</TH>
                <TH right>Perubahan</TH>
                <TH right>Jangkauan</TH>
                <TH right><span className="sr-only">Aksi</span></TH>
              </tr>
            </thead>
            <tbody>
              {weekly.map((w) => {
                const ch = changes.get(w.id) ?? null
                return (
                  <tr key={w.id}>
                    <TD>
                      <span className="block">{weekLabel(w.week_start)}</span>
                      {w.note && <span className="block max-w-64 truncate text-[13px] text-muted">{w.note}</span>}
                    </TD>
                    <TD>{platformLabel(w.platform)}</TD>
                    <TD right className="num">{num(w.followers)}</TD>
                    <TD right className="num">{ch === null ? '-' : `${ch > 0 ? '+' : ''}${num(ch)}`}</TD>
                    <TD right className="num">{num(w.reach)}</TD>
                    <TD right>
                      <span className="flex justify-end">
                        <IconButton label={`Ubah catatan ${platformLabel(w.platform)} ${weekLabel(w.week_start)}`} className="size-8" onClick={() => { setWeek(w); setWeekOpen(true) }}>
                          <Pencil className="size-4" aria-hidden="true" />
                        </IconButton>
                        <IconButton label={`Hapus catatan ${platformLabel(w.platform)} ${weekLabel(w.week_start)}`} className="size-8" onClick={() => setDel(w)}>
                          <Trash2 className="size-4" aria-hidden="true" />
                        </IconButton>
                      </span>
                    </TD>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </section>

      <InsightDialog open={postOpen} onClose={() => setPostOpen(false)} post={post} />
      <WeeklyDialog open={weekOpen} onClose={() => setWeekOpen(false)} weekly={week} />
      <ConfirmDialog
        open={!!del} onClose={() => setDel(null)} danger confirmLabel="Hapus catatan"
        title="Hapus catatan mingguan?" body={del ? `Catatan ${platformLabel(del.platform)} untuk minggu ${weekLabel(del.week_start)} dihapus.` : ''}
        onConfirm={async () => {
          if (!del) return
          try {
            await deleteWeekly(db, del.id)
            bump()
            toast('Catatan dihapus.')
          } catch (e) {
            toast(errText(e), 'error')
          }
          setDel(null)
        }}
      />
    </div>
  )
}
