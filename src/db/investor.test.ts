import { beforeEach, describe, expect, it } from 'vitest'
import type { Db } from './adapter'
import { createSqlJsDb } from './sqljs'
import { migrate } from './schema'
import { dumpAll, restoreAll } from './backup'
import { addChannel, daySummary, saveDailyRecord } from './finance'
import { saveExpense } from './expenses'
import {
  addDeposit, addWithdrawal, buildReport, collectInvestorReminders, computePayout, deleteDeposit, deleteInvestor, deletePayout,
  deleteWithdrawal, getPayout, historyEvents, investorCapitalNow, investorSummary, latestReportCopy, listDeposits, listInvestors,
  listPayouts, listReports, listWithdrawals, loadInvestorSettings, payWithdrawal, saveInvestor, saveInvestorSettings,
  setPayoutStatus, unpayWithdrawal, updateDeposit, updateWithdrawal,
} from './investor'
import { DEFAULT_INVESTOR_SETTINGS, investorCsv, reportMessage } from '@/lib/investor'

let db: Db
let sb: string
let inv: string

beforeEach(async () => {
  db = await createSqlJsDb({ persistKey: null })
  await migrate(db)
  sb = await addChannel(db, 'Seabank', 8_000_000, '2026-12-01')
  inv = await saveInvestor(db, { name: 'Temanku', phone: '0812' })
})

/** Catat saldo seabank hari itu. Profit hari itu = selisih saldo dikurangi modal masuk di hari yang sama. */
const balance = (date: string, amount: number) => saveDailyRecord(db, date, { [sb]: amount }, null)

/**
 * Skenario PRD: setor 1jt (15 Des), profit Januari 1,5jt, bagi hasil ditambahkan (contoh 1: 58.140),
 * setor lagi 1jt (20 Jan), profit Februari 1jt -> modal 2.058.140 (contoh 5: 63.930).
 */
async function januari() {
  await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000, channelId: sb })
  await balance('2026-12-15', 9_000_000) // saldo naik 1jt = setoran, profit 0
  await balance('2027-01-15', 10_500_000) // profit 1,5jt
}

describe('pengaturan', () => {
  it('bawaan sesuai PRD sampai diubah, lalu tersimpan dan divalidasi', async () => {
    expect(await loadInvestorSettings(db)).toEqual(DEFAULT_INVESTOR_SETTINGS)
    await saveInvestorSettings(db, { ...DEFAULT_INVESTOR_SETTINGS, rateLowBp: 3500, managerCapital: 9_000_000 })
    expect(await loadInvestorSettings(db)).toMatchObject({ rateLowBp: 3500, managerCapital: 9_000_000, threshold: 1_000_000 })
    await expect(saveInvestorSettings(db, { ...DEFAULT_INVESTOR_SETTINGS, calcDay: 40 })).rejects.toThrow('Tanggal hitung')
    expect((await db.all(`SELECT id FROM investor_settings`)).length).toBe(1)
    await saveInvestorSettings(db, DEFAULT_INVESTOR_SETTINGS)
    expect((await db.all(`SELECT id FROM investor_settings`)).length).toBe(1)
  })
})

describe('investor', () => {
  it('menyimpan, mengubah, dan memvalidasi data investor', async () => {
    await saveInvestor(db, { name: 'Temanku Baru', bank: 'BCA', accountNo: '123' }, inv)
    const l = await listInvestors(db)
    expect(l).toHaveLength(1)
    expect(l[0]).toMatchObject({ name: 'Temanku Baru', bank: 'BCA', account_no: '123' })
    await expect(saveInvestor(db, { name: '  ' })).rejects.toThrow('Nama investor wajib')
    await expect(saveInvestor(db, { name: 'x', joinedDate: 'kemarin' })).rejects.toThrow('Tanggal')
  })

  it('investor yang sudah punya dana tidak bisa dihapus, yang kosong bisa', async () => {
    const lain = await saveInvestor(db, { name: 'Kosong' })
    await deleteInvestor(db, lain)
    expect(await listInvestors(db)).toHaveLength(1)
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await expect(deleteInvestor(db, inv)).rejects.toThrow('tidak bisa dihapus')
  })
})

