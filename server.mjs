import express from 'express';
import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

dotenv.config();
const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express();
const PORT=Number(process.env.PORT||8787);
const IS_PROD=process.env.NODE_ENV==='production';
const API_KEY=process.env.OPENAI_API_KEY;
const APP_USER=process.env.APP_USER||'talha';
const APP_PASSWORD=process.env.APP_PASSWORD||'';
const ALLOW_UNAUTHENTICATED=process.env.ALLOW_UNAUTHENTICATED==='true';
const RATE_LIMIT_WINDOW_MS=Math.max(1000,Number(process.env.RATE_LIMIT_WINDOW_MS||60_000));
const RATE_LIMIT_MAX=Math.max(1,Number(process.env.RATE_LIMIT_MAX||30));
const GENERATED_TTL_HOURS=Math.max(1,Number(process.env.GENERATED_TTL_HOURS||24));
const BASE='https://api.openai.com/v1';
const generatedDir=path.join(__dirname,'generated');
await fs.mkdir(generatedDir,{recursive:true});

app.disable('x-powered-by');
app.set('trust proxy',1);
app.use((_req,res,next)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('X-Frame-Options','DENY');
 next();
});
app.use(express.json({limit:'2mb'}));
app.get('/favicon.ico',(_req,res)=>res.status(204).end());

function sha256(value){return crypto.createHash('sha256').update(String(value)).digest()}
function safeEqual(a,b){return crypto.timingSafeEqual(sha256(a),sha256(b))}
function requireAuth(req,res,next){
 if(!APP_PASSWORD){
  if(IS_PROD&&!ALLOW_UNAUTHENTICATED&&req.path.startsWith('/api/')){
   return res.status(503).json({error:'تم تعطيل واجهة الذكاء الاصطناعي لأن APP_PASSWORD غير مضبوط في بيئة الإنتاج.'});
  }
  return next();
 }
 const header=req.headers.authorization||'';
 if(!header.startsWith('Basic ')){
  res.setHeader('WWW-Authenticate','Basic realm="Talha AI Studio", charset="UTF-8"');
  return res.status(401).send('Authentication required');
 }
 let decoded='';
 try{decoded=Buffer.from(header.slice(6),'base64').toString('utf8')}catch{}
 const sep=decoded.indexOf(':');
 const user=sep>=0?decoded.slice(0,sep):'';
 const pass=sep>=0?decoded.slice(sep+1):'';
 if(!safeEqual(user,APP_USER)||!safeEqual(pass,APP_PASSWORD)){
  res.setHeader('WWW-Authenticate','Basic realm="Talha AI Studio", charset="UTF-8"');
  return res.status(401).send('Invalid credentials');
 }
 return next();
}

const rateBuckets=new Map();
setInterval(()=>{
 const now=Date.now();
 for(const [ip,entry] of rateBuckets){if(entry.resetAt<=now)rateBuckets.delete(ip)}
},RATE_LIMIT_WINDOW_MS).unref();

function rateLimit(req,res,next){
 const now=Date.now();
 const key=req.ip||'unknown';
 let entry=rateBuckets.get(key);
 if(!entry||entry.resetAt<=now){entry={count:0,resetAt:now+RATE_LIMIT_WINDOW_MS};rateBuckets.set(key,entry)}
 entry.count+=1;
 if(entry.count>RATE_LIMIT_MAX){
  res.setHeader('Retry-After',String(Math.ceil((entry.resetAt-now)/1000)));
  return res.status(429).json({error:'تم تجاوز الحد المسموح من الطلبات مؤقتًا. حاول بعد دقيقة.'});
 }
 return next();
}

async function cleanupGenerated(){
 const cutoff=Date.now()-GENERATED_TTL_HOURS*60*60*1000;
 try{
  const entries=await fs.readdir(generatedDir,{withFileTypes:true});
  for(const entry of entries){
   if(!entry.isFile()||entry.name==='.gitkeep')continue;
   const full=path.join(generatedDir,entry.name);
   const stat=await fs.stat(full);
   if(stat.mtimeMs<cutoff)await fs.unlink(full).catch(()=>{});
  }
 }catch{}
}
await cleanupGenerated();
setInterval(()=>void cleanupGenerated(),60*60*1000).unref();

