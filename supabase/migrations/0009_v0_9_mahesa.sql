-- Aplikasi 0.9.0: Mahesa (pilar konten, kalender konten, bank caption dan hashtag, insight, inquiry).
-- Urutan yang dipakai: jalankan file ini dulu, lalu deploy edge function sync versi baru, baru rilis aplikasi 0.9.0.
-- (Sebelum edge function baru aktif, klien lama tidak menyentuh tabel baru ini.)

create table if not exists public.mah_pillars (
  id text primary key,
  name text not null,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_mah_pillars_synced on public.mah_pillars (synced_at);
alter table public.mah_pillars enable row level security;

create table if not exists public.mah_posts (
  id text primary key,
  title text not null,
  pillar_id text,
  platform text not null default 'instagram',
  format text not null default 'reel',
  stage text not null default 'ide',
  post_date text,
  post_time text,
  brief text,
  caption text,
  hashtags text,
  link text,
  views bigint,
  reach bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_mah_posts_synced on public.mah_posts (synced_at);
alter table public.mah_posts enable row level security;

create table if not exists public.mah_snippets (
  id text primary key,
  kind text not null,
  title text not null,
  body text not null,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_mah_snippets_synced on public.mah_snippets (synced_at);
alter table public.mah_snippets enable row level security;

create table if not exists public.mah_weekly (
  id text primary key,
  week_start text not null,
  platform text not null,
  followers bigint,
  reach bigint,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_mah_weekly_synced on public.mah_weekly (synced_at);
alter table public.mah_weekly enable row level security;

create table if not exists public.mah_inquiries (
  id text primary key,
  name text not null,
  phone text,
  source text not null default 'wa',
  event_date text,
  interest text,
  stage text not null default 'tanya',
  follow_up text,
  note text,
  updated_at bigint not null,
  deleted_at bigint,
  synced_at bigint not null default 0
);
create index if not exists idx_mah_inquiries_synced on public.mah_inquiries (synced_at);
alter table public.mah_inquiries enable row level security;

-- sync_push: daftar tabel yang diizinkan ditambah lima tabel Mahesa (tanda tangan fungsi tidak berubah)
create or replace function public.sync_push(tbl text, rows jsonb, keep text[] default '{}')
returns void language plpgsql set search_path to 'public' as $function$
declare cols text; sets text; now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if tbl not in ('channels','daily_records','daily_balances','capital_moves','contacts','debts','debt_payments','products','product_variants','customers','subscriptions','events','top_spenders','monthly_vouchers','team_links','expenses','recurring_expenses','mom_projects','mom_items','mom_payments','mom_invoices','mom_expenses','mom_workers','mom_assignments','mom_recurring','mah_pillars','mah_posts','mah_snippets','mah_weekly','mah_inquiries') then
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
