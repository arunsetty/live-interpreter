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
