# Live Interpreter

[![check](https://github.com/arunsetty/live-interpreter/actions/workflows/check.yml/badge.svg)](https://github.com/arunsetty/live-interpreter/actions/workflows/check.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Deploy to Cloudflare](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020.svg)](https://deploy.workers.cloudflare.com/?url=https://github.com/arunsetty/live-interpreter)

**Live:** [live-interpreter.arunsetty1729.workers.dev](https://live-interpreter.arunsetty1729.workers.dev), the author's copy on Cloudflare Workers. **To try it, enter the passcode `open-sesame`.** Then either tap **Look around first** to explore the app, or paste your own [OpenAI](https://platform.openai.com/api-keys) and [Soniox](https://console.soniox.com) API keys to use it for real. Your keys stay in your browser and go only to OpenAI and Soniox. You can also [deploy your own copy](#deploy-your-own-copy) (one click, free Cloudflare account) or [run it locally](#run-it-locally).

A live interpreter that runs in the browser. Put the phone or laptop near the conversation and hear it translated in your earbuds, about 1–2 seconds behind the speaker. Captions on screen show what was said, the translation, and who said it.

It works between any two languages it supports. The speaker's language (70+) is detected automatically, and you choose the language you hear from 14: English, Japanese, Chinese, Korean, Hindi, Spanish, French, German, Italian, Portuguese, Russian, Indonesian, Vietnamese and Thai. Thai is not on OpenAI's own list of 13. It was added on 11 Dec 2026 and tested working on the live app: Thai speech in, Thai voice out, and Conversation mode between English and Thai.

It runs on Android, iPhone and desktop browsers, and can be installed as an app. It's open source under the MIT licence.

**Use it with your own OpenAI key.** Deploy your own copy (below) or run it locally. With no passcode set, the lock screen asks for a key: paste one from [platform.openai.com/api-keys](https://platform.openai.com/api-keys). The key is kept in your browser only and is sent straight to OpenAI. No server sees it, and you pay OpenAI directly for what you use. For Conversation mode and speaker labels, also add a [Soniox](https://soniox.com) key in Settings, from the menu at the top right. Tip: make a key with a monthly spending limit.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/arunsetty/live-interpreter)

<p align="center"><img src="docs/demo.gif" width="320" alt="Demo: a wrong passcode shakes the lock, the right one opens the app; Conversation mode with English at the bottom and Japanese upside down at the top; Stop saves the transcript to History; the menu opens Settings and API keys; log out; the open-sesame passcode asks for your own keys"></p>
<p align="center"><b><a href="docs/demo.mp4">▶ Watch the full demo in 1080p (68 s)</a></b><br><sub>Lock screen, Conversation mode between English and Japanese, the saved transcript in History, the menu and Settings, logging out, and the open-sesame key step. Recorded on the real app with test passcodes; the conversation is simulated, so no microphone or API keys were used.</sub></p>

## Features

- **The whole app in your language.** Pick your language once, from the language menu at the top of the lock screen or "My language" on Home. Every screen, button and message switches to it, and it's also the language you hear. The first time, the app starts in the phone's language if it's one of the 14. Language names come from the browser, so each one shows in its own script with its name in your language beside it.
- **Your key or a passcode.** With no keys on the server, the lock screen asks each person for their own OpenAI key. If you deploy a copy with your keys, you choose up to two passcodes (see Deploy your own copy):
  - **The main passcode** lets people use your keys. In Settings they can still add their own OpenAI and Soniox keys, which are then used instead.
  - **An optional second passcode** opens the app only with the person's own keys: after it, the lock asks for an OpenAI and a Soniox key and checks each with them before it opens. **Look around first** opens the app without keys; Start then asks for them in Settings. Your keys are never used with it, so you can publish it as a demo passcode.

  Whatever opened the app is remembered on the device. **Log out**, in the menu at the top right, asks first, then goes back to the lock and forgets the key or passcode. Conversations stay on the device. If the passcode is changed on the server, every device goes back to the lock.
- **Two modes.**
  - **I listen**: others talk and you hear your language in your earbuds. Tap it again, or the swap button, to flip it to **I speak**: you talk, the other person hears their language, and the text shows large on screen for them to read.
  - **Conversation**: described next.
- **Conversation mode.** No switching: lay the phone between you and both people talk. Soniox works out which language each sentence is in and translates it the other way. The screen splits in two: the bottom half shows everything in your language, and the top half, upside down, shows everything in theirs. On a laptop, tablet or any screen at least 820 px wide, the two halves sit side by side instead, both upright: yours on the left, theirs on the right. What the other person says is large, and what you said is small, so you can each check you were understood. You still hear their words in your earbuds. The transcript is saved like any other.
- **Who is speaking.** Each line is labelled Speaker 1, Speaker 2, and so on. Tap a label to type the person's name; the name then appears on all their lines in that conversation and in the saved transcript.
- **Transcripts.** Every conversation is saved on the device, with the original words, the translation, the time and the speaker. History has search across all conversations, and each conversation can be copied, shared, downloaded as text or deleted.
- **One menu for everything else.** The button at the top right opens Settings (microphone, where the speaker is, mic boost, speaker names), your own API keys, History, the source code and Log out. Home keeps only Start, the mode and the two languages.
- **Back works like an app.** The phone's Back button steps back through the screens (a saved conversation, History, Home) and closes Settings. During a conversation it asks first, so a stray swipe doesn't end it.
- **Remembers your setup.** Languages, mode, microphone and the other settings stay as you last used them.
- **Built for real rooms.**
  - A choice of microphone (pick the device's own mic, not the earbuds').
  - Noise reduction for a speaker across the table or close to the phone.
  - An optional mic boost.
  - A warning on any translation that arrives with no speech heard around it ("⚠ unclear audio, may be wrong").
- **Connection log.** On the live screen, ⓘ shows the mic in use, the connection state, whether audio is playing, and counts of what was heard and translated. Use it when something isn't working.

## How it works

```
mic ──► OpenAI gpt-realtime-translate (WebRTC) ──► translated voice in your earbuds + both transcripts
    └─► Soniox stt-rt-v6 (WebSocket, 16 kHz PCM) ──► who said each word and when ──► speaker label on each line
```

- **The page** (`public/index.html`) is a single file with no build step. The mic audio goes to OpenAI for the voice and captions. When speaker labels are on, the same audio also goes to Soniox, which is used only to tell the speakers apart. In Conversation mode, Soniox also provides the words on screen, using its language detection and two-way translation; OpenAI then gives only the voice in your earbuds. Each caption line takes the speaker who said most of the words in the stretch of audio that line came from.
- **With your own key** the page asks OpenAI (and Soniox) directly for a short-lived session key; both services allow this from a browser. The page carries a Content Security Policy that lets it connect only to itself, OpenAI and Soniox, so a saved key can't be sent anywhere else.
- **The Worker** (`src/worker.js`) on Cloudflare serves the page and, if it has been given keys, lets passcode holders use them. The page never sees those keys. Every endpoint except `/api/config` checks the passcode first:

  | Endpoint | What it does |
  |---|---|
  | `GET /api/config` | Tells the page whether this server has its own keys behind a passcode. If not, the lock screen asks only for your own key. |
  | `POST /api/unlock` | Checks the passcode for the lock screen and says which kind it is: the main one (this server's keys) or the own-keys one, which `/api/session` and `/api/soniox-key` refuse. A wrong one is answered after a short delay, to slow guessing. |
  | `POST /api/session` | Creates a short-lived OpenAI key for one translation session. |
  | `POST /api/soniox-key` | Creates a single-use Soniox key, valid for 60 seconds, to open one speaker-label stream. |

- **Storage:**
  - Conversations are kept on the device only, in IndexedDB (database `live-interpreter`, store `conversations`). The app asks the browser to keep it from being cleared.
  - Settings, the passcode and your own keys are kept in localStorage on the device.
  - Nothing is stored on the server.

## Privacy

Your audio goes to OpenAI, and to Soniox when Conversation mode or speaker labels are on. It goes nowhere else. Transcripts stay on your device, and the server stores nothing.

## Interface languages

All the interface text is in `i18n/<code>.json`, one file per language. `en.json` is the source. To change or add text:

1. Edit `i18n/en.json`, then add the same key to the other files.
2. Run `node scripts/build-i18n.mjs`. It writes `public/i18n.js`, and it stops if any language is missing a key or changes a `{placeholder}`.
3. Bump the cache name in `public/sw.js`.

Each translation was written once and has not been reviewed by a native speaker. Corrections are welcome.

## Cost

| Part | Price | Source |
|---|---|---|
| Translation and voice (OpenAI) | $0.034 per minute, about $2.04 an hour | OpenAI pricing for `gpt-realtime-translate` |
| Speaker labels (Soniox, no translation) | about $0.12 an hour | Soniox pricing page |

You pay only while a session is running. Tap **Stop** when you're done.

## Quick start

You need an [OpenAI API key](https://platform.openai.com/api-keys) with access to `gpt-realtime-translate`. A [Soniox](https://console.soniox.com) key is optional: it adds Conversation mode and speaker labels.

1. **Get your own copy running**, either way:
   - [Deploy your own copy](#deploy-your-own-copy) on Cloudflare (one click), or
   - [run it locally](#run-it-locally) with any static web server.
2. **Open it** on your phone or laptop and paste your OpenAI key on the lock screen. Add the Soniox key in Settings, from the menu at the top right.
3. **Pick your language** at the top of the lock screen, choose **I listen** or **Conversation**, and tap **Start**. Put earbuds in to hear the translation.

## Run it locally

```sh
git clone https://github.com/arunsetty/live-interpreter.git
cd live-interpreter/public && python3 -m http.server 8787
```

Open http://localhost:8787 and paste your key. Browsers allow the microphone on `localhost`; on another device on your network, use HTTPS (for example your deployed copy). To run the Worker locally too, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Test it and re-record the demo

These are dev tools only; the app itself has no dependencies. Run `npm install` once.

- `npm run test:ui` opens the app in Chrome and runs 64 checks: the lock and both passcodes, the menu, Settings, saving keys, log out, Start, History (including a long list), the Back button and the interface language. `npm run test:ui:safari` runs the same checks in WebKit, Safari's engine (first time: `npx playwright-core install webkit`). The checks use the real Worker code with test passcodes and mock the key checks, so they need no API keys and no microphone.
- `npm run demo` records `docs/demo.mp4` (1920×1080) and `docs/demo.gif` from a scripted walkthrough, and needs `ffmpeg`. Before committing, look at `scripts/demo/.out/contact.png` and one full-size frame.

Both use Google Chrome on a Mac; set `CHROME` to the path of another Chrome or Chromium.

## Install as an app

- **Android (Chrome):** open the site, then ⋮ → **Add to Home screen**.
- **iPhone (Safari):** open the site, then Share → **Add to Home Screen**.
- **Desktop Chrome/Edge:** use the install icon in the address bar.

## Deploy your own copy

Use the **Deploy to Cloudflare** button above, or with Wrangler:

```sh
bunx wrangler login
bunx wrangler deploy
```

That's enough: everyone who opens your copy uses their own key. To also let people in with a passcode and your keys, add these secrets:

```sh
bunx wrangler secret put OPENAI_API_KEY
bunx wrangler secret put SONIOX_API_KEY   # optional: without it, passcode users get no speaker labels or Conversation mode
bunx wrangler secret put APP_PASSCODE
bunx wrangler secret put APP_PASSCODE_OWN_KEYS   # optional: a second passcode that opens the app only with the visitor's own keys
```

The page is plain static files, so `public/` can also be served from any static host. With no Worker behind it, the app works with each person's own key.

`OUTPUT_LANGUAGE` in `wrangler.jsonc` is the fallback language to hear (default `en`). When you change the shell files, bump the cache name in `public/sw.js` so installed apps pick up the new version.

## Known limits

- **Speaker labels are matched by timing.** OpenAI's text and Soniox's labels are lined up by when the words were heard. On a test conversation between two recorded voices, every line got the right speaker (20 of 20 on a fresh run), but real rooms with overlapping talk or similar voices will do worse. Lines from the last 20 seconds are re-checked as Soniox settles its labels. Labels are per conversation: Speaker 1 in one conversation isn't linked to Speaker 1 in another.
- **Faint speech is unreliable.** Very quiet or distant voices can make the translator invent fluent text it didn't hear. Those lines are flagged as unclear, and moving the device closer to the speaker is the real fix.
- **The phone speaker can't be forced while Bluetooth is connected.** Chrome on Android can't pick the phone's speaker in "I speak" mode, so take an earbud out or pause Bluetooth.
- **No custom vocabulary.** The translator can't be given a list of terms, so specialist words can come out wrong.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Translation fixes from native speakers are especially welcome. Bugs and ideas go in [Issues](https://github.com/arunsetty/live-interpreter/issues).

## Possible next steps

- Recognise the same people across conversations (voice profiles), so names are filled in automatically.
- A glossary for company and technical terms.

## Licence

[MIT](LICENSE). Use it, change it and share it; keep the licence notice.
