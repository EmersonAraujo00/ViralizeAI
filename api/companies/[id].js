// ══════════════════════════════════════════════════════════════
// GET   /api/companies/:id  — busca empresa
// PATCH /api/companies/:id  — atualiza empresa
// ══════════════════════════════════════════════════════════════
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';

const ALLOWED_FIELDS = [
  'name', 'niche', 'city', 'state', 'website',
  'instagram', 'phone', 'tone', 'services',
  'logo_url', 'description',
];

export default async function handler(req, res) {
  if (cors(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  const { id } = req.query;
  if (!id) return res.status(400).json({ error: 'ID da empresa obrigatório.' });

  // Verifica que a empresa pertence ao usuário
  async function getOwnedCompany() {
    const { data, error } = await supabaseAdmin
      .from('companies')
      .select('*')
      .eq('id', id)
      .eq('owner_id', user.id)
      .single();
    if (error || !data) return null;
    return data;
  }

  // ── GET ────────────────────────────────────────────────────
  if (req.method === 'GET') {
    const company = await getOwnedCompany();
    if (!company) return res.status(404).json({ error: 'Empresa não encontrada.' });
    return res.status(200).json({ company });
  }

  // ── PATCH ──────────────────────────────────────────────────
  if (req.method === 'PATCH') {
    const existing = await getOwnedCompany();
    if (!existing) return res.status(404).json({ error: 'Empresa não encontrada.' });

    const updates = {};
    for (const key of ALLOWED_FIELDS) {
      if (key in req.body) updates[key] = req.body[key];
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Nenhum campo válido para atualizar.' });
    }

    const { data: company, error } = await supabaseAdmin
      .from('companies')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Erro ao atualizar empresa:', error.message);
      return res.status(500).json({ error: 'Falha ao atualizar empresa.' });
    }

    return res.status(200).json({ company });
  }

  return res.status(405).json({ error: 'Método não permitido' });
}
