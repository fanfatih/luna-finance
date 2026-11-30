import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './adapter'
import { createSqlJsDb } from './sqljs'
import { migrate } from './schema'
import { dumpAll, restoreAll } from './backup'
import { syncNow } from './sync'
import { deleteMomExpense, deleteProject, getProjectRow, listMomExpenses, monthCosts, saveProject, type ProjectInput } from './momentum'
import {
  collectMomBillReminders, deleteAssignment, deleteMomBill, deleteWorker, dueMomBillReminders, getWorker, honorOutstanding,
  honorSlipData, listMomBills, listProjectAssignments, listWorkerAssignments, listWorkers, momBillReminderText, payAssignments,
  payMomBill, saveAssignment, saveMomBill, saveWorker, unpayAssignment, upcomingMomBills, type AssignmentInput,
} from './workers'

let db: Db
beforeEach(async () => {
  db = await createSqlJsDb({ persistKey: null })
  await migrate(db)
})

const proj = (over: Partial<ProjectInput> = {}): ProjectInput => ({
  name: 'Pernikahan Andi dan Sari', clientName: 'Sari', clientContact: null, clientAddress: null,
  eventDate: '2026-12-20', venue: 'Gedung Serbaguna', deliverBy: null, stage: 'booking', discount: 0, note: null,
  items: [{ name: 'Paket Video', qty: 1, unitPrice: 8_000_000 }],
  ...over,
})

async function setup() {
  const pid = await saveProject(db, proj())
  const budi = await saveWorker(db, { name: 'Budi', role: 'videografer', phone: '0812', bank: 'BCA', accountNo: '123', accountName: 'Budi S' })
  const sari = await saveWorker(db, { name: 'Sari Editor', role: 'editor' })
  return { pid, budi, sari }
}

const assign = (pid: string, wid: string, over: Partial<AssignmentInput> = {}): AssignmentInput => ({
  projectId: pid, workerId: wid, role: 'Videografer', fee: 750_000, date: '2026-12-20', ...over,
})

describe('worker', () => {
  it('menyimpan, mengubah, dan menampilkan worker berurut nama', async () => {
    const { budi } = await setup()
    await saveWorker(db, { name: 'Budi Santoso', role: 'fotografer', phone: ' 0812 ', bank: '', accountNo: '' }, budi)
    const list = await listWorkers(db)
    expect(list.map((w) => w.name)).toEqual(['Budi Santoso', 'Sari Editor'])
    expect(list[0]).toMatchObject({ role: 'fotografer', phone: '0812', bank: null, account_no: null, jobs: 0, unpaid: 0 })
  })

  it('menolak isian yang tidak valid', async () => {
    await expect(saveWorker(db, { name: ' ', role: 'editor' })).rejects.toThrow('Nama worker wajib')
    await expect(saveWorker(db, { name: 'A', role: 'dukun' })).rejects.toThrow('Peran tidak dikenal')
    await expect(saveWorker(db, { name: 'A'.repeat(81), role: 'editor' })).rejects.toThrow('terlalu panjang')
    await expect(saveWorker(db, { name: 'A', role: 'editor' }, 'tidak-ada')).rejects.toThrow('tidak ditemukan')
  })

  it('worker yang masih punya penugasan tidak bisa dihapus', async () => {
    const { pid, budi, sari } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    await expect(deleteWorker(db, budi)).rejects.toThrow('1 penugasan')
    await deleteAssignment(db, a)
    await deleteWorker(db, budi)
    expect(await getWorker(db, budi)).toBeNull()
    expect((await listWorkers(db)).map((w) => w.id)).toEqual([sari])
  })
})

