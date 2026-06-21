// ══════════════════════════════════════════════════════════════
// Catch-all: /api/webhook/*
// Consolida MercadoPago + Stripe em 1 serverless function
//
// POST /api/webhook/mercadopago — eventos de pagamento MP
// POST /api/webhook/stripe      — eventos de assinatura Stripe
// ══════════════════════════════════════════════════════════════
import crypto from 'crypto';
import { supabaseAdmin } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';
import { sendPaymentConfirmationEmail } from '../_lib/email.js';

const PLAN_MAP = {
  basico_monthly:       'basico',
  basico_annual:        'basico',
  profissional_monthly: 'profissional',
  profissional_annual:  'profissional',
  agencia_monthly:      'agencia',
  agencia_annual:       'agencia',
};

// ══ MERCADOPAGO ═══════════════════════════════════════════════

function validateMPSignature(req) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) {
    // Sem secret configurado: BLOQUEAR — evita fraude financeira
    console.error('[SECURITY] MERCADOPAGO_WEBHOOK_SECRET não configurado — webhook rejeitado.');
    return false;
  }

  const xSignature = req.headers['x-signature'] || '';
  const xRequestId = req.headers['x-request-id'] || '';
  const dataId     = req.body?.data?.id || '';

  const parts = {};
  xSignature.split(',').forEach(part => {
    const [k, v] = part.split('=');
    if (k && v) parts[k.trim()] = v.trim();
  });

  const { ts, v1: hash } = parts;
  if (!ts || !hash) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}

async function handleMPPaymentApproved(paymentId) {
  const { MercadoPagoConfig, Payment } = await import('mercadopago');
  const client  = new MercadoPagoConfig({ accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN });
  const payment = new Payment(client);
  const data    = await payment.get({ id: paymentId });

  if (data.status !== 'approved') return;

  const externalRef = data.external_reference;
  if (!externalRef) return;

  const [userId, planId] = externalRef.split('|');
  const plan = PLAN_MAP[planId];
  if (!userId || !plan) return;

  const isAnnual = planId?.includes('annual');
  const now      = new Date();
  const endsAt   = new Date(now);
  endsAt.setMonth(endsAt.getMonth() + (isAnnual ? 12 : 1));

  await supabaseAdmin.from('profiles').update({ plan, trial_ends_at: null }).eq('id', userId);

  await supabaseAdmin.from('subscriptions').upsert({
    profile_id:           userId,
    plan,
    provider:             'mercadopago',
    provider_sub_id:      String(paymentId),
    status:               'active',
    current_period_start: now.toISOString(),
    current_period_end:   endsAt.toISOString(),
    billing_cycle:        isAnnual ? 'annual' : 'monthly',
    amount_cents:         data.transaction_amount ? Math.round(data.transaction_amount * 100) : 0,
  }, { onConflict: 'provider_sub_id' });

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

// ══ STRIPE ════════════════════════════════════════════════════

async function handleStripeEvent(req) {
  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

  const sig          = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    throw Object.assign(new Error(`Assinatura Stripe inválida: ${err.message}`), { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const [userId, planId] = (session.client_reference_id || '').split('|');
      if (!userId || !planId) break;

      const plan = PLAN_MAP[planId];
      if (!plan) break;

      const isAnnual = planId?.includes('annual');

      await supabaseAdmin.from('profiles').update({ plan, trial_ends_at: null }).eq('id', userId);

      await supabaseAdmin.from('subscriptions').upsert({
        profile_id:      userId,
        plan,
        provider:        'stripe',
        provider_sub_id: session.subscription,
        status:          'active',
        billing_cycle:   isAnnual ? 'annual' : 'monthly',
        amount_cents:    session.amount_total || 0,
      }, { onConflict: 'provider_sub_id' });

      await supabaseAdmin.from('notifications').insert({
        profile_id: userId,
        type:  'success',
        icon:  '🎉',
        title: 'Assinatura ativada!',
        body:  `Seu plano ${plan.charAt(0).toUpperCase() + plan.slice(1)} está ativo.`,
      });
      break;
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      const { data: subscription } = await supabaseAdmin
        .from('subscriptions').select('profile_id').eq('provider_sub_id', sub.id).single();

      if (subscription?.profile_id) {
        await supabaseAdmin.from('profiles')
          .update({ plan: 'trial', trial_ends_at: new Date(Date.now() + 7 * 86400000).toISOString() })
          .eq('id', subscription.profile_id);

        await supabaseAdmin.from('subscriptions')
          .update({ status: 'canceled', canceled_at: new Date().toISOString() })
          .eq('provider_sub_id', sub.id);

        await supabaseAdmin.from('notifications').insert({
          profile_id: subscription.profile_id,
          type:  'warn',
          icon:  '⚠️',
          title: 'Assinatura cancelada',
          body:  'Seu plano foi cancelado. Você tem 7 dias de acesso gratuito.',
        });
      }
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object;
      if (!invoice.subscription) break;

      await supabaseAdmin.from('subscriptions')
        .update({ status: 'past_due' })
        .eq('provider_sub_id', invoice.subscription);
      break;
    }

    default:
      // Evento não tratado — ignorado silenciosamente
  }
}

// ══ HANDLER PRINCIPAL ═════════════════════════════════════════

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).end();

  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];
  const provider = segments[0] || '';

  // ── MercadoPago ──────────────────────────────────────────────
  if (provider === 'mercadopago') {
    if (!validateMPSignature(req)) {
      console.warn('[webhook/mercadopago] Assinatura inválida rejeitada');
      return res.status(401).json({ error: 'Assinatura inválida' });
    }

    const { type, data } = req.body;
    try {
      if (type === 'payment' && data?.id) {
        await handleMPPaymentApproved(data.id);
      }
      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('[webhook/mercadopago] Erro:', err.message);
      // Retorna 200 para MP não reenviar indefinidamente
      return res.status(200).json({ received: true, warning: err.message });
    }
  }

  // ── Stripe ───────────────────────────────────────────────────
  if (provider === 'stripe') {
    try {
      await handleStripeEvent(req);
      return res.status(200).json({ received: true });
    } catch (err) {
      const status = err.status || 500;
      console.error('[webhook/stripe] Erro:', err.message);
      r