describe('setoran', () => {
  it('tercatat sebagai modal masuk, tidak jadi profit, dan ikut berubah saat diedit atau dihapus', async () => {
    const id = await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000, channelId: sb, note: 'transfer BCA' })
    const moves = await db.all<{ amount: number; note: string }>(`SELECT amount, note FROM capital_moves WHERE deleted_at IS NULL`)
    expect(moves).toEqual([{ amount: 1_000_000, note: 'Setoran investor Temanku ke Seabank' }])
    await balance('2026-12-15', 9_000_000)
    expect((await daySummary(db, '2026-12-15')).profit).toBe(0)

    await updateDeposit(db, id, { date: '2026-12-16', amount: 1_200_000, channelId: sb, note: null })
    const after = await db.all<{ date: string; amount: number }>(`SELECT date, amount FROM capital_moves WHERE deleted_at IS NULL`)
    expect(after).toEqual([{ date: '2026-12-16', amount: 1_200_000 }])
    expect((await listDeposits(db, inv))[0]).toMatchObject({ amount: 1_200_000, channel_name: 'Seabank' })

    await deleteDeposit(db, id)
    expect(await listDeposits(db, inv)).toHaveLength(0)
    expect(await db.all(`SELECT 1 FROM capital_moves WHERE deleted_at IS NULL`)).toHaveLength(0)
  })

  it('menolak nominal nol, tanggal rusak, dan channel yang tidak ada', async () => {
    await expect(addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 0 })).rejects.toThrow('lebih dari nol')
    await expect(addDeposit(db, { investorId: inv, date: '15/12', amount: 1000 })).rejects.toThrow('Tanggal')
    await expect(addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1000, channelId: 'nope' })).rejects.toThrow('Channel')
    expect(await db.all(`SELECT 1 FROM capital_moves`)).toHaveLength(0)
  })
})

describe('penarikan', () => {
  it('menolak penarikan melebihi modal, dan modal berkurang sejak dicatat', async () => {
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await expect(addWithdrawal(db, { investorId: inv, requestDate: '2026-12-20', effectiveDate: '2026-12-23', amount: 1_000_001 })).rejects.toThrow('melebihi modal')
    await addWithdrawal(db, { investorId: inv, requestDate: '2026-12-20', effectiveDate: '2026-12-23', amount: 400_000 })
    expect(await investorCapitalNow(db, inv)).toBe(600_000)
    await expect(addWithdrawal(db, { investorId: inv, requestDate: '2026-12-21', effectiveDate: '2026-12-24', amount: 700_000 })).rejects.toThrow('melebihi modal')
  })

  it('tanggal efektif tidak boleh sebelum tanggal permintaan', async () => {
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await expect(addWithdrawal(db, { investorId: inv, requestDate: '2026-12-20', effectiveDate: '2026-12-19', amount: 1000 })).rejects.toThrow('sebelum tanggal permintaan')
  })

  it('uang baru tercatat keluar saat ditandai dibayar, dan bisa dibatalkan', async () => {
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    const w = await addWithdrawal(db, { investorId: inv, requestDate: '2026-12-20', effectiveDate: '2026-12-23', amount: 400_000, channelId: sb })
    expect(await db.all(`SELECT 1 FROM capital_moves WHERE amount < 0 AND deleted_at IS NULL`)).toHaveLength(0)

    await payWithdrawal(db, w, '2026-12-23')
    const out = await db.all<{ amount: number; date: string }>(`SELECT amount, date FROM capital_moves WHERE amount < 0 AND deleted_at IS NULL`)
    expect(out).toEqual([{ amount: -400_000, date: '2026-12-23' }])
    await expect(payWithdrawal(db, w, '2026-12-24')).rejects.toThrow('sudah ditandai')
    await expect(updateWithdrawal(db, w, { requestDate: '2026-12-20', effectiveDate: '2026-12-23', amount: 100_000 })).rejects.toThrow('sudah dibayar')

    await unpayWithdrawal(db, w)
    expect(await db.all(`SELECT 1 FROM capital_moves WHERE amount < 0 AND deleted_at IS NULL`)).toHaveLength(0)
    expect((await listWithdrawals(db, inv))[0].paid_date).toBeNull()

    await updateWithdrawal(db, w, { requestDate: '2026-12-20', effectiveDate: '2026-12-25', amount: 300_000 })
    expect((await listWithdrawals(db, inv))[0]).toMatchObject({ amount: 300_000, effective_date: '2026-12-25' })
    await deleteWithdrawal(db, w)
    expect(await listWithdrawals(db, inv)).toHaveLength(0)
  })

  it('setoran yang sudah dipakai penarikan tidak bisa dihapus atau dikecilkan', async () => {
    const d = await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await addWithdrawal(db, { investorId: inv, requestDate: '2026-12-20', effectiveDate: '2026-12-23', amount: 800_000 })
    await expect(deleteDeposit(db, d)).rejects.toThrow('melebihi modal')
    await expect(updateDeposit(db, d, { date: '2026-12-15', amount: 500_000 })).rejects.toThrow('melebihi modal')
    expect((await listDeposits(db, inv))[0].amount).toBe(1_000_000)
    expect((await db.all<{ amount: number }>(`SELECT amount FROM capital_moves WHERE deleted_at IS NULL`))[0].amount).toBe(1_000_000)
  })
})

