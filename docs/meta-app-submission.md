# Meta App Submission — Viralize AI

## Visão Geral

A integração Instagram da Viralize AI usa a **Meta Graph API v19.0** para:
1. Autenticar usuários via OAuth (Facebook Login)
2. Publicar imagens no Instagram Business Account vinculado
3. Publicar posts em Páginas do Facebook

A publicação direta requer que o app Meta esteja em modo **Live** com as permissões aprovadas pela Meta. Em modo Development, apenas usuários administradores do app podem usar a integração.

---

## Permissões Necessárias

### Para Instagram

| Permissão | Uso | Obrigatória |
|-----------|-----|-------------|
| `instagram_basic` | Acessar informações básicas da conta IG | Sim |
| `instagram_content_publish` | Publicar imagens e vídeos no feed do Instagram | Sim |
| `pages_show_list` | Listar Páginas do Facebook do usuário | Sim |
| `pages_read_engagement` | Ler métricas das Páginas | Sim |
| `pages_manage_posts` | Criar posts nas Páginas (para publicação no Facebook) | Sim |
| `public_profile` | Informações básicas de perfil | Sim |

### Produto a Configurar no App

No [Meta for Developers](https://developers.facebook.com/apps/):
1. Adicionar produto: **Facebook Login**
2. Adicionar produto: **Instagram Graph API**
3. Configurar "Valid OAuth Redirect URIs": `https://viralize-ai-fawn.vercel.app/api/social/callback`

---

## Pré-requisitos para Publicação no Instagram

Para que um usuário possa usar `instagram_content_publish`, ele precisa ter:
1. **Página do Facebook** vinculada ao perfil
2. **Instagram Business Account** (ou Creator Account) vinculado à Página do Facebook
3. **Não pode ser conta pessoal** do Instagram

### Como o usuário configura:
1. Converta a conta Instagram para Business/Creator (Configurações → Conta → Mudar para conta profissional)
2. Vincule ao Facebook: Configurações → Contas vinculadas → Facebook
3. Depois, no Viralize AI, clique em "Conectar Instagram"

---

## Processo de Submissão para a Meta

### Etapa 1: Desenvolvimento e Testes
- Desenvolver e testar com usuários administradores do app
- URL do app: `https://viralize-ai-fawn.vercel.app`
- Variáveis necessárias: `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`

### Etapa 2: Preparar a Submissão
Acesse: https://developers.facebook.com/apps/{APP_ID}/app-review/

Você precisará fornecer:
- **Descrição do uso** de cada permissão (em inglês)
- **Screencast demonstrando** o fluxo completo: login → conectar IG → publicar post
- **Política de Privacidade** (disponível em: `/legal/privacy.html`)
- **Termos de Uso** (disponível em: `/legal/terms.html`)
- **Ícone do app** (1024x1024px)
- **Domínio verificado** no Business Manager do Facebook

### Etapa 3: Textos de Justificativa por Permissão

**`instagram_basic`:**
> Viralize AI uses `instagram_basic` to display the connected Instagram Business Account username and profile information in the user's dashboard, confirming which account is linked and enabling publishing functionality.

**`instagram_content_publish`:**
> Viralize AI uses `instagram_content_publish` to publish AI-generated marketing posts (images + captions) directly to the user's Instagram Business Account feed. Users create content in our platform and choose to publish it directly to Instagram, eliminating the need to manually copy content between platforms.

**`pages_show_list`:**
> Viralize AI uses `pages_show_list` to identify which Facebook Pages are managed by the authenticated user, in order to find the Instagram Business Account linked to those pages and enable the Instagram publishing flow.

**`pages_read_engagement`:**
> Viralize AI uses `pages_read_engagement` to read basic engagement metrics from connected Pages, helping users understand the performance of their published content.

**`pages_manage_posts`:**
> Viralize AI uses `pages_manage_posts` to publish AI-generated marketing content to the user's Facebook Page. Users who connect their Facebook account can publish simultaneously to Instagram and Facebook from a single action in our platform.

### Etapa 4: Verificação de Negócio
Para permissões avançadas, a Meta pode exigir verificação de negócio:
- Acesse: https://business.facebook.com/settings/security
- Complete a verificação com CNPJ e documentos da empresa

### Etapa 5: Modo Live
Após aprovação de todas as permissões:
1. Acesse o painel do app Meta for Developers
2. Mude o toggle de **Development** para **Live**
3. Qualquer usuário poderá agora conectar o Instagram

---

## Variáveis de Ambiente Necessárias (Vercel)

```
META_APP_ID=<ID do app no Meta for Developers>
META_APP_SECRET=<Secret do app>
META_REDIRECT_URI=https://viralize-ai-fawn.vercel.app/api/social/callback
```

---

## Tempo Estimado de Aprovação

- **Permissões básicas** (`instagram_basic`, `public_profile`): imediato em modo Live
- **`instagram_content_publish`**: 2-5 dias úteis com screencast completo
- **`pages_manage_posts`**: 2-7 dias úteis
- **Se o app for rejeitado**: a Meta fornece feedback específico; corrija e ressubmeta

---

## Fallback para Usuários Sem Aprovação

Enquanto o app está em modo Development ou aguardando aprovação:
- Apenas usuários adicionados como Testers/Admins no painel Meta podem usar
- Usuários comuns verão a mensagem: "Publicação direta em análise pela Meta. Use 'Copiar + Baixar' por enquanto."
- O botão "Copiar + Baixar" sempre estará disponível como fallback

---

## Contato de Suporte Meta

- Central de ajuda: https://developers.facebook.com/support/
- Fórum de desenvolvedores: https://developers.facebook.com/community/
- Status da API: https://developers.facebook.com/status/
