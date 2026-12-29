"""مؤثرات جاهزة ومكس: ملفات assets/sfx (page swish1-4 tick boom) ومؤثرات محسوبة بالكود (thump plop splash bubbles ting ratchet) وبديل محسوب لو الملف ناقص
كل المستويات dB لذروة المؤثر تحت صوت مضبوط على -17 LUFS: ضربة -9 | رشة -13 | هواء -18 | تكة -11 | خلفية -33"""
import glob, json, os, re, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt
import cvio  # ترميز الطباعة
SR = 48000; rng = np.random.default_rng(7); NOISY = ('page', 'swish')


def bare(s): return re.sub(r'[\u064B-\u0652\u0640«»"\'.,،؛:؟?!…]', '', s).strip()


def when(text, nth=1, side='start', f='words.json'):
    hit = [v for v in json.load(open(f, encoding='utf-8')) if bare(v['w']) == bare(text)]
    if len(hit) < nth: raise SystemExit(f'when: ما لقيت «{text}» رقم {nth}')
    return hit[nth - 1][side]


def load(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(r, np.float32).reshape(-1, 2).astype(np.float64)


def measure(f):
    """LUFS و true peak الحقيقيين"""
    e = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr.split('Summary:')[-1]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', e)[1]), float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', e)[1])


def filt(x, lo=None, hi=None, o=2):
    if lo: x = sosfilt(butter(o, lo, 'highpass', fs=SR, output='sos'), x, axis=0)
    if hi: x = sosfilt(butter(o, hi, 'lowpass', fs=SR, output='sos'), x, axis=0)
    return x


T = lambda d: np.arange(int(d * SR)) / SR
noise = lambda t: rng.standard_normal(len(t))


def norm(x):
    x = x if x.ndim == 2 else np.stack([x, x], 1)
    return x / (np.abs(x).max() + 1e-9)


def thump(): t = T(.5); return norm(np.sin(2 * np.pi * (52 * t + 2.1 * (1 - np.exp(-t / .035)))) * np.exp(-t / .11) + .5 * filt(noise(t), 300, 2600) * np.exp(-t / .018))
def drop(f): t = T(.14); return np.sin(2 * np.pi * (f * t + f * 2.2 * t * t)) * np.exp(-t / .035) * np.minimum(1, t / .004)


def plop():
    o = np.zeros(int(.3 * SR)); a, b, i = drop(330), drop(620) * .5, int(.07 * SR); o[:len(a)] += a; o[i:i + len(b)] += b; return norm(o)


def bubbles(d=1., n=14):
    o = np.zeros((int((d + .3) * SR), 2))
    for _ in range(int(n)):
        b = drop(rng.uniform(260, 900)) * rng.uniform(.2, 1); i = int(rng.uniform(0, d) * SR); pan = rng.uniform(.25, .75); o[i:i + len(b), 0] += b * (1 - pan); o[i:i + len(b), 1] += b * pan
    return norm(o)


def splash(d=.75):
    t = T(d); e = np.minimum(1, t / .012) * np.exp(-t / .17); low = filt(noise(t), 90, 480) * np.exp(-t / .07) * 1.6
    o = np.stack([filt(noise(t), 420, 6500) * e + low for _ in 'ab'], 1); b = bubbles(d - .35, 16)[:len(o)]; o[:len(b)] += .4 * b * np.abs(o).max(); return norm(o)


def ting(f=2100): t = T(.7); return norm(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / d) for r, a, d in [(1, 1, .16), (1.52, .6, .11), (2.41, .45, .07), (3.3, .3, .04)]) * np.minimum(1, t / .001))


def ratchet(d=.26, n=8):
    o = np.zeros(int((d + .08) * SR)); t = T(.03)
    for i in range(int(n)): c = filt(noise(t), 1300, 5200) * np.exp(-t / .005) * rng.uniform(.7, 1); j = int(d * (i / n) ** .8 * SR); o[j:j + len(c)] += c
    return norm(o)


def swish(lo, hi, d=.42):   # هوا: ضجة بتصعد من lo لـ hi وبترجع تهدى
    t = T(d); u = t / d; e = np.sin(np.pi * u ** .8) ** 3; x = noise(t); f = np.geomspace(lo, hi, 5); c = np.sin(np.pi * u) * 4
    return norm(np.stack([sum(filt(y, q * .7, q * 1.4) * np.maximum(0, 1 - np.abs(c - i)) for i, q in enumerate(f)) * e for y in (x, .7 * x + .7 * noise(t))], 1))


