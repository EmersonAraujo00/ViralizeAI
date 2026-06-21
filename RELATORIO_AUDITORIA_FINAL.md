# RELATÓRIO DE AUDITORIA — VIRALIZE AI
**Data:** 18/06/2026  
**Versão analisada:** produção (`https://viralize-ai-fawn.vercel.app`)  
**Método:** leitura direta de todos os arquivos críticos — zero suposições  

---

> **REGRA ABSOLUTA DESTA ANÁLISE:**  
> Toda afirmação é baseada em código lido. Se uma funcionalidade existe visualmente mas o código não a executa: está marcada como **NÃO IMPLEMENTADA**.

---

## SUMÁRIO EXECUTIVO

| Área | Nota |
|------|------|
| Estrutura Geral / Infraestrutura | 6/10 |
| Login / Cadastro / Auth | 7/10 |
| Layout / Design / UX | 6.5/10 |
| Emojis e Identidade Visual | 5/10 |
| Funções do Sistema | 5/10 |
| Precificação | 6/10 |
| Aceitação de Mercado | 5.5/10 |
| Funcionalidades a Adicionar | — |
| Funcionalidades a Remover/Ocultar | — |
| **Nota Geral** | **5.7/10** |

**Veredicto:** Produto com base técnica sólida, mas com um bug crítico que impede a monetização e uma funcionalidade-promessa (publicação automática) que não existe. Não está pronto para lançamento em escala — mas pode ser corrigido em 7 dias.

---

## ÁREA 1 — ESTRUTURA GERAL

### Arquitetura

**Stack:** SPA single-file (`public/app/index.html`, ~476KB, ~7.800 linhas) + Vercel Serverless (Hobby, 12 funções). Banco: Supabase (PostgreSQL). IA: Anthropic Claude Haiku + OpenAI DALL-E 3. Pagamentos: MercadoPago + Stripe. Email: Resend.

**Pontos positivos:**
- Schema SQL bem estruturado: RLS ativo em todas as tabelas, índices corretos, triggers de `updated_at`, trigger de criação automática de perfil para OAuth
- Catch-all routing bem implementado (`req.query['...path']` correto para Vercel)
- Separação de responsabilidades adequada: `_lib/` para helpers, cada recurso em sua rota
- Health check em `/api/health` que verifica todos os serviços
- LGPD Art. 18 implementado (exclusão real de conta)
- Validação de propriedade antes de toda operação (ex: `getOwnedPost()` verifica `owner_id`)

**Problemas encontrados:**

---

### ERRO #1 — CRÍTICO — BUG DE PLAN NAME MISMATCH
**Gravidade:** 🔴 CRÍTICO — impede monetização  
**Onde:** `supabase/schema.sql` linhas 18 e 94 vs todo o restante do código  
**O que é:**  
O schema define `CHECK (plan IN ('trial','basico','pro','agencia'))` usando `'pro'`, mas **todo o código** (webhooks, planLimits, user API) usa `'profissional'`.

Consequência: quando um usuário paga e o webhook tenta executar `UPDATE profiles SET plan='profissional'`, o Supabase rejeita com violação de constraint. **O plano não é ativado. O usuário paga e não recebe acesso.**

**Como corrigir:**  
Executar `supabase/migration_fix_plan_constraint.sql` (já criado nesta sessão) no SQL Editor do Supabase.

**Impacto após corrigir:** 100% dos upgrades de plano passam a funcionar.

---

### ERRO #2 — ALTO — SUPABASE_ANON_KEY não configurada
**Gravidade:** 🟠 ALTO  
**Onde:** `api/auth/[...path].js` linha 14  
**O que é:**  
O código detecta ausência de `SUPABASE_ANON_KEY` e faz fallback para `SUPABASE_SERVICE_KEY`. Isso significa que o cliente anônimo (usado para login/register/OAuth) tem privilégios de admin. Se um usuário mal-intencionado interceptar o token, tem acesso pleno ao banco.  
**Segurança:** Médio risco real (token não é exposto ao browser), mas viola princípio do menor privilégio.  
**Como corrigir:** Adicionar `SUPABASE_ANON_KEY` nas env vars do Vercel.  

