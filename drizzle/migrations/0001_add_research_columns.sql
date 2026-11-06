ALTER TABLE public.project_profiles ADD COLUMN IF NOT EXISTS genesis_date date, ADD COLUMN IF NOT EXISTS maturity_status text;
ALTER TABLE public.development_repositories ADD COLUMN IF NOT EXISTS stars_count integer, ADD COLUMN IF NOT EXISTS forks_count integer, ADD COLUMN IF NOT EXISTS last_pushed_at timestamptz;
ALTER TABLE public.collection_runs ADD COLUMN IF NOT EXISTS provider text;