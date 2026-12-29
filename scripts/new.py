"""مجلد شغل جديد جاهز: python <المهارة>/scripts/new.py <المجلد> [--voice ملف] [--key خط] [--cap خط] [--logo صورة] [--library all|اسم,اسم]
هويتك الدايمة: حط KEY و CAP و logo.png بـassets/brand وبتصير هي الافتراضية. وإلا الخط Almarai المجاني. ما يكتب فوق أي ملف موجود"""
import argparse, json, os, shutil
import cvio
ap = argparse.ArgumentParser(); ap.add_argument('dir')
for n in ('voice', 'key', 'cap', 'logo', 'library'): ap.add_argument('--' + n)
a = ap.parse_args(); SK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for d in ('img', 'pieces', 'fonts', 'sfx', 'scripts', 'check', 'out'): os.makedirs(os.path.join(a.dir, d), exist_ok=True)


def cp(s, d):
    d = os.path.join(a.dir, d)
    if os.path.exists(d): print('موجود وما لمسته:', d)
    else: shutil.copyfile(s, d)


for f in os.listdir(f'{SK}/scripts'):
    if f.endswith(('.py', '.mjs', '.swift')) and f != 'new.py': cp(f'{SK}/scripts/{f}', f'scripts/{f}')
cp(f'{SK}/assets/template/sound.py', 'sound.py'); T = f'{SK}/assets/world'
for f, d in (('world.js', 'world.js'), ('sheets.json', 'sheets.json'), ('look.jpg', 'img/look.jpg')): cp(f'{T}/{f}', d)
if a.library:
    L = f'{T}/library'; J = json.load(open(f'{L}/pieces.json', encoding='utf-8')); available = [n for n in J if os.path.isfile(f'{L}/{n}.png')]
    want = available if a.library == 'all' else a.library.split(',')
    miss = [n for n in want if n not in J or not os.path.isfile(f'{L}/{n}.png')]
    if miss: raise SystemExit(f'ملفات الصور غير متوفرة: {miss}. الصور المتاحة حالياً: {available}')
    if a.library == 'all':
        missing = [n for n in J if n not in available]
        if missing: print('تنبيه: تم تخطي أغراض لها بيانات بدون صورة فعلية:', ', '.join(missing))
    for n in want: cp(f'{L}/{n}.png', f'pieces/{n}.png')
    f = os.path.join(a.dir, 'pieces/pieces.json'); old = json.load(open(f)) if os.path.exists(f) else {}; json.dump({**{n: J[n] for n in want}, **old}, open(f, 'w'), indent=1)
html = open(f'{T}/piece.html', encoding='utf-8').read(); br = lambda f: next((p for d in ('brand', 'fonts') for e in ('.otf', '.ttf', '.png') if os.path.exists(p := f'{SK}/assets/{d}/{f}{e}')), None)
for n, f in (('KEY', a.key or br('KEY')), ('CAP', a.cap or br('CAP'))):
    if f: cp(f, 'fonts/' + os.path.basename(f)); html = html.replace(f'fonts/{n}.otf', 'fonts/' + os.path.basename(f))
logo = a.logo or br('logo')
if logo: cp(logo, 'img/logo' + os.path.splitext(logo)[1].lower()); html = html.replace("LOGO = ''", f"LOGO = 'img/logo{os.path.splitext(logo)[1].lower()}'")
p = os.path.join(a.dir, 'piece.html')
if not os.path.exists(p): open(p, 'w', encoding='utf-8', newline='\n').write(html)
if a.voice: cp(a.voice, 'voice' + os.path.splitext(a.voice)[1].lower())
print('جاهز:', os.path.abspath(a.dir))
