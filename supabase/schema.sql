-- ══════════════════════════════════════════════════════════════
-- VIRALIZE AI — SCHEMA SUPABASE
-- Execute no SQL Editor do seu projeto Supabase
-- https://supabase.com → SQL Editor → New query → Cole e Execute
-- ══════════════════════════════════════════════════════════════

-- Habilita extensão para UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── TABELA: PERFIS DE USUÁRIO ─────────────────────────────────
-- Extende a tabela auth.users do Supabase
CREATE TABLE IF NOT EXISTS public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  phone         TEXT,
  plan          TEXT NOT NULL DEFAULT 'trial'
                  CHECK (plan IN ('trial','basico','profissional','agencia')),
  trial_ends_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days'),
  subscription_id TEXT,  -- ID da assinatura no Stripe ou MercadoPago
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ── TABELA: EMPRESAS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.companies (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  niche         TEXT NOT NULL,
  city          TEXT NOT NULL,
  state         TEXT,
  website       TEXT,
  instagram     TEXT,
  whatsapp      TEXT,
  tone          TEXT DEFAULT 'Amigável e descontraído',
  services      TEXT,
  logo_url      TEXT,
  brand_color1  TEXT DEFAULT '#FF6428',
  brand_color2  TEXT DEFAULT '#6D28D9',
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ── TABELA: POSTS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.posts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id      UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  caption         TEXT,
  hashtags        TEXT,
  image_url       TEXT,
  image_prompt    TEXT,
  platforms       TEXT[] DEFAULT ARRAY['instagram'],
  post_type       TEXT DEFAULT 'feed'
                    CHECK (post_type IN ('feed','story','reels','carrossel')),
  status          TEXT DEFAULT 'draft'
                    CHECK (status IN ('draft','pending','scheduled','published','failed')),
  scheduled_at    TIMESTAMPTZ,
  published_at    TIMESTAMPTZ,
  ai_score        INT DEFAULT 0,
  reach           INT DEFAULT 0,
  likes           INT DEFAULT 0,
  comments        INT DEFAULT 0,
  external_ids    JSONB DEFAULT '{}',  -- IDs nas redes após publicação
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ── TABELA: CONTAS DE REDES SOCIAIS ──────────────────────────
CREATE TABLE IF NOT EXISTS public.social_accounts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id      UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  platform        TEXT NOT NULL CHECK (platform IN ('instagram','facebook','google','linkedin')),
  account_id      TEXT,        -- ID da conta na plataforma
  account_name    TEXT,        -- @handle ou nome
  access_token    TEXT,        -- token OAuth (criptografado em prod)
  refresh_token   TEXT,
  token_expires_at TIMESTAMPTZ,
  is_connected    BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(company_id, platform)
);

-- ── TABELA: ASSINATURAS ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_id          UUID REFERENCES public.companies(id),
  provider            TEXT NOT NULL CHECK (provider IN ('stripe','mercadopago')),
  provider_sub_id     TEXT UNIQUE,   -- ID da assinatura no provedor
  provider_customer_id TEXT,
  plan                TEXT NOT NULL CHECK (plan IN ('basico','profissional','agencia')),
  billing_cycle       TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','annual')),
  status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','past_due','canceled','trialing')),
  current_period_start TIMESTAMPTZ,
  current_period_end  TIMESTAMPTZ,
  canceled_at         TIMESTAMPTZ,
  amount_cents        INT NOT NULL,
  currency            TEXT DEFAULT 'BRL',
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ── TABELA: NOTIFICAÇÕES ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('success','info','warn','error')),
  icon        TEXT,
  title       TEXT NOT NULL,
  body        TEXT,
  read        BOOLEAN DEFAULT FALSE,
  link        TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ── TABELA: CAMPANHAS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.campaigns (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_id  UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  goal        TEXT,
  duration    INT DEFAULT 30,   -- dias
  channels    TEXT[],
  offer       TEXT,
  status      TEXT DEFAULT 'active' CHECK (status IN ('active','paused','completed')),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ──────────────────────────────────────────────────────────────
-- ROW LEVEL SECURITY (RLS) — cada usuário vê apenas seus dados
-- ──────────────────────────────────────────────────────────────
ALTER TABLE public.profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns       ENABLE ROW LEVEL SECURITY;

-- Policies: profiles
CREATE POLICY "Usuário vê seu próprio perfil"
  ON public.profiles FOR ALL USING (auth.uid() = id);

-- Policies: companies
CREATE POLICY "Usuário vê suas próprias empresas"
  ON public.companies FOR ALL USING (auth.uid() = owner_id);

-- Policies: posts
CREATE POLICY "Usuário vê posts de suas empresas"
  ON public.posts FOR ALL USING (
    company_id IN (SELECT id FROM public.companies WHERE owner_id = auth.uid())
  );

-- Policies: social_accounts
CREATE POLICY "Usuário vê contas de suas empresas"
  ON public.social_accounts FOR ALL USING (
    company_id IN (SELECT id FROM public.companies WHERE owner_id = auth.uid())
  );

-- Policies: subscriptions
CREATE POLICY "Usuário vê suas assinaturas"
  ON public.subscriptions FOR ALL USING (auth.uid() = profile_id);

-- Policies: notifications
CREATE POLICY "Usuário vê suas notificações"
  ON public.notifications FOR ALL USING (auth.uid() = profile_id);

-- Policies: campaigns
CREATE POLICY "Usuário vê campanhas de suas empresas"
  ON public.campaigns FOR ALL USING (
    company_id IN (SELECT id FROM public.companies WHERE owner_id = auth.uid())
  );

-- ──────────────────────────────────────────────────────────────
-- TRIGGER: cria perfil automaticamente ao registrar usuário
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NEW.raw_user_meta_data->>'phone'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ──────────────────────────────────────────────────────────────
-- TRIGGER: atualiza updated_at automaticamente
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ──────────────────────────────────────────────────────────────
-- ÍNDICES para performance
-- ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_companies_owner        ON public.companies(owner_id);
CREATE INDEX IF NOT EXISTS idx_posts_company          ON public.posts(company_id);
CREATE INDEX IF NOT EXISTS idx_posts_status           ON public.posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_scheduled        ON public.posts(scheduled_at);
-- Índice composto para a query mais comum: posts por empresa ordenados por data
CREATE INDEX IF NOT EXISTS idx_posts_company_date     ON public.posts(company_id, create