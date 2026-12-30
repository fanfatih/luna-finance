import type { Db } from './adapter'
import { uid } from './finance'
import { parseDate, toDateStr } from '@/lib/date'

export const TASK_TITLE_MAX = 160
export const TASK_NOTE_MAX = 2000

export interface PersonalTaskInput {
  title: string
  due_date: string | null
  note: string | null
  priority?: 'normal' | 'high'
  category_id?: string | null
}

export interface PersonalTask extends PersonalTaskInput {
  id: string
  priority: NonNullable<PersonalTaskInput['priority']>
  category_id: string | null
  category_name: string | null
  completed_at: number | null
}

export function listPersonalTasks(db: Db): Promise<PersonalTask[]> {
  return db.all<PersonalTask>(
    `SELECT t.id, t.title, t.due_date, t.note, t.priority, t.completed_at, c.id AS category_id, c.name AS category_name
     FROM personal_tasks t LEFT JOIN personal_task_categories c ON c.id = t.category_id
     ORDER BY t.completed_at IS NOT NULL, t.completed_at DESC, t.due_date IS NULL, t.due_date,
       t.priority = 'high' DESC, t.created_at DESC, t.id`,
  )
}

export async function savePersonalTask(db: Db, task: PersonalTaskInput, id?: string): Promise<void> {
  const title = task.title.trim()
  const note = task.note?.trim() || null
  const due = task.due_date || null
  const priority = task.priority ?? 'normal'
  const category = task.category_id ?? null
  if (!title || title.length > TASK_TITLE_MAX) {
    throw new Error(`Nama tugas harus berisi 1 sampai ${TASK_TITLE_MAX} karakter.`)
  }
  if (note && note.length > TASK_NOTE_MAX) throw new Error(`Catatan maksimal ${TASK_NOTE_MAX} karakter.`)
  if (due && (!/^\d{4}-\d{2}-\d{2}$/.test(due) || toDateStr(parseDate(due)) !== due)) {
    throw new Error('Tanggal tenggat tidak valid.')
  }

  if (id) {
    await db.run(
      `UPDATE personal_tasks SET title = ?, due_date = ?, note = ?, priority = ?,
       category_id = (SELECT id FROM personal_task_categories WHERE id = ?) WHERE id = ?`,
      [title, due, note, priority, category, id],
    )
  } else {
    await db.run(
      `INSERT INTO personal_tasks (id, title, due_date, note, priority, created_at, category_id)
       VALUES (?, ?, ?, ?, ?, ?, (SELECT id FROM personal_task_categories WHERE id = ?))`,
      [uid(), title, due, note, priority, Date.now(), category],
    )
  }
}

export async function setPersonalTaskCompleted(db: Db, id: string, completed: boolean): Promise<void> {
  await db.run('UPDATE personal_tasks SET completed_at = ? WHERE id = ?', [completed ? Date.now() : null, id])
}

export async function deletePersonalTask(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM personal_tasks WHERE id = ?', [id])
}
