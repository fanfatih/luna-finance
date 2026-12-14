import { describe, expect, it } from 'vitest'
import { dumpAll, restoreAll } from './backup'
import { listDocumentation, removeDocumentation, saveDocumentation } from './documentation'
import { migrate } from './schema'
import { createSqlJsDb } from './sqljs'
import { SYNC_TABLES } from './sync'

describe('dokumentasi Mahesa', () => {
  it('membuka database dari 0.10.0 dan memulihkan cadangan lama atau baru', async () => {
    const db = await createSqlJsDb({ persistKey: null })
    await migrate(db)
    await db.run('DROP TABLE mah_documentation')
    await db.run("UPDATE meta SET value = CAST(value AS INTEGER) - 1 WHERE key = 'schema_version'")
    await migrate(db)
    expect(await listDocumentation(db)).toEqual([])

    const oldBackup = await dumpAll(db)
    delete oldBackup.tables.mah_documentation
    await restoreAll(db, oldBackup)

    await saveDocumentation(db, {
      id: 'wedding', title: '  Dokumentasi resepsi  ', source: 'local', location: 'D:\\Wedding\\Resepsi',
    })
    const backup = await dumpAll(db)
    await removeDocumentation(db, 'wedding')
    expect(await listDocumentation(db)).toEqual([])
    await restoreAll(db, backup)
    expect(await listDocumentation(db)).toEqual([{
      id: 'wedding', title: 'Dokumentasi resepsi', source: 'local', location: 'D:\\Wedding\\Resepsi',
    }])
    expect(SYNC_TABLES).not.toContain('mah_documentation')
  })

  it('menyimpan resource key dan menolak tautan yang bukan folder Drive', async () => {
    const db = await createSqlJsDb({ persistKey: null })
    await migrate(db)
    const folder = { id: 'drive', title: 'Akad', source: 'drive-link' as const }
    const url = 'https://drive.google.com/drive/u/0/folders/ujian-1?resourcekey=0-test'
    await saveDocumentation(db, { ...folder, location: ` ${url}#ignored ` })
    for (const location of [
      'https://drive.google.com.example.com/drive/folders/example',
      'https://drive.google.com/file/d/example/view',
      'https://drive.google.com@elsewhere.example/drive/folders/example',
    ]) {
      await expect(saveDocumentation(db, { ...folder, location })).rejects.toThrow('folder Google Drive')
    }
    expect(await listDocumentation(db)).toEqual([{ ...folder, location: url }])
  })
})
