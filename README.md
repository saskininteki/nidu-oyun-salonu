# NiDu Arcade — 3D table football & pinball in the browser

**Play now: [nidu.nilduru.com.tr](https://nidu.nilduru.com.tr/)** · works on desktop, phones and tablets · installable as an app (PWA)

A family arcade with four original **VRoid** characters — **Duni, Minolya, Neal and Duni 19** — who really hold the rods,
cheer, dance, pout and talk. Built with **Three.js**, running entirely in the browser, with an online room server on
**Cloudflare Workers**.

| Match | Goal! | Victory |
|---|---|---|
| ![2v2 match](docs/screenshots/match.png) | ![Goal with confetti](docs/screenshots/goal.png) | ![Victory dance](docs/screenshots/victory.png) |

## Games

### NiDu Langırt (table football / foosball)
- **1v1 or 2v2**, for **1, 2 or 4 players on one device** — the computer fills empty seats (easy / medium / hard AI).
- **Play online with an invite code:** create a room, share a 5-letter code or link, friends join from their own phones.
  The host's browser runs the match; guests send inputs and render the host's state (30 Hz). Players can rejoin, and
  the computer takes over empty seats.
- Characters grip the handles with two-bone **arm IK**, step sideways, lean into pushes and react to goals with
  **Mixamo** animations retargeted to VRM.
- Controls for everyone: **Pro** (slide, kick, hold to spin, lift), **Smart** (one hand) and **Easy** (slide only,
  optional auto-kick that only helps a player who is actually playing). Keyboard, mouse, touch, gamepad.
- 4-player cup, surprise balls (gold = 2 goals, turbo, heavy), big end-of-match score with confetti.

### NiDu Pinbol (pinball)
- 1, 2 or 4 players taking turns; 1, 3 or 5 balls; big touch buttons on phones.
- The character on the backboard cheers, dances and talks during the game.

### Everywhere
- **4 languages:** Turkish, English, Korean, Japanese.
- **Character voices** generated with Gemini TTS (Google AI Studio): several short lines per character for game start,
  goals and misses, chosen randomly without repeats.
- **Music** generated with Lyria (Google AI Studio): four instrumental tracks shuffled during play, a victory tune, 🎵 toggle.
- **PWA:** add to home screen, full-screen, fast second launch and offline start via a service worker.

## How it was made

This project is built by the NiDu team together with AI assistants:
**[Claude Code](https://claude.com/claude-code)** (Anthropic), **ChatGPT / Codex** (OpenAI) and **Gemini** (Google).
The characters were designed by hand in VRoid Studio. Voices and music come from Google AI Studio.

## Tech

| Part | Used |
|---|---|
| Rendering | [three.js](https://threejs.org/) 0.170, [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) 3.3 (MToon) |
| Build | [Vite](https://vitejs.dev/) 6 (multi-page) |
| Physics | custom 2D physics with 1 ms sub-steps (8 rods, spin, lift) |
| Online | Cloudflare Worker + Durable Object (`worker/index.js`), WebSocket relay rooms |
| Hosting | Cloudflare Workers static assets + custom domain |
| Audio | Web Audio (procedural sound effects), Gemini TTS voices, Lyria music |
| Tests | in-browser integration checks (`/futbol.html?integration`), Node tests in `tests/` |

```text
src/            game code (src/futbol = table football, src/main.js = pinball, shared modules at top)
worker/         Cloudflare Worker + online room (Durable Object)
public/         voices, music, icons, portraits (character models and animations are not in this repo)
tests/          browser + Node tests
tools/          voice cutting, model shrinking, icon generation
```

## Running locally

```bash
npm install
npm run dev          # Vite dev server
npm run build        # production build (dist/)
npm run build:poki   # separate build for game portals (dist-poki/)
```

> **Note:** The character models (`public/models/*.vrm`) and animations (`public/animations/*.fbx`) are **not included**
> in this repository — see below. Without them the game code builds, but characters will not load.

## Rights

- **Code:** © NiDu. All rights reserved. You may read and learn from it; please ask before reusing it. See [LICENSE](LICENSE).
- **Characters** Duni, Minolya, Neal and Duni 19 (names, models, portraits, voices): original NiDu characters,
  **all rights reserved**. Unauthorized use outside the NiDu games is not allowed.
- **Animations** come from Adobe Mixamo and are used inside the game under Mixamo's terms; the raw files are not redistributed here.
- Third-party libraries keep their own licenses (three.js MIT, three-vrm MIT, Vite MIT).

---

## Türkçe

**NiDu Oyun Salonu** — kendi tasarladığımız dört VRoid karakterle (Duni, Minolya, Neal, Duni 19) tarayıcıda oynanan
3B **langırt** (masa futbolu) ve **pinbol**. Oyna: **[nidu.nilduru.com.tr](https://nidu.nilduru.com.tr/)**

- Langırt: 1'e 1 / 2'ye 2; aynı cihazda 1, 2 ya da 4 kişi; **davet koduyla çevrimiçi** oyun; kolay/akıllı/usta kontrol;
  karakterler tutacakları tutar, gol olunca sevinir, üzülür, konuşur.
- Pinbol: 1/2/4 kişi, 1/3/5 top, telefonda büyük düğmeler.
- 4 dil (TR, EN, KO, JA), Gemini ile karakter sesleri, Lyria ile müzik, telefona uygulama gibi eklenebilir (PWA).
- Claude Code, ChatGPT/Codex ve Gemini ile birlikte yapıldı.

**Haklar:** Kod © NiDu, tüm hakları saklıdır. Karakterler (ad, model, görsel, ses) NiDu'ya aittir; izinsiz kullanımı yasaktır.
Karakter modelleri ve Mixamo animasyonları bu depoda yoktur.
