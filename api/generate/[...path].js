// ══════════════════════════════════════════════════════════════
// Catch-all: /api/generate/*
// Consolida caption, image, hashtags, competitor, calendar
// em 1 serverless function (Vercel Hobby: max 12 functions)
// ══════════════════════════════════════════════════════════════
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { getAuthUser, supabaseAdmin, unauthorized } from '../_lib/supabase.js';
import { cors } from '../_lib/cors.js';
import { aiLimit } from '../_lib/rateLimit.js';
import { checkPlanLimit } from '../_lib/planLimits.js';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const openai    = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

// Dates for calendar generation
const PEAK_DAYS = { restaurante:[2,4,5,6], salao:[1,2,3,4], academia:[1,2,4,6], clinica:[1,2,3,4], default:[1,2,3,4,5] };
function getPostDates(month, year, postsPerWeek=4, niche='') {
  const dates=[]; const date=new Date(year, month-1, 1);
  const nicheKey = (niche||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(' ')[0];
  const peakDays = PEAK_DAYS[nicheKey] || PEAK_DAYS.default;
  while(date.getMonth()===month-1){ if(peakDays.includes(date.getDay())) dates.push(new Date(date)); date.setDate(date.getDate()+1); }
  const weeks=Math.ceil(dates.length/5); return dates.slice(0, weeks*postsPerWeek);
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo nao permitido' });
  if (aiLimit(req, res)) return;

  const user = await getAuthUser(req);
  if (!user) return unauthorized(res);

  const rawPath = req.query['...path'] ?? req.query.path;
  const segments = Array.isArray(rawPath)
    ? rawPath
    : typeof rawPath === 'string' ? rawPath.split('/').filter(Boolean) : [];
  const route = segments[0] || '';

  // ── /api/generate/caption ────────────────────────────────────
  if (route === 'caption') {
    if (await checkPlanLimit(user.id, res, 'captionsPerMonth')) return;
    const { topic, tone, company, niche, city, goal } = req.body;
    if (!topic || !company || !niche) return res.status(400).json({ error: 'Campos obrigatorios: topic, company, niche' });
    const nicheClean = niche.replace(/[^\w\s]/g,'').trim();
    const prompt = `Voce e um especialista em marketing digital para pequenas empresas brasileiras.\nCrie uma legenda PERFEITA para Instagram:\n\nEmpresa: ${company}\nNicho: ${nicheClean}\nCidade: ${city||'Brasil'}\nTema: ${topic}\nTom: ${tone||'Amigavel e descontraido'}\nObjetivo: ${goal||'Engajamento'}\n\nREGRAS:\n- Maximo 150 palavras\n- 1 CTA claro\n- Ate 5 emojis\n- Linguagem natural\n\nResponda APENAS com a legenda.`;
    try {
      const msg = await anthropic.messages.create({ model:'claude-haiku-4-5-20251001', max_tokens:400, messages:[{role:'user',content:prompt}] });
      return res.status(200).json({ caption: msg.content?.[0]?.text?.trim()||'' });
    } catch(err) { return res.status(500).json({ error:'Falha ao gerar legenda.' }); }
  }

  // ── /api/generate/hashtags ───────────────────────────────────
  if (route === 'hashtags') {
    if (await checkPlanLimit(user.id, res, 'captionsPerMonth')) return;
    const { niche, city, topic } = req.body;
    if (!niche) return res.status(400).json({ error: 'Campo obrigatorio: niche' });
    const prompt = `Gere 10 hashtags otimizadas para Instagram:\nNicho: ${niche}\nCidade: ${city||'Brasil'}\nTema: ${topic||'geral'}\n\nMix de grandes e pequenas, ao menos 2 locais. Formato: #hashtag1 #hashtag2...\nResponda APENAS as hashtags.`;
    try {
      const msg = await anthropic.messages.create({ model:'claude-haiku-4-5-20251001', max_tokens:200, messages:[{role:'user',content:prompt}] });
      return res.status(200).json({ hashtags: msg.content?.[0]?.text?.trim()||'' });
    } catch(err) { return res.status(500).json({ error:'Falha ao gerar hashtags.' }); }
  }

  // ── /api/generate/competitor ─────────────────────────────────
  if (route === 'competitor') {
    if (await checkPlanLimit(user.id, res, 'competitors')) return;
    const { competitors, niche } = req.body;
    if (!competitors?.length || !niche) return res.status(400).json({ error:'Campos obrigatorios: competitors (array), niche' });
    const prompt = `Analise concorrentes de ${niche}: ${competitors.join(', ')}\n\nForneça: 1.Frequencia ideal 2.Melhores formatos 3.Hashtags estrategicas 4.Melhores horarios 5.3 ideias de conteudo\n\nRetorne APENAS JSON: {frequencia, formatos, hashtags, horarios, ideias}`;
    try {
      const msg = await anthropic.messages.create({ model:'claude-haiku-4-5-20251001', max_tokens:600, messages:[{role:'user',content:prompt}] });
      const raw = msg.content?.[0]?.text?.trim()||'{}';
      let data; try { data=JSON.parse(raw.replace(/```json|```/g,'').trim()); } catch { data={frequencia:'5-7 posts/semana',formatos:['Reels','Carrossel'],hashtags:[],horarios:['12h','19h'],ideias:['Dicas rapidas','Antes e depois','Bastidores']}; }
      return res.status(200).json(data);
    } catch(err) { return res.status(500).json({ error:'Falha na analise.' }); }
  }

  // ── /api/generate/image ──────────────────────────────────────
  if (route === 'image') {
    if (!openai) return res.status(503).json({ error: 'Geração de imagem não configurada. Configure OPENAI_API_KEY.' });
    if (await checkPlanLimit(user.id, res, 'imagesPerMonth')) return;
    const { topic, niche, company, size='1024x1024' } = req.body;
    if (!topic || !niche || !company) return res.status(400).json({ error:'Campos obrigatorios: topic, niche, company' });
    const nicheClean = niche.replace(/[^\w\s]/g,'').trim();
    const prompt = `Professional marketing post image for a Brazilian ${nicheClean} business called "${company}". Theme: ${topic}. Style: clean, modern, vibrant, professional photography, warm lighting, high quality, no text overlay, suitable for Instagram.`;
    try {
      const response = await openai.images.generate({ model:'dall-e-3', prompt, n:1, size, quality:'standard', response_format:'b64_json' });
      const b64 = response.data?.[0]?.b64_json;
      if (!b64) throw new Error('Imagem nao retornada');
      const fileName = `ai-images/${user.id}/${Date.now()}.png`;
      const buffer = Buffer.from(b64,'base64');
      const { error: uploadError } = await supabaseAdmin.storage.from('posts').upload(fileName, buffer, { contentType:'image/png', upsert:false });
      let imageUrl;
      if (uploadError) {
        console.warn('Storage upload failed:', uploadError.message);
        imageUrl = `data:image/png;base64,${b64}`;
      } else {
        const { data: urlData } = supabaseAdmin.storage.from('posts').getPublicUrl(fileName);
        imageUrl = urlData?.publicUrl || `data:image/png;base64,${b64}`;
      }
      return res.status(200).json({ imageUrl, prompt });
    } catch(err) { return res.status(500).json({ error:'Falha ao gerar imagem.' }); }
  }

  // ── /api/generate/calendar ───────────────────────────────────
  if (route === 'calendar') {
    if (await checkPlanLimit(user.id, res, 'calendarsPerMonth')) return;
    const { company, niche, city, tone, month=new Date().getMonth()+1, year=new Date().getFullYear(), postsPerWeek=4, goals=['Engajamento','Vendas','Reconhecimento'] } = req.body;
    if (!company || !niche) return res.status(400).json({ error:'Campos obrigatorios: company, niche' });
    const nicheClean = niche.replace(/[^\w\sÀ-ÿ]/g,'').trim();
    const monthNames = ['Janeiro','Fevereiro','Marco','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const monthName = monthNames[month-1];
    const postDates = getPostDates(month, year, postsPerWeek, nicheClean);
    const totalPosts = postDates.length;
    const prompt = `Crie um calendario de conteudo para ${monthName}/${year} com ${totalPosts} posts.\n\nEmpresa: ${company}\nNicho: ${nicheClean}\nCidade: ${city||'Brasil'}\nTom: ${tone||'Amigavel e descontraido'}\nObjetivos: ${goals.join(', ')}\n\nMix: Reels(40%), Carrossel(30%), Foto(20%), Stories(10%).\nRetorne APENAS JSON: {"month":"${monthName}/${year}","totalPosts":${totalPosts},"highlights":[],"posts":[{"index":1,"theme":"","format":"","objective":"","hook":"","cta":"","hashtags":"","bestTime":"","tip":""}]}`;
    try {
      const msg = await anthropic.messages.create({ model:'claude-haiku-4-5-20251001', max_tokens:4000, messages:[{role:'user',content:prompt}] });
      const raw = msg.content?.[0]?.text?.trim()||'{}';
      let calendar; try { calendar=JSON.parse(raw.replace(/```json|```/g,'').trim()); } catch { return res.status(500).json({ error:'Falha ao parsear calendario.' }); }
      if (calendar.posts && postDates.length) {
        calendar.posts = calendar.posts.map((p,i) => ({ ...p, date: postDates[i]?postDates[i].toISOString().slice(0,10):null, dayOfWeek: postDates[i]?['Dom','Seg','Ter','Qua','Qui','Sex','Sab'][postDates[i].getDay()]:null }));
      }
      // Registra uso de calendário para contagem de limite de plano
      const { data: companies } = await supabaseAdmin
        .from('companies').select('id').eq('owner_id', user.id).limit(1);
      const companyId = companies?.[