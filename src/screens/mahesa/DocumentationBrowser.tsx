import { useEffect, useState } from 'react'
import { ArrowUp, ExternalLink, File, Folder, Image, RefreshCw } from 'lucide-react'
import { useAsync } from '@/app/context'
import { Button, Dialog, ErrorState, Loading, useToast } from '@/components/ui'
import { isTauri } from '@/db'
import type { DocumentationFolder } from '@/db/documentation'
import { openDocumentationFolder, readDocumentationFolder, readDocumentationPhoto } from '@/lib/documentation'
import { errText } from '@/lib/reminders'

const PAGE_SIZE = 50

function Photo({ root, parts, name }: { root: string; parts: string[]; name: string }) {
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    let url = ''
    readDocumentationPhoto(root, parts, name).then((blob) => {
      if (!alive) return
      url = URL.createObjectURL(blob)
      setPreview(url)
    }, (e: unknown) => {
      if (alive) setError(errText(e))
    })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [root, parts, name])

  if (error) return <p className="text-sm text-danger-text" role="alert">{error}</p>
  if (!preview) return <Loading />
  return (
    <figure className="overflow-hidden rounded-lg border border-line bg-subtle">
      <img className="mx-auto h-auto max-h-[45vh] w-full object-contain" src={preview} alt={name}
        onError={() => setError('Foto tidak bisa ditampilkan. Buka folder di Explorer untuk melihatnya.')} />
      <figcaption className="break-all px-3 py-2 text-sm text-muted">{name}</figcaption>
    </figure>
  )
}

export function DocumentationBrowser({ folder, onClose, onEdit }: {
  folder: DocumentationFolder
  onClose: () => void
  onEdit: () => void
}) {
  const toast = useToast()
  const desktop = isTauri()
  const [parts, setParts] = useState<string[]>([])
  const [photo, setPhoto] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [opening, setOpening] = useState(false)
  const data = useAsync(
    async () => ({ parts, entries: desktop ? await readDocumentationFolder(folder.location, parts) : [] }),
    [folder.location, parts, desktop],
  )
  const entries = data.data?.parts === parts ? data.data.entries : null

  function navigate(next: string[]) {
    setPhoto('')
    setLimit(PAGE_SIZE)
    setParts(next)
  }

  async function openExplorer() {
    setOpening(true)
    try {
      await openDocumentationFolder(folder.location, parts)
    } catch (e) {
      toast(errText(e), 'error')
    } finally {
      setOpening(false)
    }
  }

  return (
    <Dialog open title={folder.title} onClose={onClose} width="max-w-2xl"
      footer={
        <>
          <Button onClick={onEdit}>Ubah lokasi</Button>
          {desktop && <Button onClick={openExplorer} loading={opening}>
            <ExternalLink className="size-4" aria-hidden="true" /> Buka di Explorer
          </Button>}
        </>
      }>
      <div className="space-y-3">
        <p className="break-all text-sm text-muted">{[folder.location, ...parts].join(' / ')}</p>
        {!desktop ? (
          <p className="text-sm text-muted">Isi folder ini bisa dilihat dari aplikasi Windows.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {parts.length > 0 && <Button size="sm" onClick={() => navigate(parts.slice(0, -1))}>
                <ArrowUp className="size-4" aria-hidden="true" /> Folder induk
              </Button>}
              <Button size="sm" disabled={data.loading} onClick={data.reload}>
                <RefreshCw className="size-4" aria-hidden="true" /> Muat ulang
              </Button>
            </div>
            {data.error ? <ErrorState message={data.error} onRetry={data.reload} /> :
              !entries ? <Loading /> :
              !entries.length ? <p className="rounded-lg border border-line p-4 text-sm text-muted">Folder ini masih kosong.</p> : (
                <ul className="max-h-52 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                  {entries.slice(0, limit).map((entry) => {
                    const Icon = entry.kind === 'folder' ? Folder : entry.kind === 'photo' ? Image : File
                    const item = <><Icon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-all">{entry.name}</span></>
                    return (
                      <li key={entry.name}>
                        {entry.kind === 'file' ? <span className="flex items-start gap-2 px-3 py-2 text-sm text-muted">{item}</span> :
                          <button type="button" aria-pressed={entry.kind === 'photo' ? photo === entry.name : undefined}
                            className="flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-left text-sm hover:bg-subtle aria-pressed:bg-subtle"
                            onClick={() => entry.kind === 'folder' ? navigate([...parts, entry.name]) : setPhoto(entry.name)}>
                            {item}
                          </button>}
                      </li>
                    )
                  })}
                </ul>
              )}
            {entries && entries.length > limit && <Button size="sm" onClick={() => setLimit(limit + PAGE_SIZE)}>Tampilkan lebih banyak</Button>}
            {photo && <Photo key={photo} root={folder.location} parts={parts} name={photo} />}
          </>
        )}
      </div>
    </Dialog>
  )
}