describe('hitung bagi hasil: skenario PRD berantai (contoh 1 lalu contoh 5)', () => {
  it('Januari: modal 1jt, profit 1,5jt -> 58.140; Februari: modal 2.058.140, profit 1jt -> 63.930', async () => {
    await januari()
    const jan = await computePayout(db, inv, '2027-01')
    const p = await getPayout(db, jan)
    expect(p).toMatchObject({
      month: '2027-01', period_from: '2026-12-31', period_to: '2027-01-30', manager_capital: 7_600_000, investor_capital: 1_000_000,
      gross_profit: 1_500_000, burden: 0, net_profit: 1_500_000, weighted: 500_000, share: 58_140, status: 'draf',
    })

    await setPayoutStatus(db, jan, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, jan, 'ditambahkan', '2027-01-30')

    // setoran kedua (20 Jan) belum ikut bulan Januari, baru Februari
    await addDeposit(db, { investorId: inv, date: '2027-01-20', amount: 1_000_000 })
    await balance('2027-01-20', 11_500_000)
    await balance('2027-02-10', 12_500_000) // profit 1jt

    const feb = await getPayout(db, await computePayout(db, inv, '2027-02'))
    expect(feb).toMatchObject({
      period_from: '2027-01-31', period_to: '2027-02-28', investor_capital: 2_058_140, net_profit: 1_000_000, weighted: 300_000, share: 63_930,
    })
  })

  it('setoran sesudah hitungan Januari dikirim ditolak bila tanggalnya sudah masuk hitungan itu', async () => {
    await januari()
    const jan = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, jan, 'dikirim', '2027-01-30')
    await expect(addDeposit(db, { investorId: inv, date: '2026-12-20', amount: 500_000 })).rejects.toThrow('bukan draf')
    // tanggal sesudah batas masih boleh
    await expect(addDeposit(db, { investorId: inv, date: '2027-01-20', amount: 500_000 })).resolves.toBeTruthy()
  })
})

