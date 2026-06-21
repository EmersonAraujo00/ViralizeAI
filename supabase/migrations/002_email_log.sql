-- ══════════════════════════════════════════════════════════════
-- Migration 002: Log de sequência de emails
-- Execute no Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- ══════════════════════════════════════════════════════════════

-- Adiciona colunas de controle de email na tabela profiles (se não existirem)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS d3_sent BOOLEAN DEFAULT FALSE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS d6_sent BOOLEAN DEFAULT FALSE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Atualiza constraint do plan para incluir 'deleted'
DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_plan_check;
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_plan_check
    CHECK (plan IN ('trial','basico','profissional','agencia','deleted'));
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Constraint plan já atualizado ou erro: %', SQLERRM;
END $$;

-- Tabela de log de emails (para auditoria e idempotência persistente)
CREATE TABLE IF NOT EXISTS public.email_sequence_log (
  id         UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email_type TEXT NOT NULL CHECK (email_type IN ('d0', 'd3', 'd6', 'payment', 'cancellation', 'deletion')),
  status     TEXT DEFAULT 'sent' CHECK (status IN ('sent', 'failed')),
  sent_at    TIMESTAMPTZ DEFAULT NOW(),
  attempts   INT DEFAULT 1,
  UNIQUE(user_id, email_type)
);

-- RLS: apenas service role pode acessar (cron jobs)
ALTER TABLE public.email_sequence_log ENABLE ROW LEVEL SECURITY;

-- Bloqueia acesso direto por usuários (somente backend via service key)
CREATE POLICY "Service role only"
  ON public.email_sequence_log
  USING (false);

-- Índice para busca por usuário
CREATE INDEX IF NOT EXISTS idx_email_log_user_id
  ON public.email_sequence_log(user_id);

-- Índice para busca por tipo de email
CREATE INDEX IF NOT EXISTS idx_email_log_type
  ON public.email_sequence_log(email_type, sent_at);
