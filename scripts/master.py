"""audio/raw.wav -> audio/mix.wav على -14 LUFS وسقف -1 dBTP ويطبع القياس الحقيقي"""
import subprocess
from sfxkit import measure


def master(src='audio/raw.wav', out='audio/mix.wav', target=-14):
    g = target - measure(src)[0]
    for _ in range(5):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'volume={g:.2f}dB,aresample=192000,alimiter=limit=0.86:attack=3:release=60:level=false,aresample=48000', '-c:a', 'pcm_s24le', out], check=True)
        i, tp = measure(out)
        if abs(i - target) < .2: break
        g += target - i
    print(f'المكس {i} LUFS  الذروة {tp} dBTP'); return i, tp


if __name__ == '__main__': master()
