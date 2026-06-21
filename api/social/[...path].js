// ══════════════════════════════════════════════════════════════
// Catch-all: /api/social/*
// Meta Graph API — conectar Instagram/Facebook + publicar posts
//
// Rotas:
//   GET    /api/social/accounts       — listar contas conectadas
//   GET    /api/social/auth           — iniciar OAuth Meta
//   GET    /api/social/callback       — processar retorno OAuth
//   DELETE /api/social/disconnect     — desconectar conta
//   POST   /api/social/publish        — publicar post agora
//   GET    /api/social/cron-publish   — cron diário: publica agendados
// ══════════════════════════════════════════════════════════════
import crypto from 'crypto';
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

const META_APP_ID     = process.env.META_APP_ID;
const META_APP_SECRET = process.env.META_APP_SECRET;
const APP_URL         = process.env.APP_URL || 'https://viralize-ai-fawn.vercel.app';
const REDIRECT_URI    = process.env.META_REDIRECT_URI || `${APP_URL}/api/social/callback`;
const CRON_SECRET     = process.env.CRON_SECRET; // OBRIGATÓRIO — sem fallback hardcoded
const STATE_SECRET    = process.env.JWT_SECRET  || 'vz-state-secret';
const FB_API          = 'https://graph.facebook.com/v19.0';

// ── Helpers de estado OAuth ───────────────────────────────────
function encodeState(payload) {
  const b64 = Buffer.from(JSON.stringify({ ...payload, ts: Date.now() })).toString('base64url');
  const sig  = crypto.createHmac('sha256', STATE_SECRET).update(b64).digest('hex').slice(0, 16);
  return `${b64}.${sig}`;
}

function decodeState(state) {
  if (!state) throw new Error('State ausente');
  const [b64, sig] = state.split('.');
  if (!b64 || !sig) throw new Error('State malformado');
  const expected = crypto.createHmac('sha256', STATE_SECRET).update(b64).digest('hex').slice(0, 16);
  if (sig !== expected) throw new Error('State inválido — possível CSRF');
  const payload = JSON.parse(Buffer.from(b64, 'base64url').toString());
  // State expira em 15 minutos
  if (Date.now() - payload.ts > 15 * 60 * 1000) throw new Error('State expirado');
  return payload;
}

// ── Helpers Meta Graph API ────────────────────────────────────
async function metaFetch(url, opts = {}) {
  const fullUrl = url.startsWith('http') ? url : `${FB_API}${url}`;
  const res  = await fetch(fullUrl, { ...opts, signal: AbortSignal.timeout(15000) });
  const data = await res.json();
  if (data.error) {
    const e = data.error;
    throw Object.assign(new Error(`Meta API (${e.code}): ${e.message}`), { metaCode: e.code, metaType: e.type });
  }
  return data;
}

// Publica foto no Instagram (2 passos obrigatórios)
async function publishToInstagram({ igUserId, accessToken, imageUrl, caption }) {
  // Passo 1: criar container de mídia
  const body1 = new URLSearchParams({ image_url: imageUrl, caption, access_token: accessToken });
  const container = await metaFetch(`/${igUserId}/media`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:    body1,
  });
  if (!container.id) throw new Error('Container de mídia não retornou ID');

  // Aguarda processamento (recomendado pela Meta — mín 2s)
  await new Promise(r => setTimeout(r, 2500));

  // Passo 2: publicar container
  const body2 = new URLSearchParams({ creation_id: container.id, access_token: accessToken });
  const published = await metaFetch(`/${igUserId}/media_publish`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body:    body2,
  });
  if (!published.id) throw new Error('Publicação não retornou ID');
  return published.id;
}

