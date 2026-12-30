import type { Db } from './adapter'
import { uid } from './finance'

export interface TaskCategory {
  id: string
  name: string
}

export const TASK_CATEGORY_NAME_MAX = 32
export const DEFAULT_TASK_CATEGORIES = [
  { id: 'kerja', name: 'Kerja' },
  { id: 'kuliah', name: 'Kuliah' },
  { id: 'mahesa', name: 'Mahesa' },
  { id: 'pribadi', name: 'Pribadi' },
  { id: 'lainnya', name: 'Lainnya' },
]

export function listTaskCategories(db: Db): Promise<TaskCategory[]> {
  return db.all<TaskCategory>('SELECT id, name FROM personal_task_categories ORDER BY name COLLATE NOCASE')
}

export async function saveTaskCategory(db: Db, name: string, id?: string): Promise<void> {
  const label = name.trim()
  if (!label || label.length > TASK_CATEGORY_NAME_MAX) {
    throw new Error(`Nama kategori harus berisi 1 sampai ${TASK_CATEGORY_NAME_MAX} karakter.`)
  }
  try {
    if (id) {
      await db.run('UPDATE personal_task_categories SET name = ? WHERE id = ?', [label, id])
    } else {
      await db.run('INSERT INTO personal_task_categories (id, name) VALUES (?, ?)', [uid(), label])
    }
  } catch (error) {
    if (/UNIQUE constraint failed/.test(String(error))) throw new Error('Nama kategori sudah dipakai.')
    throw error
  }
}

export async function deleteTaskCategory(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM personal_task_categories WHERE id = ?', [id])
}
