"""Gemini TTS ile tek parça üretilen karakter kaydını sessizliklerden repliklere böler.

Kullanım:  python tools/split_voice.py voice-src/duni-leda.wav duni
Çıktı:     public/voices/<karakter>/<dil>-<olay>.wav  (12 dosya)

Kayıttaki sıra (her biri ayrı bağırış, aralarda sessizlik):
  TR start, EN start, TR goal, EN goal, TR oops, EN oops,
  TR save,  EN save,  TR win,  EN win,  TR lose, EN lose
"""
import sys
import wave
import array
from pathlib import Path

EVENTS = ['start', 'goal', 'oops', 'save', 'win', 'lose']
ORDER = [(lang, ev) for ev in EVENTS for lang in ['tr', 'en']]
# Tek dilli kayıt: python tools/split_voice.py kayit.wav karakter --lang tr  (6 replik, yalnız o dil)
if '--lang' in sys.argv:
    _l = sys.argv[sys.argv.index('--lang') + 1]
    ORDER = [(_l, ev) for ev in EVENTS]
    del sys.argv[sys.argv.index('--lang'):sys.argv.index('--lang') + 2]
# Çeşitli replik seti: python tools/split_voice.py kayit.wav karakter --set joy 12  → en-joy1.wav … en-joy12.wav
if '--set' in sys.argv:
    _i = sys.argv.index('--set')
    _name, _n = sys.argv[_i + 1], int(sys.argv[_i + 2])
    # isteğe bağlı başlangıç numarası: --set joy 6 7 → en-joy7 … en-joy12
    _start = int(sys.argv[_i + 3]) if len(sys.argv) > _i + 3 and sys.argv[_i + 3].isdigit() else 1
    ORDER = [('en', f'{_name}{k}') for k in range(_start, _start + _n)]
    del sys.argv[_i:_i + (4 if _start != 1 or (len(sys.argv) > _i + 3 and sys.argv[_i + 3].isdigit()) else 3)]
JOIN = []
while '--join' in sys.argv:
    _i = sys.argv.index('--join')
    JOIN.append(int(sys.argv[_i + 1]))
    del sys.argv[_i:_i + 2]


def load(path):
    with wave.open(str(path), 'rb') as w:
        assert w.getsampwidth() == 2 and w.getnchannels() == 1, 'mono 16 bit bekleniyor'
        sr = w.getframerate()
        data = array.array('h', w.readframes(w.getnframes()))
    return sr, data


def segments(sr, data, min_gap=0.30, frame=0.02):
    n = int(sr * frame)
    rms = []
    for i in range(0, len(data), n):
        chunk = data[i:i + n]
        rms.append((sum(x * x for x in chunk) / max(1, len(chunk))) ** 0.5)
    peak = max(rms) or 1
    thr = peak * 0.035  # yaklaşık -29 dB
    voiced = [r > thr for r in rms]
    segs, start, quiet = [], None, 0
    gap_frames = int(min_gap / frame)
    for i, v in enumerate(voiced):
        if v:
            if start is None:
                start = i
            quiet = 0
        elif start is not None:
            quiet += 1
            if quiet >= gap_frames:
                segs.append((start, i - quiet + 1))
                start, quiet = None, 0
    if start is not None:
        segs.append((start, len(voiced)))
    segs = [s for s in segs if (s[1] - s[0]) * frame >= 0.15]  # çıt sesleri at
    return [(a * n, b * n) for a, b in segs], thr


def main():
    src, name = Path(sys.argv[1]), sys.argv[2]
    want = int(sys.argv[3]) if len(sys.argv) > 3 else len(ORDER)
    sr, data = load(src)
    # boşluk eşiğini, beklenen sayıda parça çıkana kadar ayarla
    best = None
    for gap in [0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2]:
        segs, thr = segments(sr, data, gap)
        best = (gap, segs)
        if len(segs) == want:
            break
    gap, segs = best
    if len(segs) != want:
        # sonda fazladan kısık bir parça (nefes, gülüş) varsa onu at
        segs, _ = segments(sr, data, 0.45)
        gap = 0.45
        if len(segs) == want + 1:
            def level(seg):
                a, b = seg
                part = data[a:b]
                return (sum(x * x for x in part) / max(1, len(part))) ** 0.5
            if level(segs[-1]) == min(level(s) for s in segs):
                print(f'sondaki fazladan kısık parça atıldı ({segs[-1][0] / sr:.2f}s)')
                segs = segs[:-1]
    # --join 1 : 1. ve 2. parçayı tek replik say (bir cümle ikiye bölündüyse)
    if JOIN and len(segs) > want:
        for j in sorted(JOIN, reverse=True):
            segs[j - 1:j + 1] = [(segs[j - 1][0], segs[j][1])]
    print(f'{src.name}: {len(segs)} parça (boşluk {gap}s)')
    for i, (a, b) in enumerate(segs):
        print(f'  {i + 1:2d}. {a / sr:6.2f}s – {b / sr:6.2f}s  ({(b - a) / sr:.2f}s)')
    if len(segs) != want:
        print('UYARI: beklenen sayıda parça çıkmadı, dosyalar yazılmadı.')
        sys.exit(2)
    out = Path(__file__).resolve().parent.parent / 'public' / 'voices' / name
    out.mkdir(parents=True, exist_ok=True)
    pad = int(sr * 0.06)
    for (lang, ev), (a, b) in zip(ORDER, segs):
        a, b = max(0, a - pad), min(len(data), b + pad)
        part = data[a:b]
        # başta ve sonda yumuşak geçiş (tıkırtı olmasın)
        fade = min(len(part) // 4, int(sr * 0.015))
        for k in range(fade):
            part[k] = int(part[k] * k / fade)
            part[-1 - k] = int(part[-1 - k] * k / fade)
        with wave.open(str(out / f'{lang}-{ev}.wav'), 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes(part.tobytes())
    print('yazıldı:', out)


if __name__ == '__main__':
    main()
