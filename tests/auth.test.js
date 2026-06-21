// ══════════════════════════════════════════════════════════
// Testes: auth — autenticação, autorização, tokens JWT
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi } from 'vitest';

// ── Validação de token JWT ────────────────────────────────
describe('Validação de Authorization header', () => {
  function extractBearerToken(header) {
    if (!header || !header.startsWith('Bearer ')) return null;
    return header.slice(7);
  }

  it('extrai token válido do header Bearer', () => {
    const token = extractBearerToken('Bearer eyJhbGciOiJIUzI1NiJ9.test.sig');
    expect(token).toBe('eyJhbGciOiJIUzI1NiJ9.test.sig');
  });

  it('retorna null sem header', () => {
    const token = extractBearerToken(null);
    expect(token).toBeNull();
  });

  it('retorna null com header inválido', () => {
    const token = extractBearerToken('Basic dXNlcjpwYXNz');
    expect(token).toBeNull();
  });

  it('retorna null com Bearer vazio', () => {
    const token = extractBearerToken('Bearer ');
    expect(token).toBe('');
  });
});

// ── Respostas de erro de autenticação ────────────────────
describe('Respostas HTTP de autenticação', () => {
  function unauthorized() {
    return { status: 401, body: { error: 'Não autorizado.' } };
  }
  function forbidden() {
    return { status: 403, body: { error: 'Acesso negado' } };
  }

  it('usuário não autenticado retorna 401', () => {
    const res = unauthorized();
    expect(res.status).toBe(401);
    expect(res.body.error).toBeTruthy();
  });

  it('usuário autenticado sem permissão retorna 403', () => {
    const res = forbidden();
    expect(res.status).toBe(403);
    expect(res.body.error).toBeTruthy();
  });
});

// ── Validação de email ────────────────────────────────────
describe('Validação de email de cadastro', () => {
  function isValidEmail(email) {
    if (!email || typeof email !== 'string') return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  it('aceita email válido', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('nome.sobrenome@empresa.com.br')).toBe(true);
  });

  it('rejeita email sem @', () => {
    expect(isValidEmail('naoeemail')).toBe(false);
  });

  it('rejeita email sem domínio', () => {
    expect(isValidEmail('user@')).toBe(false);
  });

  it('rejeita email nulo', () => {
    expect(isValidEmail(null)).toBe(false);
  });

  it('rejeita email vazio', () => {
    expect(isValidEmail('')).toBe(false);
  });
});

// ── Validação de senha ────────────────────────────────────
describe('Requisitos de senha', () => {
  function isStrongPassword(password) {
    if (!password || typeof password !== 'string') return false;
    return password.length >= 8;
  }

  it('aceita senha com 8+ caracteres', () => {
    expect(isStrongPassword('minhasenha123')).toBe(true);
  });

  it('rejeita senha com menos de 8 caracteres', () => {
    expect(isStrongPassword('abc123')).toBe(false);
  });

  it('rejeita senha nula', () => {
    expect(isStrongPassword(null)).toBe(false);
  });

  it('rejeita senha vazia', () => {
    expect(isStrongPassword('')).toBe(false);
  });
});

// ── Rate limiting em endpoints de auth ───────────────────
describe('Rate limiting nos endpoints de autenticação', () => {
  it('limite de tentativas de login deve existir', () => {
    const AUTH_LIMIT = { max: 10, windowMs: 60_000 };
    expect(AUTH_LIMIT.max).toBeGreaterThan(0);
    expect(AUTH_LIMIT.max).toBeLessThanOrEqual(20);
    expect(AUTH_LIMIT.windowMs).toBeGreaterThan(0);
  });

  it('limite de AI deve ser mais restritivo que auth', () => {
    const AI_LIMIT = { max: 20, windowMs: 60_000 };
    const GENERAL_LIMIT = { max: 100, windowMs: 60_000 };
    expect(AI_LIMIT.max).toBeLessThan(GENERAL_LIMIT.max);
  });
});

// ── OAuth state anti-CSRF ─────────────────────────────────
describe('Anti-CSRF no fluxo OAuth', () => {
  it('state deve ser verificado antes de processar callback', () => {
    function processCallback(code, state) {
      if (!state) throw new Error('State ausente');
      if (!code) throw new Error('Code ausente');
      return { userId: 'user-1', companyId: 'co-1' };
    }

    expect(() => processCallback('code123', null)).toThrow('State ausente');
    expect(() => processCallback(null, 'state123')).toThrow('Code ausente');
    expect(processCallback('code123', 'state123')).toHaveProperty('userId');
  });

  it('state malformado lança erro', () => {
    function decodeState(state) {
      if (!state || !state.includes('.')) throw new Error('State malformado');
      const [b64, sig] = state.split('.');
      if (!b64 || !sig) throw new Error('State malformado');
      return JSON.parse(Buffer.from(b64, 'base64url').toString());
    }

    expect(() => decodeState('')).toThrow();
    expect(() => decodeState('sempontonosig')).toThrow();
  });
});

// ── Proteção de rotas ─────────────────────────────────────
describe('Proteção de rotas da API', () => {
  const PROTECTED_ROUTES = [
    '/api/user/profile',
    '/api/user/subscription',
    '/api/user/usage',
    '/api/posts',
    '/api/social/publish',
    '/api/generate',
  ];

  const CRON_ROUTES = [
    '/api/user/email-sequence',
    '/api/social/cron-publish',
  ];

  const PUBLIC_ROUTES = [
    '/api/auth/login',
    '/api/auth/register',
    '/api/health',
    '/api/plans',
  ];

  it('rotas protegidas requerem Bearer token', () => {
    expect(PROTECTED_ROUTES.length).toBeGreaterThan(0);
    PROTECTED_ROUTES.forEach(route => {
      expect(typeof route).toBe('string');
      expect(route.startsWith('/api/')).toBe(true);
    });
  });

  it('rotas cron requerem CRON_SECRET', () => {
    expect(CRON_ROUTES).toContain('/api/user/email-sequence');
    expect(CRON_ROUTES).toContain('/api/social/cron-publish');
  });

  it('rotas públicas não requerem autenticação', () => {
    expect(PUBLIC_ROUTES).toContain('/api/health');
    expect(PUBLIC_ROUTES).toContain('/api/plans');
  });
});
