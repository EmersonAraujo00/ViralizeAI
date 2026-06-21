// ══════════════════════════════════════════════════════════
// Testes: rateLimit — controle de requisições por IP
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { rateLimit, aiLimit, authLimit, generalLimit } from '../api/_lib/rateLimit.js';

// Helper: cria mock de req/res
function mockReq(ip = '127.0.0.1', method = 'GET') {
  return {
    method,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
  };
}

function mockRes() {
  const res = {
    _headers: {},
    _status: null,
    _body: null,
    setHeader(k, v) { this._headers[k] = v; return this; },
    status(s) { this._status = s; return this; },
    json(b) { this._body = b; return this; },
  };
  return res;
}

describe('rateLimit', () => {
  it('permite primeira requisição', () => {
    const req = mockReq('10.0.0.1');
    const res = mockRes();
    const blocked = rateLimit(req, res, { max: 5, windowMs: 60_000, prefix: 'test1' });
    expect(blocked).toBe(false);
    expect(res._status).toBeNull();
  });

  it('bloqueia após exceder max requisições', () => {
    const prefix = 'test2_' + Date.now();
    const ip = '10.0.0.2';
    const MAX = 3;

    for (let i = 0; i < MAX; i++) {
      const blocked = rateLimit(mockReq(ip), mockRes(), { max: MAX, windowMs: 60_000, prefix });
      expect(blocked).toBe(false);
    }

    // A requisição MAX+1 deve ser bloqueada
    const res = mockRes();
    const blocked = rateLimit(mockReq(ip), res, { max: MAX, windowMs: 60_000, prefix });
    expect(blocked).toBe(true);
    expect(res._status).toBe(429);
    expect(res._body?.error).toMatch(/Muitas requisições/);
  });

  it('IPs diferentes têm contadores independentes', () => {
    const prefix = 'test3_' + Date.now();
    const MAX = 2;

    // Esgota limite do IP A
    for (let i = 0; i < MAX; i++) {
      rateLimit(mockReq('192.168.1.1'), mockRes(), { max: MAX, windowMs: 60_000, prefix });
    }
    const resA = mockRes();
    rateLimit(mockReq('192.168.1.1'), resA, { max: MAX, windowMs: 60_000, prefix });
    expect(resA._status).toBe(429);

    // IP B ainda passa
    const resB = mockRes();
    const blockedB = rateLimit(mockReq('192.168.1.2'), resB, { max: MAX, windowMs: 60_000, prefix });
    expect(blockedB).toBe(false);
    expect(resB._status).toBeNull();
  });

  it('OPTIONS nunca é bloqueado (CORS preflight)', () => {
    const prefix = 'test4_' + Date.now();
    const ip = '10.0.0.4';
    // Consome todas as slots
    for (let i = 0; i < 100; i++) {
      rateLimit(mockReq(ip, 'POST'), mockRes(), { max: 1, windowMs: 60_000, prefix });
    }
    // OPTIONS ainda passa
    const res = mockRes();
    const blocked = rateLimit(mockReq(ip, 'OPTIONS'), res, { max: 1, windowMs: 60_000, prefix });
    expect(blocked).toBe(false);
  });

  it('define header X-RateLimit-Remaining corretamente', () => {
    const prefix = 'test5_' + Date.now();
    const ip = '10.0.0.5';
    const MAX = 10;

    const res1 = mockRes();
    rateLimit(mockReq(ip), res1, { max: MAX, windowMs: 60_000, prefix });
    expect(res1._headers['X-RateLimit-Remaining']).toBe(MAX - 1);

    const res2 = mockRes();
    rateLimit(mockReq(ip), res2, { max: MAX, windowMs: 60_000, prefix });
    expect(res2._headers['X-RateLimit-Remaining']).toBe(MAX - 2);
  });

  it('define Retry-After ao bloquear', () => {
    const prefix = 'test6_' + Date.now();
    const ip = '10.0.0.6';
    const MAX = 1;

    rateLimit(mockReq(ip), mockRes(), { max: MAX, windowMs: 5_000, prefix });

    const res = mockRes();
    rateLimit(mockReq(ip), res, { max: MAX, windowMs: 5_000, prefix });

    expect(res._headers['Retry-After']).toBeGreaterThan(0);
    expect(res._headers['Retry-After']).toBeLessThanOrEqual(5);
  });
});

// ── Presets ────────────────────────────────────────────────
describe('presets de rateLimit', () => {
  it('aiLimit é função chamável', () => {
    expect(typeof aiLimit).toBe('function');
    const res = mockRes();
    const blocked = aiLimit(mockReq('1.2.3.4'), res);
    expect(typeof blocked).toBe('boolean');
  });

  it('authLimit é função chamável', () => {
    expect(typeof authLimit).toBe('function');
    const res = mockRes();
    const blocked = authLimit(mockReq('1.2.3.5'), res);
    expect(typeof blocked).toBe('boolean');
  });

  it('generalLimit é função chamável', () => {
    expect(typeof generalLimit).toBe('function');
    const res = mockRes();
    const blocked = generalLimit(mockReq('1.2.3.6'), res);
    expect(typeof blocked).toBe('boolean');
  });
});
