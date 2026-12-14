import type { Db } from './adapter'
import { driveFolderUrl, googlePhotosUrl } from '@/lib/documentation'

export type DocumentationSource = 'local' | 'drive-desktop' | 'drive-link' | 'photos-link'

export interface DocumentationFolder {
  id: string
  title: string
  source: DocumentationSource
  location: string
}

export async function listDocumentation(db: Db): Promise<DocumentationFolder[]> {
  return db.all<DocumentationFolder>(
    'SELECT id, title, source, location FROM mah_documentation ORDER BY title COLLATE NOCASE, updated_at DESC',
  )
}

export async function saveDocumentation(db: Db, folder: DocumentationFolder): Promise<void> {
  const title = folder.title.trim()
  if (!title || title.length > 120) throw new Error('Nama dokumentasi wajib diisi, maksimal 120 karakter.')
  let location = folder.location
  if (folder.source === 'drive-link') location = driveFolderUrl(location)
  if (folder.source === 'photos-link') location = googlePhotosUrl(location)
  if (!location) throw new Error('Lokasi folder wajib dipilih.')
  await db.run(
    `INSERT INTO mah_documentation (id, title, source, location, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, source = excluded.source,
       location = excluded.location, updated_at = excluded.updated_at`,
    [folder.id, title, folder.source, location, Date.now()],
  )
}

export async function removeDocumentation(db: Db, id: string): Promise<void> {
  await db.run('DELETE FROM mah_documentation WHERE id = ?', [id])
}
