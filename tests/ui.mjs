// Browser test of every lock, menu, Settings, keys, log-out, Start and History path, with PASS/FAIL checks.
// Run: npm install, then `npm run test:ui` (Chrome) and `npm run test:ui:safari` (WebKit, Safari's engine;
// first time: `npx playwright-core install webkit`). /api/* is answered by the real Worker code with test
// passcodes, and the OpenAI and Soniox key checks are mocked, so the test needs no keys and calls neither.
import { chromium, webkit } from "playwright-core";
import { readFile } from "node:fs/promises";
import worker from "../src/worker.js";
import { serve, CHROME } from "./serve.mjs";
const env = { APP_PASSCODE: "main-test", APP_PASSCODE_OWN_KEYS: "own-test", OPENAI_API_KEY: "x", SONIOX_API_KEY: "y" };
const lang = async (code) => JSON.parse(await readFile(new URL(`../i18n/${code}.json`, import.meta.url), "utf8"));
const EN = await lang("en");
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  | " + extra : ""}`); };
for (const [path, pc, want] of [["/api/session", "own-test", 401], ["/api/soniox-key", "own-test", 401], ["/api/unlock", "nope", 401]]) {
  const r = await worker.fetch(new Request("http://x" + path, { method: "POST", headers: { "x-passcode": pc }, body: "{}" }), env);
  ok(`worker ${path} with ${pc} -> ${want}`, r.status === want, String(r.status));
}
const which = process.argv[2] || "chrome";
const bt = which === "safari" ? webkit : chromium;
const site = await serve();
const b = await bt.launch(which === "safari" ? {} : { executablePath: CHROME, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...(which === "safari" ? {} : { isMobile: true, hasTouch: true, permissions: ["microphone"] }) });
const p = await ctx.newPage();
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.route("**/api/**", async (r) => { const q = r.request(); const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() || undefined }), env); r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); });
let fakeOK = false;
await p.route("https://api.openai.com/v1/realtime/translations/client_secrets", (r) => fakeOK ? r.fulfill({ status: 200, contentType: "application/json", body: '{"value":"ek_test"}' }) : r.continue());
await p.route("https://api.soniox.com/v1/auth/temporary-api-key", (r) => fakeOK ? r.fulfill({ status: 200, contentType: "application/json", body: '{"api_key":"temp"}' }) : r.continue());
const vis = async () => (await p.$$eval(".screen", (xs) => xs.filter((x) => !x.hidden).map((x) => x.id))).join(",");
const txt = (s) => p.$eval(s, (e) => e.textContent.trim());
const hidden = (s) => p.$eval(s, (e) => e.hidden);
const ls = (k) => p.evaluate((k) => localStorage.getItem("li." + k), k);
const tap = (s) => p.$eval(s, (e) => e.click());
const W = (ms) => p.waitForTimeout(ms);