app.get('/api/health',(_req,res)=>res.json({ok:true,configured:Boolean(API_KEY),authRequired:Boolean(APP_PASSWORD),productionReady:!IS_PROD||Boolean(APP_PASSWORD)||ALLOW_UNAUTHENTICATED,services:['script','image','voice','video']}));
app.use(requireAuth);
app.use('/api',rateLimit);
app.use('/generated',express.static(generatedDir,{maxAge:'1h'}));
app.use(express.static(path.join(__dirname,'studio')));

function requireKey(_req,res,next){if(!API_KEY)return res.status(503).json({error:'لم يتم إعداد OPENAI_API_KEY. انسخ .env.example إلى .env وأضف مفتاح API على الخادم.'});next()}
async function api(pathname,options={}){
 const response=await fetch(BASE+pathname,{...options,headers:{Authorization:`Bearer ${API_KEY}`,...(options.headers||{})}});
 if(!response.ok){const body=await response.text();let message=body;try{message=JSON.parse(body).error?.message||body}catch{};throw new Error(`OpenAI API (${response.status}): ${message.slice(0,700)}`)}
 return response;
}
function cleanName(ext){return `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`}

app.post('/api/script',requireKey,async(req,res)=>{
 try{
  const {prompt,projectName='مشروع Talha',ratio='9:16',style='cinematic',seconds=5}=req.body||{};
  if(typeof prompt!=='string'||!prompt.trim())return res.status(400).json({error:'أدخل فكرة المشروع.'});
  const instruction=`أنت كاتب ومخرج فيديو داخل Talha AI Studio. أعد JSON صالحاً فقط دون Markdown بهذا الشكل: {"title":"...","full_script":"...","scenes":[{"title":"...","description":"وصف بصري دقيق","narration":"التعليق الصوتي","duration":${Number(seconds)||5},"image_prompt":"وصف توليد الصورة باللغة الإنجليزية"}]}. أنشئ 4 إلى 8 مشاهد مناسبة. اكتب بالعربية الفصحى السلسة أو باللهجة التي يطلبها المستخدم. اجعل كل مشهد قابلاً للتنفيذ بصرياً، وتجنب اختراع حقائق عن المنتج.`;
  const r=await api('/responses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_TEXT_MODEL||'gpt-6.3-astra',instructions:instruction,input:`اسم المشروع: ${projectName}\nالأبعاد: ${ratio}\nالنمط: ${style}\nالفكرة: ${prompt}\n\nأعد النتيجة بصيغة JSON صالحة فقط.`,text:{format:{type:'json_object'}},store:false})});
  const data=await r.json();const output=data.output_text||data.output?.flatMap(x=>x.content||[]).find(x=>x.type==='output_text')?.text;
  if(!output)throw new Error('لم يرجع النموذج نص السيناريو.');
  let result;try{result=JSON.parse(output)}catch{result=output}
  res.json({result});
 }catch(e){res.status(502).json({error:e.message})}
});

app.post('/api/image',requireKey,async(req,res)=>{
 try{
  const {prompt,ratio='9:16'}=req.body||{};if(typeof prompt!=='string'||!prompt.trim())return res.status(400).json({error:'أدخل وصف الصورة.'});
  const r=await api('/responses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_TEXT_MODEL||'gpt-6.3-astra',input:`Create one polished, high quality image for a ${ratio} video frame. ${prompt}`,tools:[{type:'image_generation',model:process.env.AI_IMAGE_MODEL||'gpt-image-2.5-sunburst',size:ratio==='16:9'?'1536x1024':ratio==='1:1'?'1024x1024':'1024x1536'}],store:false})});
  const data=await r.json();const item=data.output?.find(x=>x.type==='image_generation_call'&&x.result);if(!item)throw new Error('لم يرجع مولّد الصور صورة.');
  const name=cleanName('png');await fs.writeFile(path.join(generatedDir,name),Buffer.from(item.result,'base64'));res.json({url:`/generated/${name}`});
 }catch(e){res.status(502).json({error:e.message})}
});

app.post('/api/voice',requireKey,async(req,res)=>{
 try{
  const {text,voice='marin'}=req.body||{};if(typeof text!=='string'||!text.trim())return res.status(400).json({error:'أدخل نص التعليق الصوتي.'});
  if(text.length>4000)return res.status(400).json({error:'النص طويل جداً؛ قسّمه إلى مقاطع أقصر.'});
  const r=await api('/audio/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_TTS_MODEL||'gpt-4o-mini-tts',voice,input:text,instructions:'Speak clearly and naturally in Arabic. Use expressive but professional narration.',response_format:'mp3'})});
  const name=cleanName('mp3');await fs.writeFile(path.join(generatedDir,name),Buffer.from(await r.arrayBuffer()));res.json({url:`/generated/${name}`,notice:'صوت مولّد بالذكاء الاصطناعي'});
 }catch(e){res.status(502).json({error:e.message})}
});

const videoJobs=new Map();
app.post('/api/video',requireKey,async(req,res)=>{
 try{
  const {prompt,model='sora-2',seconds=8,ratio='9:16'}=req.body||{};if(typeof prompt!=='string'||!prompt.trim())return res.status(400).json({error:'أدخل وصف الفيديو.'});
  const allowedSeconds=[4,8,12,16,20];const duration=allowedSeconds.includes(Number(seconds))?Number(seconds):8;
  const size=ratio==='16:9'?'1280x720':ratio==='1:1'?'1024x1024':'720x1280';
  const r=await api('/videos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:model==='sora-2-pro'?'sora-2-pro':'sora-2',prompt:prompt.trim(),seconds:duration,size})});
  const data=await r.json();videoJobs.set(data.id,{status:data.status||'queued',url:null});res.json({id:data.id,status:data.status||'queued'});
 }catch(e){
  if(/\(404\)|\(410\)/.test(e.message)){
   return res.status(410).json({error:'خدمة OpenAI Sora API (/v1/videos) أُوقفت رسميًا في 24 سبتمبر 2026 ولم تعد متاحة. استخدم «كتابة السيناريو» و«توليد صورة» و«تعليق صوتي»، أو اربط مزوّد فيديو بديل (مثل Veo أو Runway أو Kling).'});
  }
  res.status(502).json({error:e.message});
 }
});
app.get('/api/video/:id',requireKey,async(req,res)=>{
 try{
  const id=req.params.id;if(!/^[a-zA-Z0-9_-]+$/.test(id))return res.status(400).json({error:'معرّف الفيديو غير صالح.'});
  const r=await api('/videos/'+encodeURIComponent(id));const data=await r.json();
  if(data.status==='failed')return res.json({status:'failed',error:data.error?.message||'فشل توليد الفيديو'});
  if(data.status==='completed'){
   const content=await api('/videos/'+encodeURIComponent(id)+'/content');const name=cleanName('mp4');await fs.writeFile(path.join(generatedDir,name),Buffer.from(await content.arrayBuffer()));return res.json({status:'completed',url:`/generated/${name}`});
  }
  res.json({status:data.status||'in_progress',progress:data.progress??null});
 }catch(e){res.status(502).json({error:e.message})}
});

const server=app.listen(PORT,'0.0.0.0',()=>{
 console.log(`Talha AI Studio listening on http://localhost:${PORT}`);
 if(IS_PROD&&!APP_PASSWORD&&!ALLOW_UNAUTHENTICATED){
  console.warn('WARNING: NODE_ENV=production without APP_PASSWORD. AI endpoints (/api/*) are disabled until APP_PASSWORD is set.');
 }
});
for(const sig of ['SIGINT','SIGTERM']){
 process.on(sig,()=>server.close(()=>process.exit(0)));
}

