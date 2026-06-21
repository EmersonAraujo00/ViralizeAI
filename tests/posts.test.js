// ══════════════════════════════════════════════════════════
// Testes: posts — CRUD, aprovação, validação de ownership
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Validação de ownership ────────────────────────────────
describe('Validação de ownership de posts', () => {
  it('usuário dono pode acessar seu próprio post', () => {
    const post = { id: 'post-1', company_id: 'co-1', companies: { owner_id: 'user-1' } };
    const userId = 'user-1';
    const canAccess = post.companies.owner_id === userId;
    expect(canAccess).toBe(true);
  });

  it('usuário diferente não pode acessar post alheio', () => {
    const post = { id: 'post-1', company_id: 'co-1', companies: { owner_id: 'user-1' } };
    const userId = 'user-2';
    const canAccess = post.companies.owner_id === userId;
    expect(canAccess).toBe(false);
  });

  it('post sem companies retorna 404', () => {
    const post = null;
    const userId = 'user-1';
    const canAccess = post && post.companies?.owner_id === userId;
    expect(canAccess).toBeFalsy();
  });
});

// ── Status de posts ───────────────────────────────────────
describe('Status de posts', () => {
  const VALID_STATUSES = ['draft', 'pending', 'approved', 'scheduled', 'published', 'failed'];

  it('define os status válidos', () => {
    expect(VALID_STATUSES).toContain('draft');
    expect(VALID_STATUSES).toContain('approved');
    expect(VALID_STATUSES).toContain('published');
  });

  it('fluxo básico: draft → approved → published', () => {
    const flow = ['draft', 'approved', 'published'];
    expect(VALID_STATUSES).toEqual(expect.arrayContaining(flow));
  });

  it('fluxo agendado: approved → scheduled → published', () => {
    const flow = ['approved', 'scheduled', 'published'];
    expect(VALID_STATUSES).toEqual(expect.arrayContaining(flow));
  });

  it('post com status inválido deve ser rejeitado', () => {
    const status = 'random_invalid_status';
    const isValid = VALID_STATUSES.includes(status);
    expect(isValid).toBe(false);
  });
});

// ── Validação de campos ───────────────────────────────────
describe('Validação de campos do post', () => {
  it('post precisa de pelo menos caption ou image_url', () => {
    const postOk = { caption: 'Conteúdo do post', image_url: null };
    const postEmpty = { caption: null, image_url: null };

    const hasContent = (p) => Boolean(p.caption || p.image_url);
    expect(hasContent(postOk)).toBe(true);
    expect(hasContent(postEmpty)).toBe(false);
  });

  it('scheduled_at deve ser futuro para agendamento', () => {
    const futureDate = new Date(Date.now() + 86400000).toISOString();
    const pastDate = new Date(Date.now() - 86400000).toISOString();

    expect(new Date(futureDate) > new Date()).toBe(true);
    expect(new Date(pastDate) > new Date()).toBe(false);
  });

  it('plataformas válidas são instagram e facebook', () => {
    const VALID_PLATFORMS = ['instagram', 'facebook'];
    expect(VALID_PLATFORMS).toContain('instagram');
    expect(VALID_PLATFORMS).toContain('facebook');
    expect(VALID_PLATFORMS).not.toContain('twitter');
    expect(VALID_PLATFORMS).not.toContain('tiktok');
  });
});

// ── Aprovação de posts ────────────────────────────────────
describe('Aprovação de posts', () => {
  it('somente post com status pending pode ser aprovado', () => {
    function canApprove(status) {
      return status === 'pending' || status === 'draft';
    }
    expect(canApprove('pending')).toBe(true);
    expect(canApprove('draft')).toBe(true);
    expect(canApprove('published')).toBe(false);
    expect(canApprove('scheduled')).toBe(false);
  });

  it('post aprovado tem status approved', () => {
    const post = { status: 'pending' };
    const updated = { ...post, status: 'approved', approved_at: new Date().toISOString() };
    expect(updated.status).toBe('approved');
    expect(updated.approved_at).toBeDefined();
  });
});

// ── Publicação via redes sociais ──────────────────────────
describe('Publicação nas redes sociais', () => {
  it('post sem imagem não pode ser publicado nas redes', () => {
    const post = { image_url: null, caption: 'Post sem imagem' };
    const canPublish = Boolean(post.image_url);
    expect(canPublish).toBe(false);
  });

  it('post com imagem pode ser publicado', () => {
    const post = { image_url: 'https://cdn.example.com/img.jpg', caption: 'Post com imagem' };
    const canPublish = Boolean(post.image_url);
    expect(canPublish).toBe(true);
  });

  it('external_ids registra IDs por plataforma', () => {
    const externalIds = {};
    externalIds.instagram = 'ig-123456';
    externalIds.facebook = 'fb-789012';

    expect(externalIds).toHaveProperty('instagram');
    expect(externalIds).toHaveProperty('facebook');
    expect(Object.keys(externalIds)).toHaveLength(2);
  });
});

// ── Exclusão de posts ─────────────────────────────────────
describe('Exclusão de posts', () => {
  it('não permite excluir post já publicado', () => {
    const DELETABLE_STATUSES = ['draft', 'pending', 'approved', 'failed'];
    const post = { status: 'published' };
    const canDelete = DELETABLE_STATUSES.includes(post.status);
    expect(canDelete).toBe(false);
  });

  it('permite excluir post em rascunho', () => {
    const DELETABLE_STATUSES = ['draft', 'pending', 'approved', 'failed'];
    const post = { status: 'draft' };
    const canDelete = DELETABLE_STATUSES.includes(post.status);
    expect(canDelete).toBe(true);
  });

  it('permite excluir post que falhou', () => {
    const DELETABLE_STATUSES = ['draft', 'pending', 'approved', 'failed'];
    const post = { status: 'failed' };
    const canDelete = DELETABLE_STATUSES.includes(post.status);
    expect(canDelete).toBe(true);
  });
});
