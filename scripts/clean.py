"""بعد اعتماد المقطع: python scripts/clean.py [المجلد] يعرض الملفات الثقيلة اللي تنعاد من الكود و --go ينقلها لسلة المحذوفات (ما يحذف نهائي)
ما يلمس: img و pieces و fonts و sfx والصوت الأصلي والكلام والكود وأي فيديو غير silent"""
import argparse, glob, os, subprocess, sys
import cvio
ap = argparse.ArgumentParser(); ap.add_argument('dir', nargs='?', default='.'); ap.add_argument('--go', action='store_true'); a = ap.parse_args(); d = os.path.abspath(a.dir)
if not os.path.exists(os.path.join(d, 'piece.html')): raise SystemExit('هذا مو مجلد شغل كولاج (ما فيه piece.html)')
J = [p for q in ('stills', 'check', 'audio/*.wav', 'out/silent*.mp4', 'pieces/*/diff_mask.png', 'pieces/*/plate_clean.png', 'scripts/__pycache__') for p in glob.glob(os.path.join(glob.escape(d), q))]
size = lambda p: os.path.getsize(p) if os.path.isfile(p) else sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(p) for f in fs)
for p in J: print(f'{size(p) / 1e6:7.1f} MB  {os.path.relpath(p, d)}')
print(f'{sum(map(size, J)) / 1e6:7.1f} MB  المجموع')
if not a.go or not J: sys.exit()
if sys.platform == 'win32':
    ps = "[Console]::InputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName Microsoft.VisualBasic; $input | ForEach-Object { if(Test-Path -LiteralPath $_ -PathType Container){[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($_,'OnlyErrorDialogs','SendToRecycleBin')}elseif($_){[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($_,'OnlyErrorDialogs','SendToRecycleBin')} }"
    subprocess.run(['powershell', '-NoProfile', '-Command', ps.replace('$input |', '[Console]::In.ReadToEnd() -split "`n" | ForEach-Object { $_.Trim() } |')], input='\n'.join(J).encode('utf-8'), check=True)
elif sys.platform == 'darwin':
    for p in J: subprocess.run(['osascript', '-e', 'on run a', '-e', 'tell application "Finder" to delete POSIX file (item 1 of a)', '-e', 'end run', p], check=True, stdout=subprocess.DEVNULL)
else: raise SystemExit('انقلها بيدك: ما أحذف نهائي')
left = [p for p in J if os.path.exists(p)]; print('بقي:', left) if left else print('انتقلت كلها لسلة المحذوفات')
