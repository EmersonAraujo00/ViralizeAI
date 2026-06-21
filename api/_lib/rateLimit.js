// ══════════════════════════════════════════════════════════════
// Rate Limiting — in-memory (por função Vercel)
// Para produção de escala, substitua por Upstash Redis:
//   npm i @upstash/ratelimit @upstash/redis
// ══════════════════════════════════════════════════════════════

// Armazenamento em memória — funciona por instância serverless
const store = new Map();

function getKey(req, prefix = '') {
  const ip =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    req.socket?.remoteAddress ||
    'unknown';
  return `${prefix}:${ip}`;
}

function cleanup() {
  const now = Date.now();
  for (const [key, val] of store.entries()) {
    if (val.resetAt < now) store.delete(key);
  }
}

/**
 * Verifica rate limit.
 * @param {object} req         - Vercel request
 * @param {object} res         - Vercel response
 * @param {object} options
 * @param {number} options.max       - Máximo de requests permitidos
 * @param {number} options.windowMs  - Janela em ms (ex: 60_000 = 1 min)
 * @param {string} options.prefix    - Prefixo para diferenciar rotas
 * @returns {boolean} true se o limite foi excedido (já enviou resposta 429)
 */
export function rateLimit(req, res, { max = 20, windowMs = 60_000, prefix = 'rl' } = {}) {
  if (req.method === 'OPTIONS') return false; // preflight sempre passa

  // Limpeza periódica (a cada 100 chamadas aprox.)
  if (Math.random() < 0.01) cleanup();

  const key = getKey(req, prefix);
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt < now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }

  entry.count += 1;

  if (entry.count > max) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', 0);
    res.status(429).json({
      error: `Muitas requisições. Aguarde ${retryAfter}s e tente novamente.`,
    });
    return true;
  }

  res.setHeader('X-RateLimit-Limit', max);
  res.setHeader('X-RateLimit-Remaining', max - entry.count);
  return false;
}

// ── Presets prontos ────────────────────────────────────────────
// Rotas de IA: 30 gerações / 5 min por IP
export const aiLimit     = (req, res) => rateLimit(req, res, { max: 30, windowMs: 5 * 60_000, prefix: 'ai' });
// Auth: 10 tentativas / 15 min por IP (anti-brute-force)
export const authLimit   = (req, res) => rateLimit(req, res, { max: 10, windowMs: 15 * 60_000, prefix: 'auth' });
// Geral: 100 req / min por IP
export const generalLimit = (req, res) => rateLimit(req, res, { max: 100, windowMs: 60_000, prefix: 'gen' });