describe('hitung bagi hasil: aturan', () => {
  it('bulan rugi = Rp0 dan modal tidak berkurang', async () => {
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 3_000_000 })
    await balance('2026-12-15', 11_000_000)
    await balance('2027-01-15', 10_800_000) // profit -200.000
    const p = await getPayout(db, await computePayout(db, inv, '2027-01'))
    expect(p).toMatchObject({ net_profit: -200_000, share: 0, weighted: 0 })
    await setPayoutStatus(db, p.id, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, p.id, 'ditambahkan', '2027-01-30')
    expect(await investorCapitalNow(db, inv)).toBe(3_000_000)
  })

  it('biaya operasional bulan itu mengurangi profit bersih, dan profit bersih negatif membuat Rp0', async () => {
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await balance('2026-12-15', 9_000_000)
    await balance('2027-01-15', 9_400_000) // profit kotor 400.000
    await saveExpense(db, { date: '2027-01-10', name: 'Server', category: 'server', amount: 150_000, channelId: null, spreadMonths: 1 })
    const a = await getPayout(db, await computePayout(db, inv, '2027-01'))
    expect(a).toMatchObject({ gross_profit: 400_000, burden: 150_000, net_profit: 250_000 })
    expect(a.share).toBe(Math.round(((1_000_000 / 8_600_000) * 250_000 * 30) / 100))

    await saveExpense(db, { date: '2027-01-12', name: 'Iklan', category: 'iklan', amount: 500_000, channelId: null, spreadMonths: 1 })
    const b = await getPayout(db, await computePayout(db, inv, '2027-01')) // hitung ulang draf yang sama
    expect(b.id).toBe(a.id)
    expect(b).toMatchObject({ net_profit: -250_000, share: 0 })
    expect(await listPayouts(db, inv)).toHaveLength(1)
  })

  it('pengaturan persentase dan modal pengelola yang diubah dipakai hitungan berikutnya, dan tersimpan di hitungan', async () => {
    await saveInvestorSettings(db, { ...DEFAULT_INVESTOR_SETTINGS, managerCapital: 9_000_000, rateLowBp: 5000, rateHighBp: 6000 })
    await januari()
    const p = await getPayout(db, await computePayout(db, inv, '2027-01'))
    // 1jt/(10jt) x (50% x 1jt + 60% x 0,5jt) = 80.000
    expect(p).toMatchObject({ manager_capital: 9_000_000, share: 80_000, weighted: 800_000 })
    await setPayoutStatus(db, p.id, 'dikirim', '2027-01-30')
    // angka yang dipakai tersimpan di hitungan: mengubah pengaturan sesudahnya tidak mengubah laporan yang sudah ada
    await saveInvestorSettings(db, DEFAULT_INVESTOR_SETTINGS)
    const report = await buildReport(db, p.id, '2027-01-30')
    expect(report).toMatchObject({ rateLowBp: 5000, rateHighBp: 6000, share: 80_000 })
  })

  it('tanpa setoran atau bulan sebelum modal berlaku ditolak dengan alasan jelas', async () => {
    await expect(computePayout(db, inv, '2027-01')).rejects.toThrow('Belum ada modal')
    await addDeposit(db, { investorId: inv, date: '2026-12-15', amount: 1_000_000 })
    await expect(computePayout(db, inv, '2026-12')).rejects.toThrow('Belum ada modal')
    await expect(computePayout(db, inv, '2027-13')).rejects.toThrow('Bulan tidak valid')
  })

  it('bulan berikutnya tidak bisa dihitung sebelum bulan sebelumnya ditambahkan ke modal', async () => {
    await januari()
    const jan = await computePayout(db, inv, '2027-01')
    await expect(computePayout(db, inv, '2027-02')).rejects.toThrow('Januari 2027 belum ditambahkan')
    await setPayoutStatus(db, jan, 'dikirim', '2027-01-30')
    await expect(computePayout(db, inv, '2027-02')).rejects.toThrow('Januari 2027 belum ditambahkan')
    await setPayoutStatus(db, jan, 'ditambahkan', '2027-01-30')
    await expect(computePayout(db, inv, '2027-02')).resolves.toBeTruthy()
  })

  it('profit sampai tanggal hitung masuk bulan itu, sisanya (tanggal 31) bulan berikutnya', async () => {
    await januari()
    await balance('2027-01-31', 10_900_000) // +400.000 di tanggal 31: masuk Februari
    const jan = await getPayout(db, await computePayout(db, inv, '2027-01'))
    expect(jan.net_profit).toBe(1_500_000)
    await setPayoutStatus(db, jan.id, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, jan.id, 'ditambahkan', '2027-01-30')
    await balance('2027-02-10', 10_900_000)
    const feb = await getPayout(db, await computePayout(db, inv, '2027-02'))
    expect(feb.period_from).toBe('2027-01-31')
    expect(feb.gross_profit).toBe(400_000)
  })

  it('mencatat hari tanpa catatan saldo supaya laporan bisa memberi peringatan', async () => {
    await januari()
    const p = await getPayout(db, await computePayout(db, inv, '2027-01'))
    expect(p.period_days).toBe(31)
    expect(p.recorded_days).toBe(1)
  })
})

