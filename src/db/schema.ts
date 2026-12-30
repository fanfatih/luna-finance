import type { Db } from './adapter'
import { DEFAULT_TASK_CATEGORIES } from './personalTaskCategories'

const CREATE_DOCUMENTATION = `CREATE TABLE IF NOT EXISTS mah_documentation (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, location TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('local','drive-desktop','drive-link')),
  updated_at INTEGER NOT NULL)`

/**
 * Tabel sinkronisasi punya updated_at (ms) dan deleted_at (hapus lunak).
 * Uang disimpan sebagai bilangan bulat Rupiah. Tanggal berbentuk YYYY-MM-DD.
 */
const MIGRATIONS: (string[] | ((db: Db) => Promise<void>))[] = [
  [
    `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
    `CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER NOT NULL)`,

    // Keuangan Lunatopup
    `CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, initial_balance INTEGER NOT NULL DEFAULT 0,
      initial_date TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS daily_records (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_daily_records_date ON daily_records(date)`,
    `CREATE TABLE IF NOT EXISTS daily_balances (
      id TEXT PRIMARY KEY, record_id TEXT NOT NULL, channel_id TEXT NOT NULL,
      balance INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_daily_balances_record ON daily_balances(record_id)`,
    `CREATE TABLE IF NOT EXISTS capital_moves (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_capital_date ON capital_moves(date)`,

    // Utang piutang
    `CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS debts (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('utang','piutang')),
      contact_id TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL,
      due_date TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_debts_date ON debts(date)`,
    `CREATE TABLE IF NOT EXISTS debt_payments (
      id TEXT PRIMARY KEY, debt_id TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL,
      note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_payments_debt ON debt_payments(debt_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payments_date ON debt_payments(date)`,

    // Lunapremium
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, has_account INTEGER NOT NULL DEFAULT 0,
      has_team INTEGER NOT NULL DEFAULT 0, team_capacity INTEGER,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL, name TEXT NOT NULL,
      duration_days INTEGER NOT NULL, price INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, contact TEXT, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, product_id TEXT NOT NULL, variant_id TEXT,
      start_date TEXT NOT NULL, duration_days INTEGER NOT NULL, end_date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 0, account_login TEXT, account_password_enc TEXT,
      team TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_subs_end ON subscriptions(end_date)`,
  ],
  // v2: email customer, kalender kegiatan pribadi, dan catatan pengingat yang sudah dikirim (tidak disinkronkan)
  [
    `ALTER TABLE customers ADD COLUMN email TEXT`,
    `CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, date TEXT NOT NULL, start_time TEXT, end_time TEXT,
      category TEXT NOT NULL DEFAULT 'pribadi', note TEXT,
      remind_day INTEGER NOT NULL DEFAULT 0, remind_hours INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_events_date ON events(date)`,
    `CREATE TABLE IF NOT EXISTS reminder_log (key TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
  ],
  // v3: data Top Spender bulanan dan voucher default bulanan Lunatopup
  [
    `CREATE TABLE IF NOT EXISTS top_spenders (
      id TEXT PRIMARY KEY, year INTEGER NOT NULL, month INTEGER NOT NULL, place INTEGER NOT NULL,
      account TEXT NOT NULL, total_spend INTEGER, voucher_code TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_top_spenders_period ON top_spenders(year, month)`,
    `CREATE TABLE IF NOT EXISTS monthly_vouchers (
      id TEXT PRIMARY KEY, year INTEGER NOT NULL, month INTEGER NOT NULL, name TEXT, used INTEGER,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_monthly_vouchers_period ON monthly_vouchers(year, month)`,
  ],
  // v4: langkah pesan WhatsApp per aplikasi dan link undangan per tim
  [
    `ALTER TABLE products ADD COLUMN wa_steps TEXT`,
    `CREATE TABLE IF NOT EXISTS team_links (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL, team TEXT NOT NULL, link TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_team_links_product ON team_links(product_id)`,
  ],
  // v5: biaya operasional dan tagihan rutin. channel_id kosong berarti dibayar di luar saldo aplikasi.
  // spread_months: 1 = dihitung di bulan dibayar, 12 = dibagi rata ke 12 bulan (biaya tahunan).
  [
    `CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'lain',
      amount INTEGER NOT NULL, channel_id TEXT, spread_months INTEGER NOT NULL DEFAULT 1,
      recurring_id TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date)`,
    `CREATE TABLE IF NOT EXISTS recurring_expenses (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'lain', amount INTEGER NOT NULL,
      period TEXT NOT NULL CHECK (period IN ('bulanan','tahunan')), next_due TEXT NOT NULL,
      anchor_day INTEGER NOT NULL, channel_id TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_expenses(next_due)`,
  ],
  // v6: Momentum. Project klien, item tagihannya, pembayaran klien, invoice, dan biaya.
  // event_id dan deliver_event_id menunjuk kegiatan di kalender Pribadi yang dibuat otomatis dari project.
  // Invoice menyimpan salinan data project (snapshot) supaya invoice yang sudah dikirim tidak berubah.
  [
    `CREATE TABLE IF NOT EXISTS mom_projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, client_name TEXT NOT NULL, client_contact TEXT, client_address TEXT,
      event_date TEXT, venue TEXT, deliver_by TEXT,
      stage TEXT NOT NULL DEFAULT 'inquiry' CHECK (stage IN ('inquiry','booking','produksi','selesai','batal')),
      discount INTEGER NOT NULL DEFAULT 0, note TEXT, event_id TEXT, deliver_event_id TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_projects_event ON mom_projects(event_date)`,
    `CREATE TABLE IF NOT EXISTS mom_items (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1,
      unit_price INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_items_project ON mom_items(project_id)`,
    `CREATE TABLE IF NOT EXISTS mom_payments (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, date TEXT NOT NULL, amount INTEGER NOT NULL,
      kind TEXT NOT NULL DEFAULT 'termin' CHECK (kind IN ('dp','termin','pelunasan','lain')),
      invoice_id TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_payments_project ON mom_payments(project_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_payments_date ON mom_payments(date)`,
    `CREATE TABLE IF NOT EXISTS mom_invoices (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, number TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('dp','pelunasan','penuh','kustom')),
      issue_date TEXT NOT NULL, due_date TEXT NOT NULL, amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','terkirim','lunas','batal')),
      note TEXT, snapshot TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_invoices_project ON mom_invoices(project_id)`,
    `CREATE TABLE IF NOT EXISTS mom_expenses (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'lain',
      amount INTEGER NOT NULL, project_id TEXT, spread_months INTEGER NOT NULL DEFAULT 1, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_expenses_date ON mom_expenses(date)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_expenses_project ON mom_expenses(project_id)`,
  ],
  // v7: worker Momentum, penugasan dengan honor, dan tagihan rutin Momentum.
  // Honor yang dibayar membuat satu catatan biaya (expense_id) di mom_expenses, jadi laba project ikut berkurang.
  // paid_date kosong berarti honor belum dibayar.
  [
    `CREATE TABLE IF NOT EXISTS mom_workers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'lain', phone TEXT,
      bank TEXT, account_no TEXT, account_name TEXT, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS mom_assignments (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, worker_id TEXT NOT NULL, role TEXT NOT NULL,
      fee INTEGER NOT NULL, date TEXT NOT NULL, note TEXT, paid_date TEXT, expense_id TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_assign_project ON mom_assignments(project_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_assign_worker ON mom_assignments(worker_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_assign_date ON mom_assignments(date)`,
    `CREATE TABLE IF NOT EXISTS mom_recurring (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'lain', amount INTEGER NOT NULL,
      period TEXT NOT NULL CHECK (period IN ('bulanan','tahunan')), next_due TEXT NOT NULL,
      anchor_day INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mom_recurring_due ON mom_recurring(next_due)`,
  ],
  // v8: Mahesa (media sosial Instagram dan TikTok). Konten, pilar, bank caption dan hashtag,
  // insight akun mingguan, dan inquiry calon klien. Angka insight per posting disimpan di baris konten.
  [
    `CREATE TABLE IF NOT EXISTS mah_pillars (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS mah_posts (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, pillar_id TEXT,
      platform TEXT NOT NULL DEFAULT 'instagram', format TEXT NOT NULL DEFAULT 'reel',
      stage TEXT NOT NULL DEFAULT 'ide', post_date TEXT, post_time TEXT,
      brief TEXT, caption TEXT, hashtags TEXT, link TEXT,
      views INTEGER, reach INTEGER, likes INTEGER, comments INTEGER, shares INTEGER, saves INTEGER,
      note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mah_posts_date ON mah_posts(post_date)`,
    `CREATE INDEX IF NOT EXISTS idx_mah_posts_pillar ON mah_posts(pillar_id)`,
    `CREATE TABLE IF NOT EXISTS mah_snippets (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS mah_weekly (
      id TEXT PRIMARY KEY, week_start TEXT NOT NULL, platform TEXT NOT NULL,
      followers INTEGER, reach INTEGER, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mah_weekly_week ON mah_weekly(week_start)`,
    `CREATE TABLE IF NOT EXISTS mah_inquiries (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, source TEXT NOT NULL DEFAULT 'wa',
      event_date TEXT, interest TEXT, stage TEXT NOT NULL DEFAULT 'tanya', follow_up TEXT, note TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_mah_inquiries_follow ON mah_inquiries(follow_up)`,
  ],
  // v9: Investor Lunatopup. Data dibuat untuk banyak investor, tampilannya baru satu investor.
  // Setoran dan penarikan punya catatan modal masuk/keluar sendiri di capital_moves (capital_move_id).
  // Bagi hasil yang "ditambahkan ke modal" hanya catatan buku, bukan uang masuk, jadi tidak membuat capital_moves.
  // investor_payouts menyimpan angka yang dipakai (params) supaya hitungan lama tidak berubah bila pengaturan diubah.
  // investor_reports menyimpan salinan laporan yang dikirim (snapshot). investor_settings hanya punya satu baris (id 'main').
  [
    `CREATE TABLE IF NOT EXISTS investors (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, bank TEXT, account_no TEXT, account_name TEXT,
      joined_date TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS investor_deposits (
      id TEXT PRIMARY KEY, investor_id TEXT NOT NULL, date TEXT NOT NULL, amount INTEGER NOT NULL,
      channel_id TEXT, note TEXT, capital_move_id TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_inv_deposits_investor ON investor_deposits(investor_id)`,
    `CREATE TABLE IF NOT EXISTS investor_withdrawals (
      id TEXT PRIMARY KEY, investor_id TEXT NOT NULL, request_date TEXT NOT NULL, effective_date TEXT NOT NULL,
      amount INTEGER NOT NULL, channel_id TEXT, note TEXT, paid_date TEXT, capital_move_id TEXT,
      updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_inv_withdrawals_investor ON investor_withdrawals(investor_id)`,
    `CREATE TABLE IF NOT EXISTS investor_payouts (
      id TEXT PRIMARY KEY, investor_id TEXT NOT NULL, month TEXT NOT NULL, period_from TEXT NOT NULL, period_to TEXT NOT NULL,
      manager_capital INTEGER NOT NULL, investor_capital INTEGER NOT NULL, gross_profit INTEGER NOT NULL,
      burden INTEGER NOT NULL, net_profit INTEGER NOT NULL, weighted INTEGER NOT NULL, share INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'draf' CHECK (status IN ('draf','dikirim','ditambahkan')),
      recorded_days INTEGER NOT NULL DEFAULT 0, period_days INTEGER NOT NULL DEFAULT 0, params TEXT,
      sent_date TEXT, added_date TEXT, note TEXT, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_inv_payouts_investor ON investor_payouts(investor_id, month)`,
    `CREATE TABLE IF NOT EXISTS investor_reports (
      id TEXT PRIMARY KEY, payout_id TEXT NOT NULL, investor_id TEXT NOT NULL, month TEXT NOT NULL,
      created_date TEXT NOT NULL, snapshot TEXT NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS idx_inv_reports_payout ON investor_reports(payout_id)`,
    `CREATE TABLE IF NOT EXISTS investor_settings (
      id TEXT PRIMARY KEY, manager_capital INTEGER NOT NULL, threshold INTEGER NOT NULL,
      rate_low_bp INTEGER NOT NULL, rate_high_bp INTEGER NOT NULL, calc_day INTEGER NOT NULL,
      notice_days INTEGER NOT NULL, default_deposit INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
  ],
  [
    CREATE_DOCUMENTATION,
  ],
  [
    CREATE_DOCUMENTATION,
    `CREATE TABLE IF NOT EXISTS mah_documentation_next (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, location TEXT NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('local','drive-desktop','drive-link','photos-link')),
      updated_at INTEGER NOT NULL)`,
    `INSERT OR REPLACE INTO mah_documentation_next (id, title, location, source, updated_at)
     SELECT id, title, location, source, updated_at FROM mah_documentation`,
    `DROP TABLE mah_documentation`,
    `ALTER TABLE mah_documentation_next RENAME TO mah_documentation`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS personal_tasks (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, due_date TEXT, note TEXT,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high')),
      created_at INTEGER NOT NULL, completed_at INTEGER)`,
  ],
  async (db) => {
    await db.run(`CREATE TABLE IF NOT EXISTS personal_task_categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE)`)
    const columns = await db.all<{ name: string }>('PRAGMA table_info(personal_tasks)')
    if (!columns.some(({ name }) => name === 'category_id')) {
      await db.run('ALTER TABLE personal_tasks ADD COLUMN category_id TEXT')
    }
    await db.run(`CREATE TRIGGER IF NOT EXISTS personal_task_category_removed
      AFTER DELETE ON personal_task_categories
      BEGIN
        UPDATE personal_tasks SET category_id = NULL WHERE category_id = OLD.id;
      END`)
    for (const { id, name } of DEFAULT_TASK_CATEGORIES) {
      await db.run('INSERT OR IGNORE INTO personal_task_categories (id, name) VALUES (?, ?)', [id, name])
    }
  },
]

export async function migrate(db: Db): Promise<void> {
  await db.run(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`)
  const rows = await db.all<{ value: string }>(`SELECT value FROM meta WHERE key = 'schema_version'`)
  let version = rows.length ? Number(rows[0].value) : 0
  while (version < MIGRATIONS.length) {
    const migration = MIGRATIONS[version]
    if (typeof migration === 'function') await migration(db)
    else for (const stmt of migration) await db.run(stmt)
    version += 1
    await db.run(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)`, [String(version)])
  }
}
