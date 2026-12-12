// Records the demo: the app runs inside a phone frame on a 1920x1080 stage with a caption per scene,
// captured with Chrome's screencast at 2x for sharp text. Run `npm run demo` (this, then build.sh), which
// writes docs/demo.mp4 and docs/demo.gif. Needs ffmpeg. Passcodes are test values and the conversation is
// simulated, so no microphone or API keys are used.
import { chromium } from "playwright-core";
import { writeFileSync, mkdirSync, rmSync, readFileSync } from "node:fs";
import worker from "../../src/worker.js";
import { serve, CHROME } from "../../tests/serve.mjs";
const OUT = new URL("./.out/", import.meta.url).pathname;
const env = { APP_PASSCODE: "demo-pass", APP_PASSCODE_OWN_KEYS: "open-sesame", OPENAI_API_KEY: "x", SONIOX_API_KEY: "y" };
const DPR = +(process.env.DPR || 2);
rmSync(OUT + "frames", { recursive: true, force: true }); mkdirSync(OUT + "frames", { recursive: true });
const site = await serve({ "/__stage.html": readFileSync(new URL("./stage.html", import.meta.url), "utf8") });
const b = await chromium.launch({ executablePath: CHROME });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: DPR, serviceWorkers: "block" });
await ctx.route("**/api/**", async (r) => { const q = r.request();
  const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() || undefined }), env);
  const body = await res.text(); setTimeout(() => r.fulfill({ status: res.status, contentType: "application/json", body }), 450); });
const p = await ctx.newPage();
await p.addInitScript(() => { if (window !== top) { localStorage.setItem("li.langChosen", "1"); localStorage.setItem("li.me", "en"); localStorage.setItem("li.them", "ja"); localStorage.setItem("li.dir", "listen"); } });
await p.goto(site.url + "/__stage.html");
await p.waitForTimeout(1500);
const f = p.frames().find((x) => x !== p.mainFrame());
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
// capture
const cdp = await ctx.newCDPSession(p); const frames = []; let n = 0;
cdp.on("Page.screencastFrame", async (e) => { const file = `frames/${String(n++).padStart(5, "0")}.jpg`; writeFileSync(OUT + file, Buffer.from(e.data, "base64")); frames.push([file, e.metadata.timestamp]); cdp.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {}); });
await p.evaluate(() => initBar(9));
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 94, maxWidth: 1920 * DPR, maxHeight: 1080 * DPR, everyNthFrame: 1 });
const W = (ms) => p.waitForTimeout(ms), S = (i, h, s) => p.evaluate(([i, h, s]) => step(i, h, s), [i, h, s]);

await S(1, "Opens on a lock", "Pick the app's language at the top: <b>14 languages</b>, and everything switches, buttons and messages too.");
await W(1800);
await f.$eval("#menu-ui > button", (e) => e.click()); await W(1100); await p.keyboard.press("Escape"); await W(900);
await S(2, "Wrong passcode", "The lock shakes and the dots fall away.");
await W(700); await f.type("#lock-input", "guess", { delay: 150 }); await W(250); await f.press("#lock-input", "Enter"); await W(2400);
await S(3, "Right passcode", "The key turns, the shackle springs open and the app opens like an iris.");
await W(600); await f.type("#lock-input", "demo-pass", { delay: 140 }); await W(250); await f.press("#lock-input", "Enter"); await W(3600);
await S(4, "Conversation mode", "Lay the phone between you and both talk. Each sentence's language is detected and it is translated <b>the other way</b>.");
await W(1200); await f.$eval("#dir-talk", (e) => e.click()); await W(1600);
await f.evaluate(() => { window.connect = async () => { await new Promise((r) => setTimeout(r, 2100)); state.sx = { words: new Map(), speakers: new Set(), t0: 0, done: null }; setStatus("listening", "live"); }; });
await f.$eval("#go", (e) => e.click()); await W(3200);
await S(5, "Both halves, both languages", "Yours at the bottom. Theirs at the top, <b>upside down</b>, so the person across the table reads it. You also hear their words in your earbuds.");
const turns = [
  ["ja", "1", ["はじめまして、", "田中です。", "今日は", "よろしく", "お願いします。"], ["Nice", " to", " meet", " you,", " I'm", " Tanaka.", " Thank", " you", " for", " today."]],
  ["en", "2", ["Nice", " to", " meet", " you", " too.", " Shall", " we", " look", " at", " the", " drawings?"], ["こちらこそ", "よろしく", "お願いします。", "図面を", "見ましょうか。"]],
  ["ja", "1", ["はい、", "三ページ目の", "寸法を", "確認", "したいです。"], ["Yes,", " I'd", " like", " to", " check", " the", " dimensions", " on", " page", " three."]],
  ["en", "2", ["Sure,", " the", " width", " there", " is", " twelve", " meters."], ["もちろんです。", "そこの", "幅は", "12メートル", "です。"]],
];
for (const [lang, spk, orig, trans] of turns) {
  const other = lang === "ja" ? "en" : "ja";
  for (const w of orig) { await f.evaluate((m) => onTalk(m), { tokens: [{ text: w, is_final: true, translation_status: "original", language: lang, speaker: spk }] }); await W(170); }
  await W(350);
  for (const w of trans) { await f.evaluate((m) => onTalk(m), { tokens: [{ text: w, is_final: true, translation_status: "translation", language: other, source_language: lang, speaker: spk }] }); await W(110); }
  await W(1500);
}
await W(800);
await S(6, "Stop saves it", "Every conversation is kept on the device with who said what, and searchable in History.");
await f.$eval("#stop", (e) => e.click()); await W(2600);
await f.$eval("#open-history", (e) => e.click()); await W(2000);
await f.$eval(".item", (e) => e.click()); await W(2600);
await f.$eval("#transcript-back", (e) => e.click()); await W(700); await f.$eval("#history-back", (e) => e.click()); await W(900);
await S(7, "Everything else is in the menu", "Settings, your own <b>API keys</b>, History and Log out sit behind one button at the top right. The home screen stays clean.");
await W(900); await f.$eval("#menu-btn", (e) => e.click()); await W(2000);
await f.$eval("#m-settings", (e) => e.click()); await W(2400);
await f.$eval(".panel-body", (e) => e.scrollTo({ top: e.scrollHeight, behavior: "smooth" })); await W(2600);
await f.$eval("#set-close", (e) => e.click()); await W(1000);
await S(8, "Log out", "It asks first, then forgets the passcode and any keys on the device. Conversations stay.");
await f.$eval("#menu-btn", (e) => e.click()); await W(1100); await f.$eval("#m-logout", (e) => e.click()); await W(1800);
await f.$eval("#logout-go", (e) => e.click()); await W(2200);
await S(9, "Try it: open-sesame", "Look around, or paste your own <b>OpenAI</b> and <b>Soniox</b> keys. They stay in your browser.");
await W(600); await f.type("#lock-input", "open-sesame", { delay: 110 }); await W(250); await f.press("#lock-input", "Enter"); await W(2000);
await f.type("#k-openai", "sk-proj-xxxxxxxxxxxxxxxx", { delay: 35 }); await W(250);
await f.type("#k-soniox", "xxxxxxxxxxxxxxxxxxxx", { delay: 35 }); await W(1800);
await cdp.send("Page.stopScreencast");
writeFileSync(OUT + "frames.json", JSON.stringify(frames));
console.log("frames", frames.length, "secs", (frames.at(-1)[1] - frames[0][1]).toFixed(1), "errors", errs);
await b.close(); site.close();
