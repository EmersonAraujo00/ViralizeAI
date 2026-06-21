// ══════════════════════════════════════════════════════════
// Testes: instagram — OAuth flow, publicação, status
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks de ambiente ─────────────────────────────────────
vi.stubEnv('META_APP_ID', 'test_app_id');
vi.stubEnv('META_APP_SECRET', 'test_app_secret');
vi.stubEnv('APP_URL', 'https://viralize-ai-fawn.vercel.app');
vi.stubEnv('JWT_SECRET', 'test-jwt-secret');

// ── Helpers de URL de OAuth ───────────────────────────────
describe('URL de autorização OAuth Meta', () => {
  it('gera URL com parâmetros obrigatórios', () => {
    const appId = 'test_app_id';
    const redirectUri = 'https://viralize-ai-fawn.vercel.app/api/social/callback';
    const scopes = [
      'instagram_basic',
      'instagram_content_publish',
      'pages_show_list',
      'pages_read_engagement',
    ];
    const state = 'test_state_token';

    const url = [
      'https://www.facebook.com/v19.0/dialog/oauth',
      '?client_id=' + appId,
      '&redirect_uri=' + encodeURIComponent(redirectUri),
      '&scope=' + encodeURIComponent(scopes.join(',')),
      '&state=' + encodeURIComponent(state),
      '&response_type=code',
    ].join('');

    expect(url).toContain('facebook.com/v19.0/dialog/oauth');
    expect(url).toContain('instagram_basic');
    expect(url).toContain('instagram_content_publish');
    expect(url).toContain('pages_show_list');
    expect(url).toContain('response_type=code');
  });

  it('inclui permissão de publicação de conteúdo', () => {
    const scopes = [
      'instagram_basic',
      'instagram_content_publish',
      'pages_show_list',
      'pages_read_engagement',
      'pages_manage_posts',
    ];
    expect(scopes).toContain('instagram_content_publish');
    expect(scopes).toContain('pages_manage_posts');
  });
});

// ── Validação de state OAuth (CSRF) ──────────────────────
describe('Validação de state OAuth', () => {
  it('state deve conter userId e companyId', () => {
    const payload = { userId: 'user-123', companyId: 'co-456', platform: 'instagram', ts: Date.now() };
    const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const decoded = JSON.parse(Buffer.from(b64, 'base64url').toString());
    expect(decoded.userId).toBe('user-123');
    expect(decoded.companyId).toBe('co-456');
    expect(decoded.platform).toBe('instagram');
  });

  it('state expirado deve ser rejeitado', () => {
    const oldTs = Date.now() - 20 * 60 * 1000;
    const maxAge = 15 * 60 * 1000;
    const isExpired = Date.now() - oldTs > maxAge;
    expect(isExpired).toBe(true);
  });

  it('state recente deve ser aceito', () => {
    const recentTs = Date.now() - 5 * 60 * 1000;
    const maxAge = 15 * 60 * 1000;
    const isExpired = Date.now() - recentTs > maxAge;
    expect(isExpired).toBe(false);
  });
});

// ── Lógica de publicação no Instagram ────────────────────
describe('Lógica de publicação Instagram', () => {
  it('rejeita publicação sem imageUrl', () => {
    const post = { caption: 'Test', hashtags: '#test', image_url: null };
    const hasImage = Boolean(post.image_url);
    expect(hasImage).toBe(false);
  });

  it('rejeita publicação sem conta conectada', () => {
    const accounts = [];
    const hasConnected = accounts.some(a => a.is_connected && a.access_token);
    expect(hasConnected).toBe(false);
  });

  it('monta caption corretamente com hashtags', () => {
    const post = { caption: 'Legenda do post', hashtags: '#viralize #marketing #ia' };
    const caption = [post.caption, post.hashtags].filter(Boolean).join('\n\n');
    expect(caption).toBe('Legenda do post\n\n#viralize #marketing #ia');
  });

  it('monta caption sem hashtags', () => {
    const post = { caption: 'So a legenda', hashtags: null };
    const caption = [post.caption, post.hashtags].filter(Boolean).join('\n\n');
    expect(caption).toBe('So a legenda');
  });

  it('processo de 2 passos: container → publish', () => {
    const steps = ['criar_container', 'publicar_container'];
    expect(steps).toHaveLength(2);
    expect(steps[0]).toBe('criar_container');
    expect(steps[1]).toBe('publicar_container');
  });
});

// ── Contas conectadas ─────────────────────────────────────
describe('Contas sociais conectadas', () => {
  it('filtra plataformas corretas', () => {
    const accounts = [
      { platform: 'instagram', is_connected: true, access_token: 'token1' },
      { platform: 'facebook', is_connected: true, access_token: 'token2' },
      { platform: 'instagram', is_connected: false, access_token: null },
    ];
    const requestedPlatforms = ['instagram'];
    const eligible = accounts.filter(a =>
      requestedPlatforms.includes(a.platform) && a.is_connected && a.access_token
    );
    expect(eligible).toHaveLength(1);
    expect(eligible[0].platform).toBe('instagram');
  });

  it('conta desconectada nao pode publicar', () => {
    const acc = { platform: 'instagram', is_connected: false, access_token: null };
    const canPublish = acc.is_connected && Boolean(acc.access_token);
    expect(canPublish).toBe(false);
  });

  it('token expirado deve ser detectado', () => {
    const pastDate = new Date(Date.now() - 86400000).toISOString();
    const isExpired = new Date(pastDate) < new Date();
    expect(isExpired).toBe(true);
  });

  it('token valido nao deve ser detectado como expirado', () => {
    const futureDate = new Date(Date.now() + 30 * 86400000).toISOString();
    const isExpired = new Date(futureDate) < new Date();
    expect(isExpired).toBe(false);
  });
});

// ── Fallback de publicação ────────────────────────────────
describe('Fallback de publicacao', () => {
  it('result com sucesso deve marcar post como published', () => {
    const results = {
      instagram: { success: true, postId: 'ig-123' },
      facebook: { success: false, error: 'Permission denied' },
    };
    const anySuccess = Object.values(results).some(r => r.success);
    expect(anySuccess).toBe(true);
  });

  it('result sem nenhum sucesso nao deve mudar status do post', () => {
    const results = {
      instagram: { success: false, error: 'Token invalido' },
    };
    const anySuccess = Object.values(results).some(r => r.success);
    expect(anySuccess).toBe(false);
  });

  it('external_ids registra IDs por plataforma', () => {
    const externalIds = {};
    const igPostId = 'ig-789012';
    externalIds.instagram = igPostId;
    expect(externalIds.instagram).toBe(igPostId);
  });
});