def page():   # ورق: خشخشة حبيبات فوق هوا خفيف
    t = T(.62); u = t / .62; g = np.repeat(rng.random(len(t) // 240 + 1) ** 3, 240)[:len(t)]; g = filt(g, None, 500); e = np.sin(np.pi * u ** .7) ** 1.5
    return norm(np.stack([filt(noise(t), 900, 6500) * (.25 + g) * e + .5 * filt(noise(t), 250, 1200) * e ** 2 for _ in 'ab'], 1))


def boom(): t = T(1.5); return norm(np.sin(2 * np.pi * (44 * t + 1.6 * (1 - np.exp(-t / .05)))) * np.exp(-t / .34) * np.minimum(1, t / .004) + .12 * filt(noise(t), 60, 400) * np.exp(-t / .12))
def tick(): t = T(.06); return norm((np.sin(2 * np.pi * 1500 * t) * .5 + filt(noise(t), 1200, 6000)) * np.exp(-t / .007))


SYNTH = dict(thump=thump, plop=plop, bubbles=bubbles, splash=splash, ting=ting, ratchet=ratchet, page=page, boom=boom, tick=tick,   # ملف بنفس الاسم بـsfx بيغلب المحسوب
             swish1=lambda: swish(700, 5200, .4), swish2=lambda: swish(1100, 8000, .34), swish3=lambda: swish(350, 3600, .6), swish4=lambda: swish(500, 3400, .36))


class Mix:
    def __init__(self, voice=None, cues='cues.json', lufs=-17):
        self.j = json.load(open(cues, encoding='utf-8')) if os.path.exists(cues) else None
        voice = voice or next(iter(sorted(glob.glob('voice.*'))), None); v = load(voice) if voice else np.zeros((0, 2))
        self.n = int((self.j['dur'] if self.j else len(v) / SR + 1.5) * SR); self.fx = np.zeros((self.n + 4 * SR, 2)); self.vo = np.zeros((self.n, 2)); k = min(self.n, len(v)); self.log = []
        if voice: self.vo[:k] = v[:k] * 10 ** ((lufs - measure(voice)[0]) / 20)
        if len(v) > self.n: print(f'تنبيه: الصوت أطول من المقطع بـ{(len(v) - self.n) / SR:.2f} ثانية')
        self.env = np.sqrt(np.maximum(filt((self.vo ** 2).mean(1), None, 6), 0)); self.files = {os.path.splitext(os.path.basename(f))[0]: f for f in glob.glob('sfx/*')}; self.cache = {}

    def sound(self, k, **o):
        if k in self.files:
            if k not in self.cache: self.cache[k] = norm(load(self.files[k]))
            x = self.cache[k]
        elif k in SYNTH: x = SYNTH[k](**{a: b for a, b in o.items() if a in ('d', 'n', 'f')})
        else: raise SystemExit(f'ما فيه مؤثر اسمه {k}. الموجود: {sorted([*self.files, *SYNTH])}')
        return filt(x, o.get('lo'), o.get('hi')) if o.get('lo') or o.get('hi') else x

    def put(self, k, t, db=-15, peak=False, **o):
        """peak: ذروة المؤثر تقع على اللحظة (للهواء والورق) وبدونها بدايته (للضربات)"""
        x = self.sound(k, **o); a = int(t * SR)
        if k.startswith(NOISY) and 0 <= a < self.n and self.env[a:a + int(.25 * SR)].max(initial=0) > .03: db -= 4   # هواء فوق كلمة يغطي حروفها
        i = a - (int(np.argmax(filt(np.abs(x).max(1), None, 40))) if peak else 0); j = max(0, -i); i = max(0, i); x = x[j:][:max(0, len(self.fx) - i)]; self.fx[i:i + len(x)] += x * 10 ** (db / 20); self.log.append((round(t, 2), k))

    def cues(self):
        if not self.j: raise SystemExit('ما فيه cues.json: شغّل node scripts/render.mjs piece.html --lint أول')
        for c in self.j['cues']: c = dict(c); self.put(c.pop('k'), c.pop('t'), c.pop('db', None) or -15, bool(c.pop('peak', 0)), **c)

    def bed(self, kind='sea', db=-33):
        t = np.arange(self.n) / SR; lo, hi, dep = (160, 900, .4) if kind == 'sea' else (80, 420, .08); d = self.n / SR
        x = np.stack([filt(rng.standard_normal(self.n), lo, hi) * (1 - dep + dep * np.sin(2 * np.pi * t / 5.2 + p)) for p in (0, .7)], 1); self.fx[:self.n] += norm(x) * np.interp(t, [0, .3, d - 2, d - 1.5, d], [0, 1, 1, 0, 0])[:, None] * 10 ** (db / 20)

    def save(self):
        os.makedirs('audio', exist_ok=True); d = self.n / SR; fx = self.fx[:self.n] * np.interp(np.arange(self.n) / SR, [0, d - .35, d], [1, 1, 0])[:, None] * (1 - .3 * np.clip(self.env / .08, 0, 1))[:, None]; raw = self.vo + fx
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'pcm_f32le', 'audio/raw.wav'], input=raw.astype(np.float32).tobytes(), check=True)
        r = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9); print(f'صوت {r(self.vo):.1f} dB  مؤثرات {r(fx):.1f} dB  عددها {len(self.log)}')