describe('status hitungan', () => {
  it('urutan draf -> dikirim -> ditambahkan, bisa mundur satu langkah, dan tidak bisa loncat', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await expect(setPayoutStatus(db, id, 'ditambahkan', '2027-01-30')).rejects.toThrow('Urutan status')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    expect(await getPayout(db, id)).toMatchObject({ status: 'dikirim', sent_date: '2027-01-30' })
    await setPayoutStatus(db, id, 'draf', '2027-01-30')
    expect(await getPayout(db, id)).toMatchObject({ status: 'draf', sent_date: null })
    await setPayoutStatus(db, id, 'dikirim', '2027-01-31')
    await setPayoutStatus(db, id, 'ditambahkan', '2027-01-31')
    expect(await getPayout(db, id)).toMatchObject({ status: 'ditambahkan', added_date: '2027-01-31' })
    await setPayoutStatus(db, id, 'dikirim', '2027-01-31')
    expect((await getPayout(db, id)).added_date).toBeNull()
  })

  it('belum tanggal hitung: tidak boleh dikirim', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await expect(setPayoutStatus(db, id, 'dikirim', '2027-01-29')).rejects.toThrow('Belum tanggal hitung (30 Jan 2027)')
    expect((await getPayout(db, id)).status).toBe('draf')
  })

  it('data berubah sesudah dihitung: tidak boleh dikirim sebelum dihitung ulang', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await balance('2027-01-20', 10_700_000) // profit bertambah
    await expect(setPayoutStatus(db, id, 'dikirim', '2027-01-30')).rejects.toThrow('Hitung ulang dulu')
    await computePayout(db, inv, '2027-01')
    await expect(setPayoutStatus(db, id, 'dikirim', '2027-01-30')).resolves.toBeUndefined()
  })

  it('menandai ditambahkan ke modal bukan uang masuk: tidak membuat modal masuk dan tidak mengubah profit harian', async () => {
    await januari()
    const movesBefore = await db.all(`SELECT id FROM capital_moves WHERE deleted_at IS NULL`)
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, id, 'ditambahkan', '2027-01-30')
    expect(await db.all(`SELECT id FROM capital_moves WHERE deleted_at IS NULL`)).toEqual(movesBefore)
    expect((await daySummary(db, '2027-01-15')).profit).toBe(1_500_000)
    expect(await investorCapitalNow(db, inv)).toBe(1_058_140)
  })

  it('hitungan yang dikirim atau ditambahkan tidak bisa ditimpa atau dihapus; draf bisa dihapus', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    await expect(computePayout(db, inv, '2027-01')).rejects.toThrow('sudah dikirim')
    await expect(deletePayout(db, id)).rejects.toThrow('berstatus draf')
    await setPayoutStatus(db, id, 'draf', '2027-01-30')
    await deletePayout(db, id)
    expect(await listPayouts(db, inv)).toHaveLength(0)
  })

  it('bulan yang sudah ditambahkan tidak bisa dibuka kembali bila bulan berikutnya sudah ada', async () => {
    await januari()
    const jan = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, jan, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, jan, 'ditambahkan', '2027-01-30')
    await balance('2027-02-10', 11_000_000)
    await computePayout(db, inv, '2027-02')
    await expect(setPayoutStatus(db, jan, 'dikirim', '2027-02-01')).rejects.toThrow('bulan berikutnya')
  })
})

describe('laporan', () => {
  it('menyimpan salinan saat dikirim, tidak berubah walau data sesudahnya berubah, dan tetap ada sebagai riwayat', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    expect(await latestReportCopy(db, id)).toBeNull()
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    const copy = (await latestReportCopy(db, id))!
    expect(copy).toMatchObject({
      investorName: 'Temanku', month: '2027-01', grossProfit: 1_500_000, netProfit: 1_500_000, share: 58_140, capitalAfter: 1_058_140,
      depositsInPeriod: 0, recordedDays: 1, periodDays: 31,
    })
    // data berubah sesudahnya: salinan tetap
    await saveInvestor(db, { name: 'Nama Lain' }, inv)
    expect((await latestReportCopy(db, id))!.investorName).toBe('Temanku')
    expect(await listReports(db, inv)).toHaveLength(1)
    await setPayoutStatus(db, id, 'draf', '2027-01-30')
    expect(await listReports(db, inv)).toHaveLength(1)
  })

  it('modal akhir memperhitungkan setoran dan penarikan yang jatuh di periode itu', async () => {
    await januari()
    await addDeposit(db, { investorId: inv, date: '2027-01-20', amount: 1_000_000 })
    await addWithdrawal(db, { investorId: inv, requestDate: '2027-01-22', effectiveDate: '2027-01-25', amount: 300_000 })
    const id = await computePayout(db, inv, '2027-01')
    const r = await buildReport(db, id, '2027-01-30')
    expect(r).toMatchObject({ investorCapital: 1_000_000, depositsInPeriod: 1_000_000, withdrawalsInPeriod: 300_000 })
    expect(r.capitalAfter).toBe(1_000_000 + 58_140 + 1_000_000 - 300_000)
    const t = reportMessage('Lunatopup', r)
    expect(t).toContain('Setoran bulan ini: Rp1.000.000')
    expect(t).toContain('Penarikan bulan ini: Rp300.000')
  })
})

