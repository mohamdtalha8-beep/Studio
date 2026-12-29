const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let toastTimer=[], urls=[], images=[], videoFile=null, audioFile=null, selectedStyle='collage', selectedColor='violet';
const palette={violet:['#c3a9ff','#352d4b'],teal:['#72e1d1','#163b40'],amber:['#f0bd70','#49341f'],rose:['#f29bb6','#4b2639'],mono:['#ffffff','#292929']};
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer[0]);toastTimer[0]=setTimeout(()=>el.classList.remove('show'),3200)}
function fmt(n){return n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'}
function url(file){const u=URL.createObjectURL(file);urls.push(u);return u}
function updateFiles(){const box=$('#fileList');box.replaceChildren();const all=[...images.map((file,index)=>({file,kind:'image',index})),...(videoFile?[{file:videoFile,kind:'video'}]:[]),...(audioFile?[{file:audioFile,kind:'audio'}]:[])];if(!all.length){box.textContent='لم تتم إضافة ملفات بعد';return}all.forEach((entry,i)=>{const item=document.createElement('span');item.className='file-chip';const label=document.createElement('span');label.textContent=`${i+1}. ${entry.file.name} · ${fmt(entry.file.size)}`;const remove=document.createElement('button');remove.type='button';remove.className='file-remove';remove.textContent='×';remove.setAttribute('aria-label','حذف '+entry.file.name);remove.addEventListener('click',()=>{if(entry.kind==='image')images.splice(entry.index,1);else if(entry.kind==='video')videoFile=null;else audioFile=null;updateFiles();preview();$('#saveStatus').textContent='تغييرات غير محفوظة'});item.append(label,remove);box.append(item)})}
function setStyle(s){selectedStyle=s;$$('.style-card').forEach(b=>b.classList.toggle('selected',b.dataset.style===s));toast('تم اختيار نمط '+({collage:'الكولاج الورقي',cinematic:'السينمائي',podcast:'البودكاست',social:'السوشيال ميديا'}[s]))}
$$('.style-card').forEach(b=>b.addEventListener('click',()=>setStyle(b.dataset.style)));
$$('.swatch').forEach(b=>b.addEventListener('click',()=>{selectedColor=b.dataset.color;$$('.swatch').forEach(x=>x.classList.toggle('active',x===b));const c=palette[selectedColor];document.documentElement.style.setProperty('--accent',c[0]);$('.preview-frame').style.background=`linear-gradient(150deg,${c[1]},#141821 58%,${c[1]})`}));
$('#projectName').addEventListener('input',e=>{$('#footerProject').textContent=e.target.value||'مشروع بدون اسم';$('#saveStatus').textContent='تغييرات غير محفوظة'});
$('#script').addEventListener('input',e=>$('#previewTitle').textContent=e.target.value.trim().slice(0,80)||'اصنع\nقصتك');
$('#mediaInput').addEventListener('change',e=>{const files=[...e.target.files];const addedImages=files.filter(f=>f.type.startsWith('image/'));images.push(...addedImages);const addedVideo=files.find(f=>f.type.startsWith('video/'));if(addedVideo)videoFile=addedVideo;updateFiles();preview();toast(`تمت إضافة ${files.length} ملف`);e.target.value='';$('#saveStatus').textContent='تغييرات غير محفوظة'});
$('#audioInput').addEventListener('change',e=>{audioFile=e.target.files[0]||null;updateFiles();if(audioFile)toast('تمت إضافة الصوت');e.target.value='';$('#saveStatus').textContent='تغييرات غير محفوظة'});
function preview(){const img=$('#previewImage'),vid=$('#previewVideo'),content=$('#previewContent');img.hidden=true;vid.pause();vid.hidden=true;vid.removeAttribute('src');vid.load();content.hidden=false;if(videoFile){vid.src=url(videoFile);vid.hidden=false;content.hidden=true;$('#previewNote').textContent='معاينة الفيديو الأصلي. التصدير التجريبي حالياً مخصص لتسلسل الصور.'}else if(images.length){img.src=url(images[0]);img.hidden=false;content.hidden=true;$('#previewNote').textContent=`معاينة أول صورة من ${images.length}. سيجمع التصدير الصور في فيديو متتابع.`}else $('#previewNote').textContent='أضف صوراً متعددة لإنشاء فيديو تجريبي.'}
$('#playBtn').addEventListener('click',async()=>{const v=$('#previewVideo');if(!v.hidden){try{v.paused?await v.play():v.pause()}catch{toast('تعذر تشغيل الفيديو')}}else toast('زر التشغيل يعرض الفيديو المضاف عند توفره.')});
function data(){return{app:'Talha AI Studio',version:'5.2',projectName:$('#projectName').value,aspectRatio:$('#ratio').value,quality:$('#quality').value,style:selectedStyle,color:selectedColor,script:$('#script').value,slideSeconds:Number($('#slideSeconds').value),showCaption:$('#captionToggle').value==='yes',media:[...images,...(videoFile?[videoFile]:[]),...(audioFile?[audioFile]:[])].map(f=>({name:f.name,type:f.type,size:f.size})),note:'ملف JSON لا يضمّن الوسائط نفسها.'}}
$('#saveProjectBtn').addEventListener('click',()=>{const d=data(),blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=(d.projectName||'talha-project').replace(/[\\/:*?"<>|]/g,'-')+'.json';a.click();URL.revokeObjectURL(u);$('#saveStatus').textContent='تم حفظ إعدادات المشروع';toast('تم تنزيل ملف إعدادات المشروع')});
function dimensions(){
 const r=$('#ratio').value, q=$('#quality').value;
 const long=q==='720p'?1280:q==='4K'?2160:1920;
 if(r==='16:9')return [Math.round(long*16/9),long];
 if(r==='1:1')return [Math.round(long*.75),Math.round(long*.75)];
 return [Math.round(long*9/16),long];
}
function loadImage(file){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url(file)})}
function drawCover(ctx,im,w,h,zoom=1){
 const base=Math.max(w/im.width,h/im.height),dw=im.width*base*zoom,dh=im.height*base*zoom;
 ctx.drawImage(im,(w-dw)/2,(h-dh)/2,dw,dh);
}

async function exportVideo(){if(!images.length){toast('أضف صورة واحدة على الأقل. تصدير الفيديو المضاف غير مدعوم في هذا الإصدار التجريبي.');return}if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){toast('متصفحك لا يدعم تسجيل الفيديو. جرّب Safari أو Chrome حديثاً.');return}
 const [w,h]=dimensions(),canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');const stream=canvas.captureStream(30);let audioEl=null,audioStream=null;
 if(audioFile){audioEl=new Audio(url(audioFile));audioEl.loop=true;audioEl.volume=.9;try{await audioEl.play();if(audioEl.captureStream)audioStream=audioEl.captureStream();}catch{toast('تعذر تشغيل الصوت؛ سيتم التصدير دون صوت.')}}
 if(audioStream){audioStream.getAudioTracks().forEach(t=>stream.addTrack(t))}
 const mime=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){toast('صيغة WebM غير مدعومة في هذا المتصفح.');return}
 const bitrate=$('#quality').value==='4K'?16000000:$('#quality').value==='720p'?3500000:8000000;const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:bitrate}),chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 const progress=$('#renderProgress'),bar=$('#renderProgressBar');progress.hidden=false;bar.style.width='0%';$('#renderBtn').disabled=true;$('#renderBtn').querySelector('span').textContent='جارٍ التصدير…';
 const seconds=Number($('#slideSeconds').value),total=images.length*seconds;recorder.start(250);
 try{const loaded=[];for(const file of images)loaded.push(await loadImage(file));
 const fadeSeconds=.55;
 for(let i=0;i<loaded.length;i++){const im=loaded[i];const start=performance.now();while(performance.now()-start<seconds*1000){
 const elapsed=(performance.now()-start)/1000, progress=Math.min(1,elapsed/seconds);
 drawCover(ctx,im,w,h,1+0.045*progress);
 if(i>0 && elapsed<fadeSeconds){ctx.save();ctx.globalAlpha=1-(elapsed/fadeSeconds);drawCover(ctx,loaded[i-1],w,h,1.045);ctx.restore();}
 const grad=ctx.createLinearGradient(0,h*.55,0,h);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(1,'rgba(0,0,0,.72)');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
 if($('#captionToggle').value==='yes'){const caption=$('#script').value.trim().split(/[.!؟\n]/).filter(Boolean)[i]||$('#projectName').value||'Talha AI Studio';ctx.direction='rtl';ctx.textAlign='right';ctx.fillStyle='#fff';ctx.shadowColor='#000';ctx.shadowBlur=12;ctx.font=`bold ${Math.round(w*.055)}px sans-serif`;ctx.fillText(caption.slice(0,55),w*.9,h*.88)}
 ctx.fillStyle='rgba(255,255,255,.75)';ctx.font=`${Math.round(w*.022)}px sans-serif`;ctx.textAlign='left';ctx.direction='ltr';ctx.fillText('TALHA AI STUDIO',w*.06,h*.94);bar.style.width=`${Math.min(100,((i+(performance.now()-start)/(seconds*1000))/images.length)*100)}%`;await new Promise(r=>setTimeout(r,100));}}
 await new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(new Error('تعذّر تسجيل الفيديو'));if(recorder.state!=='inactive')recorder.stop();else resolve()});const blob=new Blob(chunks,{type:mime}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=(($('#projectName').value||'talha-video').replace(/[\\/:*?"<>|]/g,'-'))+'.webm';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);$('#saveStatus').textContent='تم تصدير WebM بنجاح';toast('اكتمل الفيديو! تم تنزيل ملف WebM.');
 }catch(err){if(recorder.state!=='inactive')recorder.stop();toast('حدث خطأ أثناء التصدير: '+err.message)}finally{if(audioEl)audioEl.pause();stream.getTracks().forEach(t=>t.stop());progress.hidden=true;$('#renderBtn').disabled=false;$('#renderBtn').querySelector('span').textContent='تصدير الفيديو'}
}
$('#renderBtn').addEventListener('click',()=>{if($('#quality').value==='4K'&&images.length>8&&!confirm('تصدير 4K مع عدد كبير من الصور قد يستهلك ذاكرة الهاتف. هل تريد المتابعة؟'))return;exportVideo()});$$('[data-toast]').forEach(b=>b.addEventListener('click',()=>toast(b.dataset.toast)));window.addEventListener('beforeunload',()=>urls.forEach(URL.revokeObjectURL));

// Talha AI cloud services: API keys stay on the server, never in this browser code.
const aiStatus=$('#aiStatus'), aiResult=$('#aiResult');
function aiMessage(message,type=''){aiStatus.textContent=message;aiStatus.className='ai-status '+type}
function aiPrompt(){return $('#aiPrompt').value.trim()||$('#script').value.trim()}
async function aiRequest(path,body){const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await response.json().catch(()=>({error:'استجابة غير مفهومة من الخادم'}));if(!response.ok)throw new Error(data.error||'تعذر تنفيذ الطلب');return data}
function aiBusy(button,busy,label){button.disabled=busy;button.dataset.label??=button.textContent;button.textContent=busy?'جارٍ التنفيذ…':(label||button.dataset.label)}
let lastAiImageUrl=null;
$('#aiScriptBtn').addEventListener('click',async()=>{const prompt=aiPrompt();if(!prompt)return toast('اكتب فكرة الفيديو أولاً');const b=$('#aiScriptBtn');aiBusy(b,true);aiMessage('يكتب Talha AI السيناريو ويقسّم الفكرة إلى مشاهد…','busy');aiResult.hidden=true;try{const data=await aiRequest('script',{prompt,projectName:$('#projectName').value,ratio:$('#ratio').value,style:selectedStyle,seconds:Number($('#slideSeconds').value)});let parsed=data.result; if(typeof parsed==='string'){try{parsed=JSON.parse(parsed)}catch{}}
 if(parsed&&Array.isArray(parsed.scenes)){const script=parsed.scenes.map((s,i)=>`${i+1}. ${s.title||'مشهد '+(i+1)}\n${s.description||s.visual||''}\nالتعليق: ${s.narration||s.voiceover||''}\nالمدة: ${s.duration||$('#slideSeconds').value+' ثوانٍ'}`).join('\n\n');$('#script').value=parsed.full_script||parsed.script||script;$('#previewTitle').textContent=$('#script').value.slice(0,80);aiResult.textContent=script||$('#script').value;aiResult.hidden=false;aiMessage(data.notice||'اكتمل السيناريو وتقسيم المشاهد. أُضيف النص إلى إعدادات المشروع.');}else{const txt=typeof parsed==='string'?parsed:JSON.stringify(parsed,null,2);$('#script').value=txt;aiResult.textContent=txt;aiResult.hidden=false;aiMessage(data.notice||'اكتمل السيناريو.');}$('#saveStatus').textContent='تغييرات غير محفوظة';}catch(e){aiMessage(e.message,'error')}finally{aiBusy(b,false)}});
$('#aiImageBtn').addEventListener('click',async()=>{const prompt=aiPrompt();if(!prompt)return toast('اكتب وصف الصورة أولاً');const b=$('#aiImageBtn');aiBusy(b,true);aiMessage('يتم توليد الصورة… قد يستغرق ذلك بعض الوقت.','busy');try{const data=await aiRequest('image',{prompt,ratio:$('#ratio').value});lastAiImageUrl=data.url;const img=document.createElement('img');img.src=data.url;img.alt='صورة مولدة بالذكاء الاصطناعي';aiResult.replaceChildren(document.createTextNode('الصورة التي أنشأها Talha AI'),img);aiResult.hidden=false;const file=await fetch(data.url).then(r=>r.blob());images.push(new File([file],'talha-ai-image.png',{type:file.type||'image/png'}));updateFiles();preview();aiMessage(data.notice||'تم إنشاء الصورة وإضافتها إلى وسائط المشروع.');}catch(e){aiMessage(e.message,'error')}finally{aiBusy(b,false)}});
$('#aiVoiceBtn').addEventListener('click',async()=>{const text=$('#script').value.trim()||aiPrompt();if(!text)return toast('اكتب النص الذي تريد تحويله إلى صوت');const b=$('#aiVoiceBtn');aiBusy(b,true);aiMessage('يتم إنشاء التعليق الصوتي…','busy');try{const data=await aiRequest('voice',{text,voice:$('#aiVoice').value});const audio=document.createElement('audio');audio.controls=true;audio.src=data.url;aiResult.replaceChildren(document.createTextNode('التعليق الصوتي المولّد (صوت اصطناعي)'),audio);aiResult.hidden=false;const blob=await fetch(data.url).then(r=>r.blob());audioFile=new File([blob],'talha-ai-voice.mp3',{type:'audio/mpeg'});updateFiles();aiMessage(data.notice||'تم إنشاء التعليق الصوتي وإضافته إلى المشروع.');$('#saveStatus').textContent='تغييرات غير محفوظة';}catch(e){aiMessage(e.message,'error')}finally{aiBusy(b,false)}});
$('#aiVideoBtn').addEventListener('click',async()=>{const prompt=aiPrompt();if(!prompt)return toast('اكتب وصف الفيديو أولاً');const b=$('#aiVideoBtn');aiBusy(b,true);aiMessage('جارٍ إنشاء فيديو MP4 (صورة + حركة سينمائية + صوت عربي)…','busy');try{const data=await aiRequest('video',{prompt,voiceText:$('#script').value.trim()||prompt,model:$('#aiVideoModel').value,seconds:Number($('#aiVideoSeconds').value),ratio:$('#ratio').value,imageUrl:lastAiImageUrl});let job=data;while(job.status!=='completed'&&job.status!=='failed'){await new Promise(r=>setTimeout(r,2000));job=await fetch('/api/video/'+encodeURIComponent(data.id)).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||'تعذر متابعة الفيديو');return j});aiMessage(job.stage||('حالة توليد الفيديو: '+(job.status||'قيد التنفيذ')+'…'),'busy')}if(job.status==='failed')throw new Error(job.error||'فشل توليد الفيديو');const vid=document.createElement('video');vid.controls=true;vid.playsInline=true;vid.src=job.url;aiResult.replaceChildren(document.createTextNode('الفيديو الذي أنشأه Talha AI'),vid);aiResult.hidden=false;videoFile=new File([await fetch(job.url).then(r=>r.blob())],'talha-ai-video.mp4',{type:'video/mp4'});updateFiles();preview();aiMessage(job.notice||'اكتمل الفيديو وأُضيف إلى المشروع.');}catch(e){aiMessage(e.message,'error')}finally{aiBusy(b,false)}});
fetch('/api/health').then(r=>r.json()).then(s=>{if(s.ok&&s.freeModeReady)aiMessage('متصل بالخادم — الوضع المجاني جاهز لجميع الأدوات (سيناريو، صورة، صوت، فيديو).');else if(s.ok&&s.configured)aiMessage('متصل بالخادم والذكاء الاصطناعي جاهز.');}).catch(()=>aiMessage('افتح الاستوديو عبر الخادم المحلي (npm start)، وليس بفتح index.html مباشرة.'));

