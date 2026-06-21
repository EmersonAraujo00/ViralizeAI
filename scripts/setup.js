#!/usr/bin/env node
// ══════════════════════════════════════════════════════════════
// Setup interativo — gera .env com as chaves do projeto
// Execute: node scripts/setup.js
// ══════════════════════════════════════════════════════════════
const readline = require('readline');
const fs       = require('fs');
const path     = require('path');

const ENV_PATH = path.join(__dirname, '..', '.env');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(resolve => rl.question(q, resolve));

async function main() {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║       VIRALIZE AI — Setup Interativo         ║');
  console.log('╚══════════════════════════════════════════════╝\n');
  console.log('Vamos configurar as variáveis de ambiente do projeto.');
  console.log('Pressione Enter para pular campos opcionais.\n');

  // ── Supabase ────────────────────────────────────────────────
  console.log('📦  SUPABASE (obrigatório)');
  console.log('    Crie em: https://supabase.com → New Project → Settings → API\n');
  const supabaseUrl     = await ask('   Project URL (ex: https://xxxx.supabase.co): ');
  const supabaseAnon    = await ask('   anon public key: ');
  const supabaseService = await ask('   service_role key (SECRETA): ');

  // ── Anthropic ───────────────────────────────────────────────
  console.log('\n🤖  ANTHROPIC — Claude (obrigatório)');
  console.log('    Crie em: https://console.anthropic.com → API Keys\n');
  const anthropicKey = await ask('   API Key (sk-ant-...): ');

  // ── OpenAI ──────────────────────────────────────────────────
  console.log('\n🎨  OPENAI — DALL-E 3 (obrigatório para imagens)');
  console.log('    Crie em: https://platform.openai.com → API Keys\n');
  const openaiKey = await ask('   API Key (sk-...): ');

  // ── MercadoPago ─────────────────────────────────────────────
  console.log('\n💳  MERCADO PAGO (obrigatório para pagamentos BR)');
  console.log('    Crie em: https://developers.mercadopago.com → Suas integrações\n');
  const mpToken = await ask('   Access Token (APP_USR-...): ');

  // ── Stripe ──────────────────────────────────────────────────
  console.log('\n💳  STRIPE (opcional — alternativa ao MercadoPago)');
  const stripeSecret  = await ask('   Secret Key (sk_live_... ou sk_test_...) [Enter para pular]: ');
  const stripeWebhook = stripeSecret
    ? await ask('   Webhook Secret (whsec_...): ')
    : '';

  // ── Resend ──────────────────────────────────────────────────
  console.log('\n📧  RESEND — E-mails transacionais (recomendado)');
  console.log('    Crie em: https://resend.com → API Keys\n');
  const resendKey  = await ask('   API Key (re_...): ');
  const emailFrom  = await ask('   De: (ex: Viralize AI <noreply@viralize-ai.com.br>): ');

  // ── App ─────────────────────────────────────────────────────
  console.log('\n🌐  APP');
  const appUrl = await ask('   URL do app (ex: https://viralize-ai.com.br): ');
  const paymentProvider = await ask('   Provider de pagamento [mercadopago/stripe] (Enter=mercadopago): ');

  rl.close();

  // ── Gera .env ───────────────────────────────────────────────
  const env = `# ══════════════════════════════════════════════════
# VIRALIZE AI — Variáveis de Ambiente
# Gerado por scripts/setup.js em ${new Date().toLocaleString('pt-BR')}
# ══════════════════════════════════════════════════

# Supabase
SUPABASE_URL=${supabaseUrl.trim()}
SUPABASE_ANON_KEY=${supabaseAnon.trim()}
SUPABASE_SERVICE_KEY=${supabaseService.trim()}

# AI
ANTHROPIC_API_KEY=${anthropicKey.trim()}
OPENAI_API_KEY=${openaiKey.trim()}

# Pagamentos
MERCADOPAGO_ACCESS_TOKEN=${mpToken.trim()}
${stripeSecret ? `STRIPE_SECRET_KEY=${stripeSecret.trim()}` : '# STRIPE_SECRET_KEY='}
${stripeWebhook ? `STRIPE_WEBHOOK_SECRET=${stripeWebhook.trim()}` : '# STRIPE_WEBHOOK_SECRET='}
PAYMENT_PROVIDER=${(paymentProvider.trim() || 'mercadopago')}

# E-mail
${resendKey ? `RESEND_API_KEY=${resendKey.trim()}` : '# RESEND_API_KEY='}
${emailFrom ? `EMAIL_FROM=${emailFrom.trim()}` : '# EMAIL_FROM=Viralize AI <noreply@viralize-ai.com.br>'}

# App
APP_URL=${(appUrl.trim() || 'https://viralize-ai.com.br')}
NODE_ENV=production
`;

  fs.writeFileSync(ENV_PATH, env, 'utf8');

  console.log('\n✅  .env criado com sucesso!');
  console.log('\n📋  Próximos passos:');
  console.log('    1. Rode o schema no Supabase: SQL Editor → cole supabase/schema.sql → Run');
  console.log('    2. npm run build           (cria public/index.html e public/app/index.html)');
  console.log('    3. vercel --prod           (faz deploy no Vercel)');
  console.log('    4. Configure o domínio no painel do Vercel');
  console.log('    5. Configure o webhook do MercadoPago: /api/webhook/mercadopago\n');
}

main().catch(err => {
  console.error('\n❌  Erro no setup:', err.message);
  process.exit(1);
});
