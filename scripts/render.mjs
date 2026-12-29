// رندر piece.html لمقطع بكروم أو إيدج اللي بالجهاز و ffmpeg (بدون أي مكتبة: Node 22 وفوق يكلم كروم مباشرة)
// node render.mjs piece.html out.mp4 [fromSec toSec] [--workers 3]   |   node render.mjs piece.html --stills 0.5 3 7   |   node render.mjs piece.html --lint (فحص آلي لكل الإطارات ويكتب cues.json للصوت)
import fs from 'fs'; import os from 'os'; import path from 'path'; import { spawn } from 'child_process'; import { pathToFileURL } from 'url';
const argv = process.argv.slice(2);
let workers = 3; const wi = argv.indexOf('--workers'); if (wi >= 0) { workers = Math.max(1, +argv[wi + 1] || 1); argv.splice(wi, 2); }
const [page, out, ...rest] = argv;
if (!page || !out || !fs.existsSync(page)) { console.error('node render.mjs piece.html out.mp4 [from to]'); process.exit(1); }
const exe = [process.env.CHROME_PATH, process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && fs.existsSync(p));
if (!exe) { console.error('ما لقيت كروم ولا إيدج: حط مساره في CHROME_PATH'); process.exit(1); }

// متصفح لحاله ببروفايل مؤقت: ما يلمس متصفح المستخدم
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'collage-'));
const br = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => {
  let s = ''; const t = setTimeout(() => no(new Error('كروم ما فتح')), 30000);
  br.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) { clearTimeout(t); ok(m[0]); } }); br.on('exit', () => no(new Error('كروم انقفل: ' + s)));
});
const ws = new WebSocket(wsUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0; const wait = new Map();
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const closed = new Promise(r => br.on('exit', r));
async function finish(code) {
  send('Browser.close').catch(() => {});
  await Promise.race([closed, new Promise(r => setTimeout(r, 5000))]); if (br.exitCode === null) br.kill();
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  process.exit(code);
}
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; console.error('PAGE ERROR', x.exception?.description || x.text); finish(1); }
  if (!m.id) return; const w = wait.get(m.id); wait.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
};
const evalIn = async (sid, expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sid);
  if (r.exceptionDetails) throw new Error('PAGE ERROR ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value;
};
async function openTab() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId); await send('Page.navigate', { url: pathToFileURL(path.resolve(page)).href + '?render=1' }, sessionId);
  for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 50))) {
    if (await evalIn(sessionId, 'window.READY===true').catch(e => { if (/PAGE ERROR/.test(e.message)) throw e; return false; })) return sessionId;
    if (Date.now() - t0 > 300000) throw new Error('window.READY ما صارت true');
  }
}
const grab = async (sid, f) => Buffer.from((await evalIn(sid, `render(${f}); document.querySelector('canvas').toDataURL('image/png')`)).split(',')[1], 'base64');

try {
  const first = await openTab(); const { fps, nf } = await evalIn(first, '({ fps: FPS, nf: NF })');
  if (out === '--stills') {
    fs.mkdirSync('stills', { recursive: true });
    for (const s of rest) fs.writeFileSync(`stills/s_${s}.png`, await grab(first, Math.round(+s * fps)));
    if (rest.length > 1) { const ff = spawn('ffmpeg', ['-v', 'error', '-y', ...rest.flatMap(s => ['-i', `stills/s_${s}.png`]), '-filter_complex', rest.map((_, i) => `[${i}]scale=-2:1000[v${i}]`).join(';') + ';' + rest.map((_, i) => `[v${i}]`).join('') + `hstack=inputs=${rest.length}`, '-frames:v', '1', 'stills/row.png'], { stdio: 'inherit' }); await new Promise(r => ff.on('close', r)); console.log('stills/row.png'); }
  } else if (out === '--lint') {
    const r = await evalIn(first, 'lint()'); fs.writeFileSync('cues.json', JSON.stringify(r.cues, null, 1));
    console.log(r.issues.length ? 'ملاحظات:\n  ' + r.issues.join('\n  ') : 'الفحص نظيف'); console.log(`cues.json: ${r.cues.cues.length} مؤثر على ${r.cues.dur.toFixed(2)} ثانية`);
  } else {
    const [a, b] = rest.map(Number), f0 = a ? Math.round(a * fps) : 0, f1 = Math.min(b ? Math.round(b * fps) : nf, nf);
    const tabs = [first, ...await Promise.all(Array.from({ length: Math.min(workers, f1 - f0) - 1 }, openTab))];
    // الألوان bt709 بوسمها: بدونها ffmpeg يحوّل بـbt601 والبرتقالي والأحمر يتزحزحون بالجوال
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709',
      '-c:v', 'libx264', '-crf', '16', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    let dead = null; const ffEnd = new Promise(r => ff.on('close', c => { dead = c; r(c); })); ff.stdin.on('error', () => {});
    // كل تاب ياخذ الإطار اللي بعده والكتابة بالترتيب: آمن لأن render(f) نقية
    let next = f0, at = f0, chain = Promise.resolve(); const done = new Map();
    const flush = async () => { while (done.has(at) && dead === null) { const buf = done.get(at); done.delete(at); if (!ff.stdin.write(buf)) await Promise.race([new Promise(r => ff.stdin.once('drain', r)), ffEnd]); if (at % 60 === 0) console.log('frame', at); at++; } };
    await Promise.all(tabs.map(async sid => { while (next < f1 && dead === null) { const f = next++; done.set(f, await grab(sid, f)); await (chain = chain.then(flush)); } }));
    ff.stdin.end(); const code = await ffEnd; if (code) throw new Error('ffmpeg طلع بخطأ ' + code);
    console.log(`done ${f1 - f0} frames -> ${out}`);
  }
  await finish(0);
} catch (e) { console.error(e.message); await finish(1); }
