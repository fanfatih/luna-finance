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
    await db.run("UPDATE meta SET value = CAST(value AS INTEGER) - 2 WHERE key = 'schema_version'")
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

  it('meneruskan migrasi yang terhenti sesudah data Dokumentasi disalin', async () => {
    const db = await createSqlJsDb({ persistKey: null })
    const interrupted = { ...db, run: async (sql: string, params?: unknown[]) => {
      if (stopAt && sql.startsWith(stopAt)) throw new Error('Aplikasi ditutup')
      await db.run(sql, params)
    } }
    let stopAt = 'CREATE TABLE IF NOT EXISTS mah_documentation_next'
    await expect(migrate(interrupted)).rejects.toThrow('Aplikasi ditutup')
    const folder = {
      id: 'existing-drive', title: 'Resepsi', source: 'drive-link' as const,
      location: 'https://drive.google.com/drive/folders/old-folder?resourcekey=example',
    }
    await saveDocumentation(db, folder)

    stopAt = 'ALTER TABLE mah_documentation_next RENAME'
    await expect(migrate(interrupted)).rejects.toThrow('Aplikasi ditutup')
    await migrate(db)
    await migrate(db)

    expect(await listDocumentation(db)).toEqual([folder])
  })

  it('menyimpan tautan Google Photos dan memulihkannya dari cadangan', async () => {
    const db = await createSqlJsDb({ persistKey: null })
    await migrate(db)
    const photo = { id: 'photos', title: 'Foto wedding', source: 'photos-link' as const }
    const urls = [
      'https://photos.app.goo.gl/album-test',
      'https://photos.google.com/u/2/album/private_album?authuser=2',
      'https://photos.google.com/share/wedding_album/photo/portrait?key=sharing-test',
      'https://photos.google.com/photo/portrait',
    ]
    for (const location of urls) {
      await saveDocumentation(db, { ...photo, location: ` ${location}#fragment ` })
      expect(await listDocumentation(db)).toEqual([{ ...photo, location }])
    }
    const backup = await dumpAll(db)
    await removeDocumentation(db, photo.id)
    await restoreAll(db, backup)
    expect(await listDocumentation(db)).toEqual([{ ...photo, location: urls[urls.length - 1] }])
  })

  it('menolak alamat Google Photos yang bukan tautan album atau foto', async () => {
    const db = await createSqlJsDb({ persistKey: null })
    await migrate(db)
    for (const location of [
      'http://photos.google.com/share/album',
      'https://photos.google.com/albums',
      'https://photos.google.com/share/',
      'https://photos.google.com/u/abc/album/album-id',
      'https://photos.google.com.example.com/share/album',
      'https://someone@photos.google.com/share/album',
      'https://photos.google.com:444/share/album',
      'https://photos.app.goo.gl/test/extra',
      'https://photos.app.goo.gl/',
    ]) {
      await expect(saveDocumentation(db, {
        id: 'invalid', title: 'Contoh', source: 'photos-link', location,
      })).rejects.toThrow('tautan album atau foto dari Google Photos')
    }
    expect(await listDocumentation(db)).toEqual([])
  })
})
