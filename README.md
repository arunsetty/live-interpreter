# Live Interpreter

Japanese speech in the room → English in your earbuds, with live captions on the phone.

- Page: `public/index.html`. The phone's mic streams straight to OpenAI `gpt-realtime-translate` over WebRTC; the English audio plays in whatever is connected (earbuds).
- Worker: `src/worker.js`. One endpoint, `POST /api/session`, checks the passcode and mints a short-lived OpenAI key, so the real key stays in Cloudflare.
- Cost: $0.034 per minute of audio (~$2/hour), billed to the OpenAI key.

## Use

1. Open the site on the phone, enter the passcode, press **Start listening**, allow the mic.
2. Pick the phone's own microphone if a chip for it appears (not the earbuds' mic).
3. Lay the phone near the speaker. Press **Stop** when done (billing runs while it's on).

## Deploy (personal Cloudflare account)

```sh
bunx wrangler login
bunx wrangler secret put OPENAI_API_KEY
bunx wrangler secret put APP_PASSCODE
bunx wrangler deploy
```

Output language is `OUTPUT_LANGUAGE` in `wrangler.jsonc` (default `en`).

## Modes and languages

- **I listen**: others speak any of 70+ languages (detected automatically); you hear the "I hear" language in your earbuds.
- **I speak** (⇄ to swap): you speak; the "They hear" language plays on whatever audio output is connected, and the text shows large on screen for them. Chrome on Android cannot pick the phone speaker while Bluetooth is connected, so take an earbud out or pause Bluetooth.
- 13 languages to hear: English, Japanese, Chinese, Korean, Hindi, Spanish, French, German, Italian, Portuguese, Russian, Indonesian, Vietnamese.

## Install as an app

Open the site in Chrome on the phone, then ⋮ → **Add to Home screen**. It opens full screen; settings and passcode are remembered.

## Storage

- Conversations: IndexedDB (`live-interpreter` / `conversations`) on the device only; the app asks the browser to keep it persistent.
- Settings (languages, mode, mic, boost, passcode): localStorage, so the app opens with the last choices.

## Far-away voices

Tested with recorded Japanese made quieter and noisier: clear and moderately distant speech translate well; very faint speech makes the model invent fluent English with no Japanese heard. Any translation that arrives with no original speech around it is marked "⚠ unclear audio, may be wrong". Mic boost (Settings) is off by default because it showed no consistent gain in those tests.
