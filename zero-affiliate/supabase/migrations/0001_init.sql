-- ZERO AFFILIATE 초기 스키마 (설계 단계. 아직 실제 Supabase에는 적용하지 않음)
-- 원칙
--  1. 모든 테이블 RLS 사용. anon 역할은 어떤 테이블도 읽지 못한다.
--  2. 거래소 데이터는 동기화 서버(service_role)만 쓴다. 브라우저는 읽기만 한다.
--  3. 2단계 인증(aal2)을 마친 등록 관리자만 통과한다.
--  4. 동업자는 partner_access_allowed가 켜지기 전까지 한 행도 읽지 못한다.
--  5. API 키는 DB에 넣지 않는다(서버 환경변수/시크릿).

create type public.admin_role as enum ('owner', 'partner');
create type public.exchange_id as enum ('okx', 'bybit');
create type public.fetch_status as enum ('ok', 'failed', 'forbidden');
create type public.payee_kind as enum ('member', 'partner');
create type public.payback_basis as enum ('commission', 'fee');

-- ── 접근 통제 ─────────────────────────────────────────────
create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  role public.admin_role not null
);
create unique index one_owner on public.allowed_emails (role) where role = 'owner';
create unique index one_partner on public.allowed_emails (role) where role = 'partner';

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  role public.admin_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 허용 목록에 없는 이메일은 계정 생성 자체를 거부한다.
create function public.enforce_allowlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.allowed_emails a where a.email = lower(new.email)) then
    raise exception 'signup not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger enforce_allowlist before insert or update of email on auth.users
  for each row execute function public.enforce_allowlist();

create function public.register_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_users (user_id, email, role)
  select new.id, a.email, a.role from public.allowed_emails a where a.email = lower(new.email);
  return new;
end $$;
create trigger register_admin after insert on auth.users
  for each row execute function public.register_admin();

create table public.app_settings (
  id smallint primary key default 1 check (id = 1),
  shares jsonb not null default '[{"name":"최고 관리자","pct":60},{"name":"동업자","pct":40}]',
  estimate jsonb not null default '{}',
  alerts jsonb not null default '{}',
  goal jsonb not null default '{}',
  qualification jsonb not null default '{}',
  fx jsonb not null default '{}',
  partner_access_allowed boolean not null default false,
  partner_access_evidence text not null default '',
  updated_at timestamptz not null default now(),
  check (not partner_access_allowed or length(btrim(partner_access_evidence)) >= 5)
);
insert into public.app_settings default values;

create function public.my_role() returns public.admin_role
language sql stable security definer set search_path = '' as $$
  select u.role from public.admin_users u
  where u.user_id = (select auth.uid()) and u.active
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;
create function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_role() = 'owner', false)
$$;
create function public.can_view() returns boolean
language sql stable security definer set search_path = '' as $$
  select case public.my_role()
    when 'owner' then true
    when 'partner' then coalesce((select s.partner_access_allowed from public.app_settings s where s.id = 1), false)
    else false end
$$;

