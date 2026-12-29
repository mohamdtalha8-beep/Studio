"""تفريغ محلي بتوقيت كل كلمة ← words.json
  python transcribe.py <صوت أو فيديو> <words.json> [--script script.txt] [--model small] [--lang ar] [--prompt "أسماء وكلمات صعبة"]
--script: نص المستخدم الصحيح. الكلام ينكتب منه بالحرف والتوقيت من الصوت ويطبع الأماكن اللي اختلفت عشان تشيك عليها
الصوت ينفك بـffmpeg ويدخل كمصفوفة (مو ملف) عشان ما يتأثر بنسخة PyAV
الموديل لازم يكون موجود على الجهاز إلا لو انحط --download
"""
import sys, json, re, argparse, difflib, subprocess
import numpy as np
import cvio  # ترميز الطباعة


def flat(s):
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s); s = re.sub('[أإآٱ]', 'ا', s).replace('ة', 'ه').replace('ى', 'ي').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub(r'[^\w]', '', s).lower()


def align(hyp, text):
    """كل كلمة من النص تاخذ وقت اللي يقابلها بالتفريغ. لو العدد مختلف ينقسم الوقت على طول الكلمات"""
    ref = [w for w in text.split() if flat(w)]; out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [flat(h['w']) for h in hyp], [flat(r) for r in ref], autojunk=False).get_opcodes():
        if op == 'delete': print(f"  {hyp[i1]['start']:.2f}: انقال ومو بالنص «{' '.join(h['w'] for h in hyp[i1:i2])}»"); continue
        R = ref[j1:j2]
        if i2 - i1 == j2 - j1: out += [{'w': r, 'start': h['start'], 'end': h['end']} for r, h in zip(R, hyp[i1:i2])]
        else:
            if i2 > i1: a, b = hyp[i1]['start'], hyp[i2 - 1]['end']
            else:  # كلمة بالنص ما طلعت بالتفريغ: تاخذ من وقت اللي قبلها
                a = out[-1]['end'] if out else 0; b = hyp[i1]['start'] if i1 < len(hyp) else a
                if b - a < .12 * len(R) and out: q = out.pop(); R = [q['w']] + R; a = q['start']; b = max(b, q['end'])
            n = np.array([len(flat(r)) + 1 for r in R], float); c = a + (b - a) * np.concatenate([[0], np.cumsum(n) / n.sum()])
            out += [{'w': r, 'start': round(float(c[k]), 2), 'end': round(float(c[k + 1]), 2)} for k, r in enumerate(R)]
        if op != 'equal': print(f"  {out[-1]['start']:.2f}: «{' '.join(h['w'] for h in hyp[i1:i2])}» ← «{' '.join(ref[j1:j2])}»")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('--model', default='small'); ap.add_argument('--script')
    ap.add_argument('--lang', default='ar'); ap.add_argument('--prompt'); ap.add_argument('--download', action='store_true'); ap.add_argument('--quiet', action='store_true')
    a = ap.parse_args()
    from faster_whisper import WhisperModel
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', a.src, '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'], stdout=subprocess.PIPE, check=True).stdout
    m = WhisperModel(a.model, device='cpu', compute_type='int8', local_files_only=not a.download)
    segs, info = m.transcribe(np.frombuffer(raw, np.float32), language=a.lang, initial_prompt=a.prompt, word_timestamps=True, condition_on_previous_text=False)   # بدونها ممكن يألف كلام إنكليزي بعد أول غلطة ويطلع الفحص غلط
    words = []
    for s in segs:
        if not a.quiet: print(f'{s.start:6.2f} {s.end:6.2f} {s.text.strip()}')
        words += [{'w': w.word.strip(), 'start': round(float(w.start), 2), 'end': round(float(w.end), 2)} for w in s.words]
    if a.script: print('الفروق بين النص والتفريغ:'); words = align(words, open(a.script, encoding='utf-8-sig').read())
    json.dump(words, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    if not a.quiet: print(f'{info.language} {len(words)} كلمة ← {a.out}')


if __name__ == '__main__':
    main()
