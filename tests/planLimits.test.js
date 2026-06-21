// ══════════════════════════════════════════════════════════
// Testes: planLimits — lógica de planos e limites mensais
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock do Supabase ANTES de importar planLimits
vi.mock('../api/_lib/supabase.js', () => ({
  supabaseAdmin: {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({ data: null, error: null }),
    in: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    gte: vi.fn().mockResolvedValue({ count: 0, error: null }),
  },
}));

import { PLAN_LIMITS, checkPlanLimit } from '../api/_lib/planLimits.js';

// ── PLAN_LIMITS — estrutura ───────────────────────────────
describe('PLAN_LIMITS', () => {
  const REQUIRED_KEYS = ['captionsPerMonth', 'imagesPerMonth', 'postsPerMonth', 'calendarsPerMonth', 'competitors', 'abTest'];
  const PLANS = ['trial', 'basico', 'profissional', 'agencia'];

  it('define todos os planos esperados', () => {
    PLANS.forEach(plan => {
      expect(PLAN_LIMITS[plan], `Plano "${plan}" ausente`).toBeDefined();
    });
  });

  it('cada plano tem todas as chaves obrigatórias', () => {
    PLANS.forEach(plan => {
      REQUIRED_KEYS.forEach(key => {
        expect(PLAN_LIMITS[plan], `${plan}.${key} ausente`).toHaveProperty(key);
      });
    });
  });

  it('agencia tem limites Infinity (sem restrição)', () => {
    const ag = PLAN_LIMITS.agencia;
    expect(ag.captionsPerMonth).toBe(Infinity);
    expect(ag.imagesPerMonth).toBe(Infinity);
    expect(ag.postsPerMonth).toBe(Infinity);
    expect(ag.calendarsPerMonth).toBe(Infinity);
  });

  it('trial tem os limites mais baixos', () => {
    const trial = PLAN_LIMITS.trial;
    const basico = PLAN_LIMITS.basico;
    expect(trial.captionsPerMonth).toBeLessThan(basico.captionsPerMonth);
    expect(trial.imagesPerMonth).toBeLessThan(basico.imagesPerMonth);
    expect(trial.postsPerMonth).toBeLessThan(basico.postsPerMonth);
  });

  it('features avançadas desabilitadas no trial e basico', () => {
    expect(PLAN_LIMITS.trial.competitors).toBe(false);
    expect(PLAN_LIMITS.trial.abTest).toBe(false);
    expect(PLAN_LIMITS.basico.competitors).toBe(false);
    expect(PLAN_LIMITS.basico.abTest).toBe(false);
  });

  it('features avançadas habilitadas em profissional e agencia', () => {
    expect(PLAN_LIMITS.profissional.competitors).toBe(true);
    expect(PLAN_LIMITS.profissional.abTest).toBe(true);
    expect(PLAN_LIMITS.agencia.competitors).toBe(true);
    expect(PLAN_LIMITS.agencia.abTest).toBe(true);
  });

  it('preços crescem de trial para agencia (postsPerMonth)', () => {
    const order = ['trial', 'basico', 'profissional'];
    for (let i = 0; i < order.length - 1; i++) {
      expect(PLAN_LIMITS[order[i]].postsPerMonth)
        .toBeLessThan(PLAN_LIMITS[order[i + 1]].postsPerMonth);
    }
  });
});

// ── checkPlanLimit — lógica de bloqueio ──────────────────
describe('checkPlanLimit', () => {
  let mockRes;

  beforeEach(() => {
    mockRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
  });

  it('retorna false sem bloquear se userId é null', async () => {
    const blocked = await checkPlanLimit(null, mockRes, 'captionsPerMonth');
    expect(blocked).toBe(false);
    expect(mockRes.status).not.toHaveBeenCalled();
  });

  it('bloqueia trial expirado com HTTP 402', async () => {
    const { supabaseAdmin } = await import('../api/_lib/supabase.js');
    const pastDate = new Date(Date.now() - 86400000).toISOString(); // ontem
    supabaseAdmin.single.mockResolvedValueOnce({
      data: { plan: 'trial', trial_ends_at: pastDate },
    });
    const blocked = await checkPlanLimit('user-123', mockRes, 'captionsPerMonth');
    expect(blocked).toBe(true);
    expect(mockRes.status).toHaveBeenCalledWith(402);
    const body = mockRes.json.mock.calls[0][0];
    expect(body.upgradeRequired).toBe(true);
    expect(body.trialExpired).toBe(true);
  });

  it('bloqueia feature não disponível no plano com HTTP 403', async () => {
    const { supabaseAdmin } = await import('../api/_lib/supabase.js');
    supabaseAdmin.single.mockResolvedValueOnce({
      data: { plan: 'trial', trial_ends_at: null },
    });
    const blocked = await checkPlanLimit('user-123', mockRes, 'competitors');
    expect(blocked).toBe(true);
    expect(mockRes.status).toHaveBeenCalledWith(403);
  });

  it('não bloqueia plano agencia mesmo com uso alto', async () => {
    const { supabaseAdmin } = await import('../api/_lib/supabase.js');
    supabaseAdmin.single.mockResolvedValueOnce({
      data: { plan: 'agencia', trial_ends_at: null },
    });
    const blocked = await checkPlanLimit('user-123', mockRes, 'captionsPerMonth');
    expect(blocked).toBe(false);
    expect(mockRes.status).not.toHaveBeenCalled();
  });
});
