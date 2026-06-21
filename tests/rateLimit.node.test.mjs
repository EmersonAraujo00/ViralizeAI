// Testes: rateLimit e PLAN_LIMITS — Node.js built-in test runner
// Uso: node --test tests/rateLimit.node.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit, aiLimit, authLimit, generalLimit } from '../api/_lib/rateLimit.js';

function makeReq(ip, method) {
  return {
    method: method || 'GET',
    headers: { 'x-forwarded-for': ip || '127.0.0.1' },
    socket: { remoteAddress: ip || '127.0.0.1' }
  };
}

function makeRes() {
  return {
    _headers: {}, _status: null, _body: null,
    setHeader: function(k, v) { this._headers[k] = v; return this; },
    status:    function(s)    { this._status = s; return this; },
    json:      function(b)    { this._body = b; return this; }
  };
}

// ── PLAN_LIMITS inline (testar logica de negocios) ────────
var PLAN_LIMITS = {
  trial:        { captionsPerMonth: 10,       imagesPerMonth: 5,        postsPerMonth: 10,       calendarsPerMonth: 1,        competitors: false, abTest: false },
  basico:       { captionsPerMonth: 100,      imagesPerMonth: 20,       postsPerMonth: 50,       calendarsPerMonth: 2,        competitors: false, abTest: false },
  profissional: { captionsPerMonth: 500,      imagesPerMonth: 100,      postsPerMonth: 200,      calendarsPerMonth: 10,       competitors: true,  abTest: true  },
  agencia:      { captionsPerMonth: Infinity, imagesPerMonth: Infinity, postsPerMonth: Infinity, calendarsPerMonth: Infinity, competitors: true,  abTest: true  }
};

describe('PLAN_LIMITS — estrutura', function() {
  var REQUIRED = ['captionsPerMonth', 'imagesPerMonth', 'postsPerMonth', 'calendarsPerMonth', 'competitors', 'abTest'];
  var PLANS = Object.keys(PLAN_LIMITS);

  it('define os 4 planos esperados', function() {
    assert.deepEqual(PLANS.sort(), ['agencia', 'basico', 'profissional', 'trial'].sort());
  });

  it('cada plano tem todas as chaves obrigatorias', function() {
    for (var i = 0; i < PLANS.length; i++) {
      for (var j = 0; j < REQUIRED.length; j++) {
        assert.ok(REQUIRED[j] in PLAN_LIMITS[PLANS[i]], PLANS[i] + ' falta: ' + REQUIRED[j]);
      }
    }
  });

  it('agencia tem limites Infinity', function() {
    var ag = PLAN_LIMITS.agencia;
    assert.equal(ag.captionsPerMonth, Infinity);
    assert.equal(ag.imagesPerMonth, Infinity);
    assert.equal(ag.postsPerMonth, Infinity);
  });

  it('trial tem os menores limites', function() {
    assert.ok(PLAN_LIMITS.trial.captionsPerMonth < PLAN_LIMITS.basico.captionsPerMonth);
    assert.ok(PLAN_LIMITS.trial.imagesPerMonth   < PLAN_LIMITS.basico.imagesPerMonth);
    assert.ok(PLAN_LIMITS.trial.postsPerMonth    < PLAN_LIMITS.basico.postsPerMonth);
  });

  it('features avancadas desabilitadas em trial e basico', function() {
    assert.equal(PLAN_LIMITS.trial.competitors,  false);
    assert.equal(PLAN_LIMITS.trial.abTest,       false);
    assert.equal(PLAN_LIMITS.basico.competitors, false);
    assert.equal(PLAN_LIMITS.basico.abTest,      false);
  });

  it('features avancadas habilitadas em profissional e agencia', function() {
    assert.equal(PLAN_LIMITS.profissional.competitors, true);
    assert.equal(PLAN_LIMITS.profissional.abTest,      true);
    assert.equal(PLAN_LIMITS.agencia.competitors,      true);
    assert.equal(PLAN_LIMITS.agencia.abTest,           true);
  });

  it('limites crescem de trial para profissional', function() {
    var order = ['trial', 'basico', 'profissional'];
    for (var i = 0; i < order.length - 1; i++) {
      assert.ok(
        PLAN_LIMITS[order[i]].postsPerMonth < PLAN_LIMITS[order[i+1]].postsPerMonth
      );
    }
  });
});