describe('penugasan dan honor', () => {
  it('menugaskan worker ke project dengan honor, dan hitungan di daftar worker ikut', async () => {
    const { pid, budi } = await setup()
    await saveAssignment(db, assign(pid, budi))
    await saveAssignment(db, assign(pid, budi, { role: 'Drone', fee: 250_000 }))
    const w = (await getWorker(db, budi))!
    expect(w).toMatchObject({ jobs: 2, unpaid: 1_000_000, unpaid_jobs: 2 })
    expect((await listProjectAssignments(db, pid)).map((a) => a.role)).toEqual(['Videografer', 'Drone'])
    expect(await honorOutstanding(db)).toEqual({ amount: 1_000_000, jobs: 2, workers: 1 })
  })

  it('menolak honor nol, tanggal salah, penugasan ganda, dan project atau worker yang tidak ada', async () => {
    const { pid, budi } = await setup()
    await expect(saveAssignment(db, assign(pid, budi, { fee: 0 }))).rejects.toThrow('lebih dari nol')
    await expect(saveAssignment(db, assign(pid, budi, { fee: 1.5 }))).rejects.toThrow('lebih dari nol')
    await expect(saveAssignment(db, assign(pid, budi, { date: '20/12/2026' }))).rejects.toThrow('Tanggal kerja')
    await expect(saveAssignment(db, assign(pid, budi, { role: ' ' }))).rejects.toThrow('Peran')
    await expect(saveAssignment(db, assign('x', budi))).rejects.toThrow('Project tidak ditemukan')
    await expect(saveAssignment(db, assign(pid, 'x'))).rejects.toThrow('Worker tidak ditemukan')
    await saveAssignment(db, assign(pid, budi))
    await expect(saveAssignment(db, assign(pid, budi))).rejects.toThrow('sudah ditugaskan')
  })

  it('membayar honor membuat biaya Honor crew di project dan mengurangi laba', async () => {
    const { pid, budi, sari } = await setup()
    const a1 = await saveAssignment(db, assign(pid, budi))
    const a2 = await saveAssignment(db, assign(pid, sari, { role: 'Editor', fee: 500_000, date: '2026-12-22' }))
    expect(await payAssignments(db, [a1, a2], '2026-12-23')).toBe(2)

    const p = (await getProjectRow(db, pid))!
    expect(p.cost).toBe(1_250_000)
    const costs = await listMomExpenses(db, '2026-12-01', '2026-12-31')
    expect(costs).toHaveLength(2)
    expect(costs.map((c) => c.category)).toEqual(['honor', 'honor'])
    expect(costs.map((c) => c.name).sort()).toEqual(['Honor Budi', 'Honor Sari Editor'])
    expect((await monthCosts(db, '2026-12')).total).toBe(1_250_000)

    const mine = (await listProjectAssignments(db, pid)).find((a) => a.id === a1)!
    expect(mine.paid_date).toBe('2026-12-23')
    expect(mine.expense_id).toBeTruthy()
    expect(await honorOutstanding(db)).toEqual({ amount: 0, jobs: 0, workers: 0 })
  })

  it('membayar dua kali tidak menggandakan biaya', async () => {
    const { pid, budi } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    expect(await payAssignments(db, [a], '2026-12-23')).toBe(1)
    expect(await payAssignments(db, [a], '2026-12-24')).toBe(0)
    expect((await getProjectRow(db, pid))!.cost).toBe(750_000)
  })

  it('tanggal bayar yang salah ditolak sebelum ada yang berubah', async () => {
    const { pid, budi } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    await expect(payAssignments(db, [a], 'kemarin')).rejects.toThrow('Tanggal bayar')
    expect((await getProjectRow(db, pid))!.cost).toBe(0)
  })

  it('honor yang sudah dibayar tidak bisa diubah atau dihapus sampai pembayarannya dibatalkan', async () => {
    const { pid, budi } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    await payAssignments(db, [a], '2026-12-23')
    await expect(saveAssignment(db, assign(pid, budi, { fee: 900_000 }), a)).rejects.toThrow('sudah dibayar')
    await expect(deleteAssignment(db, a)).rejects.toThrow('sudah dibayar')

    await unpayAssignment(db, a)
    expect((await getProjectRow(db, pid))!.cost).toBe(0)
    expect(await listMomExpenses(db, '2026-12-01', '2026-12-31')).toHaveLength(0)
    await saveAssignment(db, assign(pid, budi, { fee: 900_000 }), a)
    expect((await getWorker(db, budi))!.unpaid).toBe(900_000)
  })

  it('menghapus biaya honor dari Keuangan mengembalikan penugasan jadi belum dibayar', async () => {
    const { pid, budi } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    await payAssignments(db, [a], '2026-12-23')
    const [exp] = await listMomExpenses(db, '2026-12-01', '2026-12-31')
    await deleteMomExpense(db, exp.id)
    const row = (await listProjectAssignments(db, pid))[0]
    expect(row.paid_date).toBeNull()
    expect(row.expense_id).toBeNull()
    expect(await honorOutstanding(db)).toMatchObject({ amount: 750_000, jobs: 1 })
  })

  it('menghapus project membawa penugasan yang belum dibayar, tapi project dengan honor terbayar ditolak', async () => {
    const { pid, budi } = await setup()
    const a = await saveAssignment(db, assign(pid, budi))
    await deleteProject(db, pid)
    expect(await listWorkerAssignments(db, budi)).toHaveLength(0)
    expect(await honorOutstanding(db)).toEqual({ amount: 0, jobs: 0, workers: 0 })
    await deleteWorker(db, budi)

    const p2 = await saveProject(db, proj({ name: 'Prewed' }))
    const w2 = await saveWorker(db, { name: 'Dina', role: 'fotografer' })
    const a2 = await saveAssignment(db, assign(p2, w2, { role: 'Fotografer' }))
    await payAssignments(db, [a2], '2026-12-23')
    await expect(deleteProject(db, p2)).rejects.toThrow('1 biaya')
    expect(a).not.toBe(a2)
  })

  it('daftar penugasan worker bisa dibatasi bulan', async () => {
    const { pid, budi } = await setup()
    await saveAssignment(db, assign(pid, budi, { date: '2026-11-30' }))
    await saveAssignment(db, assign(pid, budi, { role: 'Drone', date: '2026-12-20' }))
    expect(await listWorkerAssignments(db, budi)).toHaveLength(2)
    expect((await listWorkerAssignments(db, budi, '2026-12-01', '2026-12-31')).map((a) => a.role)).toEqual(['Drone'])
  })
})

