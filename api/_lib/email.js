// ══════════════════════════════════════════════════════════════
// Email helper — Resend
// ══════════════════════════════════════════════════════════════
import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM   = process.env.EMAIL_FROM || 'Viralize AI <noreply@viralize-ai.com.br>';
const APP_URL = process.env.APP_URL   || 'https://viralize-ai.com.br';

// ── Boas-vindas ───────────────────────────────────────────────
export async function sendWelcomeEmail({ name, email, companyName }) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY não configurada — e-mail de boas-vindas ignorado.');
    return;
  }
  const firstName = name?.split(' ')[0] || 'Parceiro';
  try {
    await resend.emails.send({
      from: FROM,
      to:   email,
      subject: `Bem-vindo à Viralize AI, ${firstName}! 🎉`,
      html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F8F5F0;font-family:'Plus Jakarta Sans',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F5F0;padding:40px 20px">
    <tr><td>
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08)">
        <!-- Header -->
        <tr><td style="background:#1C1208;padding:32px 40px;text-align:center">
          <div style="font-size:24px;font-weight:800;color:#fff;letter-spacing:-0.5px">
            Viralize <span style="color:#FF6428">AI</span>
          </div>
          <div style="font-size:11px;color:#C4AD94;letter-spacing:3px;text-transform:uppercase;margin-top:4px">Marketing Automático por IA</div>
        </td></tr>
        <!-- Body -->
        <tr><td style="padding:40px 40px 32px">
          <h1 style="font-size:28px;color:#1C1208;margin:0 0 16px;line-height:1.3">
            Olá, ${firstName}! 👋
          </h1>
          <p style="color:#3A2A14;font-size:16px;line-height:1.7;margin:0 0 24px">
            Sua conta da <strong>${companyName || 'sua empresa'}</strong> está criada e
            o trial de <strong>7 dias</strong> já está correndo. A IA está pronta para
            criar conteúdo incrível para as suas redes sociais.
          </p>
          <div style="background:#FFF0E8;border-radius:12px;padding:20px 24px;margin-bottom:28px">
            <div style="font-weight:700;color:#FF6428;margin-bottom:12px">✨ O que você pode fazer agora:</div>
            <ul style="margin:0;padding:0 0 0 20px;color:#3A2A14;line-height:2">
              <li>Gerar legendas com IA para Instagram e Facebook</li>
              <li>Criar imagens profissionais com DALL-E 3</li>
              <li>Montar calendário de posts de 30 dias em segundos</li>
              <li>Analisar hashtags otimizadas para o seu nicho</li>
            </ul>
          </div>
          <a href="${APP_URL}/app" style="display:inline-block;background:#FF6428;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:16px 32px;border-radius:10px;margin-bottom:28px">
            🚀 Acessar o Dashboard →
          </a>
          <p style="color:#6B5240;font-size:14px;line-height:1.6;margin:0">
            Em caso de dúvidas, responda este e-mail ou acesse o suporte no dashboard.<br>
            Com carinho, equipe Viralize AI 🧡
          </p>
        </td></tr>
        <!-- Footer -->
        <tr><td style="background:#F2ECE4;padding:20px 40px;text-align:center">
          <p style="margin:0;font-size:12px;color:#6B5240">
            Viralize AI · Marketing Automático por IA · ${APP_URL}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
    });
  } catch (err) {
    // Não bloqueia o registro se e-mail falhar
    console.warn('Falha ao enviar e-mail de boas-vindas:', err.message);
  }
}

// ── D3: Email de ativação / engajamento ──────────────────────
export async function sendD3Email({ name, email, companyName }) {
  if (!process.env.RESEND_API_KEY) return;
  const firstName = name?.split(' ')[0] || 'Parceiro';
  try {
    await resend.emails.send({
      from: FROM,
      to: email,
      subject: `${firstName}, você já gerou seu primeiro post? 🎯`,
      html: `
<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F8F5F0;font-family:'Plus Jakarta Sans',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F5F0;padding:40px 20px">
    <tr><td><table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08)">
      <tr><td style="background:#1C1208;padding:32px 40px;text-align:center">
        <div style="font-size:24px;font-weight:800;color:#fff">Viralize <span style="color:#FF6428">AI</span></div>
      </td></tr>
      <tr><td style="padding:40px 40px 32px">
        <h1 style="font-size:24px;color:#1C1208;margin:0 0 16px">Faltam 4 dias do seu trial, ${firstName} ⏰</h1>
        <p style="color:#3A2A14;font-size:15px;line-height:1.7;margin:0 0 20px">
          Você ainda tem tempo de explorar tudo o que a Viralize AI pode fazer pela <strong>${companyName || 'sua empresa'}</strong>.
        </p>
        <div style="background:#FFF0E8;border-radius:12px;padding:20px 24px;margin-bottom:28px">
          <div style="font-weight:700;color:#FF6428;margin-bottom:12px">🎯 O que fazer agora (leva 5 minutos):</div>
          <ol style="margin:0;padding:0 0 0 20px;color:#3A2A14;line-height:2.2;font-size:14px">
            <li>Acesse o dashboard e clique em "Gerar Conteúdo"</li>
            <li>Escolha o tipo de post (Promoção, Dica, Sazonal...)</li>
            <li>Aprove o post gerado pela IA e copie para o Instagram</li>
          </ol>
        </div>
        <a href="${APP_URL}/app" style="display:inline-block;background:#FF6428;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 28px;border-radius:10px;margin-bottom:24px">
          🚀 Gerar meu primeiro post →
        </a>
        <p style="color:#6B5240;font-size:13px;line-height:1.6;margin:0">Equipe Viralize AI 🧡</p>
      </td></tr>
      <tr><td style="background:#F2ECE4;padding:16px 40px;text-align:center">
        <p style="margin:0;font-size:12px;color:#6B5240">Viralize AI · ${APP_URL}</p>
      </td></tr>
    </table></td></tr>
  </table>
</body></html>`,
    });
  } catch (err) {
    console.warn('Falha ao enviar email D3:', err.message);
  }
}

