"""فحص متطلبات Talha AI Studio / Collage World قبل إنشاء مشروع أو رندر."""
import importlib.util
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
checks = []
def check(label, ok, detail=''):
    checks.append((label, bool(ok), detail))

check('Python 3.10+', sys.version_info >= (3, 10), sys.version.split()[0])
for module, label in [('numpy', 'NumPy'), ('PIL', 'Pillow'), ('scipy', 'SciPy'), ('faster_whisper', 'Faster-Whisper')]:
    check(label, importlib.util.find_spec(module) is not None, 'installed' if importlib.util.find_spec(module) else 'missing')
for binary in ('node', 'ffmpeg', 'ffprobe'):
    path = shutil.which(binary)
    check(binary, path is not None, path or 'not found in PATH')

browsers = [os.environ.get('CHROME_PATH'),
            os.path.expandvars(r'%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe'),
            r'C:\Program Files\Google\Chrome\Application\chrome.exe',
            r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
browser = next((x for x in browsers if x and Path(x).is_file()), None)
check('Chrome / Edge', bool(browser), browser or 'not detected (set CHROME_PATH if installed elsewhere)')

lib = ROOT / 'assets/world/library'
metadata = json.loads((lib / 'pieces.json').read_text(encoding='utf-8'))
available = [name for name in metadata if (lib / f'{name}.png').is_file()]
missing = [name for name in metadata if name not in available]
check('Library PNG assets', bool(available), f'{len(available)} available / {len(metadata)} described')
if missing:
    print('  Missing asset files:', ', '.join(missing))
for rel in ('assets/world/world.js', 'assets/world/piece.html', 'scripts/render.mjs', 'references/world/approved.jpg'):
    check(rel, (ROOT / rel).is_file(), 'present' if (ROOT / rel).is_file() else 'missing')

print('\nTalha AI Studio — environment check')
for label, ok, detail in checks:
    print(f"{'[OK]  ' if ok else '[MISS]'} {label}: {detail}")
failed = sum(not ok for _, ok, _ in checks)
print(f'\n{len(checks)-failed}/{len(checks)} checks passed')
sys.exit(1 if failed else 0)
