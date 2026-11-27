"""Tek replikli kayıtları kırpar ve oyuna koyar.

Kullanım:  python tools/trim_lines.py <önek> <karakter> <set> <adet>
Örnek:     python tools/trim_lines.py duni19-sola duni19 joy 12
Girdi:     voice-src/<önek>-<set><n>.wav   (her dosyada tek replik; AI Studio'da tek tek üretildi)
Çıktı:     public/voices/<karakter>/en-<set><n>.wav  (baştaki/sondaki sessizlik kırpılır, uçlar yumuşatılır)
"""
import sys
import wave
import array
from pathlib import Path

root = Path(__file__).resolve().parent.parent
prefix, char, setname, count = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
out = root / 'public' / 'voices' / char
out.mkdir(parents=True, exist_ok=True)
ok = 0
for k in range(1, count + 1):
    src = root / 'voice-src' / f'{prefix}-{setname}{k}.wav'
    if not src.exists():
        print(f'YOK: {src.name}')
        continue
    with wave.open(str(src), 'rb') as w:
        assert w.getsampwidth() == 2 and w.getnchannels() == 1, 'mono 16 bit bekleniyor'
        sr = w.getframerate()
        data = array.array('h', w.readframes(w.getnframes()))
    n = int(sr * 0.02)
    rms = [(sum(x * x for x in data[i:i + n]) / max(1, len(data[i:i + n]))) ** 0.5 for i in range(0, len(data), n)]
    thr = (max(rms) or 1) * 0.035
    voiced = [i for i, r in enumerate(rms) if r > thr]
    if not voiced:
        print(f'SESSİZ: {src.name}')
        continue
    pad = int(sr * 0.06)
    a = max(0, voiced[0] * n - pad)
    b = min(len(data), (voiced[-1] + 1) * n + pad)
    part = data[a:b]
    fade = min(len(part) // 4, int(sr * 0.015))
    for i in range(fade):
        part[i] = int(part[i] * i / fade)
        part[-1 - i] = int(part[-1 - i] * i / fade)
    with wave.open(str(out / f'en-{setname}{k}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(part.tobytes())
    ok += 1
    print(f'{setname}{k}: {len(part) / sr:.2f}s')
print(f'{ok}/{count} yazıldı: {out}')
