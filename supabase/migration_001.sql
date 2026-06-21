-- ══════════════════════════════════════════════════════════════
-- MIGRATION 001 — Viralize AI
-- Execute no SQL Editor do Supabase após o schema.sql inicial
-- ══════════════════════════════════════════════════════════════

-- Adiciona coluna 'profissional' ao CHECK de planos (correção)
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_plan_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_plan_check
  CHECK (plan IN ('trial','basico','profissional','pro','agencia','deleted'));

-- Colunas para email sequences D3/D6
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS d3_sent BOOLEAN DEFAULT FALSE;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS d6_sent BOOLEAN DEFAULT FALSE;

-- Coluna para LGPD soft delete
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- Índice para email sequences (busca por trial ativo não enviado)
CREATE INDEX IF NOT EXISTS idx_profiles_trial_email
  ON public.profiles(plan, trial_ends_at)
  WHERE plan = 'trial' AND deleted_at IS NULL;

-- Índice para posts por company e status (performance de dashboard)
CREATE INDEX IF NOT EXISTS idx_posts_company_status
  ON public.posts(company_id, status, scheduled_at DESC);

-- RLS: garante que usuários só veem seus próprios dados
-- (Execute apenas se RLS não estiver ativado ainda)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Políticas básicas de RLS
DO $$ BEGIN
  -- Profiles: usuário só acessa o próprio perfil
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='profiles' AND policyname='profiles_self_access') THEN
    CREATE POLICY profiles_self_access ON public.profiles
      FOR ALL TO authenticated
      USING (id = auth.uid());
  END IF;

  -- Companies: usuário só acessa sua própria empresa
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='companies' AND policyname='companies_owner_access') THEN
    CREATE POLICY companies_owner_access ON public.companies
      FOR ALL TO authenticated
      USING (owner_id = auth.uid());
  END IF;

  -- Posts: usuário só acessa posts das suas empresas
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='posts' AND policyname='posts_owner_access') THEN
    CREATE POLICY posts_owner_access ON public.posts
      FOR ALL TO authenticated
      USING (company_id IN (
        SELECT id FROM public.companies WHERE owner_id = auth.uid()
      ));
  END IF;

  -- Notifications: usuário só acessa suas notificações
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='notifications' AND policyname='notifications_self_access') THEN
    CREATE POLICY notifications_self_access ON public.notifications
      FOR ALL TO authenticated
      USING (profile_id = auth.uid());
  END IF;
END $$;

-- Permite que o service role (backend) ignore RLS
CREATE POLICY IF NOT EXISTS service_role_bypass ON public.profiles
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY IF NOT EXISTS service_role_bypass ON public.companies
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY IF NOT EXISTS service_role_bypass ON public.posts
  FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY IF NOT EXISTS service_role_bypass ON public.notifications
  FOR ALL TO service_role USING (true) WITH CHECK (true);
