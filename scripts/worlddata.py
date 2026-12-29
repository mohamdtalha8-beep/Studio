"""data.js للعالم الورقي: الكلام وموجة الصوت الحقيقية ومقاسات القطع
  python scripts/worlddata.py   بعد كل key.py أو تعديل كلام"""
import glob, json, os, subprocess
import numpy as np
import cvio
J = lambda f, d: json.load(open(f, encoding='utf-8')) if os.path.exists(f) else d
W, S, P = J('words.json', []), J('sheets.json', {}), J('pieces/pieces.json', {})
P = {k: v['size'] for k, v in P.items() if os.path.exists(f'pieces/{k}.png')}
if not P: raise SystemExit('ما في قطع: شغّل scripts/key.py أو new.py --library all')
voice = next(iter(sorted(glob.glob('voice.*'))), None); R = 50; wave, dur = [], W[-1]['end'] if W else 8.
if voice:
    a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', voice, '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'], stdout=subprocess.PIPE, check=True).stdout, np.float32)
    n = 16000 // R; v = np.sqrt((a[:len(a) // n * n].reshape(-1, n) ** 2).mean(1)); wave = [round(float(q), 3) for q in np.clip(v / max(np.percentile(v, 98), 1e-6), 0, 1) ** .7]; dur = len(a) / 16000
D = dict(words=W, dur=dur, rate=R, wave=wave, pieces=P, long=S.get('long', []), soft=S.get('soft', []))
open('data.js', 'w', encoding='utf-8', newline='\n').write('const DATA = ' + json.dumps(D, ensure_ascii=False) + ';\n'); print(f'data.js: {len(P)} قطعة  {len(W)} كلمة  {dur:.2f} ثانية')
