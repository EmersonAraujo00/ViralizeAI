// ══════════════════════════════════════════════════════════════
// Catch-all: /api/user/*
// Consolida profile, subscription, usage em 1 function
// (Vercel Hobby: max 12 functions por deploy)
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';
import { PLAN_LIMITS, getMonthlyUsage } from '../_lib/planLimits.js';
import { Resend } from 'resend';
import { sendD3Email, sendD6Email } from '../_lib/email.js';
const _resend = new Resend(process.env.RESEND_API_KEY);
const _FROM = process.env.EMAIL_FROM || 'Viralize AI <noreply@viralize-ai.com.br>';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];
  const route = segments[0] || '';

  // ── POST /api/user/email-sequence ────────────────────────
  // Protegido por CRON_SECRET — não requer sessão de usuário
  if (route === 'email-sequence') {
    if (req.method !== 'POST') return res.status(405).end();
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers['authorization'] || '';
    // Bloqueia se CRON_SECRET não configurado OU se token não bate
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Nao autorizado.' });
    }
    const now = new Date();
    const results = { d3: 0, d6: 0, errors: 0 };
    try {
      const { data: profiles, error } = await supabaseAdmin
        .from('profiles').select('id, name, trial_ends_at, d3_sent, d6_sent')
        .eq('plan', 'trial').not('trial_ends_at', 'is', null);
      if (error) throw error;
      for (const profile of (profiles || [])) {
        const trialEnd = new Date(profile.trial_ends_at);
        const daysLeft = Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24));
        const { data: { user: authUser } } = await supabaseAdmin.auth.admin.getUserById(profile.id).catch(() => ({ data: {} }));
        if (!authUser?.email) continue;
        const { data: companies } = await supabaseAdmin.from('companies').select('name').eq('owner_id', profile.id).limit(1);
        const payload = { name: profile.name, email: authUser.email, companyName: companies?.[0]?.name || 'sua empresa' };
        if (daysLeft === 4 && !profile.d3_sent) {
          await sendD3Email(payload);
          await supabaseAdmin.from('profiles').update({ d3_sent: true }).eq('id', profile.id);
          results.d3++;
        }
        if (daysLeft === 1 && !profile.d6_sent) {
          await sendD6Email(payload);
          await supabaseAdmin.from('profiles').update({ d6_sent: true }).eq('id', profile.id);
          results.d6++;
        }
      }
      return res.status(200).json({ message: 'Sequencia processada.', sent: results, processedAt: now.toISOString() });
    } catch(err) {
      console.error('email-sequence error:', err.message);
      return res.status(500).json({ error: 'Falha ao processar sequencia de emails.' });
    }
  }

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  // ── GET/PATCH /api/user/profile ──────────────────────────────
  if (route === 'profile') {
    if (req.method === 'GET') {
      const { data: profile, error } = await supabaseAdmin.from('profiles').select('*').eq('id', user.id).single();
      if (error) return res.status(500).json({ error:'Falha ao buscar perfil.' });
      return res.status(200).json({ profile });
    }
    if (req.method === 'PATCH') {
      const allowed = ['name','phone','avatar_url'];
      const updates = {};
      for (const key of allowed) { if (key in req.body) updates[key] = req.body[key]; }
      if (!Object.keys(updates).length) return res.status(400).json({ error:'Nenhum campo valido: name, phone, avatar_url.' });
      const { data: profile, error } = await supabaseAdmin.from('profiles').update(updates).eq('id', user.id).select().single();
      if (error) return res.status(500).json({ error:'Falha ao atualizar perfil.' });
      if (updates.name) await supabaseAdmin.auth.admin.updateUserById(user.id, { user_metadata:{ name: updates.name } }).catch(()=>{});
      return res.status(200).json({ profile });
    }
    return res.status(405).json({ error:'Metodo nao permitido' });
  }

  // ── GET/DELETE /api/user/subscription ───────────────────────
  if (route === 'subscription') {
    if (req.method === 'GET') {
      const [{ data: profile }, { data: subscription }] = await Promise.all([
        supabaseAdmin.from('profiles').select('plan,trial_ends_at').eq('id', user.id).single(),
        supabaseAdmin.from('subscriptions').select('*').eq('profile_id', user.id).single(),
      ]);
      const plan = profile?.plan || 'trial';
      const trialEndsAt = profile?.trial_ends_at || null;
      const trialExpired = plan==='trial' && trialEndsAt ? new Date(trialEndsAt)<new Date() : false;
      return res.status(200).json({ plan, trialEndsAt, trialExpired, subscription: subscription ? { id:subscription.id, provider:subscription.provider, status:subscription.status, periodStart:subscription.current_period_start, periodEnd:subscription.current_period_end } : null });
    }
    if (req.method === 'DELETE') {
      const { data: subscription } = await supabaseAdmin.from('subscriptions').select('*').eq('profile_id', user.id).eq('status','active').single();
      if (!subscription) return res.status(404).json({ error:'Nenhuma assinatura ativa encontrada.' });
      try {
        if (subscription.provider==='stripe' && subscription.provider_sub_id) {
          const Stripe = (await import('stripe')).default;
          const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
          await stripe.subscriptions.update(subscription.provider_sub_id, { cancel_at_period_end:true });
        }
        if (subscription.provider==='mercadopago' && subscription.provider_sub_id) {
          const mpRes = await fetch(`https://api.mercadopago.com/preapproval/${subscription.provider_sub_id}`, {
            method:'PUT', headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` },
            body: JSON.stringify({ status:'cancelled' }),
          });
          if (!mpRes.ok) { const e = await mpRes.json().catch(()=>({})); console.warn('MP cancel:', e?.message); }
        }
        await supabaseAdmin.from('subscriptions').update({ status:'cancelling' }).eq('id', subscription.id);
        await supabaseAdmin.from('notifications').insert({ profile_id:user.id, type:'warning', icon:'📋', title:'Assinatura cancelada', body:'Voce mantem acesso ate o fim do periodo pago.' }).catch(()=>{});
        return res.status(200).json({ message:'Assinatura cancelada. Acesso ate o fim do periodo pago.', cancelledAt:new Date().toISOString(), periodEnd:subscription.current_period_end });
      } catch(err) { return res.status(500).json({ error:'Falha ao cancelar assinatura.' }); }
    }
    return res.status(405).json({ error:'Metodo nao permitido' });
  }

  // ── GET /api/user/usage ──────────────────────────────────────
  if (route === 'usage') {
    if (req.method !== 'GET') return res.status(405).json({ error:'Metodo nao permitido' });
    try {
      const { data: profile } = await supabaseAdmin.from('profiles').select('plan,trial_ends_at').eq('id', user.id).single();
      const plan = profile?.plan || 'trial';
      const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.trial;
      const usage = await getMonthlyUsage(user.id);
      const trialEndsAt = profile?.trial_ends_at || null;
      const trialExpired = plan==='trial' && trialEndsAt ? new Date(trialEndsAt)<new Date() : false;
      const daysLeftInTrial = trialEndsAt && !trialExpired ? Math.ceil((new Date(trialEndsAt)-new Date())/(1000*60*60*24)) : 0;
      return res.status(200).json({
        plan, trialEndsAt, trialExpired, daysLeftInTrial,
        usage: { captions:{ used:usage.captions, limit:limits.captionsPerMonth }, images:{ used:usage.images, limit:limits.imagesPerMonth }, posts:{ used:usage.posts, limit:limits.postsPerMonth } },
        features: { competitors:limits.competitors, abTest:limits.abTest, calendars:limits.calendarsPerMonth },
      });
    } catch(err) { return res.status(500).json({ error:'Falha ao buscar uso.' }); }
  }

  // ── DELETE /api/user/delete-account ─────────────────────────
  // LGPD Art. 18 — Direito à exclusão de dados pessoais
  if (route === 'delete-account') {
    if (req.method !== 'DELETE') return res.status(405).json({ error:'Metodo nao permitido' });
    try {
      const { data: profile } = await supabaseAdmin.from('profiles').select('name').eq('id', user.id).single();
      const name = profile?.name?.split(' ')[0] || 'Usuario';
      const email = user.email;

      // Soft delete: marca perfil como deletado e apaga dados sensíveis
      await supabaseAdmin.from('profiles').update({
        name: '[EXCLUIDO]',
        phone: null,
        avatar_url: null,
        deleted_at: new Date().toISOString(),
        plan: 'deleted',
      }).eq('id', user.id);

      // Remove posts e contas sociais do usuario ANTES de deletar as empresas
      // (order importa: companies é referenciada por FK em posts e social_accounts)
      const { data: companies } = await supabaseAdmin.from('companies').select('id').eq('owner_id', user.id);
      if (companies?.length) {
        const ids = companies.map(c => c.id);
        await supabaseAdmin.from('posts').delete().in('company_id', ids).catch(() => {});
        await supabaseAdmin.from('social_accounts').delete().in('company_id', ids).catch(() => {});
      }

      // Remove empresa(s) do usuario
      await supabaseAdmin.from('companies').delete().eq('owner_id', user.id).catch(() => {});

      // Cancela conta no Supabase Auth (impede login futuro)
      await supabaseAdmin.auth.admin.deleteUser(user.id).catch((e) => {
        console.warn('Falha ao deletar usuario no Auth (pode precisar de permissao admin):', e.message);
      });

      // Envia email de confirmação de exclusão
      if (process.env.RESEND_API_KEY && email) {
        _resend.emails.send({
          from: _FROM,
          to: email,
          subject: 'Sua conta Viralize AI foi excluída',
          html: `<p style="font-family:sans-serif;color:#1C1208;font-size:15px;">Olá ${name},<br><br>
            Conforme solicitado, sua conta e todos os dados associados foram excluídos permanentemente da Viralize AI.<br><br>
            Se você não solicitou esta exclusão, entre em contato imediatamente respondendo este e-mail.<br><br>
            Atenciosamente,<br>Equipe Viralize AI</p>`
        }).catch(() => {});
      }

      return res.status(200).json({ message: 'Conta excluida com sucesso. Todos os dados foram removidos.' });
    } catch(err) {
      console.error('delete-account error:', err.message);
      return res.status(500).json({ error:'Falha ao excluir conta. Tente novamente.' });
    }
  }

  return res.st