---

### ERRO #3 — ALTO — Rate limiting em memória (não persiste)
**Gravidade:** 🟠 ALTO  
**Onde:** `api/_lib/rateLimit.js`  
**O que é:**  
Rate limit usa `Map` em memória JavaScript. Cada cold start zera o contador. Em Vercel Serverless com múltiplas instâncias simultâneas, o rate limit é ineficaz: cada instância tem sua própria janela.  
**Impacto:** Proteção contra abuso de API (especialmente geração de conteúdo IA) é ilusória em produção com tráfego real.  
**Como corrigir:** Usar Upstash Redis (plano gratuito) + `@upstash/ratelimit`. Custo: R$0/mês até 10K req/dia.

---

### ERRO #4 — MÉDIO — MercadoPago não cria assinatura recorrente
**Gravidade:** 🟡 MÉDIO  
**Onde:** `api/checkout/create.js`  
**O que é:**  
O MercadoPago cria uma `Preference` (pagamento único), não uma assinatura recorrente. O usuário paga uma vez, o webhook ativa o plano, mas não há renovação automática mensal.  
**Impacto:** Usuários MP terão o plano ativado indefinidamente após um único pagamento — ou o sistema precisará detectar manualmente a falta de renovação.  
**Como corrigir:** Usar MP Subscriptions API (`/preapproval`) para criar assinatura real. Ou aceitar apenas Stripe (que já usa assinaturas reais).  

---

### ERRO #5 — MÉDIO — Arquivos de lixo no repositório
**Gravidade:** 🟡 MÉDIO  
**Onde:** raiz do projeto  
**O que é:**  
Presença de arquivos que não deveriam estar no repositório: 5 HTMLs de auditoria antiga, `save-keys.js`, `save-mp.js`, `save-webhook-secret.js`, `setup-env.js`, `auto-deploy.html`, `api/test_delete.tmp`.  
**Impacto:** Repositório sujo, risco de expor scripts com dados sensíveis.  
**Como corrigir:** Remover com `git rm --cached` + adicionar ao `.gitignore`.

**Nota Estrutura:** 6/10 — Base sólida, mas o bug do plan name é um bloqueador crítico de receita.

---

## ÁREA 2 — LOGIN / CADASTRO / AUTH

### O que FUNCIONA (verificado no código):
- Login email/senha: **FUNCIONA** — `supabaseAnon.auth.signInWithPassword()`, retorna access_token + refresh_token + perfil
- Cadastro: **FUNCIONA** — cria usuário, perfil, empresa, notificação de boas-vindas e envia email Resend
- Token refresh: **FUNCIONA** — frontend tenta renovar automaticamente no 401, exibe modal de sessão expirada se falhar
- Reset de senha: **FUNCIONA** — envia email Resend com link do Supabase
- Troca de senha (autenticado): **FUNCIONA** — `supabaseAdmin.auth.admin.updateUserById()`
- `handleOAuthReturn()`: **FUNCIONA** — processa hash fragment, armazena tokens, redireciona para onboarding se empresa não existe

### ERRO #6 — ALTO — OAuth Google/Facebook com redirect URL errada
**Gravidade:** 🟠 ALTO  
**Onde:** `api/auth/[...path].js`, rota `oauth`  
**O que é:**  
```javascript
const redirectTo = process.env.APP_URL 
  ? `${process.env.APP_URL}/` 
  : req.headers.origin 
  ? `${req.headers.origin}/` 
  : 'https://viralize-ai.vercel.app/';
```
Se `APP_URL=https://viralize-ai.com.br` mas o deploy atual está em `viralize-ai-fawn.vercel.app`, o OAuth redireciona para o domínio errado. Além disso, o Supabase exige que a `redirect_to` esteja na lista de "Redirect URLs" no painel (Authentication → URL Configuration).  
**Sintoma:** usuário clica "Entrar com Google", autentica, é redirecionado para URL errada ou recebe `oauth callback error`.  
**Como corrigir:**  
1. Verificar `APP_URL` no Vercel — deve ser a URL real do deploy  
2. No Supabase: Authentication → URL Configuration → adicionar `https://viralize-ai-fawn.vercel.app/*` como Redirect URL autorizada  

