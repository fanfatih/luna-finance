import { useState } from 'react'
import { useApp, useAsync } from '@/app/context'
import { ConfirmDialog, ErrorState, Loading, Segmented, useToast } from '@/components/ui'
import { deletePersonalTask, listPersonalTasks, type PersonalTask } from '@/db/personalTasks'
import { listTaskCategories } from '@/db/personalTaskCategories'
import { Calendar } from './Calendar'
import { TaskDialog, Tasks, type TaskActions } from './Tasks'

export function Pribadi() {
  const { db, bump, route, go } = useApp()
  const toast = useToast()
  const view = route.name === 'pribadi' ? route.view ?? 'tugas' : 'tugas'
  const data = useAsync(async () => {
    const [tasks, categories] = await Promise.all([listPersonalTasks(db), listTaskCategories(db)])
    return { tasks, categories }
  }, [db])
  const [dialog, setDialog] = useState<{ task?: PersonalTask; date?: string } | null>(null)
  const [deleting, setDeleting] = useState<PersonalTask | null>(null)
  const actions: TaskActions = {
    edit: (task) => setDialog({ task }),
    remove: setDeleting,
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight">Pribadi</h1>
          <Segmented value={view} onChange={(next) => go({ name: 'pribadi', view: next })} label="Tampilan Pribadi" options={[
            { value: 'tugas', label: 'Tugas' },
            { value: 'kalender', label: 'Kalender' },
          ]} />
        </header>

        {data.error && (
          <div className="mb-4"><ErrorState message={`Gagal memuat tugas. ${data.error}`} onRetry={data.reload} /></div>
        )}
        {view === 'tugas' && data.loading && !data.data && <Loading label="Memuat tugas" />}
        {view === 'tugas' && data.data && <Tasks {...data.data} actions={actions} />}
        {view === 'kalender' && (
          <Calendar tasks={data.data?.tasks ?? []} taskActions={actions} onAddTask={(date) => setDialog({ date })} />
        )}
      </div>
      {dialog && (
        <TaskDialog {...dialog} categories={data.data?.categories ?? []} onClose={() => setDialog(null)} />
      )}
      <ConfirmDialog
        open={!!deleting} onClose={() => setDeleting(null)} danger confirmLabel="Hapus tugas"
        title="Hapus tugas?"
        body={`“${deleting?.title ?? ''}” akan dihapus dari daftar dan kalender.`}
        onConfirm={async () => {
          if (!deleting) return
          try {
            await deletePersonalTask(db, deleting.id)
            setDeleting(null)
            bump()
            toast('Tugas dihapus.')
          } catch {
            toast('Tugas gagal dihapus. Coba lagi.', 'error')
          }
        }}
      />
    </div>
  )
}
