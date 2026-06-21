// ══════════════════════════════════════════════════════════════
// Controle de limites por plano
// ══════════════════════════════════════════════════════════════
import { supabaseAdmin } from './supabase.js';

// ── Definição dos planos ──────────────────────────────────────
export const PLAN_LIMITS = {
  trial: {
    captionsPerMonth:  10,
    imagesPerMonth:    5,
    postsPerMonth:     10,
    calendarsPerMonth: 1,
    competitors:       false,
    abTest:            false,
  },
  basico: {
    captionsPerMonth:  100,
    imagesPerMonth:    20,
    postsPerMonth:     50,
    calendarsPerMonth: 2,
    competitors:       false,
    abTest:            false,
  },
  profissional: {
    captionsPerMonth:  500,
    imagesPerMonth:    100,
    postsPerMonth:     200,
    calendarsPerMonth: 10,
    competitors:       true,
    abTest:            true,
  },
  agencia: {
    captionsPerMonth:  Infinity,
    imagesPerMonth:    Infinity,
    postsPerMonth:     Infinity,
    calendarsPerMonth: Infinity,
    competitors:       true,
    abTest:            true,
  },
};

// ── Contagem de uso no mês atual ──────────────────────────────
export async function getMonthlyUsage(userId) {
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const startISO = startOfMonth.toISOString();

  // Busca empresas do usuário primeiro (join correto via subquery)
  const { data: companies } = await supabaseAdmin
    .from('companies')
    .select('id')
    .eq('owner_id', userId);

  const companyIds = (companies || []).map(c => c.id);
  const safeIds    = companyIds.length ? companyIds : ['_none_'];

  const [{ count: postsCount }, { count: imagesCount }, { count: captionsCount }, { count: calendarsCount }] = await Promise.all([
    // Total de posts criados este mês
    supabaseAdmin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .in('company_id', safeIds)
      .gte('created_at', startISO),

    // Posts com imagem gerada por IA este mês
    supabaseAdmin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .in('company_id', safeIds)
      .not('image_url', 'is', null)
      .gte('created_at', startISO),

    // Posts com legenda gerada este mês
    supabaseAdmin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .in('company_id', safeIds)
      .not('caption', 'is', null)
      .gte('created_at', startISO),

    // Calendários gerados este mês (posts com tipo 'calendar')
    supabaseAdmin
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .in('company_id', safeIds)
      .eq('post_type', 'calendar')
      .gte('created_at', startISO),
  ]);

  return {
    captions:  captionsCount  || 0,
    images:    imagesCount    || 0,
    posts:     postsCount     || 0,
    calendars: calendarsCount || 0,
  };
}

// ── Middleware: verifica trial e limites ──────────────────────
// Uso: const blocked = await checkPlanLimit(userId, res, 'captionsPerMonth');
export async function checkPlanLimit(userId, res, limitKey) {
  try {
    if (!userId) return false;

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('plan, trial_ends_at')
      .eq('id', userId)
      .single();

    const plan = profile?.plan || 'trial';

    // Trial expirado
    if (plan === 'trial' && profile?.trial_ends_at) {
      const expired = new Date(profile.trial_ends_at) < new Date();
      if (expired) {
        res.status(402).json({
          error:           'Seu trial expirou. Assine um plano para continuar.',
          upgradeRequired: true,
          plan:            'trial',
          trialExpired:    true,
        });
        return true; // bloqueado
      }
    }

    const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.trial;
    const maxAllowed = limits[limitKey];

    if (maxAllowed === false) {
      res.status(403).json({
        error:           `Recurso não disponível no plano ${plan}. Faça upgrade.`,
        upgradeRequired: true,
        plan,
      });
      return true;
    }

    if (maxAllowed === Infinity) return false; // sem limite

    // Verifica uso mensal
    const usage = await getMonthlyUsage(userId);
    const usageKey = limitKey.replace('PerMonth', '');  // captionsPerMonth → captions
    const current  = usage[usageKey] || 0;

    if (current >= maxAllowed) {
      res.status(429).json({
        error:           `Limite mensal atingido (${current}/${maxAllowed}). Faça upgrade para continuar.`,
        upgradeRequired: true,
   