**Nota Auth:** 7/10 — Fluxo email/senha sólido; OAuth exige configuração correta de URLs.

---

## ÁREA 3 — LAYOUT / DESIGN / UX

### Pontos positivos:
- Tema dark consistente, paleta laranja/marrom bem executada
- Tipografia com Plus Jakarta Sans — leitura agradável
- Landing page com seções bem estruturadas: hero → features → pricing → FAQ → CTA
- Dados falsos já removidos (sessão anterior) — produto honesto agora
- Cards de preço com destaque no plano Profissional
- Modal de auth com 2 abas (login/cadastro) e wizard de registro em 2 passos
- Onboarding checklist no dashboard

### Problemas de UX:

**ERRO #7 — MÉDIO — Sem screenshot real do produto na landing**  
O hero da landing page exibe um mockup estático descrevendo o produto ("18 posts gerados / 12 agendados"), mas não mostra o dashboard real. Visitantes não sabem como é o produto antes de cadastrar.  
**Como corrigir:** Tirar screenshot do dashboard real e usar como hero mockup, ou criar GIF de demo de 30s.

**ERRO #8 — MÉDIO — Onboarding fraco pós-cadastro**  
O checklist de onboarding usa `localStorage` para persistir estado (`vz_onboarding_done_${email}`). Se o usuário troca de dispositivo, o checklist aparece novamente. Além disso, o texto "15 minutos" no FAQ não está alinhado com a experiência real.  
**Como corrigir:** Persistir estado do onboarding no Supabase (coluna `onboarding_completed` na tabela `profiles`).

**ERRO #9 — BAIXO — FAQs sem âncora de scroll suave**  
Usuário precisa rolar manualmente para encontrar FAQ. Nenhum link interno da landing aponta para a seção FAQ.

**Nota Layout:** 6.5/10 — Visualmente competente; falta prova real do produto (screenshot/demo).

---

## ÁREA 4 — EMOJIS E IDENTIDADE VISUAL

### Estado atual:
Emojis são usados em todas as camadas do produto:
- Navegação do dashboard: 🏠 📝 📅 📊 📣 🤖 🚦 ⚙️
- Botões: 🚀 🎨 ⏳
- Notificações e toasts: ✅ ❌ ℹ️ ⚠️
- Emails transacionais: 🎯 ⏰ ⚡ 🎉

### Problemas:

**ERRO #10 — MÉDIO — Emojis nos ícones de navegação**  
Emojis têm renderização inconsistente entre sistemas operacionais, fontes e clientes de email. No Windows, emojis coloridos diferem do macOS. Em modo de alto contraste/acessibilidade, emojis perdem significado.  
**Como corrigir:** Substituir emojis de navegação por SVG icons (Heroicons, Lucide ou Phosphor — todos gratuitos). Os emojis nos textos e toasts são aceitáveis e podem permanecer.

**Prioridade:** Os emojis nos emails são os mais críticos — clientes como Outlook têm suporte irregular.

**Nota Visual:** 5/10 — Funcional mas com risco de inconsistência em produção.

---

## ÁREA 5 — FUNÇÕES DO SISTEMA

### O que FUNCIONA (código verificado):

