# Tomoni

[![check](https://github.com/arunsetty/live-interpreter/actions/workflows/check.yml/badge.svg)](https://github.com/arunsetty/live-interpreter/actions/workflows/check.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Deploy to Cloudflare](https://img.shields.io/badge/deploy-Cloudflare%20Workers-f38020.svg)](https://deploy.workers.cloudflare.com/?url=https://github.com/arunsetty/live-interpreter)

**Live:** [live-interpreter.arunsetty1729.workers.dev](https://live-interpreter.arunsetty1729.workers.dev), the author's copy on Cloudflare Workers. **To try it, enter the passcode `open-sesame`.** Then either tap **Look around first** to explore the app, or paste your own [OpenAI](https://platform.openai.com/api-keys) API key to use it for real, plus a [Soniox](https://console.soniox.com) one if you have it. Your keys stay in your browser and go only to OpenAI and Soniox. You can also [deploy your own copy](#deploy-your-own-copy) (one click, free Cloudflare account) or [run it locally](#run-it-locally).

Tomoni (共に, "together" in Japanese) is a live interpreter that runs in the browser. Put the phone or laptop near the conversation and hear it translated in your earbuds, about 1–2 seconds behind the speaker. Captions on screen show what was said, the translation, and who said it.

It works between any two languages it supports. The speaker's language (70+) is detected automatically, and you choose the language you hear from 16: English, Japanese, Chinese, Korean, Hindi, Spanish, French, German, Italian, Portuguese, Russian, Indonesian, Vietnamese, Thai, Tamil and Telugu. Thai is not on OpenAI's own list of 13. It was added on 11 Dec 2026 and tested working on the live app: Thai speech in, Thai voice out, and Conversation mode between English and Thai. Tamil and Telugu, also not on that list, were added on 25 Dec 2026 after a test with computer voices. Soniox got nearly all of it right in both directions; OpenAI's voice works in both but made more mistakes, so use a Soniox key for these two if you can.

It runs on Android, iPhone and desktop browsers, and can be installed as an app. It's open source under the MIT licence.

**Use it with your own OpenAI key.** Deploy your own copy (below) or run it locally. With no passcode set, the lock screen asks for a key: paste one from [platform.openai.com/api-keys](https://platform.openai.com/api-keys). The key is kept in your browser only and is sent straight to OpenAI. No server sees it, and you pay OpenAI directly for what you use. For Conversation mode, speaker labels and the Soniox voices, also add a [Soniox](https://soniox.com) key in Settings, from the menu at the top right. Tip: make a key with a monthly spending limit.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/arunsetty/live-interpreter)

<p align="center"><img src="docs/demo.gif" width="320" alt="Demo: a wrong passcode shakes the lock, the right one opens the app; Conversation mode with English at the bottom and Japanese upside down at the top; Stop saves the transcript to History; the menu opens Settings and API keys; log out; the open-sesame passcode asks for your own keys"></p>
<p align="center"><b><a href="docs/demo.mp4">▶ Watch the full demo in 1080p (68 s)</a></b><br><sub>Lock screen, Conversation mode between English and Japanese, the saved transcript in History, the menu and Settings, logging out, and the open-sesame key step. Recorded on the real app with test passcodes; the conversation is simulated, so no microphone or API keys were used.</sub></p>

## Features

- **The whole app in your language.** Pick your language once, from the language menu at the top of the lock screen or "My language" on Home. Every screen, button and message switches to it, and it's also the language you hear. The first time, the app starts in the phone's language if it's one of the 16. Language names come from the browser, so each one shows in its own script with its name in your language beside it.
- **Your key or a passcode.** With no keys on the server, the lock screen asks each person for their own OpenAI key. If you deploy a copy with your keys, you choose up to two passcodes (see Deploy your own copy):
  - **The main passcode** lets people use your keys. In Settings they can still add their own OpenAI and Soniox keys, which are then used instead.
  - **An optional second passcode** opens the app only with the person's own keys: after it, the lock asks for an OpenAI key and, if they have one, a Soniox key, and checks each with them before it opens. **Look around first** opens the app without keys; Start then asks for the OpenAI one in Settings. Your keys are never used with it, so you can publish it as a demo passcode.

  Whatever opened the app is remembered on the device. **Log out**, in the menu at the top right, asks first, then goes back to the lock and forgets the key or passcode. Conversations stay on the device (and in the online copy, if it is on). If the passcode is changed on the server, every device goes back to the lock.
- **Two modes.**
  - **I listen**: others talk and you hear your language in your earbuds. Tap it again, or the swap button, to flip it to **I speak**: you talk, the other person hears their language, and the text shows large on screen for them to read.
  - **Conversation**: described next.
- **Conversation mode.** No switching: lay the phone between you and both people talk. Soniox works out which language each sentence is in and translates it the other way. The screen splits in two: the bottom half shows everything in your language, and the top half, upside down, shows everything in theirs. On a laptop, tablet or any screen at least 820 px wide, the two halves sit side by side instead, both upright: yours on the left, theirs on the right. What the other person says is large, and what you said is small, so you can each check you were understood. You still hear their words in your earbuds. The transcript is saved like any other. Sitting next to each other? The button at the bottom of the live screen turns the top half around, so both halves face the same way, and the app remembers it.
- **Online meetings.** On a computer with Chrome or Edge, open the Zoom, Meet or Teams call in another browser tab and turn on **Online meeting** on Home. Start asks which tab to listen to and uses its sound, never its picture. In I listen the app hears only that tab and leaves the microphone off. In Conversation it hears the tab and your microphone together, so wear earbuds. The others in the call don't hear the translation, but they can read it if you paste the link from **Let others follow along** into the meeting chat. When the meeting's tab closes, the conversation stops and is saved. The switch is hidden on phones, Safari and Firefox, which can't share a tab's sound. The Zoom and Teams desktop apps don't work with it either.
- **Pauses by itself.** After 5 minutes without a word, the microphone and both connections close, so a forgotten conversation stops costing money. The app asks "Still there?"; **Keep going** carries on in the same conversation.
- **Who is speaking.** Each line is labelled Speaker 1, Speaker 2, and so on. Tap a label to type the person's name; the name then appears on all their lines in that conversation and in the saved transcript.
- **Names and terms.** In Settings, list people, companies and work words, one per line, and Soniox spells them your way in the words on screen. A line like `田中 = Tanaka` (their word = your word) also fixes the translation, both ways in Conversation mode. The list stays on the device and is sent to Soniox when a conversation starts. The Soniox voices read those same words; OpenAI's voice does not use the list.
- **Choose the voice.** Daniel and Adrian (Soniox) read the words on screen aloud, so voice and text match. OpenAI's voice translates the speech a second time by itself and can say something different. With a Soniox key or the main passcode Daniel is the default; change it in Settings under Audio. If the Soniox voice fails mid-conversation, OpenAI's takes over. With only an OpenAI key, OpenAI speaks. In Conversation mode only the translation into your language is spoken, unless you turn on the next setting.
- **Both of you hear it.** Off by default; needs a Soniox voice. In Conversation mode the phone reads both languages out loud. It waits for a pause before it speaks, and Soniox gets silence from the microphone while it does, so the app doesn't translate its own voice. Words said over it are missed, so take turns.
- **Let others follow along.** During a conversation, tap the QR button and **Start sharing**. Anyone who scans the code reads the original words and the translation live on their own phone, in the browser, with no passcode. It is off until you turn it on, and it ends when you tap Stop. Up to 100 people can read at once.
- **Summary.** Open a saved conversation and tap **Summarize** to get what it was about, with any decisions and next steps, in your language. It stays with the conversation and is included when you copy, share or download it.
- **Text size.** Normal, Large or Largest, for the live screen and saved conversations.
- **Transcripts.** Every conversation is saved on the device, with the original words, the translation, the time and the speaker. Tap a conversation's title (or "Add a name") to name it, such as "Passport office". The name sheet suggests a name from what was said, and one tap uses it. History groups conversations by day (Today, Yesterday, Last 7 days, Earlier) and shows each name; search looks through names and words across all conversations. Each conversation can be copied, shared, downloaded as text or deleted. In History, long-press a row (or right-click it) to rename or delete it without opening it.
- **Online copy.** Conversations can also be saved on the server, so a lost or wiped phone can get them back with a restore code from Settings. With the main passcode this is always on; with your own keys it is off until you turn it on. The first time the app opens after the lock, a short sheet explains this, says that the app runs on its owner's personal accounts and is not for confidential conversations (change `personalNote` in `i18n/` if that is not true of your copy), and asks for your name, which is optional and can be skipped for good. If the phone closes the app in the middle of a conversation, it is saved online the next time the app opens. Deleting a conversation on the phone deletes the online copy too, and Settings has a button that deletes the whole online copy. It needs a D1 database on the server (see Deploy your own copy); without one, everything stays on the device.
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
mic ──► Soniox stt-rt-v6 (WebSocket, 16 kHz PCM) ──► words on screen: what was said + its translation + who said it
    │                                                └─► Soniox tts-rt-v2 (WebSocket) ──► translated voice in your earbuds
    └─► OpenAI gpt-realtime-translate (WebRTC) ──► translated voice, when OpenAI is picked, or as the backup
```

- **The page** (`public/index.html`) is a single file with no build step. When Soniox can be used (the main passcode, or your own Soniox key), it writes the words on screen in every mode: what was said, its translation (one way in I listen and I speak, both ways in Conversation mode) and, with speaker labels on, who said each word. A Soniox voice reads the settled translation, one short stream per sentence and one at a time, because a Soniox account can only run a few at once (3 by default, across everyone using the key). OpenAI is called only when its voice is picked or as the backup. If Soniox can't connect, OpenAI writes the words and speaks instead. Without a Soniox key, OpenAI does both, and speaker labels and Conversation mode are unavailable.
- **Why Soniox writes the words.** On 24 Dec 2026 the same 14 clips (7 languages, each clean and with café-level noise) went through both. Soniox's translation meant the right thing in 7 of 7 clean clips and 4 of 7 noisy ones (2 more partly); OpenAI's in 3 of 7 and 1 of 7, and with noise it often invented text. The clips used synthetic voices, which are clearer than real people.
- **With your own key** the page asks OpenAI (and Soniox) directly for a short-lived session key; both services allow this from a browser. The page carries a Content Security Policy that lets it connect only to itself, OpenAI and Soniox, so a saved key can't be sent anywhere else.
- **The Worker** (`src/worker.js`) on Cloudflare serves the page and, if it has been given keys, lets passcode holders use them. The page never sees those keys. The key endpoints check the passcode first:

  | Endpoint | What it does |
  |---|---|
  | `GET /api/config` | Tells the page whether this server has its own keys behind a passcode. If not, the lock screen asks only for your own key. |
  | `POST /api/unlock` | Checks the passcode for the lock screen and says which kind it is: the main one (this server's keys) or the own-keys one, which `/api/session` and `/api/soniox-key` refuse. A wrong one is answered after a short delay. |
  | `POST /api/session` | Creates a short-lived OpenAI key for one translation session. |
  | `POST /api/soniox-key` | Creates a single-use Soniox key, valid for 60 seconds, to open one speech stream (`{"use":"speak"}` asks for a text-to-speech one instead, valid for an hour because each spoken sentence opens a stream). |
  | `POST /api/sync/hello`, `put`, `delete`, `restore`, `event` | The online copy (`src/store.js`): register the device, save or delete a conversation, bring them back with a restore code, and count usage. Saving is refused unless it is on for that device. |
  | `/api/share/<id>` (WebSocket) | Follow along (`src/share.js`): passes the running conversation to the people reading at `/follow`. Sharing needs a passcode if the server has one; reading needs only the link. |
  | `POST /api/admin/summary`, `conv` | The owner's admin page (`/admin`), behind its own `ADMIN_PASSCODE`. |

  Guessing is limited on all of them (`src/guard.js`): after 10 different wrong passcodes from one address within 15 minutes, every passcode from that address is refused until the 15 minutes have passed. Choose long passcodes anyway.

- **Storage:**
  - Conversations are kept on the device in IndexedDB (database `live-interpreter`, store `conversations`). The app asks the browser to keep it from being cleared.
  - Settings, the passcode and your own keys are kept in localStorage on the device.
  - Each device makes a random 128-bit ID the first time the app opens. It is also the device's restore code. The server stores only a SHA-256 fingerprint of it.
  - With the online copy on, the server's D1 database holds each conversation's text, times, speaker names and the conversation's name (if you gave it one), your own name (if you gave one), the device type, the app language and the country Cloudflare reports. Usage counts hold session length, connection time, the languages and mode, and error messages. Each device is capped at 5,000 conversations (500 with your own keys), 1.9 MB per conversation (about 5 hours of steady talk), 200 MB in all and 300 counts a day.

## Privacy

Your audio goes to Soniox (when a Soniox key is available) and to OpenAI (when its voice is speaking, or there is no Soniox key). The Soniox voices get the translated text. It goes nowhere else, and it is never stored. If you share a conversation, its text also passes through this app's server to the people reading along. The server holds it in memory while you share and writes none of it to storage. The link is the only key, so anyone who has it can read until you stop. What a reader already has on screen stays there until they close the page. When you open the sheet to name an unnamed conversation, its translated lines (up to 3,000 characters) go to OpenAI to suggest a name, with storage turned off (`store: false`). With your own OpenAI key the page sends them itself; with the shared passcode the server does. **Summarize** works the same way with the whole conversation's translated lines, and only when you tap it. In an online meeting, the sound of the tab you pick is sent the same way as the microphone's, so tell the people in the call that it is being translated.

Transcripts stay on your device unless the online copy is on. With the main passcode (this server's keys) it is always on, and the owner of the server can read the saved conversations on the admin page. With your own keys it is off unless you turn it on. API keys, passcodes and audio are never saved online. When someone enters a wrong passcode, the server keeps a keyed fingerprint of their IP address and of the guess, to limit guessing; both stop counting after 15 minutes and are deleted at the next wrong try. To remove what is saved, delete conversations on the phone or use **Delete my online copy** in Settings.

## Interface languages

All the interface text is in `i18n/<code>.json`, one file per language. `en.json` is the source. To change or add text:

1. Edit `i18n/en.json`, then add the same key to the other files.
2. Run `node scripts/build-i18n.mjs`. It writes `public/i18n.js`, and it stops if any language is missing a key or changes a `{placeholder}`.
3. Bump the cache name in `public/sw.js`.

Each translation was written once and has not been reviewed by a native speaker. Corrections are welcome.

## Cost

| Part | Price | Source |
|---|---|---|
| Translated voice (OpenAI) | $0.034 per minute, about $2.04 an hour | OpenAI pricing for `gpt-realtime-translate` |
| Translated voice (Soniox) | about $0.70 per hour of speech it generates | Soniox pricing page |
| Words on screen with translation (Soniox) | about $0.18 an hour (Soniox's own estimate; it bills by tokens, so it depends on how much is said) | Soniox pricing page |

With a Soniox voice, a session costs at most about $0.88 an hour; with OpenAI's voice, about $2.22; with the voice off, about $0.18. A summary costs about a cent at most, usually far less, and a suggested name costs well under $0.0001 (OpenAI's `gpt-6-luna`, $0.10 per 1M input tokens).

You pay only while a session is running. Tap **Stop** when you're done.

## Quick start

You need an [OpenAI API key](https://platform.openai.com/api-keys) with access to `gpt-realtime-translate`. A [Soniox](https://console.soniox.com) key is optional: it makes the words on screen more accurate and adds Conversation mode, speaker labels, voices that match the text and a cheap text-only mode.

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

- `npm run test:ui` opens the app in Chrome and runs 268 checks: the lock and both passcodes, the menu, Settings, saving keys, log out, Start, History (including a long list), an online meeting (a real second tab whose sound must reach Soniox), the Back button, the interface language, and the online copy (the welcome sheet, uploads, deletes, restore by code, own keys off by default, and the admin page), and that Start opens the live screen at once and uses a key fetched ahead, and that a failed or dropped connection (Soniox or the voice call) is retried, that the Soniox voice reads each sentence once and OpenAI takes over if it fails, that a quiet conversation pauses, that guessing passcodes is limited, and that people following along see every line, can't write, and see nothing after Stop. To run it faster, start `node tests/ui.mjs chrome net`, `... voice`, `... read`, `... share`, `... rest` and `... online` side by side. The online copy runs against an in-memory SQLite stand-in for D1 (`tests/d1.mjs`). `npm run test:ui:safari` runs the same checks in WebKit, Safari's engine (first time: `npx playwright-core install webkit`). The checks use the real Worker code with test passcodes and mock the key checks, so they need no API keys and no microphone.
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
bunx wrangler secret put ADMIN_PASSCODE   # optional: opens the admin page at /admin
```

The online copy uses a D1 database named `live-interpreter`, bound as `DB` in `wrangler.jsonc`. The file names the database but carries no ID, so `wrangler deploy` creates it in your account the first time, and the Worker creates its tables itself. Set the variable `SHARED_SAVE` to `off` to stop saving for everyone on the main passcode; the online copy is then each person's choice.

Follow along uses a Durable Object named `Share`, which the deploy also sets up. It works on Cloudflare's free plan and stores nothing. Without it, everything else still works.

The page is plain static files, so `public/` can also be served from any static host. With no Worker behind it, the app works with each person's own key.

`OUTPUT_LANGUAGE` in `wrangler.jsonc` is the fallback language to hear (default `en`). When you change the shell files, bump the cache name in `public/sw.js` so installed apps pick up the new version.

## Known limits

- **Speaker labels come from Soniox.** Real rooms with overlapping talk or similar voices will get some wrong. Labels are per conversation: Speaker 1 in one conversation isn't linked to Speaker 1 in another.
- **Faint speech is unreliable.** Very quiet or distant voices can make the translator invent fluent text it didn't hear. Those lines are flagged as unclear, and moving the device closer to the speaker is the real fix.
- **The phone speaker can't be forced while Bluetooth is connected.** Chrome on Android can't pick the phone's speaker in "I speak" mode, so take an earbud out or pause Bluetooth.
- **Names and terms work with Soniox only.** OpenAI's translator can't be given a list, so without a Soniox key specialist words can come out wrong.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Translation fixes from native speakers are especially welcome. Bugs and ideas go in [Issues](https://github.com/arunsetty/live-interpreter/issues).

## Possible next steps

- Recognise the same people across conversations (voice profiles), so names are filled in automatically.

## Licence

[MIT](LICENSE). Use it, change it and share it; keep the licence notice.
