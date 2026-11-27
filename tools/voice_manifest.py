"""Hangi karakterin hangi İngilizce repliği var? Oyunun okuduğu listeyi yazar.

Kullanım:  python tools/voice_manifest.py
Çıktı:     src/futbol/voice-lines.json  ({"duni": ["goal", "joy1", ...], ...})
Yeni replik kaydedip public/voices/<karakter>/ içine koyduktan sonra bunu çalıştırıp yeniden derle.
"""
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
voices = root / 'public' / 'voices'
out = {}
for d in sorted(p for p in voices.iterdir() if p.is_dir()):
    out[d.name] = sorted(f.stem[3:] for f in d.glob('en-*.wav'))
(root / 'src' / 'futbol' / 'voice-lines.json').write_text(json.dumps(out, indent=1), encoding='utf-8')
for k, v in out.items():
    print(k, len(v))
