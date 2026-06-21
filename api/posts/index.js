// ══════════════════════════════════════════════════════════════
// GET  /api/posts  — lista posts do usuário
// POST /api/posts  — cria novo post
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  // ──────────────────────────────────────
  // GET: lista posts
  // ──────────────────────────────────────
  if (req.method === 'GET') {
    const { company_id, status, limit = 50, offset = 0 } = req.query;

    // Busca todas as empresas do usuário autenticado
    const { data: userCompanies } = await supabaseAdmin
      .from('companies')
      .select('id')
      .eq('owner_id', user.id);

    const userCompanyIds = (userCompanies || []).map(c => c.id);

    // Se o usuário não tem nenhuma empresa, retorna lista vazia
    if (!userCompanyIds.length) {
      return res.status(200).json({ posts: [], total: 0 });
    }

    // Se company_id foi passado, valida que pertence ao usuário
    if (company_id) {
      if (!userCompanyIds.includes(company_id)) {
        return res.status(403).json({ error: 'Acesso negado à empresa.' });
      }
    }

    let query = supabaseAdmin
      .from('posts')
      .select(`
        id, title, caption, hashtags, image_url, platforms,
        post_type, status, scheduled_at, published_at,
        ai_score, reach, likes, comments, created_at
      `)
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

  // ──────────────────────────────────────
  // POST: cria post
  // ──────────────────────────────────────
  if (req.method === 'POST') {
    const {
      company_id, title, caption, hashtags, image_url,
      platforms, post_type = 'feed', status = 'draft',
      scheduled_at,
    } = req.body;

    if (!company_id || !caption) {
      return res.status(400).json({ error: 'Campos obrigatórios: company_id, caption' });
    }

    // Verifica propriedade da empresa
    const { data: company } = await supabaseAdmin
      .from('companies')
      .select('id')
      .eq('id', company_id)
      .eq('owner_id', user.id)
      .single();
    if (!company) return res.status(403).json({ error: 'Acesso negado à empresa.' });

    const { data: post, error } = await supabaseAdmin
      .from('posts')
      .insert({
        company_id,
        title:        title || null,
        caption:      caption.trim(),
        hashtags:     hashtags || null,
        image_url:    image_url || null,