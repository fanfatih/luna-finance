import { useState } from 'react'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, IconButton, Loading, PageHeader, Segmented, useToast } from '@/components/ui'
import { deleteSnippet, listSnippets, type Snippet } from '@/db/mahesa'
import { copyText } from '@/lib/clipboard'
import { SNIPPET_KINDS, snippetKindLabel, type SnippetKind } from '@/lib/mahesa'
import { errText } from '@/lib/reminders'
import { SnippetDialog } from './dialogs'

export function Caption() {
  const { db, bump } = useApp()
  const toast = useToast()
  const [kind, setKind] = useState<SnippetKind>('caption')
  const [edit, setEditState] = useState<Snippet | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [del, setDel] = useState<Snippet | null>(null)
  const data = useAsync(() => listSnippets(db, kind), [kind])

  const open = (s: Snippet | null) => {
    setEditState(s)
    setEditOpen(true)
  }

  const copy = async (s: Snippet) => {
    const ok = await copyText(s.body)
    toast(ok ? `${s.title} disalin.` : 'Tidak bisa menyalin. Blok teksnya lalu salin manual.', ok ? 'ok' : 'error')
  }

  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />
  if (data.loading && !data.data) return <Loading />
  const list = data.data ?? []
  const noun = kind === 'caption' ? 'caption' : 'kumpulan hashtag'

  return (
    <div>
      <PageHeader
        title="Caption dan hashtag"
        subtitle="Bank teks yang sering dipakai ulang. Bisa disisipkan langsung dari form konten."
        actions={<Button variant="primary" onClick={() => open(null)}><Plus className="size-4" aria-hidden="true" /> Tambah ke bank</Button>}
      />
      <div className="mb-4">
        <Segmented label="Jenis" value={kind} onChange={setKind} options={SNIPPET_KINDS.map((k) => ({ value: k.id, label: k.label }))} />
      </div>

      {list.length === 0 ? (
        <EmptyState
          title={`Belum ada ${noun}`}
          body={kind === 'caption'
            ? 'Simpan pola caption yang sering dipakai, misalnya pembuka, ajakan chat WhatsApp, atau penutup.'
            : 'Simpan kumpulan hashtag per topik supaya tidak mengetik ulang tiap posting.'}
          action={<Button variant="primary" onClick={() => open(null)}>Tambah {noun} pertama</Button>}
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.map((s) => (
            <li key={s.id}>
              <Card className="flex h-full flex-col gap-3 p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold break-words">{s.title}</h2>
                    <p className="text-[13px] text-muted">{snippetKindLabel(s.kind)}</p>
                  </div>
                  <IconButton label={`Ubah ${s.title}`} className="size-8" onClick={() => open(s)}><Pencil className="size-4" aria-hidden="true" /></IconButton>
                  <IconButton label={`Hapus ${s.title}`} className="size-8" onClick={() => setDel(s)}><Trash2 className="size-4" aria-hidden="true" /></IconButton>
                </div>
                <p className="line-clamp-6 flex-1 text-[15px] break-words whitespace-pre-wrap">{s.body}</p>
                <div>
                  <Button size="sm" aria-label={`Salin ${s.title}`} onClick={() => copy(s)}><Copy className="size-4" aria-hidden="true" /> Salin</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <SnippetDialog open={editOpen} onClose={() => setEditOpen(false)} snippet={edit} defaultKind={kind} />
      <ConfirmDialog
        open={!!del} onClose={() => setDel(null)} danger confirmLabel="Hapus"
        title={`Hapus ${del?.title ?? ''}?`} body="Teks ini dihapus dari bank. Konten yang sudah memakainya tidak berubah."
        onConfirm={async () => {
          if (!del) return
          try {
            await deleteSnippet(db, del.id)
            bump()
            toast('Dihapus dari bank.')
          } catch (e) {
            toast(errText(e), 'error')
          }
          setDel(null)
        }}
      />
    </div>
  )
}
