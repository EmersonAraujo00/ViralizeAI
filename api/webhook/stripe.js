// ══════════════════════════════════════════════════════════════
// POST /api/webhook/stripe
// Processa eventos de pagamento do Stripe (assinatura)
// ══════════════════════════════════════════════════════════════
import { supabaseAdmin } from '../_lib/supabase.js';

const PLAN_MAP = {
  basico_monthly:       'basico',
  basico_annual:        'basico',
  profissional_monthly: 'profissional',
  profissional_annual:  'profissional',
  agencia_monthly:      'agencia',
  agencia_annual:       'agencia',
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const Stripe = (await import('stripe')).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let event;
  try {
    // req.body deve ser o Buffer raw — configure no vercel.json se necessário
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    console.error('Assinatura do webhook Stripe inválida:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const [userId, planId] = (session.client_reference_id || '').split('|');
        if (!userId || !planId) break;

        const plan = PLAN_MAP[planId];
        if (!plan) break;

        await supabaseAdmin.from('profiles').update({
          plan,
          trial_ends_at: null,
        }).eq('id', userId);

        await supabaseAdmin.from('subscriptions').upsert({
          profile_id:      userId,
          plan,
          provider:        'stripe',
          provider_sub_id: session.subscription,
          status:          'active',
        }, { onConflict: 'profile_id' });

        await supabaseAdmin.from('notifications').insert({
          profile_id: userId,
          type:  'success',
          icon:  '🎉',
          title: 'Assinatura ativada!',
          body:  `Seu plano ${plan.charAt(0).toUpperCase() + plan.slice(1)} está ativo no Stripe.`,
        });
        break;
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        const { data: subscription } = await supabaseAdmin
          .from('subscriptions')
          .select('profile_id')
          .eq('provider_sub_id', sub.id)
          .single();

        if (subscription?.profile_id) {
          await supabaseAdmin.from('profiles').update({ plan: 'trial' })
            .eq('id', subscription.profile_id);

          await supabaseAdmin.from('subscriptions').update({ status: 'cancelled' })
            .eq('provider_sub_id', sub.id);
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        const subId = invoice.subscription;
        if (!subId) break;

        await supabaseAdmin.from('subscriptions').update({ status: 'past_due' })
          .eq('provider_sub_id', subId);
        break;
      }

      default:
        // Evento não tratado — ignorado
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Erro ao processar evento Stripe:', err.message);
    return res.status(500).json({ error: 'Falha interna no webhook.' });
  }
}
