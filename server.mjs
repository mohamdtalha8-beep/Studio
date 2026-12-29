import express from 'express';
import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 8787);
const IS_PROD = process.env.NODE_ENV === 'production';
const API_KEY = process.env.OPENAI_API_KEY;
const FORCE_FREE = process.env.AI_MODE === 'free';
const APP_USER = process.env.APP_USER || 'talha';
const APP_PASSWORD = process.env.APP_PASSWORD || '';
const ALLOW_UNAUTHENTICATED = process.env.ALLOW_UNAUTHENTICATED === 'true';
const RATE_LIMIT_WINDOW_MS = Math.max(1000, Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000));
const RATE_LIMIT_MAX = Math.max(1, Number(process.env.RATE_LIMIT_MAX || 60));
const GENERATED_TTL_HOURS = Math.max(1, Number(process.env.GENERATED_TTL_HOURS || 24));
const BASE = 'https://api.openai.com/v1';
const generatedDir = path.join(__dirname, 'generated');
await fs.mkdir(generatedDir, { recursive: true });

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use(express.json({ limit: '2mb' }));
app.get('/favicon.ico', (_req, res) => res.status(204).end());

function sha256(value) { return crypto.createHash('sha256').update(String(value)).digest(); }
function safeEqual(a, b) { return crypto.timingSafeEqual(sha256(a), sha256(b)); }
function requireAuth(req, res, next) {
  if (!APP_PASSWORD) {
    if (IS_PROD && !ALLOW_UNAUTHENTICATED && req.path.startsWith('/api/')) {
      return res.status(503).json({ error: 'تم تعطيل واجهة الذكاء الاصطناعي لأن APP_PASSWORD غير مضبوط في بيئة الإنتاج.' });
    }
    return next();
  }
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Talha AI Studio", charset="UTF-8"');
    return res.status(401).send('Authentication required');
  }
  let decoded = '';
  try { decoded = Buffer.from(header.slice(6), 'base64').toString('utf8'); } catch {}
  const sep = decoded.indexOf(':');
  const user = sep >= 0 ? decoded.slice(0, sep) : '';
  const pass = sep >= 0 ? decoded.slice(sep + 1) : '';
  if (!safeEqual(user, APP_USER) || !safeEqual(pass, APP_PASSWORD)) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Talha AI Studio", charset="UTF-8"');
    return res.status(401).send('Invalid credentials');
  }
  return next();
}

const rateBuckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateBuckets) {
    if (entry.resetAt <= now) rateBuckets.delete(ip);
  }
}, RATE_LIMIT_WINDOW_MS).unref();

function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || 'unknown';
  let entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateBuckets.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return res.status(429).json({ error: 'تم تجاوز الحد المسموح من الطلبات مؤقتًا. حاول بعد دقيقة.' });
  }
  return next();
}

async function cleanupGenerated() {
  const cutoff = Date.now() - GENERATED_TTL_HOURS * 60 * 60 * 1000;
  try {
    const entries = await fs.readdir(generatedDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.name === '.gitkeep') continue;
      const full = path.join(generatedDir, entry.name);
      const stat = await fs.stat(full);
      if (stat.mtimeMs < cutoff) await fs.unlink(full).catch(() => {});
    }
  } catch {}
}
await cleanupGenerated();
setInterval(() => void cleanupGenerated(), 60 * 60 * 1000).unref();

// OpenAI circuit breaker: skips OpenAI briefly after quota/auth failures so free fallback is instant.
let openaiDisabledUntil = 0;
function canTryOpenAI() {
  return Boolean(API_KEY) && !FORCE_FREE && Date.now() >= openaiDisabledUntil;
}
function isQuotaOrAuthError(err) {
  return /\((401|402|429)\)/.test(err.message) || /no credits|insufficient_quota|quota|billing/i.test(err.message);
}

async function openaiApi(pathname, options = {}) {
  const response = await fetch(BASE + pathname, {
    ...options,
    headers: { Authorization: `Bearer ${API_KEY}`, ...(options.headers || {}) },
  });
  if (!response.ok) {
    const body = await response.text();
    let message = body;
    try { message = JSON.parse(body).error?.message || body; } catch {}
    const err = new Error(`OpenAI API (${response.status}): ${message.slice(0, 700)}`);
    if (isQuotaOrAuthError(err)) {
      openaiDisabledUntil = Date.now() + 10 * 60 * 1000;
      console.warn('OpenAI unavailable (quota/auth), switching to free mode for 10m:', err.message);
    }
    throw err;
  }
  return response;
}

