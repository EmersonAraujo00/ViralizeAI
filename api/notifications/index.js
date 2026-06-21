// ══════════════════════════════════════════════════════════════
// GET   /api/notifications        — lista notificações do usuário
// PATCH /api/notifications        — marca todas como lidas
// DELETE /api/notifications?id=:id — deleta notificação
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  // ── GET: listar ─────────────────────────────────────────────
  if (req.method === 'GET') {
    const { limit = 30 } = req.query;

    const { data, error } = await supabaseAdmin
      .from('notifications')
      .select('*')
      .eq('profile_id', user.id)
      .order('created_at', { ascending: false })
      .limit(Number(limit));

    if (error) return res.status(500).json({ error: 'Falha ao buscar notificações.' });

    const unread = (data || []).filter(n => !n.read).length;
    return res.status(200).json({ notifications: data || [], unread });
  }

  // ── PATCH: marcar todas como lidas ──────────────────────────
  if (req.method === 'PATCH') {
    const { ids } = req.body;  // opcional: array de IDs específicos

    let query = supabaseAdmin
      .from('notifications')
      .update({ read: true })
      .eq('profile_id', user.id);

    if (ids?.length) query = query.in('id', ids);

    const { error } = await query;
    if (error) return res.status(500).json({ error: 'Falha ao atualizar notificações.' });

    return res.status(200).json({ message: 'Notificações marcadas como lidas.' });
  }

  // ── DELETE: deletar notificação específica ──────────────────
  if (req.method === 'DELETE') {
    const { id } = req.query;
    if (!id) return res.status(400).json({ error: 'ID da notificação obrigatório.' });

    const { error } = await supabaseAdmin
      .from('notifications')
      .delete()
      .eq('id', id)
      .eq('profile_id', user.id);  // garante que pertence ao usuário

    if (error) return res.status(500).json({ error: 'Falha ao deletar notificação.' });
    return res.status(200).json({ message: 'Notificação deletada.' });
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
