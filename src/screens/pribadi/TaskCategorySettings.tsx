import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '@/app/context'
import { Button, ConfirmDialog, Dialog, ErrorState, Field, IconButton, Input, Loading, useToast } from '@/components/ui'
import {
  deleteTaskCategory, listTaskCategories, saveTaskCategory, TASK_CATEGORY_NAME_MAX, type TaskCategory,
} from '@/db/personalTaskCategories'

export function TaskCategorySettings() {
  const { db, bump } = useApp()
  const toast = useToast()
  const categories = useAsync(() => listTaskCategories(db), [db])
  const [editing, setEditing] = useState<TaskCategory | null>(null)
  const [deleting, setDeleting] = useState<TaskCategory | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function edit(category: TaskCategory) {
    setError(null)
    setEditing(category)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || busy || !editing.name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await saveTaskCategory(db, editing.name, editing.id || undefined)
      setEditing(null)
      bump()
      toast('Kategori tugas disimpan.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kategori gagal disimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  if (categories.error) return <ErrorState message={categories.error} onRetry={categories.reload} />
  if (!categories.data) return <Loading label="Memuat kategori tugas" />

  return (
    <>
      {categories.data.length === 0 && <p className="mb-3 text-muted">Belum ada kategori tugas.</p>}
      <ul className="mb-3 divide-y divide-line">
        {categories.data.map((category) => (
          <li key={category.id} className="flex items-center justify-between gap-2 py-1">
            <span className="min-w-0 wrap-anywhere">{category.name}</span>
            <div className="flex shrink-0">
              <IconButton label={`Ubah kategori ${category.name}`} className="size-9" onClick={() => edit(category)}>
                <Pencil className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={`Hapus kategori ${category.name}`} className="size-9" onClick={() => setDeleting(category)}>
                <Trash2 className="size-4" aria-hidden="true" />
              </IconButton>
            </div>
          </li>
        ))}
      </ul>
      <Button onClick={() => edit({ id: '', name: '' })}>
        <Plus className="size-4" aria-hidden="true" /> Tambah kategori
      </Button>
      {editing && (
        <Dialog open onClose={() => { if (!busy) setEditing(null) }}
          title={editing.id ? 'Ubah kategori' : 'Tambah kategori'} width="max-w-md"
          footer={<>
            <Button disabled={busy} onClick={() => setEditing(null)}>Batal</Button>
            <Button type="submit" form="task-category-settings" variant="primary" loading={busy}
              disabled={!editing.name.trim()}>Simpan kategori</Button>
          </>}
        >
          <form id="task-category-settings" className="grid gap-2" onSubmit={save}>
            <Field label="Nama kategori" htmlFor="task-category-name">
              <Input id="task-category-name" value={editing.name} maxLength={TASK_CATEGORY_NAME_MAX} required
                onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </Field>
            {error && <p role="alert" className="text-danger-text">{error}</p>}
          </form>
        </Dialog>
      )}
      <ConfirmDialog
        open={!!deleting} onClose={() => setDeleting(null)} danger confirmLabel="Hapus kategori"
        title="Hapus kategori tugas?"
        body={`Tugas dalam kategori “${deleting?.name ?? ''}” akan masuk ke Tanpa kategori.`}
        onConfirm={async () => {
          if (!deleting) return
          try {
            await deleteTaskCategory(db, deleting.id)
            setDeleting(null)
            bump()
            toast('Kategori tugas dihapus.')
          } catch {
            toast('Kategori gagal dihapus. Coba lagi.', 'error')
          }
        }}
      />
    </>
  )
}
