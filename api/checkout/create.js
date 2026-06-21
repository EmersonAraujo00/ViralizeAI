// ══════════════════════════════════════════════════════════════
// POST /api/checkout/create
// Cria preferência de pagamento (MercadoPago ou Stripe)
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

// Planos disponíveis
const PLANS = {
  basico_monthly:        { name: 'Básico Mensal',        price: 9700,  currency: 'BRL', period: 'monthly'  },
  profissional_monthly:  { name: 'Profissional Mensal',  price: 19700, currency: 'BRL', period: 'monthly'  },
  agencia_monthly:       { name: 'Agência Mensal',       price: 49700, currency: 'BRL', period: 'monthly'  },
  basico_annual:         { name: 'Básico Anual',         price: 81480, currency: 'BRL', period: 'annual'   },
  profissional_annual:   { name: 'Profissional Anual',   price: 165480,currency: 'BRL', period: 'annual'   },
  agencia_annual:        { name: 'Agência Anual',        price: 417960,currency: 'BRL', period: 'annual'   },
};

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  const { planId, provider = process.env.PAYMENT_PROVIDER || 'mercadopago' } = req.body;
  if (!planId || !PLANS[planId]) {
    return res.status(400).json({
      error: 'planId inválido',
      available: Object.keys(PLANS),
    });
  }

  const plan = PLANS[planId];
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('name')
    .eq('id', user.id)
    .single();

  const baseUrl = process.env.APP_URL || 'https://viralize-ai.com.br';

  try {
    // ── MercadoPago ────────────────────────────────────────────
    if (provider === 'mercadopago') {
      const { MercadoPagoConfig, Preference } = await import('mercadopago');

      const client = new MercadoPagoConfig({
        accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
      });

      const preference = new Preference(client);
      const response = await preference.create({
        body: {
          items: [{
            id:          planId,
            title:       plan.name,
            quantity:    1,
            unit_price:  plan.price / 100,
            currency_id: 'BRL',
          }],
          payer: {
            name:  profile?.name || '',
            email: user.email,
          },
          external_reference: `${user.id}|${planId}`,
          back_urls: {
            success: `${baseUrl}/app?checkout=success&plan=${planId}`,
            failure: `${baseUrl}/app?checkout=failure`,
            pending: `${baseUrl}/app?checkout=pending`,
          },
          auto_return:       'approved',
          notification_url:  `${baseUrl}/api/webhook/mercadopago`,
          statement_descriptor: 'VIRALIZE AI',
        },
      });

      return res.status(200).json({
        checkoutUrl: response.init_point,
        preferenceId: response.id,
        provider: 'mercadopago',
      });
    }

    // ── Stripe ─────────────────────────────────────────────────
    if (provider === 'stripe') {
      const Stripe = (await import('stripe')).default;
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [{
          price_data: {
            currency:     'brl',
            unit_amount:  plan.price,
            product_data: { name: plan.name },
            ...(plan.period === 'monthly'
              ? { recurring: { interval: 'month' } }
              : { recurring: { interval: 'year' } }),
          },
          quantity: 1,
        }],
        mode:             'subscription',
        customer_email:   user.email,
        client_reference_id: `${user.id}|${planId}`,
        metadata:         { userId: user.id, planId },
        success_url:      `${baseUrl}/app?checkout=success&plan=${planId}`,
        cancel_url:       `${baseUrl}/app?checkout=cancelled`,
      });

      return res.status(200).json({
        checkoutUrl:  session.url,
        sessionId:    session.id,
        provider:     'stripe',
      });
    }

    return res.status(400).json({ error: `Provider inválido: ${provider}` });

  } catch (err) {
    console.error('Erro ao criar checkout:', err.message);
    return res.status(500).json({ error: 'Falha ao processar pagamento. Tente novamente.' });
  }
}
