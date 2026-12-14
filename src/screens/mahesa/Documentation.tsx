import { useId, useState, type FormEvent } from 'react'
import { ExternalLink, Folder, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import {
  Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, IconButton,
  Input, Loading, PageHeader, Select, useToast,
} from '@/components/ui'
import { isTauri } from '@/db'
import {
  listDocumentation, removeDocumentation, saveDocumentation,
  type DocumentationFolder, type DocumentationSource,
} from '@/db/documentation'
import { DRIVE_HOME, openDocumentationDrive, pickDocumentationFolder } from '@/lib/documentation'
import { errText } from '@/lib/reminders'
import { DocumentationBrowser } from './DocumentationBrowser'

const SOURCES: Record<DocumentationSource, string> = {
  local: 'Lokal',
  'drive-desktop': 'Google Drive for desktop',
  'drive-link': 'Tautan Google Drive',
}

function FolderEditor({ folder, onClose }: { folder: DocumentationFolder | null; onClose: () => void }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const formId = useId()
  const desktop = isTauri()
  const [title, setTitle] = useState(folder?.title ?? '')
  const [source, setSource] = useState<DocumentationSource>(folder?.source ?? (desktop ? 'local' : 'drive-link'))
  const [location, setLocation] = useState(folder?.location ?? '')
  const [mode, setMode] = useState<'existing' | 'create'>('existing')
  const [folderName, setFolderName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const webDrive = source === 'drive-link'
  const creating = mode === 'create' && !webDrive

  async function chooseLocation() {
    setError('')
    setBusy(true)
    try {
      const picked = await pickDocumentationFolder(null, source === 'drive-desktop')
      if (picked) setLocation(picked)
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!title.trim()) {
      setError('Isi nama dokumentasi wedding.')
      return
    }
    setBusy(true)
    try {
      let target = location
      if (creating) {
        const picked = await pickDocumentationFolder(folderName.trim() || title.trim(), source === 'drive-desktop')
        if (!picked) return
        target = picked
        setLocation(picked)
        setMode('existing')
      }
      await saveDocumentation(db, { id: folder?.id ?? crypto.randomUUID(), title, source, location: target })
      bump()
      toast(folder ? 'Lokasi dokumentasi diperbarui.' : 'Folder dokumentasi disimpan.')
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={() => { if (!busy) onClose() }} title={folder ? 'Ubah lokasi dokumentasi' : 'Tambah dokumentasi'}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Batal</Button>
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            {creating ? 'Pilih lokasi & buat folder' : 'Simpan'}
          </Button>
        </>
      }>
      <form id={formId} className="space-y-4" onSubmit={submit}>
        <Field label="Nama dokumentasi" htmlFor={formId + '-title'}>
          <Input id={formId + '-title'} value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Resepsi Rani & Dimas" maxLength={120} required disabled={busy} />
        </Field>
        <Field label="Penyimpanan" htmlFor={formId + '-source'}>
          <Select id={formId + '-source'} value={source} disabled={busy} onChange={(e) => {
            setSource(e.target.value as DocumentationSource)
            setLocation('')
            setMode('existing')
            setError('')
          }}>
            <option value="local" disabled={!desktop}>{SOURCES.local}</option>
            <option value="drive-desktop" disabled={!desktop}>{SOURCES['drive-desktop']}</option>
            <option value="drive-link">{SOURCES['drive-link']}</option>
          </Select>
        </Field>
        {webDrive ? (
          <>
            <Field label="Tautan folder" htmlFor={formId + '-location'} hint="Salin tautan folder dari Google Drive lalu tempel di sini.">
              <Input id={formId + '-location'} type="url" value={location} onChange={(e) => setLocation(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/…" required disabled={busy} />
            </Field>
            <Button size="sm" onClick={() => openDocumentationDrive(DRIVE_HOME).catch((e) => setError(errText(e)))} disabled={busy}>
              <ExternalLink className="size-4" aria-hidden="true" /> Buka Drive untuk buat folder
            </Button>
          </>
        ) : (
          <>
            {source === 'drive-desktop' && <p className="text-sm text-muted">Pilih lokasi Google Drive yang muncul di File Explorer.</p>}
            <Field label="Jenis folder" htmlFor={formId + '-mode'}>
              <Select id={formId + '-mode'} value={mode} disabled={busy || !desktop}
                onChange={(e) => { setMode(e.target.value === 'create' ? 'create' : 'existing'); setError('') }}>
                <option value="existing">Pakai folder yang sudah ada</option>
                <option value="create">Buat folder baru</option>
              </Select>
            </Field>
            {creating ? (
              <Field label="Nama folder baru" htmlFor={formId + '-folder-name'}
                hint="Kosongkan untuk memakai nama dokumentasi. Setelah itu pilih folder induknya.">
                <Input id={formId + '-folder-name'} value={folderName} onChange={(e) => setFolderName(e.target.value)}
                  placeholder={title.trim() || 'Nama dokumentasi'} maxLength={120} disabled={busy} />
              </Field>
            ) : (
              <Field label="Lokasi folder" htmlFor={formId + '-location'}>
                <div className="flex min-w-0 flex-wrap gap-2">
                  <Input id={formId + '-location'} value={location} readOnly className="min-w-0 flex-1"
                    placeholder="Belum ada folder yang dipilih" title={location || undefined} />
                  <Button onClick={chooseLocation} disabled={busy || !desktop}>
                    <FolderOpen className="size-4" aria-hidden="true" /> Pilih folder
                  </Button>
                </div>
              </Field>
            )}
            {!desktop && <p className="text-sm text-muted">Pemilih folder tersedia di aplikasi Windows.</p>}
          </>
        )}
        {error && <p className="text-sm text-danger-text" role="alert">{error}</p>}
      </form>
    </Dialog>
  )
}

export function Documentation() {
  const { db, bump } = useApp()
  const toast = useToast()
  const data = useAsync(() => listDocumentation(db), [])
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<DocumentationFolder | 'new' | null>(null)
  const [view, setView] = useState<DocumentationFolder | null>(null)
  const [remove, setRemove] = useState<DocumentationFolder | null>(null)
  const query = search.trim().toLocaleLowerCase('id')
  const results = (data.data ?? []).filter((folder) =>
    [folder.title, folder.location, SOURCES[folder.source]].some((value) => value.toLocaleLowerCase('id').includes(query)),
  )

  function openFolder(folder: DocumentationFolder) {
    if (folder.source === 'drive-link') {
      void openDocumentationDrive(folder.location).catch((e) => toast(errText(e), 'error'))
    } else {
      setView(folder)
    }
  }

  return (
    <div>
      <PageHeader title="Dokumentasi" subtitle="Temukan folder foto dan video wedding."
        actions={<Button variant="primary" onClick={() => setEditor('new')}><Plus className="size-4" aria-hidden="true" /> Tambah dokumentasi</Button>} />
      {!!data.data?.length && (
        <div className="mb-4 max-w-md">
          <Field label="Cari dokumentasi" htmlFor="documentation-search">
            <Input id="documentation-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama wedding atau lokasi folder" />
          </Field>
        </div>
      )}
      {data.error ? <ErrorState message={data.error} onRetry={data.reload} /> :
        !data.data ? <Loading /> :
        results.length === 0 ? (
          <EmptyState title={query ? 'Dokumentasi tidak ditemukan' : 'Belum ada folder dokumentasi'}
            body={query ? 'Cari dengan nama wedding atau lokasi lainnya.' : 'Pilih folder yang sudah ada, buat folder baru, atau simpan tautan dari Google Drive.'} />
        ) : (
          <ul className="space-y-2">
            {results.map((folder) => (
              <li key={folder.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <Folder className="mt-0.5 size-5 shrink-0 text-accent-text" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{folder.title}</p>
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <Badge>{SOURCES[folder.source]}</Badge>
                        <p className="min-w-0 break-all text-xs text-muted">{folder.location}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" onClick={() => openFolder(folder)}>
                      {folder.source === 'drive-link' ? <ExternalLink className="size-4" aria-hidden="true" /> : <FolderOpen className="size-4" aria-hidden="true" />}
                      {folder.source === 'drive-link' ? 'Buka Drive' : 'Lihat isi'}
                    </Button>
                    <IconButton label={`Ubah lokasi ${folder.title}`} onClick={() => setEditor(folder)}>
                      <Pencil className="size-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton label={`Lepas ${folder.title}`} onClick={() => setRemove(folder)}>
                      <Trash2 className="size-4" aria-hidden="true" />
                    </IconButton>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      {editor && <FolderEditor folder={editor === 'new' ? null : editor} onClose={() => setEditor(null)} />}
      {view && <DocumentationBrowser folder={view} onClose={() => setView(null)}
        onEdit={() => { setView(null); setEditor(view) }} />}
      <ConfirmDialog open={!!remove} title={`Lepas ${remove?.title ?? 'folder'}?`}
        body="Folder dan berkas aslinya tetap ada di lokasi penyimpanan."
        confirmLabel="Lepas dari daftar" danger onClose={() => setRemove(null)}
        onConfirm={async () => {
          if (!remove) return
          try {
            await removeDocumentation(db, remove.id)
            setRemove(null)
            bump()
            toast('Folder dilepas dari daftar.')
          } catch (e) {
            toast(errText(e), 'error')
          }
        }} />
    </div>
  )
}
