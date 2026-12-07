// Sinkronisasi Luna Finance. Aplikasi desktop mengirim perubahan lokal dan mengambil perubahan baru.
// Aturan konflik: baris dengan updated_at lebih baru menang. Hapus lunak ikut tersinkron.
import { createClient } from 'npm:@supabase/supabase-js@2'

const TABLES = [
  'channels', 'daily_records', 'daily_balances', 'capital_moves', 'contacts',
  'debts', 'debt_payments', 'products', 'product_variants', 'customers', 'subscriptions', 'events',
  'top_spenders', 'monthly_vouchers', 'team_links', 'expenses', 'recurring_expenses',
  'mom_projects', 'mom_items', 'mom_payments', 'mom_invoices', 'mom_expenses',
  'mom_workers', 'mom_assignments', 'mom_recurring',
  'mah_pillars', 'mah_posts', 'mah_snippets', 'mah_weekly', 'mah_inquiries',
  'investors', 'investor_deposits', 'investor_withdrawals', 'investor_payouts', 'investor_reports', 'investor_settings',
]
// Versi klien (field `v`) paling rendah yang mengenal tabel itu. Klien lama tidak boleh menerimanya.
// v2 = aplikasi 0.3.0, v3 = aplikasi 0.4.0, v4 = aplikasi 0.5.0, v5 = aplikasi 0.6.0, v6 = aplikasi 0.7.0, v7 = aplikasi 0.8.0, v8 = aplikasi 0.9.0, v9 = aplikasi dengan fitur Investor. Klien tanpa `v` adalah 0.2.0.
const MIN_VERSION: Record<string, number> = {
  events: 2, top_spenders: 3, monthly_vouchers: 3, team_links: 4, expenses: 5, recurring_expenses: 5,
  mom_projects: 6, mom_items: 6, mom_payments: 6, mom_invoices: 6, mom_expenses: 6,
  mom_workers: 7, mom_assignments: 7, mom_recurring: 7,
  mah_pillars: 8, mah_posts: 8, mah_snippets: 8, mah_weekly: 8, mah_inquiries: 8,
  investors: 9, investor_deposits: 9, investor_withdrawals: 9, investor_payouts: 9, investor_reports: 9, investor_settings: 9,
}
// Kolom yang baru ada sejak versi tertentu. Klien yang lebih lama tidak menerimanya dan tidak boleh menimpanya.
const NEW_COLUMNS: Record<string, Record<string, number>> = { customers: { email: 2 }, products: { wa_steps: 4 } }
const BATCH = 1000

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-sync-key',
  'access-control-allow-methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Gunakan POST.' }, 405)

  const key = Deno.env.get('SYNC_KEY') ?? ''
  if (!key || !same(req.headers.get('x-sync-key') ?? '', key)) return json({ error: 'Kunci sinkron salah.' }, 401)

  let body: { v?: number; push?: Record<string, unknown[]>; since?: Record<string, string> }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Isi permintaan tidak valid.' }, 400)
  }

  const v = body.v ?? 1
  const tables = TABLES.filter((t) => (MIN_VERSION[t] ?? 1) <= v)
  const unknownCols = (t: string) => Object.entries(NEW_COLUMNS[t] ?? {}).filter(([, since]) => v < since).map(([c]) => c)
  const strip = (t: string, r: Record<string, unknown>) => {
    const cols = unknownCols(t)
    if (!cols.length) return r
    const copy = { ...r }
    for (const c of cols) delete copy[c]
    return copy
  }

  for (const t of tables) {
    const rows = body.push?.[t]
    if (Array.isArray(rows) && rows.length) {
      const { error } = await db.rpc('sync_push', { tbl: t, rows, keep: unknownCols(t) })
      if (error) return json({ error: `${t}: ${error.message}` }, 500)
    }
  }

  const pull: Record<string, { rows: unknown[]; next: string | null }> = {}
  let more = false
  for (const t of tables) {
    const [tsRaw, id = '0'] = (body.since?.[t] ?? '0|0').split('|')
    const ts = Number(tsRaw) || 0
    const { data, error } = await db
      .from(t)
      .select('*')
      .or(`synced_at.gt.${ts},and(synced_at.eq.${ts},id.gt.${id})`)
      .order('synced_at')
      .order('id')
      .limit(BATCH)
    if (error) return json({ error: `${t}: ${error.message}` }, 500)
    const last = data.at(-1)
    pull[t] = { rows: data.map((r) => strip(t, r)), next: last ? `${last.synced_at}|${last.id}` : null }
    if (data.length === BATCH) more = true
  }
  return json({ pull, more })
})
