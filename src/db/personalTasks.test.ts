import { describe, expect, it } from 'vitest'
import { dumpAll, restoreAll } from './backup'
import { saveEvent, listEvents } from './events'
import { deletePersonalTask, listPersonalTasks, savePersonalTask, setPersonalTaskCompleted } from './personalTasks'
import { migrate } from './schema'
import { createSqlJsDb } from './sqljs'
import { SYNC_TABLES } from './sync'

const task = { title: ' Review portofolio ', due_date: '2026-12-31', note: ' Pilih foto ', priority: 'high' as const }

async function fresh() {
  const db = await createSqlJsDb()
  await migrate(db)
  return db
}

describe('tugas pribadi', () => {
  it('mengurutkan tenggat, menyunting, mencentang, membuka kembali, dan menghapus tugas', async () => {
    const db = await fresh()
    await savePersonalTask(db, { title: 'Susun ide', due_date: null, note: null })
    await savePersonalTask(db, task)
    const [first] = await listPersonalTasks(db)
    expect(first).toMatchObject({ title: 'Review portofolio', note: 'Pilih foto', priority: 'high', completed_at: null })
    await setPersonalTaskCompleted(db, first.id, true)
    await savePersonalTask(db, { ...task, due_date: null }, first.id)
    const [active, completed] = await listPersonalTasks(db)
    expect(active.title).toBe('Susun ide')
    expect(completed).toMatchObject({ id: first.id, due_date: null, completed_at: expect.any(Number) })
    await setPersonalTaskCompleted(db, first.id, false)
    expect(await listPersonalTasks(db)).toContainEqual({ ...completed, completed_at: null })
    await deletePersonalTask(db, first.id)
    expect(await listPersonalTasks(db)).toEqual([active])
  })

  it('menampilkan prioritas tinggi lebih dahulu pada tenggat yang sama', async () => {
    const db = await fresh()
    await savePersonalTask(db, task)
    await savePersonalTask(db, { title: 'Susun ide', due_date: task.due_date, note: null })
    const tasks = await listPersonalTasks(db)
    expect(tasks.map((entry) => entry.priority)).toEqual(['high', 'normal'])
  })

  it('menolak judul kosong, tanggal yang tidak ada, dan catatan terlalu panjang', async () => {
    const db = await fresh()
    await expect(savePersonalTask(db, { ...task, title: ' ' })).rejects.toThrow(/Nama tugas/)
    await expect(savePersonalTask(db, { ...task, due_date: '2026-02-29' })).rejects.toThrow(/Tanggal/)
    await expect(savePersonalTask(db, { ...task, note: 'a'.repeat(2001) })).rejects.toThrow(/Catatan/)
    expect(await listPersonalTasks(db)).toEqual([])
  })

  it('migrasi dari 0.12.0 mempertahankan kegiatan kalender dan membuat tabel tugas', async () => {
    const db = await fresh()
    await saveEvent(db, {
      title: 'Rapat', date: '2026-12-31', category: 'pribadi', note: null,
      start_time: '09:00', end_time: null, remind_day: true, remind_hours: false,
    })
    const before = await listEvents(db, '2026-12-31', '2026-12-31')
    await db.run('DROP TABLE personal_tasks')
    await db.run("UPDATE meta SET value = '11' WHERE key = 'schema_version'")
    await migrate(db)
    await migrate(db)
    expect(await listEvents(db, '2026-12-31', '2026-12-31')).toEqual(before)
    expect(await listPersonalTasks(db)).toEqual([])
  })

  it('memulihkan tugas dari cadangan, menerima cadangan lama, dan menjaga tugas tetap lokal', async () => {
    const source = await fresh()
    await savePersonalTask(source, task)
    const [item] = await listPersonalTasks(source)
    await setPersonalTaskCompleted(source, item.id, true)
    const backup = await dumpAll(source)
    const restored = await fresh()
    await restoreAll(restored, backup)
    expect(await listPersonalTasks(restored)).toEqual(await listPersonalTasks(source))
    delete backup.tables.personal_tasks
    await restoreAll(restored, backup)
    expect(await listPersonalTasks(restored)).toEqual([])
    expect(SYNC_TABLES).not.toContain('personal_tasks')
  })
})