await p.goto(site.url + "/"); await W(1200);
ok("opens on the lock", (await vis()) === "lock");
await p.fill("#lock-input", "nope"); await p.press("#lock-input", "Enter"); await W(1500);
ok("wrong passcode message", (await txt("#lock-msg")) === EN.wrongPasscode);
await p.fill("#lock-input", "own-test"); await p.press("#lock-input", "Enter"); await W(700);
ok("own passcode -> key step", !(await hidden("#keys-step")) && (await hidden("#code")));
await tap("#lock-btn"); await W(300);
ok("empty keys -> message", (await txt("#lock-msg")) === EN.typeKeysFirst);
fakeOK = true; await p.fill("#k-openai", "sk-good"); await p.fill("#k-soniox", "sx-good");
await tap("#lock-btn"); await W(400);
ok("unlock button shows a drawn check", (await p.$$eval("#lock-btn svg use", (u) => u.map((x) => x.getAttribute("href")))).includes("#i-check"), await txt("#lock-btn"));
await W(3500);
ok("good keys -> home", (await vis()) === "home");
ok("own keys saved", (await ls("gate")) === "own" && (await ls("okey")) === "sk-good" && (await ls("skey")) === "sx-good");
ok("no keys notice on home", await hidden("#keys-callout"));
// menu
await tap("#menu-btn"); await W(300);
ok("menu opens", !(await hidden("#menu-pop")) && (await p.getAttribute("#menu-btn", "aria-expanded")) === "true");
ok("menu says own keys", (await txt("#acct-state")) === EN.keysOwn);
ok("menu has Settings, API keys, History, Source code, Log out", (await p.$$eval("#menu-pop [role=menuitem]", (xs) => xs.map((x) => x.textContent.trim()).join("|"))) === [EN.settings, EN.apiKeys, EN.history, EN.sourceCode, EN.logOut].join("|"));
await p.keyboard.press("ArrowDown"); ok("arrow keys move in the menu", (await p.evaluate(() => document.activeElement.id)) === "m-keys");
await p.keyboard.press("Escape"); await W(200);
ok("Esc closes the menu", await hidden("#menu-pop"));
await tap("#menu-btn"); await W(200); await p.mouse.click(200, 600); await W(200);
ok("outside click closes the menu", await hidden("#menu-pop"));
// settings
await tap("#menu-btn"); await W(200); await tap("#m-settings"); await W(600);
ok("Settings opens", !(await hidden("#settings")));
ok("Settings shows the saved keys", (await p.inputValue("#okey")) === "sk-good" && (await p.inputValue("#skey")) === "sx-good");
ok("keys text for own-keys passcode", (await txt("#keys-label")) === EN.keysLabel);
await p.keyboard.press("Escape"); await W(400); ok("Esc closes Settings", await hidden("#settings"));
await p.setViewportSize({ width: 1100, height: 844 }); await W(200);
await tap("#menu-btn"); await W(200); await tap("#m-settings"); await W(500); await p.mouse.click(200, 400); await W(400);
ok("backdrop click closes Settings (laptop width)", await hidden("#settings"));
await p.setViewportSize({ width: 390, height: 844 }); await W(200);
await tap("#menu-btn"); await W(200); await tap("#m-keys"); await W(900);
ok("API keys opens Settings with focus in a key field", !(await hidden("#settings")) && ["okey", "skey"].includes(await p.evaluate(() => document.activeElement.id)));
await tap('.eye[data-for="okey"]'); ok("eye shows the key", (await p.getAttribute("#okey", "type")) === "text"); await tap('.eye[data-for="okey"]');
ok("eye hides it again", (await p.getAttribute("#okey", "type")) === "password");
await p.fill("#skey", ""); await tap("#keys-save"); await W(300);
ok("own-keys passcode: both keys required", (await txt("#skey-stat")) === EN.typeKeysFirst && (await ls("skey")) === "sx-good");
await p.fill("#skey", "sx-good"); await tap("#keys-save"); await W(1200);
ok("Check and save accepts good keys", (await txt("#okey-stat")) === EN.keyAccepted && (await txt("#skey-stat")) === EN.keyAccepted);
// settings controls
const lab0 = await ls("labels"); await tap("#labels-switch"); await W(100);
ok("speaker labels switch saves", (await ls("labels")) !== lab0 && (await p.getAttribute("#labels-switch", "aria-checked")) === String((await ls("labels")) === "on"));
await tap("#labels-switch");
await tap('[data-boost="strong"]'); await W(100);
ok("mic boost saves", (await ls("boost")) === "strong" && (await p.getAttribute('[data-boost="strong"]', "aria-pressed")) === "true");
await tap('[data-boost="off"]'); await tap('[data-noise="near_field"]'); await W(100);
ok("speaker position saves", (await ls("noise")) === "near_field"); await tap('[data-noise="far_field"]');
await tap("#menu-mic button"); await W(300);
const mics = await p.$$eval("#menu-mic li", (xs) => xs.map((x) => x.textContent));
ok("microphone dropdown lists Default first", mics[0] === EN.default, mics.join(" / "));
await p.keyboard.press("Escape"); await W(200);
await tap("#set-close"); await W(400);
// log out
await p.evaluate(() => Store.put({ id: "keep", start: Date.now() - 6e5, end: Date.now(), segs: [{ t: Date.now(), kind: "out", lang: "en", text: "kept line" }] }));
await tap("#menu-btn"); await W(200); await tap("#m-logout"); await W(400);
ok("log out asks first", !(await hidden("#logout-sheet")));
await tap("#logout-cancel"); await W(300);
ok("cancel keeps you in", (await vis()) === "home" && (await ls("passcode")) === "own-test");
await tap("#menu-btn"); await W(200); await tap("#m-logout"); await W(300); await tap("#logout-go"); await W(1800);
ok("log out -> lock with message", (await vis()) === "lock" && (await txt("#lock-msg")) === EN.loggedOut);
ok("log out forgets passcode and keys", !(await ls("passcode")) && !(await ls("okey")) && !(await ls("skey")) && !(await ls("gate")));
ok("conversations survive log out", (await p.evaluate(async () => (await Store.all()).length)) >= 1);
// look around, then Start asks for keys
await p.fill("#lock-input", "own-test"); await p.press("#lock-input", "Enter"); await W(700); await tap("#look"); await W(3900);
ok("look around -> home with keys notice", (await vis()) === "home" && !(await hidden("#keys-callout")));
await tap("#menu-btn"); await W(200); ok("menu says keys missing", (await txt("#acct-state")) === EN.keysMissing); await p.keyboard.press("Escape");
await tap("#go"); await W(900);
ok("Start without keys -> message + Settings at the keys", (await txt("#errors")) === EN.needKeys && !(await hidden("#settings")));
await tap("#set-close"); await W(400);
await tap("#callout-keys"); await W(700); ok("notice button opens the keys", !(await hidden("#settings"))); await tap("#set-close"); await W(400);
// main passcode
await tap("#menu-btn"); await W(200); await tap("#m-logout"); await W(300); await tap("#logout-go"); await W(1800);
await p.fill("#lock-input", "main-test"); await p.press("#lock-input", "Enter"); await W(3900);
ok("main passcode -> home, gate ours", (await vis()) === "home" && (await ls("gate")) === "ours");
await tap("#menu-btn"); await W(200); ok("menu says shared keys", (await txt("#acct-state")) === EN.keysShared);
await tap("#m-keys"); await W(800); ok("keys text says optional", (await txt("#keys-label")) === EN.ownKeysLabel);
await tap("#keys-save"); await W(400); ok("main passcode: empty keys save without error", (await txt("#okey-stat")) === "" && !(await p.$eval("#okey", (e) => e.classList.contains("bad"))));
await tap("#set-close"); await W(400);
// start animation then a failed session. Speaker labels are on by default, so Start also asks for a Soniox key;
// that answer comes after the failure, and no Soniox connection may be opened for a Start that already failed.
await p.route("**/api/session", async (r) => { await new Promise((z) => setTimeout(z, 1500)); r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"test stop"}' }); });
await p.route("**/api/soniox-key", async (r) => { await new Promise((z) => setTimeout(z, 2000)); r.fulfill({ status: 200, contentType: "application/json", body: '{"key":"temp"}' }); });
const asked = {}; p.on("request", (q) => { const m = q.url().match(/\/api\/(session|soniox-key)$/); if (m) asked[m[1]] = Date.now(); });
let sockets = 0; p.on("websocket", () => sockets++);
if (which === "chrome") { // headless WebKit cannot grant the microphone, so Start stops before the server there
await tap("#go"); await W(700);
ok("Start shows the connecting orb", (await p.$eval("#go", (e) => e.className)).includes("connecting"));
ok("Start asks for both keys at once", asked.session && asked["soniox-key"] && Math.abs(asked.session - asked["soniox-key"]) < 300, JSON.stringify(asked));
await W(1700); ok("failed start shows the error", (await txt("#errors")).includes("test stop"), await txt("#errors"));
await W(1200); ok("no speaker-label connection after a failed start", sockets === 0 && (await p.evaluate(() => state.ws === null)), String(sockets));
}
// history and transcript
await tap("#open-history"); await W(600);
ok("history lists the kept conversation", (await vis()) === "history" && (await p.$$(".item")).length >= 1 && (await txt("#history-count")) !== "");
await tap(".item"); await W(500); ok("transcript opens", (await vis()) === "transcript-screen");
await tap("#t-delete"); await W(150); ok("delete asks to tap again", (await txt("#t-delete span")) === EN.tapAgain);
await W(3100); ok("delete disarms", (await txt("#t-delete span")) === EN.delete);
await tap("#transcript-back"); await W(300); await p.fill("#search", "zzzz"); await W(300);
ok("search with no match shows empty state", (await txt("#history-list .empty")) === EN.noMatch);
await tap("#history-back"); await W(300);
await tap("#menu-btn"); await W(200); await tap("#m-history"); await W(500); ok("menu History opens history", (await vis()) === "history"); await tap("#history-back"); await W(300);
// the phone's Back steps through the app: conversation -> History -> Home, and closes Settings
await p.click("#open-history"); await W(500); await p.click("#history-list .item"); await W(500);
const where = async () => `${await vis()}${(await hidden("#settings")) ? "" : "+settings"} ${new URL(p.url()).hash}`;
const goBack = async () => { await p.goBack({ waitUntil: "commit" }).catch(() => {}); await W(600); };
ok("conversation has its own address", (await where()) === "transcript-screen #conversation", await where());
await goBack(); ok("Back -> History", (await where()) === "history #history", await where());
await goBack(); ok("Back -> Home", (await where()) === "home ", await where());
await p.evaluate(() => openSettings()); await W(500); await goBack(); ok("Back closes Settings", (await where()) === "home ", await where());
// a long history scrolls; no row is squashed to fit the screen
await p.evaluate(async () => { for (let i = 0; i < 30; i++) { const s = Date.now() - (i + 2) * 36e5; await Store.put({ id: "many" + i, start: s, end: s + 6e5, segs: [{ t: s, kind: "out", lang: "en", text: "line " + i }] }); } });
await tap("#open-history"); await W(900);
const rows = await p.$$eval("#history-list .item", (xs) => xs.map((x) => [Math.round(x.getBoundingClientRect().height), x.scrollHeight]));
ok("long history: every row at full height, list scrolls", rows.length >= 30 && rows.every(([h, need]) => h + 1 >= need) && (await p.$eval("#history-list", (l) => l.scrollHeight > l.clientHeight)), `${rows.length} rows, heights ${[...new Set(rows.map((r) => r[0]))].join("/")}`);
await tap("#history-back"); await W(300);
// conversation mode swap icon, Japanese UI
await tap("#dir-talk"); await W(300);
ok("conversation subtitle uses a drawn swap icon", (await p.$$eval("#go-sub use", (u) => u.map((x) => x.getAttribute("href")).join())) === "#i-swap");
await p.evaluate(() => setMyLanguage("ja")); await W(500);
const JA = await lang("ja");
await tap("#menu-btn"); await W(200);
ok("Japanese menu", (await p.$$eval("#menu-pop [role=menuitem]", (xs) => xs.map((x) => x.textContent.trim()).join("|"))) === [JA.settings, JA.apiKeys, JA.history, JA.sourceCode, JA.logOut].join("|"));
await tap("#m-settings"); await W(500); ok("Japanese settings title", (await txt("#set-title")) === JA.settings);
ok("no emoji left on screen", !(await p.evaluate(() => /[⌀-⏿①-⓿■-➿\u{1F000}-\u{1FAFF}]/u.test(document.body.innerText))));
ok("no page errors", errs.length === 0, errs.join(" ; "));
await b.close(); site.close();
console.log(`\n${which}: ${fails ? fails + " FAILED" : "all passed"}`);
process.exit(fails ? 1 : 0);
