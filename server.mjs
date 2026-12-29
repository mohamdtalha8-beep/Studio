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
const API_KEY=process.env.OPENAI_API_KEY;
const BASE='https://api.openai.com/v1';
const generatedDir=path.join(__dirname,'generated');
await fs.mkdir(generatedDir,{recursive:true});
app.use(express.json({limit:'2mb'}));
app.use('/generated',express.static(generatedDir,{maxAge:'1h'}));
app.use(express.static(path.join(__dirname,'studio')));

function requireKey(_req,res,next){if(!API_KEY)return res.status(503).json({error:'لم يتم إعداد OPENAI_API_KEY. انسخ .env.example إلى .env وأضف مفتاح API على الخادم.'});next()}
async function api(pathname,options={}){
 const response=await fetch(BASE+pathname,{...options,headers:{Authorization:`Bearer ${API_KEY}`,...(options.headers||{})}});
 if(!response.ok){const body=await response.text();let message=body;try{message=JSON.parse(body).error?.message||body}catch{};throw new Error(`OpenAI API (${response.status}): ${message.slice(0,700)}`)}
 return response;
}
function cleanName(ext){return `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`}
app.get('/api/health',(_req,res)=>res.json({ok:true,configured:Boolean(API_KEY),services:['script','image','voice','video']}));

app.post('/api/script',requireKey,async(req,res)=>{
 try{
  const {prompt,projectName='مشروع Talha',ratio='9:16',style='cinematic',seconds=5}=req.body||{};
  if(typeof prompt!=='string'||!prompt.trim())return res.status(400).json({error:'أدخل فكرة المشروع.'});
  const instruction=`أنت كاتب ومخرج فيديو داخل Talha AI Studio. أعد JSON صالحاً فقط دون Markdown بهذا الشكل: {"title":"...","full_script":"...","scenes":[{"title":"...","description":"وصف بصري دقيق","narration":"التعليق الصوتي","duration":${Number(seconds)||5},"image_prompt":"وصف توليد الصورة باللغة الإنجليزية"}]}. أنشئ 4 إلى 8 مشاهد مناسبة. اكتب بالعربية الفصحى السلسة أو باللهجة التي يطلبها المستخدم. اجعل كل مشهد قابلاً للتنفيذ بصرياً، وتجنب اختراع حقائق عن المنتج.`;
  const r=await api('/responses',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:process.env.AI_TEXT_MODEL||'gpt-6.3-astra',instructions:instruction,input:`اسم المشروع: ${projectName}\nالأبعاد: ${ratio}\nالنمط: ${style}\nالفكرة: ${prompt}`,text:{format:{type:'json_object'}},store:false})});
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
 }catch(e){res.status(502).json({error:e.message})}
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

app.listen(PORT,()=>console.log(`Talha AI Studio listening on http://localhost:${PORT}`));
