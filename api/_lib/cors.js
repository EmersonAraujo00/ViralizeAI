// Middleware CORS para Vercel serverless functions
// APP_URL deve estar configurada no Vercel → Settings → Environment Variables
export function cors(req, res) {
  const allowedOrigin = process.env.APP_URL;
  const requestOrigin = req.headers.origin;

  // Em produção: APP_URL deve estar configurada.
  // Se não estiver, usa localhost em dev (NODE_ENV=development) ou bloqueia.
  let origin;
  if (allowedOrigin) {
    origin = allowedOrigin;
  } else if (process.env.NODE_ENV === 'development' || !requestOrigin) {
    // Ambiente local de desenvolvimento sem APP_URL configurada
    origin = requestOrigin || 'http://localhost:3000';
  } else {
    // Produção sem APP_URL: recusar requisição cross-origin
    // Isso força a configuração correta das variáveis de ambiente
    console.error('[SECURITY] APP_