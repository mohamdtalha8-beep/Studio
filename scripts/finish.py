"""من رندر صامت لمقطع مفحوص جاهز: python scripts/finish.py out/silent.mp4 out/final.mp4 [--light] [--no-words]
صوت (sound.py) ← مستوى ← دمج بدون إعادة ضغط الصورة ← فحص: المدة والمستوى والإطارات السودا والجامدة وهل الكلام لسا مفهوم فوق المؤثرات
--light نسخة ثانية أخف للواتساب. ما يحتاج رندر جديد لو التعديل بالصوت بس"""
import argparse, difflib, glob, json, os, re, subprocess, sys
import cvio
from sfxkit import measure, bare
from master import master
from transcribe import flat
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--light', action='store_true'); ap.add_argument('--no-words', action='store_true'); a = ap.parse_args()
run = lambda *c: subprocess.run(c, check=True)
bad = []
if os.path.exists('sound.py'): run(sys.executable, 'sound.py'); master()
run('ffmpeg', '-v', 'error', '-y', '-i', a.src, '-i', 'audio/mix.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', a.out)
p = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', a.out], capture_output=True, text=True, check=True).stdout)['streams']; v, s = [float(q['duration']) for q in p[:2]]
if abs(v - s) > .1: bad.append(f'الصورة {v:.2f} ثانية والصوت {s:.2f}')
e = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', a.out, '-vf', 'blackdetect=d=0.05:pix_th=0.02,freezedetect=n=-60dB:d=0.5', '-an', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace'); err = e.stderr
if e.returncode: bad.append('المقطع ما ينفك كامل')
bad += [f'إطار أسود {m}' for m in re.findall(r'black_start:([\d.]+)', err)] + [f'صورة جامدة من {m}' for m in re.findall(r'freeze_start: ([\d.]+)', err) if float(m) < v - 1.2]
i, tp = measure(a.out)
if not -15 < i < -13 or tp > -.5: bad.append(f'المستوى {i} LUFS والذروة {tp}')
voice = next(iter(sorted(glob.glob('voice.*'))), None)
if voice and not a.no_words:                                   # كلمة تنقرا من الصوت لحاله وما تنقرا من المكس يعني المؤثر فوقها عالي
    W = []
    for f in (voice, a.out): run(sys.executable, 'scripts/transcribe.py', f, 'audio/_w.json', '--quiet'); W.append(json.load(open('audio/_w.json', encoding='utf-8')))
    os.remove('audio/_w.json'); A, B = [[bare(x['w']) for x in w] for w in W]; m = difflib.SequenceMatcher(None, A, B, autojunk=False)
    print(f'الكلام فوق المؤثرات مفهوم بنسبة {difflib.SequenceMatcher(None, flat("".join(A)), flat("".join(B)), autojunk=False).ratio() * 100:.0f}%')
    SC = json.load(open('words.json', encoding='utf-8')) if os.path.exists('words.json') else []; rt = lambda p, q: difflib.SequenceMatcher(None, flat(p), flat(q), autojunk=False).ratio()

    def mishear(i1, i2, x, y):   # التفريغ غلط بالصوت الصافي نفسه والمكس أقرب للسكربت: مو تغطية
        if i2 <= i1: return False
        a0, a1 = W[0][i1]['start'] - .2, W[0][i2 - 1]['end'] + .2; q = ''.join(bare(v['w']) for v in SC if a0 <= (v['start'] + v['end']) / 2 <= a1); return bool(q) and rt(y, q) >= rt(x, q)
    for op, i1, i2, j1, j2 in m.get_opcodes():
        x, y = ''.join(A[i1:i2]), ''.join(B[j1:j2])
        if op != 'equal' and not re.fullmatch(r'\d+', y) and difflib.SequenceMatcher(None, flat(x), flat(y)).ratio() < .6 and not mishear(i1, i2, x, y): bad.append(f"{W[0][min(i1, len(A) - 1)]['start']:.2f}: «{' '.join(A[i1:i2])}» صارت «{' '.join(B[j1:j2])}»: وطّ المؤثر هنا")
run('ffmpeg', '-v', 'error', '-y', '-i', a.out, '-vf', f'fps=3,scale=200:-1,tile=12x{-(-int(v * 3 + 1) // 12)}', '-frames:v', '1', 'check/strip.png')
if a.light: run('ffmpeg', '-v', 'error', '-y', '-i', a.out, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', os.path.splitext(a.out)[0] + '_light.mp4')
print(f'{a.out}: {v:.2f} ثانية  {os.path.getsize(a.out) / 1e6:.0f} MB  {i} LUFS  شريط الفحص check/strip.png'); print('مشاكل:\n  ' + '\n  '.join(bad) if bad else 'الفحص نظيف'); sys.exit(bool(bad))