// ── D6: Email de conversão (urgência) ────────────────────────
export async function sendD6Email({ name, email, companyName }) {
  if (!process.env.RESEND_API_KEY) return;
  const firstName = name?.split(' ')[0] || 'Parceiro';
  try {
    await resend.emails.send({
      from: FROM,
      to: email,
      subject: `Último dia do trial, ${firstName} — continue crescendo 🔥`,
      html: `
<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#F8F5F0;font-family:'Plus Jakarta Sans',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8F5F0;padding:40px 20px">
    <tr><td><table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08)">
      <tr><td style="background:#1C1208;padding:32px 40px;text-align:center">
        <div style="font-size:24px;font-weight:800;color:#fff">Viralize <span style="color:#FF6428">AI</span></div>
      </td></tr>
      <tr><td style="padding:40px 40px 32px">
        <h1 style="font-size:24px;color:#1C1208;margin:0 0 16px">Seu trial termina amanhã ⚡</h1>
        <p style="color:#3A2A14;font-size:15px;line-height:1.7;margin:0 0 20px">
          ${firstName}, para não perder o acesso da <strong>${companyName || 'sua empresa'}</strong>, escolha o plano que melhor se encaixa:
        </p>
        <div style="border:1.5px solid rgba(255,100,40,.2);border-radius:12px;padding:20px 24px;margin-bottom:20px;text-align:center">
          <div style="font-size:13px;font-weight:800;color:#FF6428;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">✦ Mais popular</div>
          <div style="font-size:28px;font-weight:900;color:#1C1208">R$ 197<span style="font-size:14px;font-weight:500;color:#6B5240">/mês</span></div>
          <div style="font-size:13px;color:#3A2A14;margin:8px 0">Plano Profissional — posts ilimitados, IA prioritária, relatórios mensais</div>
        </div>
        <a href="${APP_URL}/app" style="display:block;background:#FF6428;color:#fff;text-decoration:none;font-weight:800;font-size:15px;padding:15px 28px;border-radius:10px;margin-bottom:16px;text-align:center">
          Assinar agora e manter o acesso →
        </a>
        <p style="text-align:center;font-size:12.5px;color:#6B5240;margin:0">Sem fidelidade · Cancele quando quiser · Garantia de 7 dias</p>
        <p style="color:#6B5240;font-size:13px;line-height:1.6;margin:24px 0 0">Equipe Viralize AI 🧡</p>
      </td></tr>
      <tr><td style="background:#F2ECE4;padding:16px 40px;text-align:center">
        <p style="margin:0;font-size:12px;color:#6B5240">Viralize AI · ${APP_URL}</p>
      </td></tr>
    </table></td></tr>
  </table>
</body></html>`,
    });
  } catch (err) {
    console.warn('Falha ao enviar email D6:', err.message);
  }
}

// ── Confirmação de pagamento ──────────────────────────────────
export async function sendPaymentConfirmationEmail({ name, email, plan }) {
  if (!process.env.RESEND_API_KEY) return;
  const firstName = name?.split(' ')[0] || 'Parceiro';
  const planNames = { basico:'Básico', profissional:'Profissional', agencia:'Agência' };
  try {
    await resend.emails.send({
      from: FROM,
      to:   email,
      subject: `🎉 Assinatura ${planNames[plan] || plan} ativada — Viralize AI`,
      html: `
<p style="font-family:sans-serif;font-size:16px;color:#1C1208">
  Olá ${firstName}! Seu plano <strong>${planNames[plan] || plan}</strong> está ativo.
  Aproveite todos os recursos no <a href="${APP_URL}/app">dashboard</a>. 🚀
</p>`,
    });
  } catch (err) {
    console.warn('Falha ao enviar e-mail de confirmação:', err.message);
  }
}
