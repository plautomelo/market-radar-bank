CREATE TABLE public.collection_automation (
 provider text PRIMARY KEY CHECK (provider IN ('coingecko','defillama','github')),
 job_id bigint,
 enabled boolean NOT NULL DEFAULT false,
 schedule text NOT NULL,
 last_triggered_at timestamptz
);
GRANT SELECT ON public.collection_automation TO authenticated;
GRANT ALL ON public.collection_automation TO service_role;
ALTER TABLE public.collection_automation ENABLE ROW LEVEL SECURITY;
CREATE POLICY automation_read ON public.collection_automation FOR SELECT TO authenticated USING (true);
CREATE TABLE public.collection_leases (
 provider text PRIMARY KEY,
 run_id uuid NOT NULL REFERENCES public.collection_runs(id),
 expires_at timestamptz NOT NULL
);
GRANT ALL ON public.collection_leases TO service_role;
ALTER TABLE public.collection_leases ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.begin_collection(p_provider text, p_domain text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_run uuid; v_previous uuid;
BEGIN
 IF p_provider NOT IN ('coingecko','defillama','github') THEN RAISE EXCEPTION 'Invalid provider'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('collection:' || p_provider));
 IF EXISTS (SELECT 1 FROM public.collection_leases WHERE provider=p_provider AND expires_at > now()) THEN RETURN NULL; END IF;
 SELECT run_id INTO v_previous FROM public.collection_leases WHERE provider=p_provider;
 IF v_previous IS NOT NULL THEN
  UPDATE public.collection_runs SET execution_status='error', finished_at=now(), error_count=error_count+1, error_summary_safe='Execução interrompida; trava expirada.' WHERE id=v_previous AND execution_status='running';
 END IF;
 INSERT INTO public.collection_runs(source_provider,data_domain) VALUES(p_provider,p_domain) RETURNING id INTO v_run;
 INSERT INTO public.collection_leases(provider,run_id,expires_at) VALUES(p_provider,v_run,now()+interval '5 minutes') ON CONFLICT(provider) DO UPDATE SET run_id=excluded.run_id, expires_at=excluded.expires_at;
 RETURN v_run;
END $$;
REVOKE ALL ON FUNCTION public.begin_collection(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_collection(text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.end_collection(p_provider text,p_run uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 DELETE FROM public.collection_leases WHERE provider=p_provider AND run_id=p_run;
$$;
REVOKE ALL ON FUNCTION public.end_collection(text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.end_collection(text,uuid) TO service_role;