function cleanName(ext) {
  return `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
}

function ratioDimensions(ratio) {
  if (ratio === '16:9') return { w: 1280, h: 720, scaleW: 1920, scaleH: 1080, oai: '1536x1024' };
  if (ratio === '1:1') return { w: 720, h: 720, scaleW: 1080, scaleH: 1080, oai: '1024x1024' };
  return { w: 720, h: 1280, scaleW: 1080, scaleH: 1920, oai: '1024x1536' };
}

function extractJsonObject(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(trimmed); } catch {}
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(trimmed.slice(start, end + 1)); } catch {}
  }
  return null;
}

// Built-in Arabic scene planner guarantees /api/script always succeeds even if external APIs are rate-limited.
function buildLocalArabicScript({ prompt, projectName, style, seconds }) {
  const topic = prompt.trim();
  const dur = Math.max(3, Math.min(12, Number(seconds) || 5));
  const styleLabel = {
    collage: 'كولاج ورقي فني',
    cinematic: 'إضاءة سينمائية دافئة وعمق مجال',
    podcast: 'تصوير نظيف بأسلوب البودكاست',
    social: 'إيقاع سريع ومناسب للسوشيال ميديا',
  }[style] || 'إخراج سينمائي احترافي';
  const scenes = [
    {
      title: 'الافتتاحية المشوّقة',
      description: `لقطة افتتاحية قريبة تقدّم ${topic} بأسلوب ${styleLabel} مع حركة كاميرا بطيئة وجذابة.`,
      narration: `البداية دائمًا تصنع الفرق… تعرّف على ${topic}.`,
      duration: dur,
      image_prompt: `Establishing cinematic close-up shot showcasing ${topic}, golden warm lighting, shallow depth of field, high detail, photorealistic`,
    },
    {
      title: 'التفاصيل الأساسية',
      description: `انتقال سلس إلى تفاصيل ${topic} من زاوية جانبية تبرز الملمس والعناصر المميزة.`,
      narration: `كل تفصيلة هنا مصممة بعناية لتمنحك تجربة استثنائية.`,
      duration: dur,
      image_prompt: `Macro detail shot highlighting textures and craftsmanship of ${topic}, dramatic studio lighting, ultra crisp`,
    },
    {
      title: 'المشهد المحوري',
      description: `لقطة متوسطة ديناميكية تُظهر ${topic} في لحظة التفاعل الواقعي بأجواء غنية ومتناسقة.`,
      narration: `الجمال الحقيقي يظهر عندما تجتمع الفكرة بالإحساس في لحظة واحدة.`,
      duration: dur,
      image_prompt: `Dynamic mid-shot of ${topic} in atmospheric environment, natural motion feel, moody rich colors, cinema lens`,
    },
    {
      title: 'الخاتمة والدعوة للمتابعة',
      description: `لقطة ختامية واسعة ومرتبة لـ ${topic} مع مساحة هادئة لعنوان المشروع: ${projectName}.`,
      narration: `${projectName}… اجعل قصتك تستحق المشاهدة.`,
      duration: dur,
      image_prompt: `Clean hero closing wide shot of ${topic}, minimalist composition with soft glowing backdrop, editorial quality`,
    },
  ];
  return {
    title: projectName || topic.slice(0, 40),
    full_script: scenes.map((s) => s.narration).join(' '),
    scenes,
  };
}

async function generateFreeScript({ prompt, projectName, ratio, style, seconds }) {
  const dur = Math.max(3, Math.min(12, Number(seconds) || 5));
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16_000);
    const r = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        jsonMode: true,
        messages: [
          {
            role: 'system',
            content: `أنت كاتب ومخرج فيديو داخل Talha AI Studio. أعد JSON صالحاً فقط دون Markdown بهذا الشكل: {"title":"...","full_script":"...","scenes":[{"title":"...","description":"وصف بصري","narration":"تعليق صوتي قصير","duration":${dur},"image_prompt":"English visual prompt"}]}. أنشئ 4 مشاهد بالعربية الفصحى السلسة.`,
          },
          {
            role: 'user',
            content: `اسم المشروع: ${projectName}\nالأبعاد: ${ratio}\nالنمط: ${style}\nالفكرة: ${prompt}\nأعد النتيجة بصيغة JSON فقط.`,
          },
        ],
      }),
    });
    clearTimeout(timer);
    if (r.ok) {
      const text = await r.text();
      const parsed = extractJsonObject(text);
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        return { result: parsed, notice: 'تم إنشاء السيناريو بالذكاء المجاني (Pollinations AI).' };
      }
    }
  } catch {}
  return {
    result: buildLocalArabicScript({ prompt, projectName, style, seconds: dur }),
    notice: 'تم إنشاء السيناريو بالمولّد العربي المدمج المجاني (دون الحاجة لرصيد OpenAI).',
  };
}

function splitTtsChunks(text, maxLen = 175) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[.!؟،؛:\n])\s+/).filter(Boolean);
  const chunks = [];
  let current = '';
  for (const part of sentences) {
    if (part.length > maxLen) {
      if (current) { chunks.push(current); current = ''; }
      const words = part.split(' ');
      for (const word of words) {
        if ((current + ' ' + word).trim().length > maxLen) {
          if (current) chunks.push(current);
          current = word.slice(0, maxLen);
        } else {
          current = (current + ' ' + word).trim();
        }
      }
      continue;
    }
    if ((current + ' ' + part).trim().length > maxLen) {
      if (current) chunks.push(current);
      current = part;
    } else {
      current = (current + ' ' + part).trim();
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 10);
}

async function synthesizeFreeArabicVoice(text) {
  const chunks = splitTtsChunks(text);
  if (!chunks.length) throw new Error('النص فارغ.');
  const buffers = [];
  for (const chunk of chunks) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=ar&client=tw-ob&q=${encodeURIComponent(chunk)}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TalhaAIStudio/5.2)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!r.ok) throw new Error(`تعذر توليد الصوت المجاني (HTTP ${r.status}).`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length) throw new Error('استجابة الصوت المجاني فارغة.');
    buffers.push(buf);
  }
  return Buffer.concat(buffers);
}

async function fetchFreePollinationsImage(prompt, ratio) {
  const { w, h } = ratioDimensions(ratio);
  const seed = Math.floor(Math.random() * 1_000_000);
  const enhancedPrompt = `${prompt.trim()}, cinematic lighting, high quality, detailed`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=${w}&height=${h}&nologo=true&seed=${seed}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);
  try {
    const r = await fetch(url, { signal: controller.signal });
    if (r.status === 402 || r.status === 429) {
      const retryAfter = Number(r.headers.get('retry-after') || 30);
      const err = new Error(`الخدمة المجانية للصور مشغولة حاليًا. انتظر حوالي ${Math.max(5, Math.ceil(retryAfter))} ثانية ثم أعد المحاولة.`);
      err.status = 429;
      throw err;
    }
    if (!r.ok) {
      const err = new Error(`تعذر توليد الصورة المجانية (HTTP ${r.status}).`);
      err.status = 502;
      throw err;
    }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) {
      const err = new Error('أعاد مولّد الصور المجاني استجابة غير متوقعة.');
      err.status = 502;
      throw err;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const ext = ct.includes('png') ? 'png' : 'jpg';
    return { buf, ext };
  } finally {
    clearTimeout(timer);
  }
}

// Writes a smooth cinematic gradient PPM image (zero font/external dependencies) as fallback video frame.
async function writeGradientFramePpm(targetPath, w, h, seed = 0) {
  const palettes = [
    [[24, 19, 46], [92, 62, 168], [22, 24, 38]],
    [[14, 34, 42], [46, 162, 148], [16, 22, 32]],
    [[44, 24, 16], [198, 128, 52], [24, 18, 22]],
    [[42, 18, 36], [186, 76, 124], [20, 18, 30]],
  ];
  const [c1, c2, c3] = palettes[Math.abs(seed) % palettes.length];
  const outW = 360;
  const outH = Math.max(200, Math.round(outW * (h / w)));
  const header = Buffer.from(`P6\n${outW} ${outH}\n255\n`, 'ascii');
  const pixels = Buffer.alloc(outW * outH * 3);
  let p = 0;
  for (let y = 0; y < outH; y++) {
    const ny = y / (outH - 1);
    for (let x = 0; x < outW; x++) {
      const nx = x / (outW - 1);
      const dx = nx - 0.5;
      const dy = ny - 0.42;
      const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 1.45);
      const g2 = glow * glow;
      const mix = ny;
      const r = Math.min(255, Math.round(c1[0] * (1 - mix) + c3[0] * mix + (c2[0] - c1[0]) * g2 * 0.72));
      const g = Math.min(255, Math.round(c1[1] * (1 - mix) + c3[1] * mix + (c2[1] - c1[1]) * g2 * 0.72));
      const b = Math.min(255, Math.round(c1[2] * (1 - mix) + c3[2] * mix + (c2[2] - c1[2]) * g2 * 0.72));
      pixels[p++] = r;
      pixels[p++] = g;
      pixels[p++] = b;
    }
  }
  await fs.writeFile(targetPath, Buffer.concat([header, pixels]));
}

async function findRecentGeneratedImage(maxAgeMs = 15 * 60 * 1000) {
  try {
    const entries = await fs.readdir(generatedDir, { withFileTypes: true });
    const candidates = [];
    for (const entry of entries) {
      if (!entry.isFile() || !/\.(png|jpg|jpeg)$/i.test(entry.name)) continue;
      const full = path.join(generatedDir, entry.name);
      const stat = await fs.stat(full);
      if (Date.now() - stat.mtimeMs <= maxAgeMs) candidates.push({ full, mtimeMs: stat.mtimeMs });
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return candidates[0]?.full || null;
  } catch {
    return null;
  }
}

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  configured: true,
  openaiConfigured: Boolean(API_KEY) && !FORCE_FREE,
  freeModeReady: true,
  authRequired: Boolean(APP_PASSWORD),
  productionReady: !IS_PROD || Boolean(APP_PASSWORD) || ALLOW_UNAUTHENTICATED,
  services: ['script', 'image', 'voice', 'video'],
}));

app.use(requireAuth);
app.use('/api', rateLimit);
app.use('/generated', express.static(generatedDir, { maxAge: '1h' }));
app.use(express.static(path.join(__dirname, 'studio')));

app.post('/api/script', async (req, res) => {
  try {
    const { prompt, projectName = 'مشروع Talha', ratio = '9:16', style = 'cinematic', seconds = 5 } = req.body || {};
    if (typeof prompt !== 'string' || !prompt.trim()) return res.status(400).json({ error: 'أدخل فكرة المشروع.' });
    if (canTryOpenAI()) {
      try {
        const instruction = `أنت كاتب ومخرج فيديو داخل Talha AI Studio. أعد JSON صالحاً فقط دون Markdown بهذا الشكل: {"title":"...","full_script":"...","scenes":[{"title":"...","description":"وصف بصري دقيق","narration":"التعليق الصوتي","duration":${Number(seconds) || 5},"image_prompt":"وصف توليد الصورة باللغة الإنجليزية"}]}. أنشئ 4 إلى 8 مشاهد مناسبة. اكتب بالعربية الفصحى السلسة أو باللهجة التي يطلبها المستخدم. اجعل كل مشهد قابلاً للتنفيذ بصرياً، وتجنب اختراع حقائق عن المنتج.`;
        const r = await openaiApi('/responses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: process.env.AI_TEXT_MODEL || 'gpt-6.3-astra',
            instructions: instruction,
            input: `اسم المشروع: ${projectName}\nالأبعاد: ${ratio}\nالنمط: ${style}\nالفكرة: ${prompt}\n\nأعد النتيجة بصيغة JSON صالحة فقط.`,
            text: { format: { type: 'json_object' } },
            store: false,
          }),
        });
        const data = await r.json();
        const output = data.output_text || data.output?.flatMap((x) => x.content || []).find((x) => x.type === 'output_text')?.text;
        if (output) {
          let result;
          try { result = JSON.parse(output); } catch { result = output; }
          return res.json({ result, notice: 'تم إنشاء السيناريو عبر OpenAI.' });
        }
      } catch (e) {
        console.warn('OpenAI script fallback to free mode:', e.message);
      }
    }
    const free = await generateFreeScript({ prompt, projectName, ratio, style, seconds });
    return res.json(free);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.post('/api/image', async (req, res) => {
  try {
    const { prompt, ratio = '9:16' } = req.body || {};
    if (typeof prompt !== 'string' || !prompt.trim()) return res.status(400).json({ error: 'أدخل وصف الصورة.' });
    if (canTryOpenAI()) {
      try {
        const { oai } = ratioDimensions(ratio);
        const r = await openaiApi('/responses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: process.env.AI_TEXT_MODEL || 'gpt-6.3-astra',
            input: `Create one polished, high quality image for a ${ratio} video frame. ${prompt}`,
            tools: [{ type: 'image_generation', model: process.env.AI_IMAGE_MODEL || 'gpt-image-2.5-sunburst', size: oai }],
            store: false,
          }),
        });
        const data = await r.json();
        const item = data.output?.find((x) => x.type === 'image_generation_call' && x.result);
        if (item) {
          const name = cleanName('png');
          await fs.writeFile(path.join(generatedDir, name), Buffer.from(item.result, 'base64'));
          return res.json({ url: `/generated/${name}`, notice: 'تم توليد الصورة عبر OpenAI.' });
        }
      } catch (e) {
        console.warn('OpenAI image fallback to free mode:', e.message);
      }
    }
    const { buf, ext } = await fetchFreePollinationsImage(prompt, ratio);
    const name = cleanName(ext);
    await fs.writeFile(path.join(generatedDir, name), buf);
    return res.json({ url: `/generated/${name}`, notice: 'تم توليد الصورة مجانًا عبر Pollinations AI.' });
  } catch (e) {
    res.status(e.status || 502).json({ error: e.message });
  }
});

app.post('/api/voice', async (req, res) => {
  try {
    const { text, voice = 'marin' } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ error: 'أدخل نص التعليق الصوتي.' });
    if (text.length > 4000) return res.status(400).json({ error: 'النص طويل جداً؛ قسّمه إلى مقاطع أقصر.' });
    if (canTryOpenAI()) {
      try {
        const r = await openaiApi('/audio/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: process.env.AI_TTS_MODEL || 'gpt-4o-mini-tts',
            voice,
            input: text,
            instructions: 'Speak clearly and naturally in Arabic. Use expressive but professional narration.',
            response_format: 'mp3',
          }),
        });
        const name = cleanName('mp3');
        await fs.writeFile(path.join(generatedDir, name), Buffer.from(await r.arrayBuffer()));
        return res.json({ url: `/generated/${name}`, notice: 'صوت مولّد بالذكاء الاصطناعي (OpenAI).' });
      } catch (e) {
        console.warn('OpenAI voice fallback to free mode:', e.message);
      }
    }
    const mp3 = await synthesizeFreeArabicVoice(text);
    const name = cleanName('mp3');
    await fs.writeFile(path.join(generatedDir, name), mp3);
    return res.json({ url: `/generated/${name}`, notice: 'تم إنشاء التعليق الصوتي العربي مجانًا.' });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

const videoJobs = new Map();
let activeVideoRenders = 0;

async function runFreeVideoJob(jobId, { prompt, voiceText, seconds, ratio, imageUrl }) {
  const job = videoJobs.get(jobId);
  if (!job) return;
  const tempFiles = [];
  try {
    job.status = 'in_progress';
    job.stage = 'جارٍ تجهيز صورة المشهد…';
    const { w, h, scaleW, scaleH } = ratioDimensions(ratio);
    const duration = Math.min(16, Math.max(4, Number(seconds) || 8));

    let framePath = null;
    let sourceLabel = 'صورة مولّدة مجانًا';
    if (typeof imageUrl === 'string' && imageUrl.startsWith('/generated/')) {
      const safeBase = path.basename(imageUrl);
      const candidate = path.join(generatedDir, safeBase);
      try {
        await fs.access(candidate);
        framePath = candidate;
        sourceLabel = 'الصورة المحددة من المشروع';
      } catch {}
    }
    if (!framePath) {
      try {
        const { buf, ext } = await fetchFreePollinationsImage(prompt, ratio);
        const imgName = cleanName(ext);
        framePath = path.join(generatedDir, imgName);
        await fs.writeFile(framePath, buf);
      } catch (imgErr) {
        console.warn('Video image fetch fell back:', imgErr.message);
        const recent = await findRecentGeneratedImage();
        if (recent) {
          framePath = recent;
          sourceLabel = 'آخر صورة مولّدة في الاستوديو';
        } else {
          const ppm = path.join(generatedDir, cleanName('ppm'));
          await writeGradientFramePpm(ppm, w, h, prompt.length);
          framePath = ppm;
          tempFiles.push(ppm);
          sourceLabel = 'خلفية سينمائية متدرجة';
        }
      }
    }

    let audioPath = null;
    const narration = (voiceText || prompt || '').trim().slice(0, 600);
    if (narration) {
      job.stage = 'جارٍ إنشاء التعليق الصوتي العربي…';
      try {
        const mp3 = await synthesizeFreeArabicVoice(narration);
        audioPath = path.join(generatedDir, cleanName('mp3'));
        await fs.writeFile(audioPath, mp3);
        tempFiles.push(audioPath);
      } catch (ttsErr) {
        console.warn('Video TTS skipped:', ttsErr.message);
      }
    }

    job.stage = 'جارٍ إخراج فيديو MP4 عبر FFmpeg…';
    const outName = cleanName('mp4');
    const outPath = path.join(generatedDir, outName);
    const fps = 25;
    const totalFrames = duration * fps;
    const fadeOutStart = Math.max(0.5, duration - 0.6).toFixed(2);
    const vf = [
      `scale=${scaleW}:${scaleH}:force_original_aspect_ratio=increase`,
      `crop=${scaleW}:${scaleH}`,
      `zoompan=z='min(zoom+0.0012,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${w}x${h}:fps=${fps}`,
      `fade=t=in:st=0:d=0.45`,
      `fade=t=out:st=${fadeOutStart}:d=0.55`,
    ].join(',');

    const args = ['-y', '-i', framePath];
    if (audioPath) {
      args.push('-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-af', 'apad', '-c:a', 'aac', '-b:a', '96k');
    } else {
      args.push('-an');
    }
    args.push(
      '-t', String(duration),
      '-vf', vf,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '25',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      outPath,
    );

    await execFileAsync('ffmpeg', args, { timeout: 90_000 });
    job.status = 'completed';
    job.url = `/generated/${outName}`;
    job.notice = `تم إنشاء فيديو MP4 مجانًا (${sourceLabel}${audioPath ? ' + تعليق صوتي عربي' : ''}).`;
  } catch (err) {
    console.error('Free video job failed:', err);
    job.status = 'failed';
    job.error = err.code === 'ENOENT'
      ? 'FFmpeg غير مثبّت على الخادم لإخراج الفيديو.'
      : `تعذر إنشاء الفيديو: ${err.message}`;
  } finally {
    activeVideoRenders = Math.max(0, activeVideoRenders - 1);
    for (const f of tempFiles) await fs.unlink(f).catch(() => {});
  }
}