describe('slip honor', () => {
  it('berisi pekerjaan satu bulan beserta status bayarnya', async () => {
    const { pid, budi } = await setup()
    const p2 = await saveProject(db, proj({ name: 'Prewed Dina' }))
    const a1 = await saveAssignment(db, assign(pid, budi, { date: '2026-12-20' }))
    await saveAssignment(db, assign(p2, budi, { role: 'Drone', fee: 250_000, date: '2026-12-05' }))
    await saveAssignment(db, assign(p2, budi, { role: 'Asisten', fee: 100_000, date: '2026-11-05' }))
    await payAssignments(db, [a1], '2026-12-23')

    const slip = await honorSlipData(db, budi, '2026-12', '2026-12-24')
    expect(slip.periodLabel).toBe('Desember 2026')
    expect(slip.issueDate).toBe('2026-12-24')
    expect(slip.worker).toMatchObject({ name: 'Budi', role: 'Videografer', bank: 'BCA', accountNo: '123', accountName: 'Budi S' })
    expect(slip.lines.map((l) => [l.date, l.project, l.role, l.fee, l.paidDate])).toEqual([
      ['2026-12-05', 'Prewed Dina', 'Drone', 250_000, null],
      ['2026-12-20', 'Pernikahan Andi dan Sari', 'Videografer', 750_000, '2026-12-23'],
    ])
    await expect(honorSlipData(db, 'x', '2026-12')).rejects.toThrow('Worker tidak ditemukan')
  })
})