-- ── 거래소 데이터 (UID는 18자리라 반드시 text, 금액은 numeric) ──────────
create table public.sync_runs (
  id bigint generated always as identity primary key,
  exchange public.exchange_id not null,
  trigger_kind text not null check (trigger_kind in ('schedule', 'manual', 'backfill')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status public.fetch_status,
  api_calls integer not null default 0,
  issues jsonb not null default '[]'
);
-- 같은 거래소의 동기화가 동시에 두 개 돌지 않게 한다.
create unique index one_running_sync on public.sync_runs (exchange) where finished_at is null;

create table public.day_coverage (
  exchange public.exchange_id not null,
  scope text not null check (scope in ('summary', 'members')),
  biz_date date not null,
  status public.fetch_status not null,
  error_code text,
  fetched_at timestamptz not null default now(),
  primary key (exchange, scope, biz_date)
);
comment on table public.day_coverage is 'ok인 날에 실적 행이 없으면 실제 0, ok가 아니면 모름';
comment on column public.day_coverage.biz_date is 'OKX 집계일(UTC+8)';

create table public.partners (
  exchange public.exchange_id not null,
  uid text not null check (uid ~ '^\d+$'),
  level smallint not null,
  country text not null default '',
  joined_at timestamptz not null,
  commission_rate numeric(10, 6) not null,
  is_compliant boolean not null,
  invitee_cnt integer not null,
  trader_cnt integer not null,
  life_vol numeric(38, 18) not null,
  life_fee numeric(38, 18) not null,
  life_commission numeric(38, 18) not null,
  life_dep numeric(38, 18) not null,
  last_seen_at timestamptz not null default now(),
  primary key (exchange, uid)
);

create table public.members (
  exchange public.exchange_id not null,
  uid text not null check (uid ~ '^\d+$'),
  partner_uid text,
  country text not null default '',
  joined_at timestamptz not null,
  first_trade_at timestamptz,
  channel_name text not null default '',
  rebate_rate numeric(10, 6) not null,
  fee_tier_rank smallint not null,
  kyc_verified boolean not null,
  kyc_at timestamptz,
  is_compliant boolean not null,
  life_vol numeric(38, 18) not null,
  life_fee numeric(38, 18) not null,
  life_commission numeric(38, 18) not null,
  life_dep numeric(38, 18) not null,
  last_seen_at timestamptz not null default now(),
  primary key (exchange, uid), -- UID당 한 행 = 소속도 하나 → 중복 합산 방지
  foreign key (exchange, partner_uid) references public.partners (exchange, uid)
);
create index members_partner on public.members (exchange, partner_uid);

create table public.member_daily (
  exchange public.exchange_id not null,
  uid text not null,
  biz_date date not null,
  vol numeric(38, 18) not null,
  fee numeric(38, 18) not null,
  commission numeric(38, 18) not null,
  dep numeric(38, 18) not null,
  updated_at timestamptz not null default now(),
  primary key (exchange, uid, biz_date), -- 다시 받아도 덮어쓰기만 되어 중복되지 않는다
  foreign key (exchange, uid) references public.members (exchange, uid)
);
create index member_daily_date on public.member_daily (exchange, biz_date);

create table public.summary_daily (
  exchange public.exchange_id not null,
  biz_date date not null,
  category text not null check (category in ('SPOT', 'DERIVATIVE', 'BSC')),
  vol numeric(38, 18) not null,
  commission numeric(38, 18) not null,
  trader_cnt integer not null,
  first_trader_cnt integer not null,
  primary key (exchange, biz_date, category)
);
create table public.summary_lifetime (
  exchange public.exchange_id primary key,
  payload jsonb not null,
  source_updated_at timestamptz not null
);

create table public.links (
  exchange public.exchange_id not null,
  channel_id text not null,
  kind text not null check (kind in ('standard', 'co_inviter', 'as_co_inviter')),
  payload jsonb not null,
  last_seen_at timestamptz not null default now(),
  primary key (exchange, kind, channel_id)
);
-- 링크 API는 누적값만 주므로 하루 한 번 스냅샷을 남겨 기간 실적을 계산한다.
create table public.link_snapshots (
  exchange public.exchange_id not null,
  kind text not null,
  channel_id text not null,
  biz_date date not null,
  invitee_cnt integer not null,
  trader_cnt integer not null,
  click_cnt integer,
  total_commission numeric(38, 18) not null,
  primary key (exchange, kind, channel_id, biz_date),
  foreign key (exchange, kind, channel_id) references public.links (exchange, kind, channel_id)
);

-- ── 관리자가 입력하는 데이터 ─────────────────────────────────
create table public.annotations (
  exchange public.exchange_id not null,
  uid text not null,
  nickname text not null default '' check (length(nickname) <= 40),
  telegram text not null default '' check (length(telegram) <= 40),
  memo text not null default '' check (length(memo) <= 1000),
  parent_uid text,
  updated_at timestamptz not null default now(),
  primary key (exchange, uid),
  check (parent_uid is distinct from uid)
);

create table public.payback_rules (
  exchange public.exchange_id not null,
  target public.payee_kind not null,
  uid text not null,
  basis public.payback_basis not null,
  rate_pct numeric(7, 4) not null check (rate_pct > 0 and rate_pct <= 100),
  primary key (exchange, target, uid)
);

create table public.settlement_closings (
  exchange public.exchange_id not null,
  month date not null check (extract(day from month) = 1),
  gross numeric(20, 2) not null,
  shares jsonb not null,
  closed_at timestamptz not null default now(),
  primary key (exchange, month)
);
create table public.settlement_lines (
  exchange public.exchange_id not null,
  month date not null,
  target public.payee_kind not null,
  uid text not null,
  basis public.payback_basis not null,
  rate_pct numeric(7, 4) not null,
  base numeric(38, 18) not null,
  due numeric(20, 2) not null check (due >= 0),
  primary key (exchange, month, target, uid),
  foreign key (exchange, month) references public.settlement_closings (exchange, month) on delete cascade
);
create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  exchange public.exchange_id not null,
  month date not null,
  target public.payee_kind not null,
  uid text not null,
  amount numeric(20, 2) not null check (amount > 0),
  paid_at date not null,
  memo text not null default '' check (length(memo) <= 200),
  created_at timestamptz not null default now(),
  -- 확정된 정산 줄에만 지급할 수 있고, 지급 기록이 있으면 확정을 취소할 수 없다.
  foreign key (exchange, month, target, uid)
    references public.settlement_lines (exchange, month, target, uid) on delete restrict
);
create index payouts_line on public.payouts (exchange, month, target, uid);

