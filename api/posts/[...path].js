// ══════════════════════════════════════════════════════════════
// Catch-all: /api/posts/*
// Consolida list/create + get/update/delete em 1 serverless function
//
// GET    /api/posts            — lista posts (com filtros)
// POST   /api/posts            — cria post
// GET    /api/posts/:id        — busca post individual
// PATCH  /api/posts/:id        — atualiza post
// DELETE /api/posts/:id        — deleta post
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];

  const postId = segments[0] || null;

  // ── Sem ID: lista ou cria posts ──────────────────────────────
  if (!postId) {
    if (req.method === 'GET') {
      const { company_id, status, limit = 50, offset = 0 } = req.query;

      // Busca todas as empresas do usuário autenticado
      const { data: userCompanies } = await supabaseAdmin
        .from('companies').select('id').eq('owner_id', user.id);
      const userCompanyIds = (userCompanies || []).map(c => c.id);

      // Se o usuário não tem nenhuma empresa, retorna lista vazia
      if (!userCompanyIds.length) {
        return res.status(200).json({ posts: [], total: 0 });
      }

      // Se company_id foi passado, valida que pertence ao usuário
      if (company_id && !userCompanyIds.includes(company_id)) {
        return res.status(403).json({ error: 'Acesso negado à empresa.' });
      }

      let query = supabaseAdmin
        .from('posts')
        .select('id, title, caption, hashtags, image_url, platforms, post_type, status, scheduled_at, published_at, ai_score, reach, likes, comments, created_at')
        .order('created_at', { ascending: false })
        .range(Number(offset), Number(offset) + Number(limit) - 1);

      // Sempre filtra pelas empresas do usuário autenticado
      if (company_id) {
        query = query.eq('company_id', company_id);
      } else {
        query = query.in('company_id', userCompanyIds);
      }
      if (status) query = query.eq('status', status);

      const { data: posts, error, count } = await query;
      if (error) {
        console.error('Erro ao listar posts:', error.message);
        return res.status(500).json({ error: 'Falha ao buscar posts.' });
      }
      return res.status(200).json({ posts: posts || [], total: count || 0 });
    }

    if (req.method === 'POST') {
      const { company_id, title, caption, hashtags, image_url, platforms, post_type = 'feed', status = 'draft', scheduled_at } = req.body;

      if (!company_id || !caption) {
        return res.status(400).json({ error: 'Campos obrigatórios: company_id, caption' });
      }

      const { data: company } = await supabaseAdmin
        .from('companies').select('id').eq('id', company_id).eq('owner_id', user.id).single();
      if (!company) return res.status(403).json({ error: 'Acesso negado à empresa.' });

      const { data: post, error } = await supabaseAdmin.from('posts').insert({
        company_id,
        title:        title || null,
        caption:      caption.trim(),
        hashtags:     hashtags || null,
        image_url:    image_url || null,
        platforms:    platforms || ['instagram'],
        post_type,
        status,
        scheduled_at: scheduled_at || null,
      }).select().single();

      if (error) {
        console.error('Erro ao criar post:', error.message);
        return res.status(500).json({ error: 'Falha ao criar post.' });
      }
      return res.status(201).json({ post });
    }

    return res.status(405).json({ error: 'Método não permitido' });
  }

  // ── Com ID: get/update/delete ────────────────────────────────
  async function getOwnedPost() {
    const { data: post, error } = await supabaseAdmin
      .from('posts')
      .select('*, companies!inner(owner_id)')
      .eq('id', postId)
      .single();
    if (error || !post) return null;
    if (post.companies.owner_id !== user.id) return null;
    return post;
  }

  if (req.method === 'GET') {
    const post = await getOwnedPost();
    if (!post) return res.status(404).json({ error: 'Post não encontrado.' });
    return res.status(200).json({ post });
  }

  if (req.method === 'PATCH') {
    const existing = await getOwnedPost();
    if (!existing) return res.status(404).json({ error: 'Post não encontrado.' });

    const allowed = ['title', 'caption', 'hashtags', 'image_url', 'platforms',
                     'post_type', 'status', 'scheduled_at', 'ai_score', 'reach',
                     'likes', 'comments', 'external_ids'];
    const updates = {};
    for (const key of allowed) {
      if (key in req.body) updates[key] = req.body[key];
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Nenhum campo válido para atualizar.' });
    }

    const { data: post, error } = await supabaseAdmin
      .from('posts').update(updates).eq('id', postId).select().single();

    if (error) {
      console.error('Erro ao atualizar post:', error.message);
      return res.status(500).json({ error: 'Falha ao atualizar post.' });
    }
    return res.status(200).json({ post });
  }

  if (req.method === 'DELETE') {
    