describe('tagihan rutin Momentum', () => {
  const bill = { name: 'Langganan Adobe', category: 'software', amount: 800_000, period: 'bulanan', nextDue: '2026-12-05' }

  it('menyimpan dan menampilkan berurut jatuh tempo', async () => {
    await saveMomBill(db, { ...bill, name: 'Domain', period: 'tahunan', nextDue: '2027-02-10', amount: 200_000 })
    await saveMomBill(db, bill)
    expect((await listMomBills(db)).map((b) => b.name)).toEqual(['Langganan Adobe', 'Domain'])
    expect((await upcomingMomBills(db, 1)).map((b) => b.name)).toEqual(['Langganan Adobe'])
  })

  it('menolak isian yang tidak valid', async () => {
    await expect(saveMomBill(db, { ...bill, name: '' })).rejects.toThrow('Nama tagihan')
    await expect(saveMomBill(db, { ...bill, amount: 0 })).rejects.toThrow('Nominal')
    await expect(saveMomBill(db, { ...bill, category: 'honorarium' })).rejects.toThrow('Kategori')
    await expect(saveMomBill(db, { ...bill, period: 'mingguan' })).rejects.toThrow('Siklus')
    await expect(saveMomBill(db, { ...bill, nextDue: '5 Des' })).rejects.toThrow('jatuh tempo')
    await expect(saveMomBill(db, bill, 'x')).rejects.toThrow('tidak ditemukan')
  })

  it('membayar mencatat biaya umum dan memajukan jatuh tempo satu siklus', async () => {
    const id = await saveMomBill(db, bill)
    await payMomBill(db, id, { date: '2026-12-05', amount: 800_000 })
    const [b] = await listMomBills(db)
    expect(b.next_due).toBe('2027-01-05')
    const costs = await listMomExpenses(db, '2026-12-01', '2026-12-31')
    expect(costs).toHaveLength(1)
    expect(costs[0]).toMatchObject({ name: 'Langganan Adobe', category: 'software', project_id: null, spread_months: 1 })
  })

  it('tagihan tahunan dibagi 12 bulan dan tanggal acuan tidak bergeser', async () => {
    const id = await saveMomBill(db, { ...bill, name: 'Hosting', period: 'tahunan', amount: 1_200_000, nextDue: '2026-12-31' })
    await payMomBill(db, id, { date: '2026-12-31', amount: 1_200_000 })
    expect((await listMomBills(db))[0].next_due).toBe('2027-12-31')
    expect((await monthCosts(db, '2027-03')).total).toBe(100_000)

    const m = await saveMomBill(db, { ...bill, name: 'Cloud', nextDue: '2026-01-31' })
    await payMomBill(db, m, { date: '2026-01-31', amount: 800_000 })
    expect((await listMomBills(db)).find((b) => b.id === m)!.next_due).toBe('2026-02-28')
    await payMomBill(db, m, { date: '2026-02-28', amount: 800_000 })
    expect((await listMomBills(db)).find((b) => b.id === m)!.next_due).toBe('2026-03-31')
  })

  it('menghapus tagihan rutin tidak menghapus biaya yang sudah dicatat', async () => {
    const id = await saveMomBill(db, bill)
    await payMomBill(db, id, { date: '2026-12-05', amount: 800_000 })
    await deleteMomBill(db, id)
    expect(await listMomBills(db)).toHaveLength(0)
    expect(await listMomExpenses(db, '2026-12-01', '2026-12-31')).toHaveLength(1)
  })

  it('pengingat muncul H-3 dan sekali saja, dengan teks bertanda Momentum', async () => {
    const id = await saveMomBill(db, bill)
    await db.run(`UPDATE mom_recurring SET updated_at = ? WHERE id = ?`, [new Date(2026, 10, 1).getTime(), id])
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime()
    expect(await collectMomBillReminders(db, at(1, 10))).toHaveLength(0)
    const first = await collectMomBillReminders(db, at(2, 10))
    expect(first).toHaveLength(1)
    expect(first[0].kind).toBe('h3')
    expect(await collectMomBillReminders(db, at(2, 11))).toHaveLength(0)
    const t = momBillReminderText(first[0])
    expect(t.title).toBe('Tagihan Langganan Adobe (Momentum)')
    expect(t.body).toContain('800.000')
    // terlambat: sekali per hari
    expect((await collectMomBillReminders(db, at(7, 10)))[0].kind).toBe('late')
    expect(await collectMomBillReminders(db, at(7, 15))).toHaveLength(0)
    expect(await collectMomBillReminders(db, at(8, 10))).toHaveLength(1)
  })

  it('fungsi murni tidak mengingatkan tagihan yang masih jauh', () => {
    const b = { id: 'a', name: 'X', category: 'lain' as const, amount: 1, period: 'bulanan' as const, next_due: '2026-12-20', anchor_day: 20, updated_at: 0 }
    expect(dueMomBillReminders([b], new Date(2026, 11, 1, 12).getTime(), new Set())).toHaveLength(0)
  })
})