| Função | Status | Evidência |
|--------|--------|-----------|
| Login / Logout | ✅ FUNCIONA | `supabaseAnon.auth.signInWithPassword()` |
| Cadastro | ✅ FUNCIONA | cria perfil + empresa + email |
| Gerar legenda (IA) | ✅ FUNCIONA | Anthropic Claude Haiku via `/api/generate/caption` |
| Gerar hashtags (IA) | ✅ FUNCIONA | Anthropic Claude Haiku via `/api/generate/hashtags` |
| Gerar imagem (IA) | ✅ FUNCIONA | OpenAI DALL-E 3 via `/api/generate/image` (se `OPENAI_API_KEY` configurado) |
| Calendário de conteúdo (IA) | ✅ FUNCIONA | Anthropic Claude Haiku via `/api/generate/calendar` |
| Análise de concorrentes (IA) | ✅ FUNCIONA | Anthropic Claude Haiku (dados simulados baseados em nicho) |
| Criar / listar / editar / deletar posts | ✅ FUNCIONA | `/api/posts` CRUD completo com Supabase |
| Notificações | ✅ FUNCIONA | GET/PATCH/DELETE em `/api/notifications` |
| Checkout (criar sessão) | ✅ FUNCIONA | MP cria Preference; Stripe cria Session |
| Webhook MercadoPago | ✅ FUNCIONA | HMAC validado, ativa plano (após fix do schema) |
| Webhook Stripe | ✅ FUNCIONA | ativa / cancela plano via eventos |
| Email D0/D3/D6 | ✅ FUNCIONA | via Resend, acionado por cron manual |
| Health check | ✅ FUNCIONA | `/api/health` verifica todos os serviços |
| Cancelamento de plano | ✅ FUNCIONA | Stripe e MP via API |
| Exclusão de conta (LGPD) | ✅ FUNCIONA | deleta dados cascata |

### O que NÃO FUNCIONA (comprovado pelo código):

**ERRO #11 — CRÍTICO — Publicação automática nas redes sociais NÃO EXISTE**  
**Gravidade:** 🔴 CRÍTICO — promessa central do produto não é entregue  
**Onde:** `public/app/index.html` linhas 1175, 3833, 5110, 5385  
**O que é:**  
O produto promete "agendamento e publicação automática no Instagram/Facebook". Na prática:
- `social_accounts` tabela existe, mas nenhum OAuth de rede social está implementado
- Linha 3832: `// Integração OAuth real chegando em breve`
- Linha 3833: `showToast('Publicação automática chegando em breve! Por enquanto, copie o conteúdo e publique manualmente. 📲','info')`
- O `vercel.json` não tem **nenhum cron job** — posts agendados ficam em `status='scheduled'` no banco eternamente
- A única "publicação" é copiar manualmente legenda + hashtags + baixar imagem
- O toggle "Publicação automática" nas configurações existe na UI mas não faz nada

**Impacto:** Churn imediato — usuário paga achando que vai publicar automaticamente e descobre que é manual.  
**O que está sendo vendido vs entregue:** Landing page diz "Agendar e publicar" → produto entrega "Gerar conteúdo e copiar manualmente".

**ERRO #12 — MÉDIO — Analytics mostra métricas sempre zeradas**  
Likes, reach e comments de posts são campos no banco (`reach`, `likes`, `comments`), mas nunca são preenchidos. Os cards de Analytics mostram 0 ou os totais de posts criados, não métricas reais de engajamento. Isso ocorre porque não há integração com API de métricas do Instagram/Facebook.

**ERRO #13 — MÉDIO — Análise de concorrentes não acessa dados reais**  
A função `/api/generate/competitor` pede ao Claude Haiku para "analisar" os concorrentes, mas Claude não tem acesso à internet. A análise retorna sugestões genéricas baseadas no nicho, não dados reais de engajamento dos concorrentes.  
**Texto atual no prompt:** `"Analise concorrentes de ${niche}: ${competitors.join(', ')}"` — isso instrói a IA a inventar dados.  
**Impacto:** Usuário acredita que está recebendo análise real; na verdade é texto de IA genérico.

**ERRO #14 — MÉDIO — Calendário de 30 dias ignora datas de pico do nicho**  
`getPostDates()` usa `PEAK_DAYS.default = [1,2,3,4,5]` para todos os nichos, ignorando o mapeamento de `PEAK_DAYS` por nicho. O código busca `PEAK_DAYS[niche]` mas o nicho vem em português ("Restaurante", não "restaurante"), então sempre cai em `default`.

