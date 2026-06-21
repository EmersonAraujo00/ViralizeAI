-- ══════════════════════════════════════════════════════════════
-- Migration 001: Tabela de tentativas de publicação
-- Execute no Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- ══════════════════════════════════════════════════════════════

-- Adiciona coluna approved (se não existir) para fluxo de aprovação
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- Adiciona status 'approved' ao CHECK constraint existente
-- Nota: no Supabase, é necessário dropar e recriar o constraint para alterar o CHECK
-- Se o constraint já tiver 'approved', ignore este bloco:
DO $$
BEGIN
  -- Tenta adicionar 'approved' ao enum de status
  -- Isso é feito via recriação do constraint
  ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_status_check;
  ALTER TABLE public.posts ADD CONSTRAINT posts_status_check
    CHECK (status IN ('draft','pending','approved','scheduled','published','failed'));
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Constraint já atualizado ou erro: %', SQLERRM;
END $$;

-- Adiciona coluna post_type 'calendar' se não existir no CHECK
DO $$
BEGIN
  ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_post_type_check;
  ALTER TABLE public.posts ADD CONSTRAINT posts_post_type_check
    CHECK (post_type IN ('feed','story','reels','carrossel','calendar'));
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Constraint post_type já atualizado ou erro: %', SQLERRM;
END $$;

-- Tentativas de publicação (idempotência + histórico)
CREATE TABLE IF NOT EXISTS public.publication_attempts (
  id               UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id          UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id          UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  platform         TEXT NOT NULL,
  external_media_id TEXT,
  status           TEXT DEFAULT 'pending'
                     CHECK (status IN ('pending', 'success', 'failed')),
  error_message    TEXT,
  idempotency_key  TEXT UNIQUE,
  created_at       TIMESTAMPTZ DEFAULT NOW(),
  updated_at       TIMESTAMPTZ DEFAULT NOW()
);

-- RLS
ALTER TABLE public.publication_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own publication attempts"
  ON public.publication_attempts
  FOR ALL
  USING (auth.uid() = user_id);

-- Índice para busca por post
CREATE INDEX IF NOT EXISTS idx_publication_attempts_post_id
  ON public.publication_attempts(post_id);

-- Índice para busca por usuário
CREATE INDEX IF NOT EXISTS idx_publication_attempts_user_id
  ON public.publication_attempts(user_id);