describe('cadangan dan sinkron', () => {
  async function seed(d: Db) {
    const pid = await saveProject(d, proj())
    const wid = await saveWorker(d, { name: 'Budi', role: 'videografer', bank: 'BCA', accountNo: '123' })
    const aid = await saveAssignment(d, assign(pid, wid))
    await payAssignments(d, [aid], '2026-12-23')
    const bid = await saveMomBill(d, { name: 'Adobe', category: 'software', amount: 800_000, period: 'bulanan', nextDue: '2026-12-05' })
    return { pid, wid, aid, bid }
  }

  it('cadangan dan pemulihan membawa worker, penugasan, dan tagihan rutin', async () => {
    const { pid, wid } = await seed(db)
    const dump = await dumpAll(db)
    const other = await createSqlJsDb({ persistKey: null })
    await migrate(other)
    await restoreAll(other, JSON.parse(JSON.stringify(dump)))
    expect((await getWorker(other, wid))!.name).toBe('Budi')
    expect(await listProjectAssignments(other, pid)).toEqual(await listProjectAssignments(db, pid))
    expect(await listMomBills(other)).toEqual(await listMomBills(db))
  })

  it('cadangan lama tanpa tabel baru tetap bisa dipulihkan', async () => {
    const dump = await dumpAll(db)
    for (const t of ['mom_workers', 'mom_assignments', 'mom_recurring']) delete (dump.tables as Record<string, unknown>)[t]
    await expect(restoreAll(db, dump)).resolves.toBeUndefined()
  })

  it('perangkat kedua mendapat worker, penugasan, dan tagihan rutin yang sama', async () => {
    const tables: Record<string, Map<string, Record<string, unknown>>> = {}
    let clock = 1000
    const fetchFake = (async (_u: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { v: number; push: Record<string, Record<string, unknown>[]>; since: Record<string, string> }
      expect(body.v).toBe(8)
      clock += 1
      for (const [t, rows] of Object.entries(body.push)) {
        tables[t] ??= new Map()
        for (const r of rows) {
          const cur = tables[t].get(String(r.id))
          if (!cur || Number(cur.updated_at) < Number(r.updated_at)) tables[t].set(String(r.id), { ...r, synced_at: clock })
        }
      }
      const pull: Record<string, unknown> = {}
      for (const t of Object.keys(body.since)) {
        const [ts, id = '0'] = body.since[t].split('|')
        const rows = [...(tables[t]?.values() ?? [])]
          .filter((r) => Number(r.synced_at) > Number(ts) || (Number(r.synced_at) === Number(ts) && String(r.id) > id))
          .sort((a, b) => Number(a.synced_at) - Number(b.synced_at) || String(a.id).localeCompare(String(b.id)))
        const last = rows[rows.length - 1]
        pull[t] = { rows, next: last ? `${last.synced_at}|${last.id}` : null }
      }
      return new Response(JSON.stringify({ pull, more: false }), { status: 200 })
    }) as unknown as typeof fetch
    const cfg = { url: 'https://x.test', key: 'k' }

    const { pid, wid } = await seed(db)
    await syncNow(db, cfg, fetchFake)
    const b = await createSqlJsDb({ persistKey: null })
    await migrate(b)
    await syncNow(b, cfg, fetchFake)
    expect(await getWorker(b, wid)).toEqual(await getWorker(db, wid))
    expect(await listProjectAssignments(b, pid)).toEqual(await listProjectAssignments(db, pid))
    expect(await listMomBills(b)).toEqual(await listMomBills(db))
    expect(await honorOutstanding(b)).toEqual({ amount: 0, jobs: 0, workers: 0 })
  })
})
