import { useEffect, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, ConfirmDialog, Dialog, Field, IconButton, Input, Segmented, Select, Textarea, useToast } from '@/components/ui'
import {
  deletePillar, duplicatePost, listPillars, listSnippets, saveInquiry, saveInsight, savePillar, savePost, saveSnippet, saveWeekly,
  setFollowUp, type Inquiry, type Pillar, type Post, type Snippet, type Weekly,
} from '@/db/mahesa'
import { addDays, todayStr } from '@/lib/date'
import {
  INQUIRY_SOURCES, INQUIRY_STAGES, METRIC_KEYS, METRIC_LABEL, parseCount, PLATFORMS, platformLabel, POST_FORMATS, POST_STAGES,
  SNIPPET_KINDS, type MetricKey, type SnippetKind,
} from '@/lib/mahesa'
import { errText } from '@/lib/reminders'

/* ---------- Konten ---------- */

/** Tambah atau ubah satu konten: tahap, jadwal, brief, caption, hashtag, dan link posting. */
export function PostDialog({
  open, onClose, post, defaultDate, onSaved,
}: { open: boolean; onClose: () => void; post?: Post | null; defaultDate?: string | null; onSaved?: (id: string) => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const lists = useAsync(async () => ({ pillars: await listPillars(db), captions: await listSnippets(db, 'caption'), tags: await listSnippets(db, 'hashtag') }), [open])
  const [title, setTitle] = useState('')
  const [pillarId, setPillarId] = useState('')
  const [platform, setPlatform] = useState('instagram')
  const [format, setFormat] = useState('reel')
  const [stage, setStage] = useState('ide')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [brief, setBrief] = useState('')
  const [caption, setCaption] = useState('')
  const [tags, setTags] = useState('')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setTitle(post?.title ?? ''); setPillarId(post?.pillar_id ?? ''); setPlatform(post?.platform ?? 'instagram')
    setFormat(post?.format ?? 'reel'); setStage(post?.stage ?? 'ide'); setDate(post?.post_date ?? defaultDate ?? '')
    setTime(post?.post_time ?? ''); setBrief(post?.brief ?? ''); setCaption(post?.caption ?? ''); setTags(post?.hashtags ?? '')
    setLink(post?.link ?? ''); setNote(post?.note ?? '')
  }, [open, post, defaultDate])

  const append = (current: string, add: string) => (current.trim() ? `${current.trim()}\n\n${add}` : add)
  const otherPlatform = platform === 'instagram' ? 'tiktok' : 'instagram'

  const save = async () => {
    if (!title.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const id = await savePost(db, {
        title, pillarId: pillarId || null, platform, format, stage, postDate: date || null, postTime: time || null,
        brief, caption, hashtags: tags, link, note,
      }, post?.id)
      bump()
      toast(post ? 'Konten diperbarui.' : 'Konten ditambahkan.')
      onSaved?.(id)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const duplicate = async () => {
    if (!post || busy) return
    setBusy(true)
    setError(null)
    try {
      await duplicatePost(db, post.id, otherPlatform)
      bump()
      toast(`Konten disalin ke ${platformLabel(otherPlatform)}.`)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const pillars = lists.data?.pillars ?? []
  const captions = lists.data?.captions ?? []
  const hashtags = lists.data?.tags ?? []

  return (
    <Dialog
      open={open} onClose={onClose} title={post ? 'Ubah konten' : 'Konten baru'} width="max-w-2xl"
      footer={
        <>
          {post && (
            <Button className="mr-auto" onClick={duplicate} disabled={busy}>Salin ke {platformLabel(otherPlatform)}</Button>
          )}
          <Button onClick={onClose}>Batal</Button>
          <Button variant="primary" onClick={save} loading={busy} disabled={!title.trim()}>Simpan</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Judul atau ide" htmlFor="po-title">
          <Input id="po-title" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Pilar konten" htmlFor="po-pillar" hint={pillars.length === 0 ? 'Belum ada pilar. Buat dari tombol Pilar di halaman Konten.' : undefined}>
            <Select id="po-pillar" value={pillarId} onChange={(e) => setPillarId(e.target.value)}>
              <option value="">Tanpa pilar</option>
              {pillars.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Tahap" htmlFor="po-stage">
            <Select
              id="po-stage" value={stage}
              onChange={(e) => {
                setStage(e.target.value)
                if (e.target.value === 'terposting' && !date) setDate(todayStr())
              }}
            >
              {POST_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Platform" htmlFor="po-platform">
            <Select id="po-platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </Field>
          <Field label="Format" htmlFor="po-format">
            <Select id="po-format" value={format} onChange={(e) => setFormat(e.target.value)}>
              {POST_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Tanggal posting" htmlFor="po-date" hint="Wajib untuk tahap Terjadwal dan Terposting.">
            <Input id="po-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Jam posting (opsional)" htmlFor="po-time">
            <Input id="po-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label="Brief" htmlFor="po-brief" hint="Konsep, hook, urutan adegan, atau bahan yang perlu disiapkan.">
          <Textarea id="po-brief" rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} />
        </Field>
        <Field label="Caption" htmlFor="po-caption">
          <Textarea id="po-caption" rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} />
          {captions.length > 0 && (
            <Select
              aria-label="Sisipkan dari bank caption" value=""
              onChange={(e) => {
                const s = captions.find((c) => c.id === e.target.value)
                if (s) setCaption((c) => append(c, s.body))
              }}
            >
              <option value="">Sisipkan dari bank caption</option>
              {captions.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Hashtag" htmlFor="po-tags">
          <Textarea id="po-tags" rows={2} value={tags} onChange={(e) => setTags(e.target.value)} />
          {hashtags.length > 0 && (
            <Select
              aria-label="Sisipkan dari bank hashtag" value=""
              onChange={(e) => {
                const s = hashtags.find((c) => c.id === e.target.value)
                if (s) setTags((t) => (t.trim() ? `${t.trim()} ${s.body}` : s.body))
              }}
            >
              <option value="">Sisipkan dari bank hashtag</option>
              {hashtags.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </Select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Link posting (opsional)" htmlFor="po-link" hint="Isi setelah tayang.">
            <Input id="po-link" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" placeholder="https://" />
          </Field>
          <Field label="Catatan (opsional)" htmlFor="po-note">
            <Input id="po-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Pilar ---------- */

/** Kelola daftar pilar konten: tambah, ubah nama, dan hapus yang tidak terpakai. */
export function PillarsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const list = useAsync(() => listPillars(db), [open])
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Pillar | null>(null)
  const [del, setDel] = useState<Pillar | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(''); setEditing(null); setError(null)
  }, [open])

  const save = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await savePillar(db, { name, note: editing?.note }, editing?.id)
      bump()
      list.reload()
      toast(editing ? 'Pilar diperbarui.' : 'Pilar ditambahkan.')
      setName(''); setEditing(null)
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  const pillars = list.data ?? []

  return (
    <>
      <Dialog open={open} onClose={onClose} title="Pilar konten" footer={<Button onClick={onClose}>Tutup</Button>}>
        <div className="flex flex-col gap-4">
          <p className="text-muted">Pilar adalah kelompok isi konten, misalnya edukasi, behind the scene, atau testimoni. Dipakai untuk mengelompokkan ide.</p>
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save() }}>
            <Field label={editing ? `Ubah nama pilar ${editing.name}` : 'Pilar baru'} htmlFor="pl-name" className="flex-1">
              <Input id="pl-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
            </Field>
            <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>{editing ? 'Simpan perubahan' : 'Tambah'}</Button>
            {editing && <Button type="button" onClick={() => { setEditing(null); setName(''); setError(null) }}>Batal ubah</Button>}
          </form>
          {error && <p role="alert" className="text-danger-text">{error}</p>}
          {pillars.length === 0 ? (
            <p className="text-muted">Belum ada pilar.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {pillars.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block text-[13px] text-muted">{p.posts} konten</span>
                  </span>
                  <IconButton label={`Ubah pilar ${p.name}`} onClick={() => { setEditing(p); setName(p.name); setError(null) }}>
                    <Pencil className="size-4" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`Hapus pilar ${p.name}`} onClick={() => setDel(p)}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>
      <ConfirmDialog
        open={!!del} onClose={() => setDel(null)} title="Hapus pilar?" confirmLabel="Hapus pilar" danger
        body={del ? `Pilar ${del.name} dihapus dari daftar. Pilar yang masih dipakai konten tidak bisa dihapus.` : ''}
        onConfirm={async () => {
          if (!del) return
          try {
            await deletePillar(db, del.id)
            bump()
            list.reload()
            toast('Pilar dihapus.')
          } catch (e) {
            toast(errText(e), 'error')
          }
          setDel(null)
        }}
      />
    </>
  )
}

/* ---------- Bank caption dan hashtag ---------- */

export function SnippetDialog({
  open, onClose, snippet, defaultKind,
}: { open: boolean; onClose: () => void; snippet?: Snippet | null; defaultKind: SnippetKind }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [kind, setKind] = useState<SnippetKind>(defaultKind)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setKind(snippet?.kind ?? defaultKind); setTitle(snippet?.title ?? ''); setBody(snippet?.body ?? '')
  }, [open, snippet, defaultKind])

  const save = async () => {
    if (!title.trim() || !body.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await saveSnippet(db, { kind, title, body }, snippet?.id)
      bump()
      toast(snippet ? 'Diperbarui.' : 'Disimpan ke bank.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={snippet ? 'Ubah isi bank' : 'Tambah ke bank'}
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!title.trim() || !body.trim()}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <Segmented
          label="Jenis" value={kind} onChange={setKind}
          options={SNIPPET_KINDS.map((k) => ({ value: k.id, label: k.label }))}
        />
        <Field label="Judul" htmlFor="sn-title" hint="Nama singkat supaya mudah dicari.">
          <Input id="sn-title" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        <Field label={kind === 'caption' ? 'Isi caption' : 'Isi hashtag'} htmlFor="sn-body">
          <Textarea id="sn-body" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Insight ---------- */

/** Angka insight satu konten yang sudah terposting. Kolom yang dikosongkan berarti belum diisi. */
export function InsightDialog({ open, onClose, post }: { open: boolean; onClose: () => void; post: Post | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [vals, setVals] = useState<Record<MetricKey, string>>({ views: '', reach: '', likes: '', comments: '', shares: '', saves: '' })
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !post) return
    setError(null)
    const next = {} as Record<MetricKey, string>
    for (const k of METRIC_KEYS) next[k] = post[k] === null ? '' : String(post[k])
    setVals(next)
    setLink(post.link ?? '')
  }, [open, post])

  const save = async () => {
    if (!post || busy) return
    const parsed: Partial<Record<MetricKey, number | null>> = {}
    for (const k of METRIC_KEYS) {
      const r = parseCount(vals[k])
      if (!r.ok) { setError(`${METRIC_LABEL[k]} tidak terbaca. Contoh: 1.250 atau 12rb.`); return }
      parsed[k] = r.value
    }
    setBusy(true)
    setError(null)
    try {
      await saveInsight(db, post.id, { ...parsed, link })
      bump()
      toast('Insight disimpan.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={post ? `Insight ${post.title}` : 'Insight'} width="max-w-lg"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <p className="text-muted">Salin angkanya dari insight {post ? platformLabel(post.platform) : 'platform'}. Kosongkan yang belum tersedia.</p>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          {METRIC_KEYS.map((k) => (
            <Field key={k} label={METRIC_LABEL[k]} htmlFor={`in-${k}`}>
              <Input
                id={`in-${k}`} inputMode="numeric" autoComplete="off" className="num" value={vals[k]}
                onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        <Field label="Link posting (opsional)" htmlFor="in-link">
          <Input id="in-link" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" placeholder="https://" />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/** Catatan akun per minggu: jumlah pengikut dan jangkauan. Satu catatan per platform per minggu. */
export function WeeklyDialog({ open, onClose, weekly }: { open: boolean; onClose: () => void; weekly?: Weekly | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(todayStr())
  const [platform, setPlatform] = useState('instagram')
  const [followers, setFollowers] = useState('')
  const [reach, setReach] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setDate(weekly?.week_start ?? todayStr()); setPlatform(weekly?.platform ?? 'instagram')
    setFollowers(weekly?.followers == null ? '' : String(weekly.followers)); setReach(weekly?.reach == null ? '' : String(weekly.reach))
    setNote(weekly?.note ?? '')
  }, [open, weekly])

  const save = async () => {
    if (busy) return
    const f = parseCount(followers)
    const r = parseCount(reach)
    if (!f.ok) { setError('Pengikut tidak terbaca. Contoh: 1.250 atau 12rb.'); return }
    if (!r.ok) { setError('Jangkauan tidak terbaca. Contoh: 1.250 atau 12rb.'); return }
    setBusy(true)
    setError(null)
    try {
      await saveWeekly(db, { date, platform, followers: f.value, reach: r.value, note }, weekly?.id)
      bump()
      toast('Catatan mingguan disimpan.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={weekly ? 'Ubah catatan mingguan' : 'Catatan mingguan baru'}
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Tanggal di minggu itu" htmlFor="wl-date" hint="Disimpan sebagai minggu Senin sampai Minggu.">
            <Input id="wl-date" type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Platform" htmlFor="wl-platform">
            <Select id="wl-platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Jumlah pengikut" htmlFor="wl-followers">
            <Input id="wl-followers" inputMode="numeric" className="num" autoComplete="off" value={followers} onChange={(e) => setFollowers(e.target.value)} />
          </Field>
          <Field label="Jangkauan minggu itu" htmlFor="wl-reach">
            <Input id="wl-reach" inputMode="numeric" className="num" autoComplete="off" value={reach} onChange={(e) => setReach(e.target.value)} />
          </Field>
        </div>
        <Field label="Catatan (opsional)" htmlFor="wl-note">
          <Input id="wl-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/* ---------- Inquiry ---------- */

export function InquiryDialog({
  open, onClose, inquiry,
}: { open: boolean; onClose: () => void; inquiry?: Inquiry | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [source, setSource] = useState('wa')
  const [eventDate, setEventDate] = useState('')
  const [interest, setInterest] = useState('')
  const [stage, setStage] = useState('tanya')
  const [followUp, setFollowUp] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setName(inquiry?.name ?? ''); setPhone(inquiry?.phone ?? ''); setSource(inquiry?.source ?? 'wa')
    setEventDate(inquiry?.event_date ?? ''); setInterest(inquiry?.interest ?? ''); setStage(inquiry?.stage ?? 'tanya')
    setFollowUp(inquiry ? inquiry.follow_up ?? '' : addDays(todayStr(), 2)); setNote(inquiry?.note ?? '')
  }, [open, inquiry])

  const active = stage === 'tanya' || stage === 'pricelist' || stage === 'survei'

  const save = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await saveInquiry(db, {
        name, phone: phone || null, source, eventDate: eventDate || null, interest, stage, followUp: active ? followUp || null : null, note,
      }, inquiry?.id)
      bump()
      toast(inquiry ? 'Inquiry diperbarui.' : 'Inquiry dicatat.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={inquiry ? 'Ubah inquiry' : 'Inquiry baru'} width="max-w-xl"
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!name.trim()}>Simpan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Nama calon klien" htmlFor="iq-name">
            <Input id="iq-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />
          </Field>
          <Field label="Nomor WhatsApp (opsional)" htmlFor="iq-phone">
            <Input id="iq-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Datang dari" htmlFor="iq-source">
            <Select id="iq-source" value={source} onChange={(e) => setSource(e.target.value)}>
              {INQUIRY_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Tanggal acara (opsional)" htmlFor="iq-event">
            <Input id="iq-event" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Paket atau kebutuhan (opsional)" htmlFor="iq-interest">
          <Input id="iq-interest" value={interest} onChange={(e) => setInterest(e.target.value)} autoComplete="off" placeholder="Contoh: paket resepsi 300 tamu" />
        </Field>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <Field label="Tahap" htmlFor="iq-stage">
            <Select id="iq-stage" value={stage} onChange={(e) => setStage(e.target.value)}>
              {INQUIRY_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </Select>
          </Field>
          <Field
            label="Follow up berikutnya" htmlFor="iq-follow"
            hint={active ? 'Muncul sebagai pengingat jam 09.00 di tanggal itu.' : 'Tidak dipakai untuk deal atau batal.'}
          >
            <Input id="iq-follow" type="date" value={active ? followUp : ''} disabled={!active} onChange={(e) => setFollowUp(e.target.value)} />
          </Field>
        </div>
        <Field label="Catatan (opsional)" htmlFor="iq-note">
          <Textarea id="iq-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}

/** Jadwalkan follow up berikutnya setelah menghubungi calon klien. */
export function FollowUpDialog({ open, onClose, inquiry }: { open: boolean; onClose: () => void; inquiry: Inquiry | null }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setDate(addDays(todayStr(), 3))
  }, [open, inquiry])

  const save = async () => {
    if (!inquiry || busy) return
    setBusy(true)
    setError(null)
    try {
      await setFollowUp(db, inquiry.id, date)
      bump()
      toast('Follow up dijadwalkan.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={inquiry ? `Follow up ${inquiry.name}` : 'Follow up'}
      footer={<><Button onClick={onClose}>Batal</Button><Button variant="primary" onClick={save} loading={busy} disabled={!date}>Jadwalkan</Button></>}
    >
      <div className="flex flex-col gap-4">
        <Field label="Follow up lagi pada" htmlFor="fu-date" hint="Pengingat muncul jam 09.00 di tanggal itu.">
          <Input id="fu-date" type="date" value={date} min={todayStr()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </div>
    </Dialog>
  )
}
