"""Mevcut Goal! Yay! kayıtlarından kısa son ünlemi çıkarır; yeni TTS üretmez."""
from pathlib import Path
import array
import math
import wave

root = Path(__file__).resolve().parent.parent / 'public' / 'voices'
for character in ['duni', 'duni19', 'minolya', 'neal24']:
    folder = root / character
    source = folder / 'en-goal.wav'
    with wave.open(str(source)) as w:
        params = w.getparams()
        rate = w.getframerate()
        samples = array.array('h', w.readframes(w.getnframes()))
    assert params.nchannels == 1 and params.sampwidth == 2
    window = int(rate * .01)
    rms = [math.sqrt(sum(v*v for v in samples[i:i+window]) / max(1, len(samples[i:i+window]))) for i in range(0, len(samples), window)]
    active = [i for i, v in enumerate(rms) if v > max(rms) * .1]
    gaps = [(a,b) for a,b in zip(active, active[1:]) if b-a >= 7 and .2 < a*.01 < len(samples)/rate-.3]
    assert gaps, f'{source}: sözcük sınırını elle kontrol edin'
    _, end_gap = max(gaps, key=lambda item: item[1]-item[0])
    start = max(0, int((end_gap*.01-.04)*rate))
    end = min(len(samples), int((active[-1]*.01+.07)*rate))
    clip = samples[start:end]
    assert .15 < len(clip)/rate < 1.5
    fade = min(int(rate*.015), len(clip)//4)
    for i in range(fade):
        clip[i] = int(clip[i]*i/fade)
        clip[-1-i] = int(clip[-1-i]*i/fade)
    with wave.open(str(folder / 'en-cheer.wav'), 'wb') as w:
        w.setparams(params)
        w.writeframes(clip.tobytes())
    print(character, source.name, f'{start/rate:.2f}s -> {end/rate:.2f}s', f'({len(clip)/rate:.2f}s)')
