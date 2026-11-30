import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Badge, Button, Card, EmptyState, ErrorState, Loading, PageHeader, Stagger, StaggerItem } from '@/components/ui'
import { mahesaDashboard } from '@/db/mahesa'
import { diffDays, formatDate, todayStr } from '@/lib/date'
import { platformLabel, POST_STAGES, postFormatLabel, weekLabel } from '@/lib/mahesa'
import { InquiryDialog, PostDialog } from './dialogs'
import { daysText, num, PostStageBadge, postWhen } from './parts'

export function Ringkasan() {
  const { db, go } = useApp()
  const today = todayStr()
  const [postOpen, setPostOpen] = useState(false)
  const [inqOpen, setInqOpen] = useState(false)
  const data = useAsync(() => mahesaDashboard(db, today), [today])

  if (data.loading && !data.data) return <Loading />
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (!data.data) return null
  const d = data.data

  const inProgress = Object.values(d.pipeline).reduce((a, b) => a + b, 0)
  const empty =
    d.weekPlanned === 0 && d.late.length === 0 && d.upcoming.length === 0 && inProgress === 0 &&
    d.inquiryActive === 0 && d.dealsTotal === 0 && d.latestWeekly.length === 0

  return (
    <div>
      <PageHeader
        title="Mahesa"
        subtitle={`Minggu ${weekLabel(d.weekStart)}. Konten TikTok dan Instagram serta calon klien dari WhatsApp.`}
        actions={
          <>
            <Button onClick={() => setInqOpen(true)}><Plus className="size-4" aria-hidden="true" /> Inquiry baru</Button>
            <Button variant="primary" onClick={() => setPostOpen(true)}><Plus className="size-4" aria-hidden="true" /> Konten baru</Button>
          </>
        }
      />

      {empty ? (
        <EmptyState
          title="Belum ada konten"
          body="Mulai dari ide konten di tab Konten, lalu geser tahapnya sampai terposting. Calon klien yang tanya lewat WhatsApp dicatat di tab Inquiry."
          action={<Button variant="primary" onClick={() => setPostOpen(true)}>Catat ide pertama</Button>}
        />
      ) : (
        <Stagger>
          <StaggerItem>
            <section aria-label="Ringkasan minggu ini" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-5">
                <p className="text-muted">Terposting minggu ini</p>
                <span className="num mt-1 block text-2xl font-semibold">{d.weekPosted} dari {d.weekPlanned}</span>
                <p className="mt-1 text-[13px] text-muted">Konten yang jadwalnya jatuh minggu ini.</p>
              </Card>
              <Card className="p-5">
                <p className="text-muted">Konten dalam proses</p>
                <span className="num mt-1 block text-2xl font-semibold">{inProgress}</span>
                <p className="mt-1 text-[13px] text-muted">{d.late.length > 0 ? `${d.late.length >= 5 ? 'Lebih dari 4' : d.late.length} sudah lewat jadwal.` : 'Belum ada yang lewat jadwal.'}</p>
              </Card>
              <Card className="p-5">
                <p className="text-muted">Inquiry berjalan</p>
                <span className="num mt-1 block text-2xl font-semibold">{d.inquiryActive}</span>
                <p className="mt-1 text-[13px] text-muted">{d.followUps.length > 0 ? `${d.followUps.length} perlu follow up.` : 'Tidak ada yang perlu follow up.'}</p>
              </Card>
              <Card className="p-5">
                <p className="text-muted">Deal</p>
                <span className="num mt-1 block text-2xl font-semibold">{d.dealsTotal}</span>
                <p className="mt-1 text-[13px] text-muted">Seluruh inquiry yang berakhir deal.</p>
              </Card>
            </section>
          </StaggerItem>

          <StaggerItem>
            <div className="grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="mah-jadwal">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="mah-jadwal" className="text-lg font-semibold">Jadwal terdekat</h2>
                  <Button size="sm" onClick={() => go({ name: 'mahesa', tab: 'konten' })}>Kalender konten</Button>
                </div>
                {d.late.length === 0 && d.upcoming.length === 0 ? (
                  <Card className="p-5"><p className="text-muted">Tidak ada jadwal dalam 7 hari ke depan. Isi tanggal posting di konten supaya muncul di sini.</p></Card>
                ) : (
                  <Card>
                    <ul className="divide-y divide-line">
                      {[...d.late, ...d.upcoming].map((p) => {
                        const days = diffDays(today, p.post_date!)
                        return (
                          <li key={p.id}>
                            <button
                              type="button"
                              onClick={() => go({ name: 'mahesa', tab: 'konten' })}
                              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium">{p.title}</span>
                                <span className="block truncate text-[13px] text-muted">
                                  {platformLabel(p.platform)}, {postFormatLabel(p.format)}. {postWhen(p.post_date, p.post_time)}
                                </span>
                              </span>
                              <span className="flex shrink-0 flex-col items-end gap-1">
                                <PostStageBadge stage={p.stage} />
                                {days < 0 ? <Badge tone="danger">{daysText(days)}</Badge> : <span className="text-[13px] text-muted">{daysText(days)}</span>}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </Card>
                )}
              </section>

              <section aria-labelledby="mah-followup">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="mah-followup" className="text-lg font-semibold">Perlu follow up</h2>
                  <Button size="sm" onClick={() => go({ name: 'mahesa', tab: 'inquiry' })}>Semua inquiry</Button>
                </div>
                {d.followUps.length === 0 ? (
                  <Card className="p-5"><p className="text-muted">Tidak ada calon klien yang jadwal follow up-nya sudah tiba.</p></Card>
                ) : (
                  <Card>
                    <ul className="divide-y divide-line">
                      {d.followUps.map((i) => {
                        const days = diffDays(today, i.follow_up!)
                        return (
                          <li key={i.id}>
                            <button
                              type="button"
                              onClick={() => go({ name: 'mahesa', tab: 'inquiry' })}
                              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium">{i.name}</span>
                                <span className="block truncate text-[13px] text-muted">
                                  {i.interest ?? 'Kebutuhan belum dicatat'}{i.event_date ? `. Acara ${formatDate(i.event_date)}` : ''}
                                </span>
                              </span>
                              <Badge tone={days < 0 ? 'danger' : 'warn'}>{days < 0 ? daysText(days) : 'Hari ini'}</Badge>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </Card>
                )}
              </section>
            </div>
          </StaggerItem>

          <StaggerItem>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <section aria-labelledby="mah-alur">
                <h2 id="mah-alur" className="mb-3 text-lg font-semibold">Alur konten</h2>
                <Card>
                  <ul className="divide-y divide-line">
                    {POST_STAGES.filter((s) => s.id !== 'terposting').map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <span>{s.label}</span>
                        <span className="num font-medium">{d.pipeline[s.id] ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>

              <section aria-labelledby="mah-akun">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="mah-akun" className="text-lg font-semibold">Pengikut terakhir dicatat</h2>
                  <Button size="sm" onClick={() => go({ name: 'mahesa', tab: 'insight' })}>Insight</Button>
                </div>
                {d.latestWeekly.length === 0 ? (
                  <Card className="p-5"><p className="text-muted">Belum ada catatan akun. Isi jumlah pengikut tiap minggu di tab Insight untuk melihat perkembangannya.</p></Card>
                ) : (
                  <Card>
                    <ul className="divide-y divide-line">
                      {d.latestWeekly.map(({ weekly, change }) => (
                        <li key={weekly.id} className="flex items-center gap-3 px-4 py-3">
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{platformLabel(weekly.platform)}</span>
                            <span className="block truncate text-[13px] text-muted">Minggu {weekLabel(weekly.week_start)}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end">
                            <span className="num font-medium">{num(weekly.followers)}</span>
                            <span className="num text-[13px] text-muted">
                              {change === null ? 'Belum ada pembanding' : `${change > 0 ? '+' : ''}${num(change)} dari catatan sebelumnya`}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </section>
            </div>
          </StaggerItem>
        </Stagger>
      )}

      <PostDialog open={postOpen} onClose={() => setPostOpen(false)} onSaved={() => go({ name: 'mahesa', tab: 'konten' })} />
      <InquiryDialog open={inqOpen} onClose={() => setInqOpen(false)} />
    </div>
  )
}
