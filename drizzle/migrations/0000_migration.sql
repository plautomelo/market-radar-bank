
-- ===== Helper: updated_at
create or replace function public.set_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end; $$;

-- ===== USER_PROFILES (roles)
create table public.user_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('admin','analyst','viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.user_profiles to authenticated;
grant all on public.user_profiles to service_role;
alter table public.user_profiles enable row level security;
create policy "own profile read" on public.user_profiles for select to authenticated using (user_id = auth.uid());
create trigger trg_up_updated before update on public.user_profiles for each row execute function public.set_updated_at();

create or replace function public.has_role(_user_id uuid, _role text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.user_profiles where user_id = _user_id and role = _role)
$$;
grant execute on function public.has_role(uuid, text) to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles(user_id, role)
  values (new.id, case when exists(select 1 from public.user_profiles) then 'viewer' else 'admin' end);
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ===== NETWORKS
create table public.networks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  chain_id text,
  network_family text not null default 'other' check (network_family in ('evm','utxo','solana','move','cosmos','substrate','other')),
  native_asset_code text,
  address_format text not null default 'unknown' check (address_format in ('evm_hex','base58','bech32','other','unknown')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_networks_updated before update on public.networks for each row execute function public.set_updated_at();

-- ===== ASSETS
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  canonical_key text not null unique,
  name text not null check (length(name) > 0),
  symbol text not null check (length(symbol) > 0),
  slug text not null,
  network_id uuid not null references public.networks(id) on delete restrict,
  asset_kind text not null check (asset_kind in ('native','token')),
  contract_address text,
  category text,
  maturity text not null default 'unknown' check (maturity in ('consolidated','recent','unknown')),
  launch_date date,
  description text,
  website text,
  status text not null default 'active' check (status in ('active','inactive','delisted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asset_kind_contract check (
    (asset_kind = 'token' and contract_address is not null and length(contract_address) > 0)
    or (asset_kind = 'native' and contract_address is null)),
  constraint asset_canonical_format check (
    (asset_kind = 'token' and canonical_key like 'token:%') or (asset_kind = 'native' and canonical_key like 'native:%'))
);
create unique index assets_network_contract_uq on public.assets(network_id, contract_address) where contract_address is not null;
create index assets_symbol_idx on public.assets(lower(symbol));
create index assets_name_idx on public.assets(lower(name));
create index assets_network_idx on public.assets(network_id);
create trigger trg_assets_updated before update on public.assets for each row execute function public.set_updated_at();

-- ===== ASSET_PROVIDER_MAPPINGS
create table public.asset_provider_mappings (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  provider text not null check (provider in ('coingecko','coinmarketcap','defillama','github')),
  provider_asset_id text not null,
  provider_slug text,
  source_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_asset_id)
);
create index apm_asset_idx on public.asset_provider_mappings(asset_id);
create trigger trg_apm_updated before update on public.asset_provider_mappings for each row execute function public.set_updated_at();

-- ===== ASSET_RELATIONSHIPS
create table public.asset_relationships (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  related_asset_id uuid not null references public.assets(id) on delete restrict,
  relationship_type text not null check (relationship_type in ('wrapped','bridged','equivalent','related')),
  description text,
  created_at timestamptz not null default now(),
  check (asset_id <> related_asset_id),
  unique (asset_id, related_asset_id, relationship_type)
);

-- ===== DATA_SOURCES
create table public.data_sources (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('coingecko','coinmarketcap','defillama','github')),
  data_domain text not null check (data_domain in ('market','fundamental','defi','development','metadata')),
  connection_status text not null default 'not_configured' check (connection_status in ('not_configured','configured','connected','degraded','error')),
  is_enabled boolean not null default true,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error_safe text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, data_domain)
);
create trigger trg_ds_updated before update on public.data_sources for each row execute function public.set_updated_at();

-- ===== MARKET_OBSERVATIONS
create table public.market_observations (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  source_provider text not null check (source_provider in ('coingecko','coinmarketcap')),
  provider_asset_id text not null,
  price_usd numeric check (price_usd is null or price_usd >= 0),
  market_cap numeric check (market_cap is null or market_cap >= 0),
  volume_24h numeric check (volume_24h is null or volume_24h >= 0),
  circulating_supply numeric check (circulating_supply is null or circulating_supply >= 0),
  total_supply numeric check (total_supply is null or total_supply >= 0),
  max_supply numeric check (max_supply is null or max_supply >= 0),
  price_change_24h numeric,
  price_change_7d numeric,
  price_change_30d numeric,
  observed_at timestamptz not null,
  collected_at timestamptz not null default now(),
  granularity text not null default 'snapshot' check (granularity in ('snapshot','hourly','daily')),
  payload_hash text,
  unique (asset_id, source_provider, observed_at, granularity)
);
create index mo_asset_time_idx on public.market_observations(asset_id, observed_at desc);
create index mo_source_time_idx on public.market_observations(source_provider, observed_at desc);

-- ===== PROJECT_PROFILES
create table public.project_profiles (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  description text,
  website text,
  whitepaper_url text,
  documentation_url text,
  social_links jsonb not null default '{}'::jsonb,
  headquarters text,
  source_provider text not null check (source_provider in ('coingecko','coinmarketcap')),
  collected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (asset_id, source_provider)
);
create trigger trg_pp_updated before update on public.project_profiles for each row execute function public.set_updated_at();

