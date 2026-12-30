import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp } from '@/app/context'
import { Badge, Button, Dialog, Field, IconButton, Input, Segmented, Select, Textarea, useToast } from '@/components/ui'
import {
  savePersonalTask, setPersonalTaskCompleted, TASK_NOTE_MAX, TASK_TITLE_MAX, type PersonalTask,
} from '@/db/personalTasks'
import type { TaskCategory } from '@/db/personalTaskCategories'
import { cn } from '@/lib/cn'
import { formatDate, todayStr } from '@/lib/date'

export interface TaskActions {
  edit: (task: PersonalTask) => void
  remove: (task: PersonalTask) => void
}

type Group = 'Terlambat' | 'Hari ini' | 'Mendatang' | 'Tanpa tenggat'
const GROUPS: Group[] = ['Terlambat', 'Hari ini', 'Mendatang', 'Tanpa tenggat']

function groupFor(due: string | null, today: string): Group {
  if (!due) return 'Tanpa tenggat'
  if (due < today) return 'Terlambat'
  return due === today ? 'Hari ini' : 'Mendatang'
}

function CategoryOptions({ categories }: { categories: TaskCategory[] }) {
  return categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)
}

export function Tasks({ tasks, categories, actions }: {
  tasks: PersonalTask[]; categories: TaskCategory[]; actions: TaskActions
}) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [view, setView] = useState<'aktif' | 'selesai'>('aktif')
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [category, setCategory] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = todayStr()
  const groups = new Map<Group, PersonalTask[]>()
  const completed: PersonalTask[] = []
  const filtered = categoryFilter
    ? tasks.filter(({ category_id }) => (category_id ?? 'uncategorized') === categoryFilter)
    : tasks
  for (const task of filtered) {
    if (task.completed_at !== null) {
      completed.push(task)
    } else {
      const group = groupFor(task.due_date, today)
      const list = groups.get(group) ?? []
      list.push(task)
      groups.set(group, list)
    }
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !title.trim()) return
    setBusy(true)
    setError(null)
    try {
      await savePersonalTask(db, { title, due_date: due || null, note: null, category_id: category || null })
      setTitle('')
      setDue('')
      setCategory('')
      if (categoryFilter && categoryFilter !== (category || 'uncategorized')) setCategoryFilter('')
      setView('aktif')
      bump()
      toast('Tugas ditambahkan.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menambah tugas. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="task-list-title" className="max-w-4xl overflow-hidden rounded-xl border border-line bg-bg">
      <div className="border-b border-line bg-surface p-4 sm:p-5">
        <h2 id="task-list-title" className="mb-3 text-lg font-semibold">Daftar tugas</h2>
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[minmax(0,1fr)_9rem_10rem_auto]">
          <Field label="Tugas baru" htmlFor="quick-task-title">
            <Input id="quick-task-title" maxLength={TASK_TITLE_MAX} value={title}
              onChange={(e) => setTitle(e.target.value)} disabled={busy} required />
          </Field>
          <Field label="Tenggat (opsional)" htmlFor="quick-task-due">
            <Input id="quick-task-due" type="date" value={due}
              onChange={(e) => setDue(e.target.value)} disabled={busy} />
          </Field>
          <Field label="Kategori" htmlFor="quick-task-category">
            <Select id="quick-task-category" value={category} onChange={(e) => setCategory(e.target.value)} disabled={busy}>
              <option value="">Tanpa kategori</option>
              <CategoryOptions categories={categories} />
            </Select>
          </Field>
          <Button type="submit" variant="primary" loading={busy} disabled={!title.trim()}>
            <Plus className="size-4" aria-hidden="true" /> Tambah tugas
          </Button>
        </form>
        {error && <p role="alert" className="mt-2 text-danger-text">{error}</p>}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4 sm:px-5">
        <Segmented value={view} onChange={setView} label="Status tugas" size="sm" options={[
          { value: 'aktif', label: `Aktif (${filtered.length - completed.length})` },
          { value: 'selesai', label: `Selesai (${completed.length})` },
        ]} />
        <Field label="Filter kategori" htmlFor="task-category-filter">
          <Select id="task-category-filter" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">Semua kategori</option>
            <CategoryOptions categories={categories} />
            <option value="uncategorized">Tanpa kategori</option>
          </Select>
        </Field>
      </div>
      {view === 'aktif' && groups.size === 0 && (
        <p className="p-4 text-muted sm:p-5">{categoryFilter ? 'Belum ada tugas aktif di kategori ini.' : 'Belum ada tugas aktif. Tambah tugas dari kolom di atas.'}</p>
      )}
      {view === 'selesai' && completed.length === 0 && (
        <p className="p-4 text-muted sm:p-5">{categoryFilter ? 'Belum ada tugas selesai di kategori ini.' : 'Tugas yang dicentang akan muncul di sini.'}</p>
      )}
      {view === 'aktif' && (
        <div className="divide-y divide-line px-4 sm:px-5">
          {GROUPS.map((group) => {
            const list = groups.get(group)
            return list && (
              <section key={group} aria-label={group} className="py-3">
                <h3 className={cn('text-[13px] font-semibold', group === 'Terlambat' ? 'text-danger-text' : 'text-muted')}>{group}</h3>
                <TaskRows tasks={list} actions={actions} />
              </section>
            )
          })}
        </div>
      )}
      {view === 'selesai' && completed.length > 0 && (
        <div className="px-4 py-3 sm:px-5"><TaskRows tasks={completed} actions={actions} /></div>
      )}
    </section>
  )
}