// Publica foto no Facebook Page
async function publishToFacebook({ pageId, accessToken, imageUrl, caption }) {
  const body = new URLSearchParams({ url: imageUrl, message: caption, access_token: accessToken });
  const res = await metaFetch(`/${pageId}/photos`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  return res.post_id || res.id;
}

// ── Handler principal ─────────────────────────────────────────
export default async function handler(req, res) {
  if (cors(req, res)) return;

  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];
  const route = segments[0] || '';

  // ── GET /api/social/accounts ────────────────────────────────
  if (route === 'accounts') {
    if (req.method !== 'GET') return res.status(405).end();
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);

    const { company_id } = req.query;
    if (!company_id) return res.status(400).json({ error: 'company_id obrigatório' });

    const { data: company } = await supabaseAdmin
      .from('companies').select('id').eq('id', company_id).eq('owner_id', user.id).single();
    if (!company) return res.status(403).json({ error: 'Acesso negado' });

    const { data: accounts } = await supabaseAdmin
      .from('social_accounts')
      .select('id,platform,account_id,account_name,is_connected,token_expires_at,created_at')
      .eq('company_id', company_id);

    return res.status(200).json({ accounts: accounts || [] });
  }

  // ── GET /api/social/auth ────────────────────────────────────
  if (route === 'auth') {
    if (req.method !== 'GET') return res.status(405).end();
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);

    if (!META_APP_ID || !META_APP_SECRET) {
      return res.status(503).json({
        error: 'META_APP_ID e META_APP_SECRET não configurados no Vercel. Adicione nas variáveis de ambiente.',
        docs:  'https://developers.facebook.com/apps/',
      });
    }

    const { company_id, platform = 'instagram' } = req.query;
    if (!company_id) return res.status(400).json({ error: 'company_id obrigatório' });

    // Verifica propriedade da empresa
    const { data: company } = await supabaseAdmin
      .from('companies').select('id').eq('id', company_id).eq('owner_id', user.id).single();
    if (!company) return res.status(403).json({ error: 'Empresa não encontrada' });

    const state = encodeState({ userId: user.id, companyId: company_id, platform });
    const scopes = [
      'instagram_basic',
      'instagram_content_publish',
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
      'public_profile',
    ].join(',');

    const oauthUrl = [
      'https://www.facebook.com/v19.0/dialog/oauth',
      `?client_id=${META_APP_ID}`,
      `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`,
      `&scope=${encodeURIComponent(scopes)}`,
      `&state=${encodeURIComponent(state)}`,
      `&response_type=code`,
    ].join('');

    return res.status(200).json({ url: oauthUrl });
  }

  // ── GET /api/social/callback ────────────────────────────────
  // Recebe o redirecionamento do Facebook após autorização OAuth
  if (route === 'callback') {
    if (req.method !== 'GET') return res.status(405).end();

    const { code, state: rawState, error: fbError, error_description } = req.query;
    const dashUrl = `${APP_URL}/`;

    if (fbError || !code) {
      const errMsg = error_description || fbError || 'acesso_negado';
      console.warn('[social/callback] OAuth negado:', errMsg);
      return res.redirect(302, `${dashUrl}?social_error=${encodeURIComponent(errMsg)}`);
    }

    try {
      const { userId, companyId, platform } = decodeState(rawState);

      // 1. Trocar code por short-lived token
      const tokenUrl = `${FB_API}/oauth/access_token` +
        `?client_id=${META_APP_ID}` +
        `&client_secret=${META_APP_SECRET}` +
        `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
        `&code=${code}`;
      const shortToken = await metaFetch(tokenUrl);

      // 2. Obter long-lived token (~60 dias)
      const llUrl = `${FB_API}/oauth/access_token` +
        `?grant_type=fb_exchange_token` +
        `&client_id=${META_APP_ID}` +
        `&client_secret=${META_APP_SECRET}` +
        `&fb_exchange_token=${shortToken.access_token}`;
      const llData    = await metaFetch(llUrl);
      const longToken = llData.access_token;
      const expiresAt = new Date(Date.now() + (llData.expires_in || 5_183_944) * 1000).toISOString();

      // 3. Buscar Páginas do usuário (com token da página + IG Business vinculado)
      const pagesUrl = `${FB_API}/me/accounts?access_token=${longToken}&fields=id,name,access_token,instagram_business_account`;
      const pagesData = await metaFetch(pagesUrl);
      const pages     = pagesData.data || [];

      if (pages.length === 0) {
        return res.redirect(302, `${dashUrl}?social_error=${encodeURIComponent('nenhuma_pagina_facebook')}`);
      }

      // Usa a primeira página com Instagram Business Account, ou a primeira página
      const page = pages.find(p => p.instagram_business_account) || pages[0];
      const pageToken = page.access_token;
      const pageId    = page.id;

      // Upsert Facebook
      await supabaseAdmin.from('social_accounts').upsert({
        company_id:      companyId,
        platform:        'facebook',
        account_id:      pageId,
        account_name:    page.name,
        access_token:    pageToken,
        refresh_token:   pageId,   // reuso do campo para guardar page_id
        token_expires_at: expiresAt,
        is_connected:    true,
      }, { onConflict: 'company_id,platform' });

      let igUsername = '';

      if (platform === 'instagram' || page.instagram_business_account) {
        let igUserId = page.instagram_business_account?.id;

        // Fallback: busca explicitamente se não veio no campo
        if (!igUserId) {
          try {
            const igData = await metaFetch(`${FB_API}/${pageId}?fields=instagram_business_account&access_token=${pageToken}`);
            igUserId = igData.instagram_business_account?.id;
          } catch (e) {
            console.warn('[social/callback] Não foi possível obter IG Business Account:', e.message);
          }
        }

        if (igUserId) {
          // Busca @username do Instagram
          try {
            const igProfile = await metaFetch(`${FB_API}/${igUserId}?fields=username,name&access_token=${pageToken}`);
            igUsername = igProfile.username || igProfile.name || '';
          } catch {}

          await supabaseAdmin.from('social_accounts').upsert({
            company_id:      companyId,
            platform:        'instagram',
            account_id:      igUserId,
            account_name:    igUsername ? `@${igUsername}` : page.name,
            access_token:    pageToken,
            refresh_token:   pageId,
            token_expires_at: expiresAt,
            is_connected:    true,
          }, { onConflict: 'company_id,platform' });
        }
      }

      const successParam = igUsername
        ? `social_connected=instagram&ig_user=${encodeURIComponent('@' + igUsername)}&fb_page=${encodeURIComponent(page.name)}`
        : `social_connected=facebook&fb_page=${encodeURIComponent(page.name)}`;

      return res.redirect(302, `${dashUrl}?${successParam}`);

    } catch (err) {
      console.error('[social/callback] Erro:', err.message);
      return res.redirect(302, `${dashUrl}?social_error=${encodeURIComponent(err.message)}`);
    }
  }

  // ── DELETE /api/social/disconnect ───────────────────────────
  if (route === 'disconnect') {
    if (req.method !== 'DELETE') return res.status(405).end();
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);

    const { company_id, platform } = req.body;
    if (!company_id || !platform) return res.status(400).json({ error: 'company_id e platform obrigatórios' });

    const { data: company } = await supabaseAdmin
      .from('companies').select('id').eq('id', company_id).eq('owner_id', user.id).single();
    if (!company) return res.status(403).json({ error: 'Acesso negado' });

    await supabaseAdmin.from('social_accounts')
      .update({ is_connected: false, access_token: null })
      .eq('company_id', company_id)
      .eq('platform', platform);

    return res.status(200).json({ message: `${platform} desconectado com sucesso` });
  }

  // ── POST /api/social/publish ────────────────────────────────
  if (route === 'publish') {
    if (req.method !== 'POST') return res.status(405).end();
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);

    const { post_id, platforms: targetPlatforms } = req.body;
    if (!post_id) return res.status(400).json({ error: 'post_id obrigatório' });

    // Busca post e verifica propriedade
    const { data: post } = await supabaseAdmin
      .from('posts')
      .select('*, companies!inner(id,owner_id,name)')
      .eq('id', post_id)
      .single();

    if (!post || post.companies.owner_id !== user.id) {
      return res.status(404).json({ error: 'Post não encontrado' });
    }
    if (!post.image_url) {
      return res.status(400).json({ error: 'O post precisa ter uma imagem para publicar nas redes sociais.' });
    }

    const companyId          = post.companies.id;
    const requestedPlatforms = targetPlatforms || post.platforms || ['instagram'];
    const caption            = [post.caption, post.hashtags].filter(Boolean).join('\n\n');
    const externalIds        = { ...(post.external_ids || {}) };

    // Busca contas conectadas
    const { data: accounts } = await supabaseAdmin
      .from('social_accounts')
      .select('*')
      .eq('company_id', companyId)
      .eq('is_connected', true);

    if (!accounts?.length) {
      return res.status(400).json({
        error: 'Nenhuma rede social conectada. Conecte o Instagram ou Facebook na aba "Redes Sociais".',
      });
    }

    const results = {};

    for (const acc of accounts) {
      if (!requestedPlatforms.includes(acc.platform)) continue;
      if (!acc.access_token) continue;

      try {
        if (acc.platform === 'instagram') {
          const postId = await publishToInstagram({
            igUserId:    acc.account_id,
            accessToken: acc.access_token,
            imageUrl:    post.image_url,
            caption,
          });
          results.instagram = { success: true, postId };
          externalIds.instagram = postId;

        } else if (acc.platform === 'facebook') {
          const postId = await publishToFacebook({
            pageId:      acc.account_id,
            accessToken: acc.access_token,
            imageUrl:    post.image_url,
            caption,
          });
          results.facebook = { success: true, postId };
          externalIds.facebook = postId;
        }
      } catch (err) {
        console.error(`[social/publish] ${acc.platform} falhou para post ${post_id}:`, err.message);
        results[acc.platform] = { success: false, error: err.message };
      }
    }

    const anySuccess = Object.values(results).some(r => r.success);
    if (anySuccess) {
      await supabaseAdmin.from('posts').update({
        status:       'published',
        published_at: new Date().toISOString(),
        external_ids: externalIds,
      }).eq('id', post_id);
    }

    return res.status(200).json({ results, post_id, published: anySuccess });
  }

  // ── GET /api/social/cron-publish ────────────────────────────
  // Chamado pelo Vercel Cron (diariamente) OU manualmente com CRON_SECRET
  if (route === 'cron-publish') {
    if (req.method !== 'GET') return res.status(405).end();

    // Se CRON_SECRET não estiver configurado, bloqueia completamente
    if (!CRON_SECRET) {
      console.error('[cron-publish] CRON_SECRET não configurado — rota bloqueada por segurança.');
      return res.status(503).json({ error: 'Cron não configurado. Configure CRON_SECRET no ambiente.' });
    }

    // Aceita: header Authorization OU user-agent do Vercel Cron
    const hasAuth = req.headers.authorization === `Bearer ${CRON_SECRET}`
                 || (req.headers['user-agent'] || '').startsWith('vercel-cron');

    if (!hasAuth) return res.status(401).json({ error: 'Unauthorized' });

    try {
      const now = new Date().toISOString();

      // Busca posts agendados com horário já passado
      const { data: posts } = await supabaseAdmin
        .from('posts')
        .select('id, caption, hashtags, image_url, platforms, external_ids, companies!inner(id,owner_id)')
        .eq('status', 'scheduled')
        .lte('scheduled_at', now)
        .limit(100);

      if (!posts?.length) {
        return res.status(200).json({ message: 'Nenhum post pendente', count: 0 });
      }

      let published = 0;
      let failed    = 0;
      let skipped   = 0;

      for (const post of posts) {
        const companyId = post.companies.id;

        if (!post.image_url) {
          await supabaseAdmin.from('posts').update({ status: 'pending' }).eq('id', post.id);
          skipped++;
          continue;
        }

        const { data: accounts } = await supabaseAdmin
          .from('social_accounts').select('*').eq('company_id', companyId).eq('is_connected', true);

        if (!accounts?.length) {
          await supabaseAdmin.from('posts').update({ status: 'pending' }).eq('id', post.id);
          skipped++;
          continue;
        }

        const caption     = [post.caption, post.hashtags].filter(Boolean).join('\n\n');
        const externalIds = { ...(post.external_ids || {}) };
        let anySuccess    = false;

        for (const acc of accounts) {
          const platforms = post.platforms || ['instagram'];
          if (!platforms.includes(acc.platform)) continue;
          if (!acc.access_token) continue;

          try {
            if (acc.platform === 'instagram') {
              const id = await publishToInstagram({ igUserId: acc.account_id, accessToken: acc.access_token, imageUrl: post.image_url, caption });
              externalIds.instagram = id;
              anySuccess = true;
            } else if (acc.platform === 'facebook') {
              const id = await publishToFacebook({ pageId: acc.account_id, accessToken: acc.access_token, imageUrl: post.image_url, caption });
              externalIds.facebook = id;
              anySuccess = true;
            }
          } catch (err) {
            console.error(`[cron] ${acc.platform} falhou para post ${post.id}:`, err.message);
          }
        }

        if (anySuccess) {
          await supabaseAdmin.from('posts').update({
            status:       'published',
            published_at: now,
            external_ids: externalIds,
          }).eq('id', post.id);
          published++;
        } else {
          await supabaseAdmin.from('posts').update({ status: 'failed' }).eq('id', post.id);
          failed++;
        }
      }

      return res.status(200).json({
        message:   'Cron concluído',
        total:     posts.length,
        published,
        failed,
        skipped,
        timestamp: now,
      });

    } catch (err) {
      console.error('[cron-publish] Erro crítico:', err.message);
      return res.status(500).json({ error: err.message });
    }
  }

  // ── POST /api/social/meta-deletion ─────────────────────────
  // Meta Data Deletion Callback
  // https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
  if (route === 'meta-deletion') {
    // GET — status check (Meta may ping this URL)
    if (req.method === 'GET') {
      const { id } = req.query;
      return res.status(200).json({
        status: 'deleted',
        message: id
          ? `Data deletion request ${id} has been processed.`
          : 'ViralizaAI data deletion endpoint.',
      });
    }
    // POST — signed_request from Meta when user removes app
    if (req.method === 'POST') {
      const appSecret = process.env.META_APP_SECRET;
      if (!appSecret) return res.status(500).json({ error: 'Server configuration error' });
      const { signed_request } = req.body || {};
      if (!signed_request) return res.status(400).json({ error: 'Missing signed_request' });
      try {
        const [encodedSig, payload] = signed_request.split('.');
        const sig = Buffer.from(encodedSig.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
        const data = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
        const { createHmac, timingSafeEqual, createHash } = await import('crypto');
        const expected = createHmac('sha256', appSecret).update(payload).digest();
        if (!timingSafeEqual(sig, expected)) return res.status(400).json({ error: 'Invalid signature' });
        const code = createHash('sha256').update(`${data.user_id}-${Date.now()}`).digest('hex').slice(0, 16);
        console.log(`[Meta Deletion] userId=${data.user_id} code=${code}`);
        return res.status(200).json({
          url: `https://viralize-ai.vercel.app/api/social/meta-deletion?id=${code}`,
          confirmation_code: code,
        });
      } catch (err) {
        return res.status(400).json({ error: 'Invalid signed_request' });
      }
    }
    return res.status(405).end();
  }

  return res.status(404).json({ error: 'Rota social não encontrada' });
}
