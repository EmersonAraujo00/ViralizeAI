// ══════════════════════════════════════════════════════════════
// POST /api/webhook/mercadopago
// Processa notificações de pagamento do MercadoPago
// Valida assinatura HMAC-SHA256 para prevenir fraudes
// ══════════════════════════════════════════════════════════════
import crypto from 'crypto';
import { supabaseAdmin } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';
import { sendPaymentConfirmationEmail } from '../_lib/email.js';

// Mapeamento planId → slug de plano no profile
const PLAN_MAP = {
  basico_monthly:       'basico',
  basico_annual:        'basico',
  profissional_monthly: 'profissional',
  profissional_annual:  'profissional',
  agencia_monthly:      'agencia',
  agencia_annual:       'agencia',
};

// ── Valida assinatura HMAC enviada pelo MercadoPago ───────────
function validateSignature(req) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) {
    // Sem secret configurado: BLOQUEAR em vez de passar
    // Isso evita fraude financeira se a variável de ambiente não estiver configurada
    console.error('[SECURITY] MERCADOPAGO_WEBHOOK_SECRET não configurado — webhook rejeitado.');
    return false;
  }

  const xSignature = req.headers['x-signature'] || '';
  const xRequestId = req.headers['x-request-id'] || '';
  const dataId     = req.body?.data?.id || '';

  // Formato: "ts=<timestamp>,v1=<hash>"
  const parts = {};
  xSignature.split(',').forEach(part => {
    const [k, v] = part.split('=');
    if (k && v) parts[k.trim()] = v.trim();
  });

  const ts   = parts['ts'];
  const hash = parts['v1'];
  if (!ts || !hash) return false;

  // Manifesto conforme docs MercadoPago
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');

  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}

async function handlePaymentApproved(paymentId) {
  const { MercadoPagoConfig, Payment } = await import('mercadopago');
  const client = new MercadoPagoConfig({
    accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
  });

  const payment = new Payment(client);
  const data = await payment.get({ id: paymentId });

  if (data.status !== 'approved') return;

  const externalRef = data.external_reference; // "userId|planId"
  if (!externalRef) return;

  const [userId, planId] = externalRef.split('|');
  const plan = PLAN_MAP[planId];
  if (!userId || !plan) return;

  const isAnnual = planId?.includes('annual');
  const now = new Date();
  const endsAt = new Date(now);
  endsAt.setMonth(endsAt.getMonth() + (isAnnual ? 12 : 1));

  // Atualiza perfil com plano ativo
  await supabaseAdmin.from('profiles').update({
    plan,
    trial_ends_at: null,
  }).eq('id', userId);

  // Registra/atualiza assinatura
  await supabaseAdmin.from('subscriptions').upsert({
    profile_id:           userId,
    plan,
    provider:             'mercadopago',
    provider_sub_id:      String(paymentId),
    status:               'active',
    current_period_start: now.toISOString(),
    current_period_end:   endsAt.toISOString(),
  }, { onConflict: 'profile_id' });

  // Notificação interna + e-mail de confirmação
  const { data: profile }  = await supabaseAdmin.from('profiles').select('name').eq('id', userId).single();
  const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);

  await Promise.allSettled([
    supabaseAdmin.from('notifications').insert({
      profile_id: userId,
      type:  'success',
      icon:  '🎉',
      title: 'Pagamento confirmado!',
      body:  `Seu plano ${plan.charAt(0).toUpperCase() + plan.slice(1)} está ativo.`,
    }),
    sendPaymentConfirmationEmail({
      name:  profile?.name || '',
      email: authUser?.user?.email || '',
      plan,
    }),
  ]);
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).end();

  // Valida assinatura antes de processar qualquer dado
  if (!validateSignature(req)) {
    console.warn('Webhook MercadoPago: assinatura inválida rejeitada');
    return res.status(401).json({ error: 'Assinatura inválida' });
  }

  const { type, data } = req.body;

  try {
    if (type === 'payment' && data?.id) {
      await handlePaymentApproved(data.id);
    }
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Erro