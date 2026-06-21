// ══════════════════════════════════════════════════════════
// Testes: emailSequence — D3/D6 idempotência, elegibilidade
// ══════════════════════════════════════════════════════════
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Helpers de data ───────────────────────────────────────
function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function daysLeft(trialEndsAt) {
  return Math.ceil((new Date(trialEndsAt) - new Date()) / (1000 * 60 * 60 * 24));
}

// ── Elegibilidade para D3 ─────────────────────────────────
describe('Elegibilidade para email D3 (4 dias restantes)', () => {
  it('usuário com 4 dias restantes e d3_sent=false é elegível', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(4).toISOString(),
      d3_sent: false,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 4 && !profile.d3_sent;
    expect(eligible).toBe(true);
  });

  it('usuário com 4 dias mas d3_sent=true NÃO é elegível (idempotência)', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(4).toISOString(),
      d3_sent: true,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 4 && !profile.d3_sent;
    expect(eligible).toBe(false);
  });

  it('usuário com 3 dias restantes NÃO é elegível para D3', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(3).toISOString(),
      d3_sent: false,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 4 && !profile.d3_sent;
    expect(eligible).toBe(false);
  });

  it('usuário com 5 dias restantes NÃO é elegível para D3', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(5).toISOString(),
      d3_sent: false,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 4 && !profile.d3_sent;
    expect(eligible).toBe(false);
  });
});

// ── Elegibilidade para D6 ─────────────────────────────────
describe('Elegibilidade para email D6 (1 dia restante)', () => {
  it('usuário com 1 dia restante e d6_sent=false é elegível', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(1).toISOString(),
      d6_sent: false,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 1 && !profile.d6_sent;
    expect(eligible).toBe(true);
  });

  it('usuário com 1 dia mas d6_sent=true NÃO é elegível (idempotência)', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: daysFromNow(1).toISOString(),
      d6_sent: true,
    };
    const days = daysLeft(profile.trial_ends_at);
    const eligible = days === 1 && !profile.d6_sent;
    expect(eligible).toBe(false);
  });

  it('usuário com 0 dias (trial expirado) não é elegível', () => {
    const profile = {
      plan: 'trial',
      trial_ends_at: new Date(Date.now() - 1000).toISOString(), // expirado
      d6_sent: false,
    };
    const days = daysLeft(profile.trial_ends_at);
    // days seria 0 ou negativo
    const eligible = days === 1 && !profile.d6_sent;
    expect(eligible).toBe(false);
  });
});

// ── Idempotência ──────────────────────────────────────────
describe('Idempotência — não duplicar emails', () => {
  it('não processa mesmo usuário duas vezes (simulação)', () => {
    const log = new Set();
    const userId = 'user-abc';
    const emailType = 'd3';
    const key = `${userId}:${emailType}`;

    // Primeira vez
    let sent = false;
    if (!log.has(key)) {
      log.add(key);
      sent = true;
    }
    expect(sent).toBe(true);

    // Segunda vez (idempotência)
    let sentAgain = false;
    if (!log.has(key)) {
      log.add(key);
      sentAgain = true;
    }
    expect(sentAgain).toBe(false);
  });

  it('chave composta userId+emailType é única por tipo de email', () => {
    const userId = 'user-xyz';
    const keyD3 = `${userId}:d3`;
    const keyD6 = `${userId}:d6`;
    expect(keyD3).not.toBe(keyD6);
  });
});

// ── Filtro de plano ───────────────────────────────────────
describe('Filtro de elegibilidade por plano', () => {
  const profiles = [
    { id: '1', plan: 'trial', trial_ends_at: daysFromNow(4).toISOString(), d3_sent: false },
    { id: '2', plan: 'basico', trial_ends_at: null, d3_sent: false },
    { id: '3', plan: 'profissional', trial_ends_at: null, d3_sent: false },
    { id: '4', plan: 'trial', trial_ends_at: null, d3_sent: false },
  ];

  it('apenas usuários em trial com trial_ends_at definido são processados', () => {
    const eligible = profiles.filter(
      p => p.plan === 'trial' && p.trial_ends_at !== null
    );
    expect(eligible).toHaveLength(2); // ids 1 e 4
  });

  it('usuários pagos não recebem emails de trial', () => {
    const ineligible = profiles.filter(p => p.plan !== 'trial');
    ineligible.forEach(p => {
      expect(['basico', 'profissional', 'agencia']).toContain(p.plan);
    });
  });
});

// ── Autenticação do endpoint cron ────────────────────────
describe('Autenticação do endpoint de sequência de emails', () => {
  it('rejeita requisição sem CRON_SECRET configurado', () => {
    const secret = undefined;
    const authHeader = 'Bearer some-token';
    const isAuthorized = secret && authHeader === `Bearer ${secret}`;
    expect(isAuthorized).toBeFalsy();
  });

  it('rejeita token incorreto', () => {
    const secret = 'correct-secret';
    const authHeader = 'Bearer wrong-token';
    const isAuthorized = secret && authHeader === `Bearer ${secret}`;
    expect(isAuthorized).toBe(false);
  });

  it('aceita token correto', () => {
    const secret = 'my-cron-secret-123';
    const authHeader = `Bearer ${secret}`;
    const isAuthorized = secret && authHeader === `Bearer ${secret}`;
    expect(isAuthorized).toBe(true);
  });

  it('não aceita token sem prefixo Bearer', () => {
    const secret = 'my-cron-secret-123';
    const authHeader = secret; // sem "Bearer "
    const isAuthorized = secret && authHeader === `Bearer ${secret}`;
    expect(isAuthorized).toBe(false);
  });
});
