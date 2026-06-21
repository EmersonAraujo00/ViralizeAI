// ══════════════════════════════════════════════════════════════
// GET /api/health
// Verifica estado de todos os serviços críticos
// Útil para monitoramento e diagnóstico pós-deploy
// ══════════════════════════════════════════════════════════════
import { supabaseAdmin } from './_lib/supabase.js';
import { cors } from './_lib/cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).end();

  const checks = {};
  const startTime = Date.now();

  // ── Supabase ──────────────────────────────────────────────
  try {
    const { error } = await supabaseAdmin
      .from('profiles')
      .select('id', { count: 'exact', head: true });
    checks.supabase = error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    checks.supabase = { ok: false, error: e.message };
  }

  // ── Anthropic (Claude) ────────────────────────────────────
  checks.anthropic = {
    ok: !!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_API_KEY.includes('PREENCHA'),
    configured: !!process.env.ANTHROPIC_API_KEY,
  };

  // ── OpenAI (DALL-E) ───────────────────────────────────────
  checks.openai = {
    ok: !!process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('PREENCHA'),
    configured: !!process.env.OPENAI_API_KEY,
  };

  // ── MercadoPago ───────────────────────────────────────────
  checks.mercadopago = {
    ok: !!process.env.MERCADOPAGO_ACCESS_TOKEN && !process.env.MERCADOPAGO_ACCESS_TOKEN.includes('PREENCHA'),
    configured: !!process.env.MERCADOPAGO_ACCESS_TOKEN,
  };

  // ── Resend (e-mail) ───────────────────────────────────────
  checks.resend = {
    ok: !!process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.includes('PREENCHA'),
    configured: !!process.env.RESEND_API_KEY,
  };

  const allOk = Object.values(checks).every(c => c.ok);
  const latencyMs = Date.now() - startTime;

  return res.status(allOk ? 200 : 207).json({
    status: allOk ? 'ok' : 'degraded',
    latencyMs,
    timestamp: new Date().toISOString(),
    services: checks,
    environment: process.env.NODE_ENV || 'development',
  });
}
