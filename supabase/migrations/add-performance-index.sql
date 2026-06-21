-- Executar no Supabase SQL Editor:
-- https://supabase.com/dashboard/project/orwqixekpymusapooiom/sql

-- Índice composto para a query mais comum: posts por empresa ordenados por data
-- Elimina full table scan + sort na listagem de posts
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_posts_company_date
  ON public.posts(company_id, created_at DESC);
