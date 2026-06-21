// ══════════════════════════════════════════════════════════════
// GET    /api/posts/:id  — busca post
// PATCH  /api/posts/:id  — atualiza post
// DELETE /api/posts/:id  — deleta post
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  const { id } = req.query;
  if (!id) return res.status(400).json({ error: 'ID do post obrigatório.' });

  // Resolve empresa dona do post e verifica propriedade
  async function getOwnedPost() {
    const { data: post, error } = await supabaseAdmin
      .from('posts')
      .select('*, companies!inner(owner_id)')
      .eq('id', id)
      .single();
    if (error || !post) return null;
    if (post.companies.owner_id !== user.id) return null;
    return post;
  }

  // ──────────────────────────────────────
  // GET
  // ──────────────────────────────────────
  if (req.method === 'GET') {
    const post = await getOwnedPost();
    if (!post) return res.status(404).json({ error: 'Post não encontrado.' });
    return res.status(200).json({ post });
  }

  // ──────────────────────────────────────
  // PATCH
  // ──────────────────────────────────────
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
      .from('posts')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Erro ao atualizar post:', error.message);
      return res.status(500).json({ error: 'Falha ao atualizar post.' });
    }

    return res.status(200).json({ post });
  }

  // ──────────────────────────────────────
  // DELETE
  // ──────────────────────────────────────
  if (req.method === 'DELETE') {
    const existing = await getOwnedPost();
    if (!existing) return res.status(404).json({ error: 'Post não encontrado.' });

    const { error } = await supabaseAdmin.from('posts').delete().eq('id', id);
    if (error) {
      console.error('Erro ao deletar post:', error.message);
      return res.status(500).json({ error: 'Falha ao deletar post.' });
    }

    return res.status(200).json({ message: 'Post deletado com sucesso.' });
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