// Auto-Montage: upload raw video and let FFmpeg edit it automatically on the server.
let autoSourceFile=null;
const autoStatus=$('#autoEditStatus'), autoResult=$('#autoEditResult');
function autoMsg(msg,type=''){autoStatus.textContent=msg;autoStatus.className='ai-status '+type}
$('#autoVideoInput').addEventListener('change',e=>{
 const file=e.target.files[0];
 if(!file)return;
 if(file.size>80*1024*1024){toast('الحد الأقصى لحجم الفيديو 80 ميجابايت');e.target.value='';return}
 autoSourceFile=file;
 $('#autoUploadTitle').textContent=file.name;
 $('#autoUploadMeta').textContent=`${fmt(file.size)} · جاهز للمونتاج التلقائي`;
 const sp=$('#autoSourcePreview');
 sp.src=url(file);
 sp.hidden=false;
 autoResult.hidden=true;
 autoMsg('تم اختيار الفيديو. اضغط «منتج الفيديو تلقائيًا» للبدء.');
 e.target.value='';
});
$('#autoEditBtn').addEventListener('click',async()=>{
 if(!autoSourceFile)return toast('ارفع فيديو من جهازك أولًا');
 const btn=$('#autoEditBtn');
 btn.disabled=true;
 const prevLabel=btn.textContent;
 btn.textContent='جارٍ الرفع والمونتاج…';
 autoResult.hidden=true;
 autoMsg('جارٍ رفع الفيديو إلى الخادم… قد يستغرق الرفع بضع ثوانٍ حسب حجم الملف.','busy');
 try{
  const qs=new URLSearchParams({
   style:$('#autoStyle').value,
   ratio:$('#autoRatio').value,
   fit:$('#autoFit').value,
   speed:$('#autoSpeed').value,
   cutSilence:$('#autoCutSilence').checked?'1':'0',
   enhanceAudio:$('#autoEnhanceAudio').checked?'1':'0',
  });
  const uploadRes=await fetch('/api/auto-edit?'+qs.toString(),{
   method:'POST',
   headers:{'Content-Type':autoSourceFile.type||'application/octet-stream'},
   body:autoSourceFile,
  });
  const started=await uploadRes.json().catch(()=>({error:'استجابة غير مفهومة أثناء رفع الفيديو'}));
  if(!uploadRes.ok)throw new Error(started.error||'تعذر رفع الفيديو');
  let job=started;
  while(job.status!=='completed'&&job.status!=='failed'){
   await new Promise(r=>setTimeout(r,3000));
   job=await fetch('/api/auto-edit/'+encodeURIComponent(started.id)).then(async r=>{
    const j=await r.json().catch(()=>({error:'تعذر متابعة حالة المونتاج'}));
    if(!r.ok)throw new Error(j.error||'تعذر متابعة المونتاج');
    return j;
   });
   if(job.stage)autoMsg(job.stage,'busy');
  }
  if(job.status==='failed')throw new Error(job.error||'فشل المونتاج التلقائي');
  $('#autoEditSummary').textContent=job.summary||'تم المونتاج بنجاح.';
  const outVid=$('#autoOutputVideo');
  outVid.src=job.url;
  const dl=$('#autoDownloadBtn');
  dl.href=job.url;
  dl.download=(autoSourceFile.name.replace(/\.[^.]+$/,'')||'talha-video')+'-edited.mp4';
  autoResult.hidden=false;
  autoMsg(job.notice||'اكتمل المونتاج التلقائي! يمكنك المشاهدة والتحميل الآن.');
  toast('اكتمل مونتاج الفيديو بنجاح!');
 }catch(err){
  autoMsg(err.message,'error');
  toast('حدث خطأ: '+err.message);
 }finally{
  btn.disabled=false;
  btn.textContent=prevLabel;
 }
});