-- ===== PROTOCOLS
create table public.protocols (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null,
  category text,
  blockchain text,
  website text,
  description text,
  provider_protocol_id text not null,
  source_provider text not null check (source_provider = 'defillama'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_provider, provider_protocol_id)
);
create trigger trg_protocols_updated before update on public.protocols for each row execute function public.set_updated_at();

create table public.protocol_snapshots (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.protocols(id) on delete restrict,
  source_provider text not null check (source_provider = 'defillama'),
  tvl_usd numeric check (tvl_usd is null or tvl_usd >= 0),
  fees_usd numeric check (fees_usd is null or fees_usd >= 0),
  revenue_usd numeric,
  observed_at timestamptz not null,
  collected_at timestamptz not null default now(),
  payload_hash text,
  unique (protocol_id, source_provider, observed_at)
);
create index ps_protocol_time_idx on public.protocol_snapshots(protocol_id, observed_at desc);

create table public.protocol_asset_links (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.protocols(id) on delete restrict,
  asset_id uuid not null references public.assets(id) on delete restrict,
  relationship_type text not null check (relationship_type in ('governance_token','native_token','related')),
  source_provider text not null,
  created_at timestamptz not null default now(),
  unique (protocol_id, asset_id, relationship_type)
);

-- ===== DEVELOPMENT
create table public.development_repositories (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.assets(id) on delete restrict,
  source_provider text not null default 'github' check (source_provider = 'github'),
  repository_name text not null,
  repository_url text not null unique,
  repository_owner text not null,
  language text,
  created_at timestamptz not null default now()
);
create table public.development_snapshots (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid not null references public.development_repositories(id) on delete restrict,
  stars integer check (stars is null or stars >= 0),
  forks integer check (forks is null or forks >= 0),
  open_issues integer check (open_issues is null or open_issues >= 0),
  commits_count integer check (commits_count is null or commits_count >= 0),
  contributors_count integer check (contributors_count is null or contributors_count >= 0),
  collected_at timestamptz not null default now(),
  source_provider text not null default 'github' check (source_provider = 'github')
);
create index ds_repo_time_idx on public.development_snapshots(repository_id, collected_at desc);

-- ===== COLLECTION_RUNS
create table public.collection_runs (
  id uuid primary key default gen_random_uuid(),
  source_provider text not null check (source_provider in ('coingecko','coinmarketcap','defillama','github')),
  data_domain text not null check (data_domain in ('market','fundamental','defi','development','metadata')),
  execution_status text not null default 'running' check (execution_status in ('running','success','partial','error')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  records_found integer not null default 0,
  records_inserted integer not null default 0,
  records_updated integer not null default 0,
  records_skipped integer not null default 0,
  error_count integer not null default 0,
  error_summary_safe text
);
create index cr_started_idx on public.collection_runs(started_at desc);

-- ===== DATA_QUALITY_ISSUES
create table public.data_quality_issues (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text,
  source_provider text,
  issue_type text not null check (issue_type in ('duplicate','missing_data','inconsistent','source_unavailable','missing_identity')),
  severity text not null default 'low' check (severity in ('low','medium','high')),
  description text not null,
  detected_at timestamptz not null default now(),
  resolution_status text not null default 'open' check (resolution_status in ('open','resolved','ignored'))
);
create index dqi_open_idx on public.data_quality_issues(resolution_status, detected_at desc);

-- ===== LAB
create table public.lab_experiments (
  id uuid primary key default gen_random_uuid(),
  experiment_name text not null,
  description text,
  hypothesis text,
  criteria jsonb not null default '{}'::jsonb,
  historical_period_start date,
  historical_period_end date,
  selected_metrics text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','ready','running','completed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (historical_period_end is null or historical_period_start is null or historical_period_end >= historical_period_start)
);
create trigger trg_lab_updated before update on public.lab_experiments for each row execute function public.set_updated_at();
create table public.lab_runs (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.lab_experiments(id) on delete restrict,
  execution_status text not null default 'running' check (execution_status in ('running','success','error')),
  start_date date, end_date date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  records_processed integer not null default 0,
  result_summary text,
  error_message_safe text
);
create table public.lab_results (
  id uuid primary key default gen_random_uuid(),
  lab_run_id uuid not null references public.lab_runs(id) on delete restrict,
  asset_id uuid references public.assets(id) on delete restrict,
  observed_metrics jsonb not null default '{}'::jsonb,
  historical_comparison jsonb not null default '{}'::jsonb,
  result_description text,
  recorded_at timestamptz not null default now()
);

-- ===== Grants + RLS: signed-in users read; writes only via server (service_role)
do $$
declare t text;
begin
  foreach t in array array['networks','assets','asset_provider_mappings','asset_relationships','data_sources','market_observations','project_profiles','protocols','protocol_snapshots','protocol_asset_links','development_repositories','development_snapshots','collection_runs','data_quality_issues','lab_experiments','lab_runs','lab_results']
  loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read signed in" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- ===== Seed reference config
insert into public.networks(name, slug, chain_id, network_family, native_asset_code, address_format) values
 ('Bitcoin','bitcoin',null,'utxo','bitcoin','bech32');

insert into public.data_sources(provider, data_domain) values
 ('coingecko','market'),('coingecko','metadata'),
 ('coinmarketcap','market'),
 ('defillama','defi'),
 ('github','development');