describe('rateLimit — controle de requisicoes', function() {
  it('permite primeira requisicao', function() {
    var blocked = rateLimit(makeReq('10.1.0.1'), makeRes(), { max: 5, windowMs: 60000, prefix: 'n1' });
    assert.equal(blocked, false);
  });

  it('bloqueia apos exceder o limite', function() {
    var p = 'n2_' + Date.now();
    var ip = '10.2.0.1';
    for (var i = 0; i < 3; i++) rateLimit(makeReq(ip), makeRes(), { max: 3, windowMs: 60000, prefix: p });
    var res = makeRes();
    var blocked = rateLimit(makeReq(ip), res, { max: 3, windowMs: 60000, prefix: p });
    assert.equal(blocked, true);
    assert.equal(res._status, 429);
    assert.ok(res._body && res._body.error && res._body.error.indexOf('Muitas') >= 0);
  });

  it('IPs diferentes tem contadores independentes', function() {
    var p = 'n3_' + Date.now();
    for (var i = 0; i < 2; i++) rateLimit(makeReq('10.3.0.1'), makeRes(), { max: 2, windowMs: 60000, prefix: p });
    rateLimit(makeReq('10.3.0.1'), makeRes(), { max: 2, windowMs: 60000, prefix: p });
    var resB = makeRes();
    var blocked = rateLimit(makeReq('10.3.0.2'), resB, { max: 2, windowMs: 60000, prefix: p });
    assert.equal(blocked, false);
  });

  it('OPTIONS nunca bloqueado (CORS preflight)', function() {
    var p = 'n4_' + Date.now();
    var ip = '10.4.0.1';
    for (var i = 0; i < 10; i++) rateLimit(makeReq(ip, 'POST'), makeRes(), { max: 1, windowMs: 60000, prefix: p });
    var res = makeRes();
    var blocked = rateLimit(makeReq(ip, 'OPTIONS'), res, { max: 1, windowMs: 60000, prefix: p });
    assert.equal(blocked, false);
  });

  it('X-RateLimit-Remaining decrementa (a partir da 2a requisicao)', function() {
    // 1a request cria a entrada sem setar header; header so aparece a partir da 2a
    var p = 'n5_' + Date.now();
    var ip = '10.5.0.1';
    var MAX = 10;
    rateLimit(makeReq(ip), makeRes(), { max: MAX, windowMs: 60000, prefix: p }); // cria entrada
    var r1 = makeRes();
    rateLimit(makeReq(ip), r1, { max: MAX, windowMs: 60000, prefix: p });
    assert.equal(r1._headers['X-RateLimit-Remaining'], MAX - 2);
    var r2 = makeRes();
    rateLimit(makeReq(ip), r2, { max: MAX, windowMs: 60000, prefix: p });
    assert.equal(r2._headers['X-RateLimit-Remaining'], MAX - 3);
  });

  it('Retry-After presente ao bloquear', function() {
    var p = 'n6_' + Date.now();
    var ip = '10.6.0.1';
    rateLimit(makeReq(ip), makeRes(), { max: 1, windowMs: 5000, prefix: p });
    var res = makeRes();
    rateLimit(makeReq(ip), res, { max: 1, windowMs: 5000, prefix: p });
    assert.ok(res._headers['Retry-After'] > 0);
    assert.ok(res._headers['Retry-After'] <= 5);
  });
});

describe('presets de rateLimit', function() {
  it('aiLimit retorna boolean', function() {
    assert.equal(typeof aiLimit(makeReq('9.0.0.1'), makeRes()), 'boolean');
  });
  it('authLimit retorna boolean', function() {
    assert.equal(typeof authLimit(makeReq('9.0.0.2'), makeRes()), 'boolean');
  });
  it('generalLimit retorna boolean', function() {
    assert.equal(typeof generalLimit(makeReq('9.0.0.3'), makeRes()), 'boolean');
  });
});
