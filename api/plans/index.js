// ══════════════════════════════════════════════════════════════
// GET /api/plans
// Retorna planos disponíveis com preços (endpoint público)
// ══════════════════════════════════════════════════════════════
import { cors } from '../_lib/cors.js';

const PLANS = [
  {
    id:          'basico',
    name:        'Básico',
    emoji:       '🌱',
    priceMonthly: 9700,    // centavos (R$97)
    priceAnnual:  81480,   // R$678/ano (-30%)
    priceMonthlyFormatted: 'R$97',
    priceAnnualFormatted:  'R$678/ano',
    savingsAnnual: '30%',
    trial:       7,        // dias
    features: [
      '100 legendas com IA/mês',
      '20 imagens com DALL-E 3/mês',
      '50 posts salvos',
      '2 calendários de conteúdo/mês',
      '1 empresa',
      'Suporte por e-mail',
    ],
    limits: {
      captionsPerMonth:  100,
      imagesPerMonth:    20,
      postsPerMonth:     50,
      companies:         1,
      competitors:       false,
      abTest:            false,
    },
    highlight: false,
    cta: 'Começar grátis',
  },
  {
    id:          'profissional',
    name:        'Profissional',
    emoji:       '🚀',
    priceMonthly: 19700,
    priceAnnual:  165480,
    priceMonthlyFormatted: 'R$197',
    priceAnnualFormatted:  'R$1.655/ano',
    savingsAnnual: '30%',
    trial:       7,
    features: [
      '500 legendas com IA/mês',
      '100 imagens com DALL-E 3/mês',
      'Posts ilimitados',
      '10 calendários/mês',
      'Análise de concorrentes',
      'Teste A/B de conteúdo',
      'Até 3 empresas',
      'Suporte prioritário',
    ],
    limits: {
      captionsPerMonth:  500,
      imagesPerMonth:    100,
      postsPerMonth:     200,
      companies:         3,
      competitors:       true,
      abTest:            true,
    },
    highlight: true,   // card em destaque no UI
    cta: 'Assinar Profissional',
  },
  {
    id:          'agencia',
    name:        'Agência',
    emoji:       '🏢',
    priceMonthly: 49700,
    priceAnnual:  417960,
    priceMonthlyFormatted: 'R$497',
    priceAnnualFormatted:  'R$3.476/ano',
    savingsAnnual: '30%',
    trial:       7,
    features: [
      'Gerações ilimitadas de IA',
      'Imagens ilimitadas com DALL-E 3',
      'Posts e calendários ilimitados',
      'Clientes ilimitados (multi-empresa)',
      'Análise de concorrentes avançada',
      'API de acesso',
      'Gerente de conta dedicado',
      'SLA de suporte 4h',
    ],
    limits: {
      captionsPerMonth:  null,  // ilimitado
      imagesPerMonth:    null,
      postsPerMonth:     null,
      companies:         null,
      competitors:       true,
      abTest:            true,
    },
    highlight: false,
    cta: 'Falar com vendas',
  },
];

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido' });

  // Cache de 1 hora — planos mudam raramente
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');

  const isAnnual = req.query.billing === 'annual';

  return res.status(200).json({
    plans:        PLANS,
    billing:      isAnnual ? 'annual' : 'monthly',
    currency:     'BRL',
    trialDays:    7,
    paymentProvider: process.env.PAYMENT_PROVIDER || 'mercadopago',
  });
}
