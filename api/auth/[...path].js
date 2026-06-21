// ══════════════════════════════════════════════════════════════
// Catch-all: /api/auth/*
// Consolida login, register, me, refresh, oauth,
// reset-password e update-password em 1 serverless function
// (Vercel Hobby: max 12 functions por deploy)
// ══════════════════════════════════════════════════════════════
import { createClient } from '@supabase/supabase-js';
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';
import { authLimit } from '../_lib/rateLimit.js';
import { sendWelcomeEmail } from '../_lib/email.js';

const ANON_KEY = process.env.SUPABASE_ANON_KEY;
if (!ANON_KEY) {
  throw new Error('[SEGURANCA CRITICA] SUPABASE_ANON_KEY nao configurada. Configure esta variavel de ambiente no Vercel Dashboard antes de usar rotas de autenticacao.');
}
const supabaseAnon = createClient(
  process.env.SUPABASE_URL,
  ANON_KEY
);

export default async function handler(req, res) {
  if (cors(req, res)) return;

  // Vercel passa catch-all como req.query['...path'] (string) ou req.query.path (array)
  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];
  const route = segments[0] || '';

  // ── POST /api/auth/login ─────────────────────────────────────
  if (route === 'login') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    if (authLimit(req, res)) return;

    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'E-mail e senha sao obrigatorios' });

    try {
      const { data, error } = await supabaseAnon.auth.signInWithPassword({
        email: email.toLowerCase().trim(), password,
      });
      if (error) {
        const msg = error.message || '';
        const httpStatus = error.status || 0;
        console.error('[login] supabase error:', msg, '| status:', httpStatus);
        if (
          msg.includes('Invalid login credentials') ||
          msg.includes('invalid_grant') ||
          msg.toLowerCase().includes('invalid') ||
          httpStatus === 400 || httpStatus === 401
        ) {
          return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        }
        if (msg.includes('Email not confirmed')) {
          return res.status(403).json({ error: 'Confirme seu e-mail antes de acessar.' });
        }
        // Any other Supabase auth error → 401 (safer than 500)
        console.error('[login] unexpected supabase auth error:', JSON.stringify(error));
        return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      }
      const userId = data.user?.id;
      const [{ data: profile }, { data: companies }] = await Promise.all([
        supabaseAdmin.from('profiles').select('*').eq('id', userId).single(),
        supabaseAdmin.from('companies').select('*').eq('owner_id', userId).order('created_at'),
      ]);
      return res.status(200).json({
        accessToken:  data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt:    data.session.expires_at,
        user: { id: userId, email: data.user.email, name: profile?.name || '', plan: profile?.plan || 'trial', trialEndsAt: profile?.trial_ends_at },
        company: companies?.[0] || null,
      });
    } catch (err) {
      console.error('login error:', err.message);
      return res.status(500).json({ error: 'Falha no login. Tente novamente.' });
    }
  }

  // ── POST /api/auth/register ──────────────────────────────────
  if (route === 'register') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    if (authLimit(req, res)) return;

    const { firstName, lastName, email, password, phone, companyName, niche, city, state, website, tone, services } = req.body;
    if (!email || !password || !firstName || !companyName || !niche || !city)
      return res.status(400).json({ error: 'Campos obrigatorios: email, password, firstName, companyName, niche, city' });
    if (password.length < 8)
      return res.status(400).json({ error: 'Senha deve ter no minimo 8 caracteres' });

    try {
      const { data: authData, error: authError } = await supabaseAnon.auth.signUp({
        email: email.toLowerCase().trim(), password,
        options: { data: { name: `${firstName} ${lastName}`.trim(), phone: phone || null } },
      });
      if (authError) {
        if (authError.message.includes('already registered'))
          return res.status(409).json({ error: 'E-mail ja cadastrado. Faca login.' });
        throw authError;
      }
      const userId = authData.user?.id;
      if (!userId) throw new Error('Falha ao criar usuario');

      const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await supabaseAdmin.from('profiles').update({ name: `${firstName} ${lastName}`.trim(), phone: phone || null, trial_ends_at: trialEndsAt, plan: 'trial' }).eq('id', userId);

      const { data: company } = await supabaseAdmin.from('companies').insert({
        owner_id: userId, name: companyName.trim(), niche: niche.trim(), city: city.trim(),
        state: state || null, website: website || null, tone: tone || 'Amigavel e descontraido', services: services || null,
      }).select().single();

      Promise.allSettled([
        supabaseAdmin.from('notifications').insert({ profile_id: userId, type: 'success', icon: '🎉', title: `Bem-vindo a Viralize AI, ${firstName}!`, body: 'Seu trial de 7 dias esta ativo.' }),
        sendWelcomeEmail({ name: `${firstName} ${lastName}`.trim(), email: email.toLowerCase().trim(), companyName }),
      ]);

      return res.status(201).json({ message: 'Conta criada!', userId, company: company || null, emailConfirmationRequired: !authData.session, trialEndsAt });
    } catch (err) {
      console.error('register error:', err.message);
      return res.status(500).json({ error: 'Falha ao criar conta. Tente novamente.' });
    }
  }

  // ── GET /api/auth/me ─────────────────────────────────────────
  if (route === 'me') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido' });
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);

    try {
      const [{ data: profile }, { data: companies }] = await Promise.all([
        supabaseAdmin.from('profiles').select('*').eq('id', user.id).single(),
        supabaseAdmin.from('companies').select('*').eq('owner_id', user.id).order('created_at'),
      ]);

      if (profile && !profile.trial_ends_at) {
        const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Usuario';
        await supabaseAdmin.from('profiles').update({ plan: 'trial', trial_ends_at: trialEndsAt, name: profile.name || displayName }).eq('id', user.id);
        profile.plan = 'trial'; profile.trial_ends_at = trialEndsAt; profile.name = profile.name || displayName;
        Promise.allSettled([
          supabaseAdmin.from('notifications').insert({ profile_id: user.id, type: 'success', icon: '🎉', title: `Bem-vindo, ${displayName.split(' ')[0]}!`, body: 'Seu trial de 7 dias esta ativo.' }),
          sendWelcomeEmail({ name: displayName, email: user.email, companyName: 'sua empresa' }),
        ]);
      }

      return res.status(200).json({
        user: { id: user.id, email: user.email, name: profile?.name || '', phone: profile?.phone || null, avatarUrl: profile?.avatar_url || user.user_metadata?.avatar_url || null, plan: profile?.plan || 'trial', trialEndsAt: profile?.trial_ends_at || null, createdAt: profile?.created_at || null, isOAuth: !!user.app_metadata?.provider && user.app_metadata.provider !== 'email' },
        companies: companies || [],
        company: companies?.[0] || null,
      });
    } catch (err) {
      console.error('me error:', err.message);
      return res.status(500).json({ error: 'Falha ao buscar perfil.' });
    }
  }

  // ── POST /api/auth/refresh ───────────────────────────────────
  if (route === 'refresh') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: 'refreshToken obrigatorio.' });
    try {
      const { data, error } = await supabaseAnon.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data.session) return res.status(401).json({ error: 'Sessao expirada. Faca login novamente.' });
      return res.status(200).json({ accessToken: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at });
    } catch (err) {
      return res.status(500).json({ error: 'Falha ao renovar sessao.' });
    }
  }

  // ── GET /api/auth/oauth ──────────────────────────────────────
  if (route === 'oauth') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo nao permitido' });
    const provider = req.query.provider;
    if (!provider || !['google', 'facebook'].includes(provider))
      return res.status(400).json({ error: 'Provider invalido. Use: google | facebook' });
    const supabaseUrl = process.env.SUPABASE_URL;
    if (!supabaseUrl) return res.status(500).json({ error: 'SUPABASE_URL nao configurada.' });
    const redirectTo = process.env.APP_URL ? `${process.env.APP_URL}/` : req.headers.origin ? `${req.headers.origin}/` : 'https://viralize-ai.vercel.app/';
    const oauthUrl = `${supabaseUrl}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(redirectTo)}`;
    return res.status(200).json({ url: oauthUrl, provider, redirectTo });
  }

  // ── POST /api/auth/reset-password ────────────────────────────
  if (route === 'reset-password') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    if (authLimit(req, res)) return;
    const { email } = req.body;
    if (!email || !/.+@.+\..+/.test(email)) return res.status(400).json({ error: 'E-mail invalido' });
    try {
      const appUrl = process.env.APP_URL || 'https://viralize-ai.vercel.app';
      const { error } = await supabaseAnon.auth.resetPasswordForEmail(email.toLowerCase().trim(), { redirectTo: `${appUrl}?mode=resetPassword` });
      if (error) console.warn('reset-password error:', error.message);
      return res.status(200).json({ message: 'Se este e-mail estiver cadastrado, voce recebera as instrucoes em breve.' });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao processar solicitacao.' });
    }
  }

  // ── POST /api/auth/update-password ───────────────────────────
  if (route === 'update-password') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    if (authLimit(req, res)) return;
    const { password, token } = req.body;
    if (!password || password.length < 8) return res.status(400).json({ error: 'Senha deve ter pelo menos 8 caracteres' });
    if (!token) return res.status(400).json({ error: 'Token de recuperacao ausente.' });
    try {
      const supabase = createClient(process.env.SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } });
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (error.message.includes('expired') || error.message.includes('invalid'))
          return res.status(401).json({ error: 'Link expirado ou invalido.' });
        throw error;
      }
      return res.status(200).json({ message: 'Senha atualizada com sucesso.' });
    } catch (err) {
      return res.status(500).json({ error: 'Erro ao atualizar senha.' });
    }
  }

  // ── POST /api/auth/change-password ──────────────────────────
  // Troca senha de usuário autenticado (sem token de recuperação)
  if (route === 'change-password') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    const user = await getAuthUser(req);
    if (!user) return unauthorized(res);
    const { password } = req.body;
    if (!password || password.length < 8) return res.status(400).json({ error: 'Senha deve ter pelo menos 8 caracteres' });
    try {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(user.id, { password });
      if (error) throw error;
      return res.status(200).json({ message: 'Senha alterada com sucesso.' });
    } catch (err) {
      console.error('change-password error:', err.message);
      return res.status(500).json({ error: 'Erro ao alterar senha.' });
    }
  }

  // ── POST /api/auth/resend-verification ───────────────────────
  // Reenvia email de confirmação de conta
  if (route === 'resend-verification') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'E-mail obrigatorio' });
    try {
      const { error } = await supabaseAnon.auth.resend({ type: 'signup', email: email.toLowerCase().trim() });
      if (error) throw error;
      return res.status(200).json({ message: 'E-mail de verificacao enviado.' });
    } catch (err) {
      console.error('resend-verification error:', err.message);
      return res.status(500).json({ error: 'Erro ao reenviar verificacao.' });
    }
  }

  return res.status(404).json({ error: `Rota /api/auth/${route} nao encontrada` });
}
