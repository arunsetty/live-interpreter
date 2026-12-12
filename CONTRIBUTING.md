# Contributing

Thanks for helping. Issues and pull requests are welcome.

## Run it locally

The page is static files in `public/`. With your own OpenAI key you don't need the Worker:

```sh
cd public && python3 -m http.server 8787
```

Open http://localhost:8787, tap **Use your own OpenAI key** and paste your key. To run the Worker too (passcode mode), use `bunx wrangler dev` with the secrets from the README in a `.dev.vars` file. Never commit that file; it's in `.gitignore`.

## Ground rules

- **Keys go only to OpenAI or Soniox.** Don't add analytics, CDNs, web fonts or any other outside host. The Content Security Policy in `public/index.html` blocks them on purpose.
- **Every word on screen is translated.** Add new text to `i18n/en.json` and the same key to every other `i18n/*.json`, then run `node scripts/build-i18n.mjs`. CI fails if a language is missing a key or `public/i18n.js` is out of date.
- **Bump the cache name** in `public/sw.js` when you change `index.html`, `i18n.js` or the icons, so installed apps update.
- **Test on a phone** if you touch audio or layout. Real microphones and earbuds behave differently from a laptop.

## Translations

Each interface language was written once and hasn't been reviewed by a native speaker. If yours reads oddly, edit `i18n/<code>.json` and open a pull request.