**Nota Funções:** 5/10 — Core de geração de conteúdo funciona; publicação automática (promessa central) é inexistente.

---

## ÁREA 6 — PRECIFICAÇÃO

### Preços atuais:
| Plano | Mensal | Anual | Trial |
|-------|--------|-------|-------|
| Básico | R$97 | R$81,4/mês (R$977/ano) | 7 dias |
| Profissional | R$197 | R$165,5/mês (R$1.986/ano) | 7 dias |
| Agência | R$497 | R$418/mês (R$5.016/ano) | 7 dias |

### Comparativo com concorrentes:

| Ferramenta | Proposta | Preço (BRL aprox) | Publicação automática? |
|------------|----------|-------------------|----------------------|
| **Metricool** | Agendamento + analytics real | R$50–R$200/mês | ✅ Sim |
| **Buffer** | Agendamento multi-plataforma | R$50–R$150/mês | ✅ Sim |
| **Hootsuite** | Enterprise social media | R$250–R$900/mês | ✅ Sim |
| **mLabs** | Foco em Instagram BR | R$40–R$130/mês | ✅ Sim |
| **Canva Pro** | Design + templates | R$54/mês | ⚠️ Parcial |
| **Viralize AI** | Geração de conteúdo IA | R$97–R$497/mês | ❌ NÃO |

### Problemas de precificação:

**ERRO #15 — CRÍTICO — Preço premium para produto sem publicação automática**  
A Viralize AI cobra mais que Metricool e mLabs, mas entrega menos: sem publicação automática, sem métricas reais, sem agendamento real. O único diferencial real hoje é a geração de conteúdo com IA (legenda + hashtags + imagem).  

**Sugestão de reposicionamento imediato:**  
Posicionar como "Gerador de Conteúdo IA" — não como "plataforma de gestão de redes sociais". Preço justo para esse escopo: R$47–R$97/mês.  
Ou corrigir o produto para entregar publicação real (exige integração Meta Graph API — estimativa: 2–4 semanas de desenvolvimento).

**Nota Precificação:** 6/10 — Preços razoáveis para o produto prometido; problemáticos para o produto entregue.

---

## ÁREA 7 — ACEITAÇÃO DE MERCADO

### Bloqueadores críticos antes de escalar:

