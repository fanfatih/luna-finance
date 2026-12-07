-- Fitur Investor Lunatopup (klien sinkron v9). Sudah dijalankan di project luna-finance pada 2026-12-07 (aman diulang).
--
-- Urutan yang aman (sama seperti migrasi sebelumnya):
--   1. Jalankan file ini di Supabase (SQL Editor, project Luna Finance). Aman diulang (create if not exists, create or replace).
--   2. Deploy edge function `sync` versi baru (supabase/functions/sync/index.ts di branch ini).
--   3. Baru pasang/rilis aplikasi yang memuat fitur Investor.
-- Sebelum langkah 2 selesai, klien lama tidak menyentuh tabel baru ini. Klien baru yang sinkron sebelum langkah 1 dan 2
-- tidak kehilangan data: barisnya menunggu dan terkirim setelah server siap.
--
-- Isi: enam tabel (investors, investor_deposits, investor_withdrawals, investor_payouts, investor_reports, investor_settings)
-- dengan RLS menyala TANPA kebijakan, jadi hanya edge function (service role) yang bisa membaca dan menulis.
-- Data investor (nama, kontak, rekening) bersifat pribadi: tabel ini tidak punya akses publik.

create table if not exists public.investors (
  id text primary key,
  name text not null,
  phone text,
  bank text,
  account_no text,
  account_name text,
  joined_date text,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investors_synced on public.investors (synced_at);
alter table public.investors enable row level security;

create table if not exists public.investor_deposits (
  id text primary key,
  investor_id text not null,
  date text not null,
  amount bigint not null,
  channel_id text,
  note text,
  capital_move_id text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investor_deposits_synced on public.investor_deposits (synced_at);
alter table public.investor_deposits enable row level security;

create table if not exists public.investor_withdrawals (
  id text primary key,
  investor_id text not null,
  request_date text not null,
  effective_date text not null,
  amount bigint not null,
  channel_id text,
  note text,
  paid_date text,
  capital_move_id text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investor_withdrawals_synced on public.investor_withdrawals (synced_at);
alter table public.investor_withdrawals enable row level security;

create table if not exists public.investor_payouts (
  id text primary key,
  investor_id text not null,
  month text not null,
  period_from text not null,
  period_to text not null,
  manager_capital bigint not null,
  investor_capital bigint not null,
  gross_profit bigint not null,
  burden bigint not null,
  net_profit bigint not null,
  weighted bigint not null,
  share bigint not null,
  status text not null default 'draf' check (status in ('draf','dikirim','ditambahkan')),
  recorded_days bigint not null default 0,
  period_days bigint not null default 0,
  params text,
  sent_date text,
  added_date text,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investor_payouts_synced on public.investor_payouts (synced_at);
alter table public.investor_payouts enable row level security;

create table if not exists public.investor_reports (
  id text primary key,
  payout_id text not null,
  investor_id text not null,
  month text not null,
  created_date text not null,
  snapshot text not null,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investor_reports_synced on public.investor_reports (synced_at);
alter table public.investor_reports enable row level security;

create table if not exists public.investor_settings (
  id text primary key,
  manager_capital bigint not null,
  threshold bigint not null,
  rate_low_bp bigint not null,
  rate_high_bp bigint not null,
  calc_day bigint not null,
  notice_days bigint not null,
  default_deposit bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_investor_settings_synced on public.investor_settings (synced_at);
alter table public.investor_settings enable row level security;

-- sync_push: daftar tabel yang diizinkan ditambah enam tabel Investor (tanda tangan fungsi tidak berubah)
create or replace function public.sync_push(tbl text, rows jsonb, keep text[] default '{}')
returns void language plpgsql set search_path to 'public' as $function$
declare cols text; sets text; now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if tbl not in ('channels','daily_records','daily_balances','capital_moves','contacts','debts','debt_payments','products','product_variants','customers','subscriptions','events','top_spenders','monthly_vouchers','team_links','expenses','recurring_expenses','mom_projects','mom_items','mom_payments','mom_invoices','mom_expenses','mom_workers','mom_assignments','mom_recurring','mah_pillars','mah_posts','mah_snippets','mah_weekly','mah_inquiries','investors','investor_deposits','investor_withdrawals','investor_payouts','investor_reports','investor_settings') then
    raise exception 'tabel tidak dikenal: %', tbl;
  end if;
  select string_agg(quote_ident(column_name), ',' order by ordinal_position) into cols
    from information_schema.columns where table_schema = 'public' and table_name = tbl and column_name <> 'synced_at';
  select string_agg(
           case when column_name = any(keep) then format('%1$I = t.%1$I', column_name)
                else format('%1$I = excluded.%1$I', column_name) end, ',' order by ordinal_position) into sets
    from information_schema.columns where table_schema = 'public' and table_name = tbl and column_name not in ('id','synced_at');
  execute format(
    'insert into public.%1$I as t (%2$s, synced_at) select %2$s, %3$s from jsonb_populate_recordset(null::public.%1$I, $1) on conflict (id) do update set %4$s, synced_at = %3$s where t.updated_at < excluded.updated_at',
    tbl, cols, now_ms, sets) using rows;
end $function$;
