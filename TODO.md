# To do

## More languages to hear

Today you can hear 14 languages: the 13 OpenAI lists as output languages for `gpt-realtime-translate`, plus Thai, which isn't on OpenAI's list but was tested working on the live app on 11 Dec 2026. The speaker can use any of 70+ languages, so this only limits what you hear.

OpenAI's voice output is the limit. Soniox translates between any pair of its 60+ languages, but one of its docs pages says two-way translation must target English; check which page is current before relying on it.

Candidates to test: Tamil, Telugu, Bengali, Marathi, Arabic and Turkish first, then Dutch, Polish, Ukrainian, Malay and Filipino.

For each language, the same way Thai was added:

1. Add the code to `OUTPUT_LANGUAGES` in `src/worker.js` and to `LANGS` in `public/index.html`.
2. Test it live: start a session with that output language and check that the voice and the text come back in it. Each test costs a few cents of OpenAI usage. Also test Conversation mode between it and English.
3. Keep only the languages that pass. A language OpenAI doesn't list can stop working without notice.
4. Write `i18n/<code>.json` (every key in `en.json`) and run `node scripts/build-i18n.mjs`.
5. Update the language list in `README.md` and bump the cache name in `public/sw.js`.

Sources:
- https://developers.openai.com/cookbook/examples/voice_solutions/realtime_translation_guide (13 output languages, 70+ input)
- https://soniox.com/docs/stt/rt/real-time-translation (any pair of supported languages)
- https://soniox.com/docs/stt/core-concepts/real-time-translation (two-way to English only)