create function public.check_payout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_due numeric; v_paid numeric;
begin
  -- 같은 줄에 동시에 지급을 기록해도 합계가 예정액을 넘지 못하게 잠근다.
  select l.due into v_due from public.settlement_lines l
   where l.exchange = new.exchange and l.month = new.month and l.target = new.target and l.uid = new.uid
   for update;
  if v_due is null then raise exception 'settlement line not found'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.payouts p
   where p.exchange = new.exchange and p.month = new.month and p.target = new.target and p.uid = new.uid
     and p.id <> new.id;
  if v_paid + new.amount > v_due then raise exception 'payout exceeds due'; end if;
  return new;
end $$;
create trigger check_payout before insert or update on public.payouts
  for each row execute function public.check_payout();

-- ── 알림·기록 ──────────────────────────────────────────────
create table public.alert_events (
  id text primary key, -- 같은 사건은 같은 id → 중복 알림 방지
  exchange public.exchange_id not null,
  kind text not null,
  level text not null check (level in ('info', 'warn', 'critical')),
  biz_date date not null,
  subject_kind public.payee_kind,
  subject_uid text,
  title text not null,
  detail text not null,
  acked_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  detail text not null default ''
);
create table public.access_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  event text not null check (event in ('login', 'mfa', 'denied', 'export', 'view')),
  path text not null default ''
);

-- 변경 기록은 DB가 직접 남긴다. 값(메모, 금액)은 적지 않는다.
create function public.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, action, detail)
  values ((select auth.uid()), tg_table_name || ':' || lower(tg_op), '');
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['app_settings','annotations','payback_rules','settlement_closings','payouts'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.write_audit()', t);
  end loop;
end $$;

-- ── 권한 ───────────────────────────────────────────────────
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  -- 거래소 데이터: 읽기만
  foreach t in array array['sync_runs','day_coverage','partners','members','member_daily','summary_daily',
                           'summary_lifetime','links','link_snapshots'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy view on public.%I for select to authenticated using ((select public.can_view()))', t);
  end loop;

  -- 관리 데이터: 읽기는 열람 가능자, 쓰기는 최고 관리자
  foreach t in array array['annotations','payback_rules','settlement_closings','settlement_lines','payouts'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy view on public.%I for select to authenticated using ((select public.can_view()))', t);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select public.is_owner()))', t);
    execute format('create policy owner_update on public.%I for update to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
    execute format('create policy owner_delete on public.%I for delete to authenticated using ((select public.is_owner()))', t);
  end loop;
end $$;

-- 확정 금액은 고칠 수 없다. 바꾸려면 확정을 취소하고 다시 확정한다.
revoke update on public.settlement_closings, public.settlement_lines from authenticated;

grant select, update on public.app_settings to authenticated;
create policy view on public.app_settings for select to authenticated using ((select public.can_view()));
create policy owner_update on public.app_settings for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

grant select on public.alert_events to authenticated;
grant update (acked_at) on public.alert_events to authenticated;
create policy view on public.alert_events for select to authenticated using ((select public.can_view()));
create policy owner_ack on public.alert_events for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

grant select on public.audit_log, public.access_log to authenticated;
create policy owner_view on public.audit_log for select to authenticated using ((select public.is_owner()));
create policy owner_view on public.access_log for select to authenticated using ((select public.is_owner()));

-- 본인 역할 확인용(2단계 인증 전에도 화면 안내에 필요). allowed_emails는 아무에게도 열지 않는다.
grant select on public.admin_users to authenticated;
create policy self on public.admin_users for select to authenticated using (user_id = (select auth.uid()));

revoke execute on all functions in schema public from public, anon;
grant execute on function public.my_role(), public.is_owner(), public.can_view() to authenticated;