describe('ringkasan dan CSV', () => {
  it('ringkasan menunjukkan modal, porsi, total bagi hasil, dan bulan berikutnya', async () => {
    await januari()
    let s = await investorSummary(db, inv, '2027-01-10')
    expect(s).toMatchObject({ capital: 1_000_000, portionPct: 11.63, totalDeposits: 1_000_000, totalShare: 0, nextMonth: '2027-01', nextCalcDate: '2027-01-30' })
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, id, 'ditambahkan', '2027-01-30')
    s = await investorSummary(db, inv, '2027-02-05')
    expect(s).toMatchObject({ capital: 1_058_140, totalShare: 58_140, nextMonth: '2027-02', nextCalcDate: '2027-02-28' })
    expect(s.lastPayout?.month).toBe('2027-01')
  })

  it('CSV riwayat memuat setoran, penarikan, dan bagi hasil dengan saldo berjalan yang benar', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    await setPayoutStatus(db, id, 'ditambahkan', '2027-01-30')
    await addWithdrawal(db, { investorId: inv, requestDate: '2027-02-01', effectiveDate: '2027-02-04', amount: 500_000, note: 'butuh' })
    const rows = investorCsv(await historyEvents(db, inv)).replace('﻿', '').split('\n')
    expect(rows).toHaveLength(4)
    expect(rows[1]).toMatch(/^2026-12-15,Setoran,Setoran,1000000,1000000,/)
    expect(rows[2]).toBe('2027-01-30,Bagi hasil,Bagi hasil Januari 2027,58140,1058140,')
    expect(rows[3]).toBe('2027-02-04,Penarikan,Penarikan (belum dibayar),-500000,558140,butuh')
  })
})

describe('pengingat', () => {
  const at = (s: string) => new Date(s).getTime()

  it('mengingatkan di tanggal hitung sekali saja, dan penarikan jatuh tempo sampai dibayar', async () => {
    await januari()
    const w = await addWithdrawal(db, { investorId: inv, requestDate: '2027-01-25', effectiveDate: '2027-01-30', amount: 200_000 })
    await db.run(`UPDATE investor_withdrawals SET updated_at = ? WHERE id = ?`, [at('2027-01-25T10:00:00'), w])

    expect(await collectInvestorReminders(db, at('2027-01-29T12:00:00'))).toHaveLength(0)
    const first = await collectInvestorReminders(db, at('2027-01-30T09:05:00'))
    expect(first.map((r) => r.kind).sort()).toEqual(['hitung', 'tarik-h0'])
    expect(await collectInvestorReminders(db, at('2027-01-30T15:00:00'))).toHaveLength(0)

    const next = await collectInvestorReminders(db, at('2027-01-31T09:05:00'))
    expect(next.map((r) => r.kind).sort()).toEqual(['hitung', 'tarik-late'])

    await payWithdrawal(db, w, '2027-01-31')
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-31')
    await setPayoutStatus(db, id, 'ditambahkan', '2027-01-31')
    expect(await collectInvestorReminders(db, at('2027-02-01T09:05:00'))).toHaveLength(0)
  })

  it('tanpa investor tidak ada pengingat dan tidak ada yang error', async () => {
    await deleteInvestor(db, inv)
    expect(await collectInvestorReminders(db, at('2027-01-30T09:05:00'))).toEqual([])
  })
})

describe('cadangan', () => {
  it('semua tabel investor ikut cadangan dan pulih persis', async () => {
    await januari()
    const id = await computePayout(db, inv, '2027-01')
    await setPayoutStatus(db, id, 'dikirim', '2027-01-30')
    await saveInvestorSettings(db, { ...DEFAULT_INVESTOR_SETTINGS, rateLowBp: 3200 })
    const dump = await dumpAll(db)
    for (const t of ['investors', 'investor_deposits', 'investor_withdrawals', 'investor_payouts', 'investor_reports', 'investor_settings']) {
      expect(dump.tables[t], t).toBeDefined()
    }
    expect(dump.tables.investor_payouts).toHaveLength(1)

    const other = await createSqlJsDb({ persistKey: null })
    await migrate(other)
    await restoreAll(other, JSON.parse(JSON.stringify(dump)))
    expect(await listInvestors(other)).toHaveLength(1)
    expect((await listPayouts(other, inv))[0]).toMatchObject({ status: 'dikirim', share: 58_140 })
    expect(await listReports(other, inv)).toHaveLength(1)
    expect((await loadInvestorSettings(other)).rateLowBp).toBe(3200)
  })

  it('cadangan lama tanpa tabel investor tetap bisa dipulihkan', async () => {
    const dump = await dumpAll(db)
    const old = JSON.parse(JSON.stringify(dump))
    for (const t of ['investors', 'investor_deposits', 'investor_withdrawals', 'investor_payouts', 'investor_reports', 'investor_settings']) delete old.tables[t]
    await expect(restoreAll(db, old)).resolves.toBeUndefined()
    expect(await listInvestors(db)).toHaveLength(0)
  })
})