export function TaskRows({ tasks, actions, showDue = true }: {
  tasks: PersonalTask[]; actions: TaskActions; showDue?: boolean
}) {
  return (
    <ul aria-label="Tugas" className="divide-y divide-line">
      {tasks.map((task) => <TaskRow key={task.id} task={task} actions={actions} showDue={showDue} />)}
    </ul>
  )
}

function TaskRow({ task, actions, showDue }: { task: PersonalTask; actions: TaskActions; showDue: boolean }) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const done = task.completed_at !== null

  async function toggle() {
    setBusy(true)
    try {
      await setPersonalTaskCompleted(db, task.id, !done)
      bump()
      toast(done ? 'Tugas dibuka kembali.' : 'Tugas selesai.')
    } catch {
      toast('Status tugas gagal disimpan. Coba lagi.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex items-start gap-2 py-1.5">
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 py-2">
        <input
          type="checkbox" checked={done} disabled={busy} onChange={toggle}
          aria-label={done ? `Buka kembali ${task.title}` : `Selesaikan ${task.title}`}
          className="mt-0.5 size-[18px] shrink-0 accent-[var(--accent)]"
        />
        <span className="min-w-0">
          <span className={cn('block font-medium wrap-anywhere', done && 'text-muted line-through')}>{task.title}</span>
          {(task.category_name || task.priority === 'high') && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {task.category_name && (
                <span className="max-w-full rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium wrap-anywhere text-accent-soft-fg">
                  {task.category_name}
                </span>
              )}
              {task.priority === 'high' && <Badge tone="warn">Prioritas tinggi</Badge>}
            </span>
          )}
          {showDue && task.due_date && <span className="mt-0.5 block text-[13px] text-muted">{formatDate(task.due_date)}</span>}
          {task.note && <span className="mt-0.5 block text-[13px] wrap-anywhere whitespace-pre-wrap text-muted">{task.note}</span>}
        </span>
      </label>
      <div className="flex shrink-0">
        <IconButton label={`Ubah tugas ${task.title}`} className="size-9" onClick={() => actions.edit(task)}>
          <Pencil className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={`Hapus tugas ${task.title}`} className="size-9" onClick={() => actions.remove(task)}>
          <Trash2 className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </li>
  )
}

export function TaskDialog({ task, date, categories, onClose }: {
  task?: PersonalTask; date?: string; categories: TaskCategory[]; onClose: () => void
}) {
  const { db, bump } = useApp()
  const toast = useToast()
  const [title, setTitle] = useState(task?.title ?? '')
  const [due, setDue] = useState(task?.due_date ?? date ?? '')
  const [category, setCategory] = useState(task?.category_id ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [highPriority, setHighPriority] = useState(task?.priority === 'high')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => { if (!busy) onClose() }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !title.trim()) return
    setBusy(true)
    setError(null)
    try {
      await savePersonalTask(db, {
        title, due_date: due || null, note, priority: highPriority ? 'high' : 'normal', category_id: category || null,
      }, task?.id)
      bump()
      toast(task ? 'Perubahan tugas disimpan.' : 'Tugas ditambahkan.')
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal menyimpan tugas. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={close} title={task ? 'Ubah tugas' : 'Tambah tugas'} width="max-w-md"
      footer={<>
        <Button onClick={close} disabled={busy}>Batal</Button>
        <Button type="submit" form="task-details" variant="primary" disabled={!title.trim()} loading={busy}>Simpan tugas</Button>
      </>}
    >
      <form id="task-details" className="grid gap-4" onSubmit={submit}>
        <Field label="Nama tugas" htmlFor="task-title">
          <Input id="task-title" value={title} maxLength={TASK_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} required />
        </Field>
        <Field label="Tenggat (opsional)" htmlFor="task-due" hint="Tugas aktif dengan tenggat tampil di kalender.">
          <Input id="task-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Kategori" htmlFor="task-category">
          <Select id="task-category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Tanpa kategori</option>
            <CategoryOptions categories={categories} />
          </Select>
        </Field>
        <label className="flex items-center gap-2.5">
          <input type="checkbox" checked={highPriority} onChange={(e) => setHighPriority(e.target.checked)}
            className="size-4 accent-[var(--accent)]" />
          <span>Prioritas tinggi</span>
        </label>
        <Field label="Catatan (opsional)" htmlFor="task-note">
          <Textarea id="task-note" maxLength={TASK_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-danger-text">{error}</p>}
      </form>
    </Dialog>
  )
}