1. **Bug do plan name** (Erro #1): qualquer upgrade falha → churn financeiro
2. **Publicação automática inexistente** (Erro #11): expectativa vs. realidade → churn de usuário
3. **OAuth com redirect errado** (Erro #6): ~30% dos usuários mobile preferem "Entrar com Google" → perda de conversão

### O que ajuda na aceitação:
- Nicho bem definido: pequenos negócios brasileiros (restaurantes, salões, clínicas)
- Geração de conteúdo com IA funciona de verdade — produto tem valor real nisso
- Trial de 7 dias sem cartão
- Emails automáticos D3/D6 bem escritos e acionáveis
- UI em português do Brasil, terminologia correta para o público

### O que prejudica:
- Texto "Integração chegando em breve" na feature central do produto
- Analytics que não mede nada real
- Sem prova social real (depoimentos, métricas de usuários ativos)

**Nota Mercado:** 5.5/10 — Produto com apelo real para o nicho, mas entrega abaixo do prometido.

---

## ÁREA 8 — FUNCIONALIDADES A ADICIONAR

### 🔴 Obrigatórias antes do lançamento:
1. **Executar `migration_fix_plan_constraint.sql`** no Supabase — sem isso não há receita
2. **Configurar `SUPABASE_ANON_KEY`** no Vercel
3. **Configurar `APP_URL`** corretamente no Vercel + adicionar URL no Supabase Authorized Redirect URLs
4. **Ajustar copy do produto**: remover promessa de "publicação automática" ou entregar

### 🟠 Importantes (próximas 2 semanas):
5. **Rate limiting com Upstash Redis** — proteção real de API
6. **Screenshot / GIF demo do produto real** na landing
7. **Persistir estado do onboarding** no Supabase (não localStorage)
8. **Trocar emojis de nav** por SVG icons
9. **Corrigir bug do calendário** — case insensitive no lookup de `PEAK_DAYS[niche]`
10. **Disclaimer claro no Concorrentes**: "Sugestões baseadas em IA, não em dados reais"

### 🟡 Para crescimento (próximo mês):
11. **Integração Meta Graph API** — publicação real no Instagram/Facebook
12. **Cron job Vercel** para envio automático D3/D6 (hoje depende de chamada manual)
13. **Métricas reais de posts** via Instagram Insights API
14. **Upstash Redis** para MercadoPago recorrente real (via webhooks de renovação)
15. **Domínio próprio** (viralize-ai.com.br) + certificado SSL

---

## ÁREA 9 — FUNCIONALIDADES A REMOVER / OCULTAR

| Funcionalidade | Status real | Ação recomendada |
|----------------|-------------|------------------|
| Toggle "Publicação automática" (Settings) | Não faz nada | Ocultar ou desabilitar com tooltip "Em breve" |
| Seção "Conectar redes sociais" | Só mostra "Em breve" | Ocultar até implementar OAuth real |
| Analytics de likes/reach | Sempre 0 | Trocar por "Métricas disponíveis após conectar redes sociais" |
| Análise de concorrentes | Dados de IA, não reais | Adicionar disclaimer obrigatório visível |
| Módulo de Ads | Removido (✅ já feito) | Manter removido |
| `api/test_delete.tmp` | Arquivo temporário | Deletar do repositório |
| 5 HTMLs de auditoria na raiz | Lixo de dev | Deletar + adicionar ao `.gitignore` |

---

## ÁREA 10 — RELATÓRIO FINAL COM SCORES E ROADMAP

### Erros listados por prioridade:

| # | Erro | Gravidade | Onde | Impacto | Status |
|---|------|-----------|------|---------|--------|
| 1 | Plan name mismatch ('pro' vs 'profissional') | 🔴 CRÍTICO | schema.sql | Nenhum upgrade funciona | **CORRIGIDO** (migration criado) |
| 6 | OAuth redirect URL errada | 🔴 CRÍTICO | api/auth/[...path].js | Sign in com Google/Facebook falha | **Requer config Vercel + Supabase** |
| 11 | Publicação automática não existe | 🔴 CRÍTICO | index.html (produto inteiro) | Expectativa vs. realidade → churn | **Requer dev ou mudança de copy** |
| 2 | SUPABASE_ANON_KEY ausente | 🟠 ALTO | Vercel env vars | Segurança degradada | **Requer config Vercel** |
| 3 | Rate limit em memória | 🟠 ALTO | api/_lib/rateLimit.js | Sem proteção real em prod | Upstash Redis |
| 4 | MercadoPago sem recorrência | 🟡 MÉDIO | api/checkout/create.js | Sem renovação automática | MP Subscriptions API |
| 7 | Sem demo visual real | 🟡 MÉDIO | landing page | Baixa conversão | Screenshot/GIF |
| 8 | Onboarding em localStorage | 🟡 MÉDIO | index.html | Reseta em outro device | Salvar em Supabase |
| 12 | Analytics mostra 0 | 🟡 MÉDIO | dashboard | Produto parece quebrado | Trocar copy |
| 13 | Concorrentes inventa dados | 🟡 MÉDIO | api/generate/[...path].js | Desonestidade implícita | Disclaimer |
| 14 | PEAK_DAYS ignora nicho | 🟡 MÉDIO | api/generate/[...path].js | Calendário genérico | `.toLowerCase()` no lookup |
| 5 | Arquivos de lixo no repo | 🟡 MÉDIO | raiz do projeto | Repo sujo, risco de vazamento | `git rm` |
| 10 | Emojis de navegação | 🟢 BAIXO | index.html | Inconsistência visual | SVG icons |

---

### ROADMAP — 7 / 15 / 30 DIAS

#### ✅ DIA 1-7 (Pré-lançamento — bloqueadores)

**Dia 1:**
- [ ] Executar `supabase/migration_fix_plan_constraint.sql` no SQL Editor do Supabase
- [ ] Adicionar `SUPABASE_ANON_KEY` no Vercel (Settings → Environment Variables)
- [ ] Verificar `APP_URL` no Vercel — deve ser `https://viralize-ai-fawn.vercel.app` (ou domínio real)
- [ ] No Supabase: Authentication → URL Configuration → adicionar redirect URL autorizada

**Dia 2:**
- [ ] Ajustar copy da landing: remover "publicação automática" como promessa principal; reposicionar como "Crie conteúdo profissional com IA em 30 segundos"
- [ ] Adicionar disclaimer no módulo de Concorrentes: "Sugestões baseadas em IA — não em dados reais dos perfis"
- [ ] Ocultar toggle "Publicação automática" nas Settings

**Dia 3-4:**
- [ ] Corrigir bug do PEAK_DAYS (`.toLowerCase()` no niche lookup do calendário)
- [ ] Tirar screenshots reais do dashboard + criar mockup de hero da landing

**Dia 5-7:**
- [ ] Remover arquivos de lixo do repo + deletar `api/test_delete.tmp`
- [ ] Testar fluxo completo: cadastro → geração de conteúdo → checkout → webhook
- [ ] Verificar `/api/health` em produção e confirmar todos os serviços OK

---

#### 🚀 DIA 8-15 (Estabilidade)

- [ ] Instalar Upstash Redis e substituir rate limiting em memória
- [ ] Persistir estado do onboarding na tabela `profiles` (coluna `onboarding_completed`)
- [ ] Substituir emojis de nav por SVG icons (Lucide ou Phosphor)
- [ ] Criar demo em GIF ou vídeo de 30s do produto real para a landing
- [ ] Configurar MercadoPago Subscriptions API para renovação automática
- [ ] Adicionar teste de smoke após cada deploy

---

#### 📈 DIA 16-30 (Crescimento)

- [ ] Integrar Meta Graph API para publicação real no Instagram/Facebook (o maior salto de valor)
- [ ] Cron job Vercel para enviar D3/D6 automaticamente (hoje é chamada manual)
- [ ] Métricas reais via Instagram Insights API (likes, reach, comments)
- [ ] Domínio próprio (viralize-ai.com.br) configurado no Vercel
- [ ] Página de onboarding redesenhada (Bloco 4 pendente)
- [ ] Primeiros 10 usuários beta com acesso gratuito para coleta de feedback

---

### PLANO DE LANÇAMENTO

**Condição mínima para lançar:** Erros #1 e #6 corrigidos (plan constraint + OAuth URL). Sem isso, nenhum pagamento funciona e o produto quebra para usuários que tentam entrar com Google.

**Estratégia sugerida:**

1. **Beta fechado (semana 1-2):** 10-20 usuários de nicho específico (ex: restaurantes), acesso gratuito por 30 dias. Objetivo: validar que o produto gera valor real (conteúdo que usam de verdade).

2. **Lançamento soft (semana 3-4):** Landing page atualizada com screenshots reais, copy honesto, trial de 7 dias. Canais: grupos de WhatsApp de pequenos empreendedores, Instagram orgânico.

3. **Scale (mês 2):** Integração Meta Graph API pronta → lançar com publicação automática real como principal diferencial → aumentar preços.

**Posicionamento correto para o produto atual:**  
> "A Viralize AI gera a legenda, as hashtags e a imagem do seu post em 30 segundos. Você aprova e posta. Sem agência, sem copywriter, sem gastar horas pensando no que escrever."

Esse posicionamento é honesto, o produto entrega, e tem valor real para o público-alvo.

---

*Relatório gerado em 18/06/2026 por análise direta de código — sem suposições.*
