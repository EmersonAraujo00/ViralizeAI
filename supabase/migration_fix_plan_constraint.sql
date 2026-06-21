-- ══════════════════════════════════════════════════════════════
-- MIGRAÇÃO CRÍTICA: Corrigir CHECK constraint do campo `plan`
-- Execute no SQL Editor do Supabase ANTES de aceitar pagamentos
-- ══════════════════════════════════════════════════════════════
-- O schema original usava 'pro', mas todo o código usa 'profissional'.
-- Isso causava falha silenciosa ao ativar planos pagos.

-- 1. Corrigir tabela profiles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_plan_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_plan_check
  CHECK (plan IN ('trial','basico','profissional','agencia'));

-- 2. Corrigir tabela subscriptions
ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_plan_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_plan_check
  CHECK (plan IN ('basico','profissional','agencia'));

-- 3. Migrar usuários que eventualmente ficaram com 'pro'
UPDATE public.profiles SET plan = 'profissional' WHERE plan = 'pro';
UPDATE public.subscriptions SET plan = 'profissional' WHERE plan = 'pro';

-- Verificação
SELECT plan, COUNT(*) FROM public.profiles GROUP BY plan;

-- ══════════════════════════════════════════════════════════════
-- MIGRAÇÃO: Garantir tabela social_accounts (Meta Graph API)
-- ══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.social_accounts (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id       UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  platform         TEXT NOT NULL CHECK (platform IN ('instagram','facebook','google','linkedin')),
  account_id       TEXT,
  account_name     TEXT,
  access_token     TEXT,
  refresh_token    TEXT,   -- usado para armazenar page_id (Meta não usa refresh tokens)
  token_expires_at TIMESTAMPTZ,
  is_connected     BOOLEAN DEFAULT FALSE,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(company_id, platform)
);

ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename='social_accounts' AND policyname='social_accounts_owner'
  ) THEN
    CREATE POLICY "social_accounts_owner" ON public.social_accounts
      FOR ALL USING (
        company_id IN (SELECT id FROM public.companies WHERE owner_id = auth.uid())
      );
  END IF;
END $$;
