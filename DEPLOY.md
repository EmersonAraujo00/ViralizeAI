# 🚀 Guia de Deploy — Viralize AI

## Visão Geral da Arquitetura

```
viralize-ai.com.br (domínio)
        │
        ▼
   Vercel (hosting)
   ├── /                → public/index.html  (landing page)
   ├── /app             → public/app/index.html  (dashboard)
   └── /api/*           → api/*.js  (serverless functions)
                                │
                    ┌───────────┼──────────────┐
                    ▼           ▼              ▼
               Supabase    Anthropic       OpenAI
              (DB + Auth)   (Claude)      (DALL-E 3)
                    │
                    └── MercadoPago / Stripe
```

---

## Passo 1 — Supabase (banco de dados + autenticação)

### 1.1 Criar projeto
1. Acesse [supabase.com](https://supabase.com) → New Project
2. Anote: **Project URL** e **anon key** (Settings → API)
3. Copie também a **service_role key** (mesma tela, oculta por padrão)

### 1.2 Rodar o schema SQL
1. No Supabase → SQL Editor → New query
2. Cole o conteúdo de `supabase/schema.sql`
3. Clique em **Run** — deve aparecer "Success" sem erros

### 1.3 Configurar Auth
- Settings → Authentication → Email:
  - **Confirm email**: pode deixar OFF para começar (ON exige e-mail SMTP)
  - **Site URL**: `https://viralize-ai.com.br`
  - **Redirect URLs**: `https://viralize-ai.com.br/app`

### 1.4 Configurar e-mail (opcional mas recomendado)
- Settings → Auth → SMTP Settings
- Use [Resend.com](https://resend.com): grátis até 3.000 e-mails/mês
- Host: `smtp.resend.com` | Porta: `587` | Usuário: `resend` | Senha: sua API key Resend

---

## Passo 2 — Chaves de API

Crie contas e obtenha as chaves:

| Serviço | Link | Chave necessária |
|---|---|---|
| Anthropic (Claude) | [console.anthropic.com](https://console.anthropic.com) | `ANTHROPIC_API_KEY` |
| OpenAI (DALL-E) | [platform.openai.com](https://platform.openai.com) | `OPENAI_API_KEY` |
| MercadoPago | [developers.mercadopago.com](https://developers.mercadopago.com) | `MERCADOPAGO_ACCESS_TOKEN` |
| Stripe (opcional) | [dashboard.stripe.com](https://dashboard.stripe.com) | `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` |
| Resend (e-mail) | [resend.com](https://resend.com) | `RESEND_API_KEY` |

---

## Passo 3 — Mover o HTML para `public/`

```bash
# Na raiz do projeto
mkdir -p public/app

# Copie o HTML principal para duas localizações:
# Landing page (raiz)
cp viralize-ai-saas-evolucao-completa.html public/index.html

# Dashboard (subpath /app)
cp viralize-ai-saas-evolucao-completa.html public/app/index.html
```

---

## Passo 4 — Deploy no Vercel

### 4.1 Instalar Vercel CLI
```bash
npm install -g vercel
```

### 4.2 Login
```bash
vercel login
# Abre browser → autentique com GitHub/GitLab/Email
```

### 4.3 Configurar variáveis de ambiente
```bash
# Execute cada comando abaixo, substituindo os valores reais:

vercel env add SUPABASE_URL production
# → cole: https://xxxx.supabase.co

vercel env add SUPABASE_ANON_KEY production
# → cole: eyJ...

vercel env add SUPABASE_SERVICE_KEY production
# → cole: eyJ... (service_role key — NUNCA exponha no frontend)

vercel env add ANTHROPIC_API_KEY production
# → cole: sk-ant-...

vercel env add OPENAI_API_KEY production
# → cole: sk-...

vercel env add MERCADOPAGO_ACCESS_TOKEN production
# → cole: APP_USR-...

vercel env add PAYMENT_PROVIDER production
# → cole: mercadopago

vercel env add APP_URL production
# → cole: https://viralize-ai.com.br

vercel env add RESEND_API_KEY production
# → cole: re_...
```

### 4.4 Deploy
```bash
# Primeiro deploy (vai criar projeto no Vercel)
vercel --prod

# Próximos deploys
vercel --prod
```

### 4.5 Alternativa: Deploy via GitHub (recomendado para produção)
1. Faça push do projeto para um repositório GitHub
2. Acesse [vercel.com](https://vercel.com) → Import Project → selecione o repo
3. Adicione as variáveis de ambiente pelo painel (Settings → Environment Variables)
4. Todo `git push main` faz deploy automático

---

## Passo 5 — Configurar Domínio

No painel do Vercel → Settings → Domains:
1. Adicione `viralize-ai.com.br`
2. Copie os registros DNS fornecidos pelo Vercel
3. No painel do seu registrador de domínio (Registro.br, etc.):
   - Adicione registro **CNAME**: `www` → `cname.vercel-dns.com`
   - Para o apex (`@`): adicione os registros **A** fornecidos pelo Vercel

---

## Passo 6 — Webhook do MercadoPago

Após o deploy, configure o webhook para receber notificações de pagamento:

1. Acesse [mercadopago.com.br/developers](https://www.mercadopago.com.br/developers)
2. Suas integrações → Webhooks → Criar webhook
3. URL: `https://viralize-ai.com.br/api/webhook/mercadopago`
4. Eventos: `payment` ✓

---

## Passo 7 — Webhook do Stripe (se usar Stripe)

```bash
# Instalar Stripe CLI
# Windows: https://github.com/stripe/stripe-cli/releases

# Obter webhook secret para produção
stripe listen --forward-to https://viralize-ai.com.br/api/webhook/stripe
# Anote o "whsec_..." e adicione como STRIPE_WEBHOOK_SECRET
```

No painel Stripe → Webhooks → Add endpoint:
- URL: `https://viralize-ai.com.br/api/webhook/stripe`
- Eventos: `checkout.session.completed`, `customer.subscription.deleted`, `invoice.payment_failed`

---

## Verificação Final

Após o deploy, teste na seguinte ordem:

- [ ] `https://viralize-ai.com.br` carrega a landing page
- [ ] Registro de novo usuário funciona (`/api/auth/register`)
- [ ] Login funciona e redireciona para dashboard (`/api/auth/login`)
- [ ] Geração de legenda IA funciona (`/api/generate/caption`)
- [ ] Geração de imagem funciona (`/api/generate/image`)
- [ ] Criação de post persiste (`/api/posts`)
- [ ] Checkout do MercadoPago redireciona corretamente (`/api/checkout/create`)
- [ ] Webhook de pagamento recebe notificação e atualiza plano no banco

---

## Estrutura de Arquivos Final

```
viralize-ai/
├── public/
│   ├── index.html          ← landing page
│   └── app/
│       └── index.html      ← dashboard (mesmo arquivo)
├── api/
│   ├── _lib/
│   │   ├── supabase.js     ← client admin + auth helper
│   │   └── cors.js         ← middleware CORS
│   ├── auth/
│   │   ├── register.js     ← POST /api/auth/register
│   │   ├── login.js        ← POST /api/auth/login
│   │   └── me.js           ← GET  /api/auth/me
│   ├── generate/
│   │   ├── caption.js      ← POST /api/generate/caption
│   │   ├── hashtags.js     ← POST /api/generate/hashtags
│   │   ├── image.js        ← POST /api/generate/image
│   │   └── competitor.js   ← POST /api/generate/competitor
│   ├── posts/
│   │   ├── index.js        ← GET/POST /api/posts
│   │   └── [id].js         ← GET/PATCH/DELETE /api/posts/:id
│   ├── checkout/
│   │   └── create.js       ← POST /api/checkout/create
│   └── webhook/
│       ├── mercadopago.js  ← POST /api/webhook/mercadopago
│       └── stripe.js       ← POST /api/webhook/stripe
├── supabase/
│   └── schema.sql          ← schema completo do banco
├── .env.example            ← template de variáveis
├── package.json
├── vercel.json
└── DEPLOY.md               ← este arquivo
```

---

## Custos Estimados (mensal)

| Serviço | Plano | Custo |
|---|---|---|
| Vercel | Hobby (até 100GB) | **Grátis** |
| Supabase | Free (500MB, 50k rows) | **Grátis** |
| Anthropic Claude | Pay-as-you-go | ~R$0,01/legenda |
| OpenAI DALL-E 3 | Pay-as-you-go | ~R$0,20/imagem |
| MercadoPago | % por transação | 4,99% + R$0,40 |
| Resend | Free (3k e-mails/mês) | **Grátis** |

**Total fixo para começar: R$0/mês** (paga só pelo que usar em IA)
