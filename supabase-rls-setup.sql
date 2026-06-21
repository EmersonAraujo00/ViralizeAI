-- ════════════════════════════════════════════════════════
-- VIRALIZE AI — ROW LEVEL SECURITY (RLS) SETUP
-- Execute este script no Supabase SQL Editor:
-- https://app.supabase.com → SQL Editor → New Query
-- ════════════════════════════════════════════════════════

-- ── 1. Ativar RLS em todas as tabelas ────────────────────
ALTER TABLE public.profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications  ENABLE ROW LEVEL SECURITY;

-- ── 2. Remover policies antigas (se existirem) ───────────
DROP POLICY IF EXISTS "profiles_own" ON public.profiles;
DROP POLICY IF EXISTS "companies_own" ON public.companies;
DROP POLICY IF EXISTS "posts_own" ON public.posts;
DROP POLICY IF EXISTS "subscriptions_own" ON public.subscriptions;
DROP POLICY IF EXISTS "social_accounts_own" ON public.social_accounts;
DROP POLICY IF EXISTS "notifications_own" ON public.notifications;

-- ── 3. PROFILES: cada user acessa apenas o próprio perfil ─
CREATE POLICY "profiles_own" ON public.profiles
  FOR ALL USING (auth.uid() = id);

-- ── 4. COMPANIES: owner_id deve ser o usuário autenticado ─
CREATE POLICY "companies_own" ON public.companies
  FOR ALL USING (auth.uid() = owner_id);

-- ── 5. POSTS: via empresa (owner_id) ─────────────────────
CREATE POLICY "posts_own" ON public.posts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.companies
      WHERE companies.id = posts.company_id
        AND companies.owner_id = auth.uid()
    )
  );

-- ── 6. SUBSCRIPTIONS: por profile_id ─────────────────────
CREATE POLICY "subscriptions_own" ON public.subscriptions
  FOR ALL USING (auth.uid() = profile_id);

-- ── 7. SOCIAL_ACCOUNTS: via empresa ──────────────────────
CREATE POLICY "social_accounts_own" ON public.social_accounts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.companies
      WHERE companies.id = social_accounts.company_id
        AND companies.owner_id = auth.uid()
    )
  );

-- ── 8. NOTIFICATIONS: por profile_id ─────────────────────
CREATE POLICY "notifications_own" ON public.notifications
  FOR ALL USING (auth.uid() = profile_id);

-- ── 9. Verificar RLS ativado ──────────────────────────────
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('profiles','companies','posts','subscriptions','social_accounts','notifications');

-- ════════════════════════════════════════════════════════
-- IMPORTANTE: O backend usa SERVICE_ROLE (supabaseAdmin)
-- que BYPASSA o RLS automaticamente — isso é correto.
-- O RLS protege acesso direto ao DB via anon/user key.
-- ════════════════════════════════════════════════════════