app.post('/api/video', async (req, res) => {
  try {
    const { prompt, voiceText, seconds = 8, ratio = '9:16', imageUrl } = req.body || {};
    if (typeof prompt !== 'string' || !prompt.trim()) return res.status(400).json({ error: 'أدخل وصف الفيديو.' });
    if (activeVideoRenders >= 2) {
      return res.status(429).json({ error: 'يوجد فيديو قيد الإنشاء حاليًا. انتظر بضع ثوانٍ ثم حاول مجددًا.' });
    }
    const id = `vid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    videoJobs.set(id, { status: 'queued', stage: 'بدأ تجهيز الفيديو المجاني…', url: null, createdAt: Date.now() });
    // Prune stale job metadata
    for (const [k, v] of videoJobs) {
      if (Date.now() - v.createdAt > 60 * 60 * 1000) videoJobs.delete(k);
    }
    activeVideoRenders += 1;
    setImmediate(() => void runFreeVideoJob(id, { prompt: prompt.trim(), voiceText, seconds, ratio, imageUrl }));
    return res.json({ id, status: 'queued' });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.get('/api/video/:id', (req, res) => {
  const id = req.params.id;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'معرّف الفيديو غير صالح.' });
  const job = videoJobs.get(id);
  if (!job) return res.status(404).json({ status: 'failed', error: 'لم يتم العثور على مهمة الفيديو.' });
  if (job.status === 'failed') return res.json({ status: 'failed', error: job.error || 'فشل توليد الفيديو.' });
  if (job.status === 'completed') return res.json({ status: 'completed', url: job.url, notice: job.notice });
  return res.json({ status: job.status, stage: job.stage || 'قيد التنفيذ…' });
});

const MAX_UPLOAD_BYTES = 80 * 1024 * 1024;
const MAX_EDIT_SECONDS = 120;
const editJobs = new Map();
let activeEditRenders = 0;

const STYLE_GRADES = {
  cinematic: 'eq=contrast=1.10:saturation=1.12:brightness=-0.02,colorbalance=rs=0.05:gs=0.01:bs=-0.04:rh=0.04:bh=-0.03,vignette=PI/5',
  collage: 'eq=contrast=1.08:saturation=0.92:brightness=0.02,colorbalance=rs=0.06:gs=0.03:bs=-0.05,vignette=PI/4.5',
  podcast: 'eq=contrast=1.05:saturation=1.04:brightness=0.02,unsharp=3:3:0.5',
  social: 'eq=contrast=1.14:saturation=1.24:brightness=0.02,unsharp=3:3:0.6',
};

async function probeVideo(filePath) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ], { timeout: 20_000 });
  const info = JSON.parse(stdout);
  const videoStream = (info.streams || []).find((s) => s.codec_type === 'video');
  const audioStream = (info.streams || []).find((s) => s.codec_type === 'audio');
  if (!videoStream) throw new Error('الملف المرفوع لا يحتوي على مسار فيديو صالح.');
  const rawDuration = Number(info.format?.duration || videoStream.duration || 0);
  if (!Number.isFinite(rawDuration) || rawDuration < 0.3) {
    throw new Error('مدة الفيديو قصيرة جداً أو غير مقروءة.');
  }
  return {
    duration: rawDuration,
    cappedDuration: Math.min(rawDuration, MAX_EDIT_SECONDS),
    wasCapped: rawDuration > MAX_EDIT_SECONDS,
    hasAudio: Boolean(audioStream),
    width: Number(videoStream.width || 0),
    height: Number(videoStream.height || 0),
  };
}

async function detectKeepSegments(filePath, duration) {
  const res = await execFileAsync('ffmpeg', [
    '-hide_banner',
    '-t', String(duration),
    '-i', filePath,
    '-af', 'silencedetect=noise=-32dB:d=0.65',
    '-f', 'null',
    '-',
  ], { timeout: 45_000, maxBuffer: 8 * 1024 * 1024 }).catch((err) => ({ stderr: err.stderr || '' }));
  const log = res.stderr || '';
  const silences = [];
  let curStart = null;
  for (const line of log.split('\n')) {
    const sm = line.match(/silence_start:\s*([0-9.]+)/);
    if (sm) curStart = Number(sm[1]);
    const em = line.match(/silence_end:\s*([0-9.]+)/);
    if (em && curStart !== null) {
      silences.push([curStart, Number(em[1])]);
      curStart = null;
    }
  }
  if (curStart !== null) silences.push([curStart, duration]);
  if (!silences.length) return { segments: [[0, duration]], removed: 0, cuts: 0 };

  const pad = 0.12;
  const rawKeep = [];
  let cursor = 0;
  for (const [sStart, sEnd] of silences) {
    const keepEnd = Math.min(duration, sStart + pad);
    if (keepEnd - cursor > 0.18) rawKeep.push([Math.max(0, cursor), keepEnd]);
    cursor = Math.max(cursor, sEnd - pad);
  }
  if (duration - cursor > 0.18) rawKeep.push([cursor, duration]);

  // Merge overlapping/tiny-gap intervals
  const merged = [];
  for (const seg of rawKeep) {
    const prev = merged[merged.length - 1];
    if (prev && seg[0] - prev[1] < 0.15) prev[1] = Math.max(prev[1], seg[1]);
    else merged.push([...seg]);
  }
  if (!merged.length) return { segments: [[0, duration]], removed: 0, cuts: 0 };

  // Keep up to 20 longest segments chronologically so filtergraph stays fast on limited RAM
  let chosen = merged;
  if (chosen.length > 20) {
    chosen = [...merged]
      .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
      .slice(0, 20)
      .sort((a, b) => a[0] - b[0]);
  }
  const kept = chosen.reduce((sum, [a, b]) => sum + (b - a), 0);
  const removed = Math.max(0, duration - kept);
  if (removed < 0.6 || kept < 1.0) {
    return { segments: [[0, duration]], removed: 0, cuts: 0 };
  }
  return { segments: chosen, removed, cuts: silences.length };
}

async function runAutoEditJob(jobId, inputPath, opts) {
  const job = editJobs.get(jobId);
  if (!job) return;
  const tempFiles = [inputPath];
  try {
    job.status = 'in_progress';
    job.stage = 'جارٍ تحليل الفيديو والصوت…';
    const meta = await probeVideo(inputPath);
    const { w, h } = ratioDimensions(opts.ratio);
    const speed = [1, 1.15, 1.25].includes(Number(opts.speed)) ? Number(opts.speed) : 1;
    const style = STYLE_GRADES[opts.style] ? opts.style : 'social';
    const fit = opts.fit === 'blur' ? 'blur' : 'cover';

    let segments = [[0, meta.cappedDuration]];
    let removedSeconds = 0;
    let silenceCuts = 0;
    if (opts.cutSilence && meta.hasAudio) {
      job.stage = 'جارٍ اكتشاف وقفات الصمت وقصها تلقائيًا…';
      try {
        const detected = await detectKeepSegments(inputPath, meta.cappedDuration);
        segments = detected.segments;
        removedSeconds = detected.removed;
        silenceCuts = detected.cuts;
      } catch (detErr) {
        console.warn('Silence detection skipped:', detErr.message);
      }
    }

    const activeDuration = segments.reduce((sum, [a, b]) => sum + (b - a), 0);
    const outDuration = Math.max(0.5, activeDuration / speed);
    const fadeOutStart = Math.max(0.15, outDuration - 0.45).toFixed(2);
    const afadeOutStart = Math.max(0.15, outDuration - 0.40).toFixed(2);

    job.stage = silenceCuts > 0
      ? `تم رصد ${silenceCuts} وقفة صمت — جارٍ المونتاج والتلوين وتحسين الصوت…`
      : 'جارٍ تطبيق الألوان والمونتاج وتحسين الصوت…';

    const graphParts = [];
    let vLabel = 'vbase';
    let aLabel = 'abase';

    if (segments.length > 1) {
      const concatInputs = [];
      segments.forEach(([s, e], i) => {
        graphParts.push(`[0:v]trim=start=${s.toFixed(3)}:end=${e.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`);
        if (meta.hasAudio) {
          graphParts.push(`[0:a]atrim=start=${s.toFixed(3)}:end=${e.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`);
          concatInputs.push(`[v${i}][a${i}]`);
        } else {
          concatInputs.push(`[v${i}]`);
        }
      });
      if (meta.hasAudio) {
        graphParts.push(`${concatInputs.join('')}concat=n=${segments.length}:v=1:a=1[${vLabel}][${aLabel}]`);
      } else {
        graphParts.push(`${concatInputs.join('')}concat=n=${segments.length}:v=1:a=0[${vLabel}]`);
      }
    } else {
      const [s, e] = segments[0];
      graphParts.push(`[0:v]trim=start=${s.toFixed(3)}:end=${e.toFixed(3)},setpts=PTS-STARTPTS[${vLabel}]`);
      if (meta.hasAudio) {
        graphParts.push(`[0:a]atrim=start=${s.toFixed(3)}:end=${e.toFixed(3)},asetpts=PTS-STARTPTS[${aLabel}]`);
      }
    }

    if (fit === 'blur') {
      graphParts.push(`[${vLabel}]split[vbg0][vfg0]`);
      graphParts.push(`[vbg0]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=18:3,eq=brightness=-0.12[vbg]`);
      graphParts.push(`[vfg0]scale=${w}:${h}:force_original_aspect_ratio=decrease[vfg]`);
      graphParts.push(`[vbg][vfg]overlay=(W-w)/2:(H-h)/2,setsar=1[vfit]`);
    } else {
      graphParts.push(`[${vLabel}]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1[vfit]`);
    }

    const vPost = [STYLE_GRADES[style]];
    if (speed !== 1) vPost.push(`setpts=PTS/${speed}`);
    vPost.push('fade=t=in:st=0:d=0.35', `fade=t=out:st=${fadeOutStart}:d=0.45`, 'format=yuv420p');
    graphParts.push(`[vfit]${vPost.join(',')}[vout]`);

    if (meta.hasAudio) {
      const aPost = [];
      if (opts.enhanceAudio) {
        aPost.push('highpass=f=80', 'acompressor=threshold=-20dB:ratio=3:attack=15:release=180', 'loudnorm=I=-16:TP=-1.5:LRA=11');
      }
      if (speed !== 1) aPost.push(`atempo=${speed}`);
      aPost.push('afade=t=in:st=0:d=0.25', `afade=t=out:st=${afadeOutStart}:d=0.40`);
      graphParts.push(`[${aLabel}]${aPost.join(',')}[aout]`);
    }

    const filterScriptPath = path.join(generatedDir, cleanName('ffscript'));
    await fs.writeFile(filterScriptPath, graphParts.join(';\n'), 'utf8');
    tempFiles.push(filterScriptPath);

    const outName = cleanName('mp4');
    const outPath = path.join(generatedDir, outName);
    const args = [
      '-y',
      '-hide_banner',
      '-i', inputPath,
      '-filter_complex_script', filterScriptPath,
      '-map', '[vout]',
    ];
    if (meta.hasAudio) {
      args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000');
    } else {
      args.push('-an');
    }
    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '24',
      '-pix_fmt', 'yuv420p',
      '-threads', '2',
      '-movflags', '+faststart',
      outPath,
    );

    await execFileAsync('ffmpeg', args, { timeout: 150_000, maxBuffer: 8 * 1024 * 1024 });

    const styleNames = {
      cinematic: 'سينمائي',
      social: 'سوشيال ميديا',
      podcast: 'بودكاست',
      collage: 'كولاج كلاسيكي',
    };
    const notes = [
      `المدة: ${meta.duration.toFixed(1)} ث ← ${outDuration.toFixed(1)} ث`,
      removedSeconds > 0 ? `تم قص ${removedSeconds.toFixed(1)} ث من الصمت` : 'بدون وقفات صمت طويلة',
      `الأسلوب: ${styleNames[style]}`,
      `الأبعاد: ${opts.ratio} (${fit === 'blur' ? 'خلفية ضبابية' : 'ملء الشاشة'})`,
    ];
    if (speed !== 1) notes.push(`السرعة: ${speed}x`);
    if (opts.enhanceAudio && meta.hasAudio) notes.push('تم تنظيف وموازنة الصوت (-16 LUFS)');
    if (meta.wasCapped) notes.push(`عولجت أول ${MAX_EDIT_SECONDS} ثانية`);

    job.status = 'completed';
    job.url = `/generated/${outName}`;
    job.summary = notes.join(' · ');
    job.notice = 'اكتمل المونتاج التلقائي! الفيديو جاهز للمعاينة والتحميل.';
  } catch (err) {
    console.error('Auto-edit job failed:', err);
    job.status = 'failed';
    job.error = err.code === 'ENOENT'
      ? 'FFmpeg غير مثبّت على الخادم لإجراء المونتاج.'
      : `تعذر مونتاج الفيديو: ${err.message}`;
  } finally {
    activeEditRenders = Math.max(0, activeEditRenders - 1);
    for (const f of tempFiles) await fs.unlink(f).catch(() => {});
  }
}

app.post('/api/auto-edit', (req, res) => {
  if (activeEditRenders >= 2) {
    return res.status(429).json({ error: 'يوجد فيديو قيد المونتاج حاليًا. انتظر قليلًا ثم أعد المحاولة.' });
  }
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > MAX_UPLOAD_BYTES) {
    return res.status(413).json({ error: 'حجم الفيديو أكبر من الحد المسموح (80 ميجابايت).' });
  }

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  const ext = contentType.includes('quicktime') ? 'mov'
    : contentType.includes('webm') ? 'webm'
      : 'mp4';
  const inputPath = path.join(generatedDir, `in-${cleanName(ext)}`);
  const out = createWriteStream(inputPath);
  let bytes = 0;
  let aborted = false;

  const fail = (status, message) => {
    if (aborted) return;
    aborted = true;
    out.destroy();
    void fs.unlink(inputPath).catch(() => {});
    if (!res.headersSent) res.status(status).json({ error: message });
  };

  req.on('data', (chunk) => {
    if (aborted) return;
    bytes += chunk.length;
    if (bytes > MAX_UPLOAD_BYTES) {
      fail(413, 'حجم الفيديو أكبر من الحد المسموح (80 ميجابايت).');
      req.destroy();
    }
  });
  req.on('error', () => fail(400, 'انقطع رفع الفيديو. حاول مجددًا.'));
  out.on('error', () => fail(500, 'تعذر حفظ الفيديو المرفوع على الخادم.'));

  req.pipe(out);
  out.on('finish', () => {
    if (aborted) return;
    if (bytes < 1024) {
      return fail(400, 'اختر ملف فيديو صالحًا أولًا.');
    }
    const id = `edit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const opts = {
      style: String(req.query.style || 'social'),
      ratio: String(req.query.ratio || '9:16'),
      fit: String(req.query.fit || 'cover'),
      speed: Number(req.query.speed || 1),
      cutSilence: req.query.cutSilence !== '0',
      enhanceAudio: req.query.enhanceAudio !== '0',
    };
    editJobs.set(id, { status: 'queued', stage: 'تم رفع الفيديو — جارٍ بدء المونتاج التلقائي…', url: null, createdAt: Date.now() });
    for (const [k, v] of editJobs) {
      if (Date.now() - v.createdAt > 60 * 60 * 1000) editJobs.delete(k);
    }
    activeEditRenders += 1;
    setImmediate(() => void runAutoEditJob(id, inputPath, opts));
    return res.json({ id, status: 'queued' });
  });
});

app.get('/api/auto-edit/:id', (req, res) => {
  const id = req.params.id;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).json({ error: 'معرّف المهمة غير صالح.' });
  const job = editJobs.get(id);
  if (!job) return res.status(404).json({ status: 'failed', error: 'لم يتم العثور على مهمة المونتاج.' });
  if (job.status === 'failed') return res.json({ status: 'failed', error: job.error || 'فشل المونتاج.' });
  if (job.status === 'completed') {
    return res.json({ status: 'completed', url: job.url, summary: job.summary, notice: job.notice });
  }
  return res.json({ status: job.status, stage: job.stage || 'قيد المعالجة…' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Talha AI Studio listening on http://localhost:${PORT}`);
  if (IS_PROD && !APP_PASSWORD && !ALLOW_UNAUTHENTICATED) {
    console.warn('WARNING: NODE_ENV=production without APP_PASSWORD. AI endpoints (/api/*) are disabled until APP_PASSWORD is set.');
  }
});
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
