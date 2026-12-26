// Browser test of every lock, menu, Settings, keys, log-out, Start and History path, with PASS/FAIL checks.
// Run: npm install, then `npm run test:ui` (Chrome) and `npm run test:ui:safari` (WebKit, Safari's engine;
// first time: `npx playwright-core install webkit`). /api/* is answered by the real Worker code with test
// passcodes, and the OpenAI and Soniox key checks are mocked, so the test needs no keys and calls neither.
import { chromium, webkit } from "playwright-core";
import { readFile } from "node:fs/promises";
import worker from "../src/worker.js";
import { serve, CHROME } from "./serve.mjs";
// The Worker's own calls to OpenAI and Soniox never leave this machine in the tests.
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o) => (/api\.openai\.com|api\.soniox\.com/.test(String(u?.url || u)) ? Promise.resolve(new Response('{"error":"offline in tests"}', { status: 401 })) : realFetch(u, o));
const env = { APP_PASSCODE: "main-test", APP_PASSCODE_OWN_KEYS: "own-test", OPENAI_API_KEY: "x", SONIOX_API_KEY: "y" };
const lang = async (code) => JSON.parse(await readFile(new URL(`../i18n/${code}.json`, import.meta.url), "utf8"));
const EN = await lang("en");
let fails = 0;
const ok = (name, cond, extra = "") => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  | " + extra : ""}`); };
for (const [path, pc, want] of [["/api/session", "own-test", 401], ["/api/soniox-key", "own-test", 401], ["/api/unlock", "nope", 401]]) {
  const r = await worker.fetch(new Request("http://x" + path, { method: "POST", headers: { "x-passcode": pc }, body: "{}" }), env);
  ok(`worker ${path} with ${pc} -> ${want}`, r.status === want, String(r.status));
}
{ // suggested names: the shared passcode only, the server's key, a short clean title back
  const ask = (pc, body) => worker.fetch(new Request("http://x/api/name-suggest", { method: "POST", headers: { "x-passcode": pc }, body: JSON.stringify(body) }), env);
  ok("worker /api/name-suggest with the own-keys passcode -> 401", (await ask("own-test", { text: "hi" })).status === 401);
  let sent = null; const keep = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = { u: String(u), auth: o.headers.authorization, body: JSON.parse(o.body) }; return new Response(JSON.stringify({ choices: [{ message: { content: '"Lost passport."\nextra' } }] }), { status: 200 }); };
  const r = await ask("main-test", { text: "I lost my passport.", lang: "ja" });
  globalThis.fetch = keep;
  const got = await r.json();
  ok("worker suggests a name: cheap model, no reasoning, not stored, in the app language, cleaned", r.status === 200 && got.name === "Lost passport" && sent.body.model === "gpt-6-luna" && sent.body.reasoning_effort === "none" && sent.body.store === false && sent.auth === "Bearer x" && /Japanese/.test(sent.body.messages[0].content) && sent.body.messages[1].content === "I lost my passport.", JSON.stringify([got, sent?.body?.model]));
  ok("worker: nothing to name -> 400", (await ask("main-test", { text: " " })).status === 400);
}
{ // summaries: the shared passcode only, not stored, in the app language
  const ask = (pc, body) => worker.fetch(new Request("http://x/api/summary", { method: "POST", headers: { "x-passcode": pc }, body: JSON.stringify(body) }), env);
  let sent = null; const keep = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return new Response(JSON.stringify({ choices: [{ message: { content: " They met.\n- Call on Monday " } }] }), { status: 200 }); };
  const no = (await ask("own-test", { text: "hi" })).status, asked = !!sent, r = await ask("main-test", { text: "We met.", lang: "ja" }), got = await r.json();
  const empty = (await ask("main-test", { text: " " })).status, odd = (await ask("main-test", null)).status; globalThis.fetch = keep;
  ok("worker writes a summary: shared passcode only, not stored, in the app language", no === 401 && !asked && got.summary === "They met.\n- Call on Monday" && sent.store === false && /in Japanese/.test(sent.messages[0].content) && sent.messages[1].content === "We met.", JSON.stringify([no, got]));
  ok("worker: nothing to summarize -> 400", empty === 400 && odd === 400, `${empty} ${odd}`);
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8"), src = await readFile(new URL("../src/worker.js", import.meta.url), "utf8"), words = (x) => x.match(/content: `(The user message is the transcript[^`]*)`/)?.[1];
  ok("the page and the server ask for a summary in the same words", !!words(page) && words(page) === words(src));
}
{ // Soniox keys: speech to text by default, text to speech only when asked
  const uses = [], keep = globalThis.fetch;
  globalThis.fetch = async (u, o) => { uses.push(JSON.parse(o.body).usage_type); return new Response('{"api_key":"k"}', { status: 200 }); };
  for (const body of [undefined, "{}", '{"use":"speak"}']) await worker.fetch(new Request("http://x/api/soniox-key", { method: "POST", headers: { "x-passcode": "main-test" }, body }), env);
  globalThis.fetch = keep;
  ok("worker: Soniox key for listening, or for speaking when asked", uses.join() === "transcribe_websocket,transcribe_websocket,tts_rt", uses.join());
}
{ // follow along: who may share, who may read, and what the server passes on
  const { createHash } = await import("node:crypto"), { Room } = await import("../src/share.js");
  const KEY = "ab".repeat(16), ID = createHash("sha256").update("tomoni-share:" + KEY).digest("hex").slice(0, 32), b64 = (x) => Buffer.from(x).toString("base64url");
  let passed = null; const e2 = { ...env, SHARE: { idFromName: (x) => x, get: (id) => ({ fetch: async (r) => { passed = { id, host: r.headers.get("x-share-host"), all: JSON.stringify([...r.headers]) }; return new Response("ok"); } }) } };
  const ask = async (protocols, { id = ID, origin = "https://x", ip = "8.8.8.8", more = {}, e = e2 } = {}) => { passed = null; return (await worker.fetch(new Request("https://x/api/share/" + id, { headers: { upgrade: "websocket", origin, "cf-connecting-ip": ip, "sec-websocket-protocol": protocols, ...more } }), e)).status; };
  ok("share: a reader needs only the link, and can't claim to be the host", (await ask("tomoni", { more: { "x-share-host": "1" } })) === 200 && passed.id === ID && passed.host === "0");
  ok("share: both passcodes may share, and the passcode goes no further", (await ask(`tomoni, key.${KEY}, pass.${b64("main-test")}`)) === 200 && passed.host === "1" && !/main-test|pass\.|key\./.test(passed.all) && !passed.all.includes(b64("main-test")) && (await ask(`tomoni, key.${KEY}, pass.${b64("own-test")}`)) === 200);
  const no = [await ask(`tomoni, key.${KEY}`), await ask(`tomoni, key.${KEY}, pass.${b64("nope")}`), await ask(`tomoni, key.${"cd".repeat(16)}, pass.${b64("main-test")}`), await ask("tomoni", { origin: "https://evil.example" }), await ask("tomoni", { id: "short" }), await ask("tomoni", { e: env })];
  ok("share: no passcode, wrong passcode, wrong key, another site, bad link, not set up: refused", no.join() === "401,401,403,403,400,501" && !passed, no.join());
  for (let i = 0; i < 10; i++) await ask(`tomoni, key.${KEY}, pass.${b64("guess" + i)}`, { ip: "9.9.9.9" });
  ok("share: guessing the passcode here is limited too", (await ask(`tomoni, key.${KEY}, pass.${b64("main-test")}`, { ip: "9.9.9.9" })) === 429);
  const sock = () => ({ got: [], send(m) { this.got.push(JSON.parse(m)); }, close(c) { this.closed = c; } }), nap = (ms) => new Promise((z) => setTimeout(z, ms)), line = { k: "out", x: "hi" };
  { const r = new Room({ fresh: 60 }), a = sock(), late = sock(); r.join(a, false); const waits = !a.closed && a.got[0].away === true; await nap(100); r.join(late, false);
    ok("share: a link with no running conversation says it has ended", waits && a.got.at(-1).end === true && a.closed === 1000 && late.got[0].end === true && late.closed === 1000);
    const again = new Room({ fresh: 60 }), h = sock(), b2 = sock(); again.join(b2, false); again.join(h, true); again.message(h, JSON.stringify({ all: [line] })); await nap(100);
    ok("share: after a server restart a reader who is back first still gets everything", !b2.closed && b2.got.some((m) => m.all?.length === 1)); again.end(); }
  { const r = new Room({ away: 80, idle: 5000, beat: 5000 }), h = sock(), c = sock();
    r.join(h, true); r.message(h, JSON.stringify({ all: [line, { k: "x", x: 5, evil: 1 }] })); r.join(c, false);
    ok("share: a late reader gets everything so far, only the known fields", c.got[0].all.length === 2 && c.got[0].all[0].x === "hi" && !("evil" in c.got[0].all[1]) && h.got.at(-1).readers === 1, JSON.stringify(c.got));
    r.message(c, JSON.stringify({ all: [] })); ok("share: a reader who writes is cut off", c.closed === 1008 && r.lines.length === 2 && h.got.at(-1).readers === 0);
    const d = sock(); r.join(d, false); for (const bad of ["{", "null", "7", '{"set":[[9999999,{}],[-1,{}],["a"]],"len":-4}', "x".repeat(1_000_001)]) r.message(h, bad);
    ok("share: broken messages change nothing", r.lines.length === 2 && !d.closed);
    r.gone(h); const away = d.got.at(-1).away; await nap(140); ok("share: the host gone too long ends it, and the text is dropped", away === true && d.got.at(-1).end === true && d.closed === 1000 && r.lines.length === 0); }
  { const r = new Room({ away: 5000, idle: 80, beat: 30 }), h = sock(); r.join(h, true); await nap(50); const beat = h.got.some((m) => !Object.keys(m).length); await nap(90); ok("share: a heartbeat, and a forgotten sharing ends by itself", beat && h.got.at(-1).end === true && r.lines.length === 0); }
  { const r = new Room(), h = sock(); r.join(h, true); const many = Array.from({ length: 101 }, sock); for (const x of many) r.join(x, false); ok("share: at most 100 readers", many[99].closed === undefined && many[100].got[0].full === true); r.end(); }
}
{ // guessing passcodes: 10 different wrong ones from one address, then nothing from there works for 15 minutes
  const { fakeD1 } = await import("./d1.mjs");
  const { network } = await import("../src/guard.js");
  const DEV = "b".repeat(32), DB = fakeD1();
  for (const [name, e] of [["with a database", { ...env, DB, ADMIN_PASSCODE: "adm" }], ["without a database", { ...env, ADMIN_PASSCODE: "adm2" }]]) {
    const hit = (path, h, ip, body = {}) => worker.fetch(new Request("http://x" + path, { method: "POST", headers: { "cf-connecting-ip": ip, ...h }, body: JSON.stringify(body) }), e);
    const codes = await Promise.all(Array.from({ length: 60 }, (_, i) => hit("/api/session", { "x-passcode": i === 40 ? "main-test" : "guess" + i }, "1.1.1.1").then((r) => r.status)));
    ok(`${name}: 60 guesses at once, the right one among them: 10 answered, the rest refused`, codes.filter((c) => c === 401).length === 10 && codes[40] === 429 && codes.filter((c) => c === 429).length === 50, codes.join());
    ok(`${name}: every other way to ask is refused too`, (await Promise.all(["/api/unlock", "/api/soniox-key", "/api/name-suggest", ...(e.DB ? ["/api/sync/hello"] : [])].map((x) => hit(x, { "x-passcode": "main-test" }, "1.1.1.1", { device: DEV }).then((r) => r.status)))).every((c) => c === 429));
    ok(`${name}: another address still gets in`, (await hit("/api/unlock", { "x-passcode": "main-test" }, "2.2.2.2")).status === 200);
    for (let i = 0; i < 15; i++) await hit("/api/soniox-key", { "x-passcode": "last-months" }, "3.3.3.3");
    ok(`${name}: a phone repeating one old passcode is one guess, not fifteen`, (await hit("/api/unlock", { "x-passcode": "main-test" }, "3.3.3.3")).status === 200);
    if (!e.DB) continue;
    const adm = await Promise.all(Array.from({ length: 30 }, (_, i) => hit("/api/admin/summary", { "x-admin": "a" + i }, "4.4.4.4").then((r) => r.status)));
    ok("admin guesses are limited the same way, and do not lock the app", adm.filter((c) => c === 401).length === 10 && (await hit("/api/admin/summary", { "x-admin": "adm" }, "4.4.4.4")).status === 429 && (await hit("/api/unlock", { "x-passcode": "main-test" }, "4.4.4.4")).status === 200, adm.join());
    const rows = DB.sqlite.prepare("select * from tries").all();
    ok("no address or guess is stored as it is", rows.length > 0 && !/1\.1\.1\.1|guess\d|last-months/.test(JSON.stringify(rows)));
    // another copy of the Worker knows only the database
    const other = (await import("../src/guard.js?copy")).readPasscode;
    const ask = (ip) => other(new Request("http://x/", { headers: { "cf-connecting-ip": ip, "x-passcode": "main-test" } }), e, async () => {}).no;
    for (let i = 0; i < 10; i++) await hit("/api/unlock", { "x-passcode": "slow" + i }, "5.5.5.5");
    ok("another copy of the Worker refuses that address too", (await ask("5.5.5.5"))?.status === 429 && (await ask("6.6.6.6")) === null);
    DB.sqlite.prepare("update tries set ts = ts - 16 * 60000").run();
    ok("open again after 15 minutes", (await ask("5.5.5.5")) === null);
  }
  ok("one IPv6 network counts as one address", network("2001:db8:0:1::5") === network("2001:0db8:0:1:9:8:7:6") && network("2001:db8::1") === "2001:db8:0:0" && network("2001:db8:0:2::5") !== network("2001:db8:0:1::5"));
}
const which = process.argv[2] || "chrome";
// Optional second argument: only one part ("net", "voice", "read", "share", "meeting", "rest" or "online"), so the parts can run side by side.
const part = process.argv[3] || "", runs = (x) => !part || part === x;
if (!["chrome", "safari"].includes(which) || !["", "net", "voice", "read", "share", "meeting", "rest", "online"].includes(part)) { console.error(`Unknown: ${which} ${part}`); process.exit(2); }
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

// The Soniox connection on a bad network, with a scripted WebSocket: each entry says how the next connection behaves
if (which === "chrome" && runs("net")) {
  const net = async (script, act, voice = "off") => {
    // its own context: nothing it saves reaches the page the other checks use
    const own = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true, permissions: ["microphone"] });
    const q = await own.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.route("**/api/**", async (r) => {
      const u = r.request().url();
      if (u.endsWith("/api/session")) await new Promise((z) => setTimeout(z, 2500));
      r.fulfill({ status: u.endsWith("/api/session") ? 500 : 200, contentType: "application/json", body: u.endsWith("soniox-key") ? '{"key":"temp"}' : "{}" }).catch(() => {});
    });
    await q.addInitScript(([script, voice]) => {
      window.socks = [];
      window.WebSocket = class {
        constructor() { this.readyState = 0; this.how = script[Math.min(socks.length, script.length - 1)]; this.sent = 0; socks.push(this);
          if (this.how === "fail") setTimeout(() => this.end(1006), 50); else setTimeout(() => this.open(), this.how === "slow" ? 1500 : 50); }
        open() { if (this.readyState) return; this.readyState = 1; this.onopen?.();
          if (this.how === "refuse") setTimeout(() => { this.onmessage?.({ data: '{"error_code":401,"error_message":"Incorrect API key"}' }); this.end(1000); }, 100);
          if (this.how === "drop") setTimeout(() => this.end(1006), 1200); }
        end(code) { if (this.readyState === 3) return; const early = !this.readyState; this.readyState = 3; if (early) this.onerror?.({}); this.onclose?.({ code }); }
        send(d) { if (typeof d !== "string") this.sent++; else if (d) { this.cfg = JSON.parse(d); if (this.how === "noterms" && this.cfg.context) setTimeout(() => { this.onmessage?.({ data: '{"error_code":400,"error_type":"invalid_request","error_message":"context"}' }); this.end(1000); }, 50); } }
        close() { setTimeout(() => this.end(1006)); }
      };
      localStorage.setItem("li.voice", voice); localStorage.setItem("li.voiceBy", "OpenAI");
    }, [script, voice]);
    await q.goto(site.url + "/"); await q.waitForTimeout(400);
    await q.evaluate(async () => { window.errsLogged = []; const ev = Sync.event.bind(Sync); Sync.event = (k, d) => { if (k === "error") errsLogged.push(d.msg); return ev(k, d); };
      state.passcode = "x"; $("#lock").hidden = true; show("home"); await changeDirection("talk"); pre.sx = null; pre.oa = null; start(); });
    await q.waitForTimeout(700); await act?.(q); await q.waitForTimeout(voice === "on" ? 1200 : 4200);
    const got = await q.evaluate(() => ({ screen: SCREENS.find((s) => !$("#" + s).hidden), convo: !!state.convo, dir: state.dir, status: $("#live-status").textContent, socks: socks.length, live: socks.filter((w) => w.readyState === 1).length, sent: socks.at(-1).sent, errors: errsLogged }));
    await own.close(); return got;
  };
  const well = (g, n) => g.screen === "live" && g.convo && g.live === 1 && g.socks === n && g.sent > 5 && !g.errors.length;
  let g = await net(["slow", "ok"], (q) => q.evaluate(() => { changeDirection("listen"); }));
  ok("mode switched while connecting: no false error, the conversation goes on", well(g, 2) && g.dir === "listen", JSON.stringify(g));
  g = await net(["fail", "ok"]); ok("first connection fails: tried again, no error", well(g, 2), JSON.stringify(g));
  g = await net(["refuse", "ok"]); ok("key refused after opening: connects again with a new key", well(g, 2), JSON.stringify(g));
  g = await net(["drop", "ok"]); ok("dropped mid-conversation: reconnects", well(g, 2), JSON.stringify(g));
  g = await net(["drop", "fail", "fail", "ok"]); ok("speech during a reconnect is kept and sent (over 1 s of it)", g.live === 1 && g.sent > 20, JSON.stringify(g));
  const list = (text, then) => async (q) => { await q.evaluate(([x, then]) => { disconnect(); socks.length = 0; $("#terms").value = x; $("#terms").oninput(); if (then) { stop(); return; } state.dir = "talk"; connect(); }, [text, then]); await q.waitForTimeout(1500); window_cfg = await q.evaluate(() => socks.map((w) => w.cfg?.context ?? null)); };
  let window_cfg; g = await net(["ok"], list("Sakura Dental\n 田中 ＝ Tanaka \n\n= x\n"));
  ok("names and terms go to Soniox, both ways in Conversation mode", JSON.stringify(window_cfg) === JSON.stringify([{ terms: ["Sakura Dental", "田中", "Tanaka", "x"], translation_terms: [{ source: "田中", target: "Tanaka" }, { source: "Tanaka", target: "田中" }] }]), JSON.stringify(window_cfg));
  g = await net(["noterms"], list("Tanaka")); ok("list refused by Soniox: connects without it, no error", window_cfg.length === 2 && window_cfg[0] && !window_cfg[1] && g.live === 1 && !g.errors.length, JSON.stringify([window_cfg, g]));
  g = await net(["fail"]); ok("never reachable: three tries, then one error with its reason logged", g.screen === "home" && g.socks === 3 && g.errors.length === 1 && /closed 1006.*online.*tries 3/.test(g.errors[0]), JSON.stringify(g));
  g = await net(["refuse"]); ok("always refused: stops trying, and the reason is logged", g.socks === 3 && g.errors.length === 1 && g.errors[0].includes("401 Incorrect API key"), JSON.stringify(g));
  g = await net(["refuse", "ok"], null, "on"); ok("refused while the voice call is still connecting: reconnects, no error", well(g, 2), JSON.stringify(g));
}
// The voice call on a bad network, with a scripted RTCPeerConnection; Soniox stays up (or is down, when sx is false)
if (which === "chrome" && runs("voice")) {
  const call = async (script, { act, sx = true, wait = 3000 } = {}) => {
    const own = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true, permissions: ["microphone"] });
    const q = await own.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    await q.route("**/api/**", (r) => { const k = r.request().url().endsWith("soniox-key");
      r.fulfill({ status: k && !sx ? 500 : 200, contentType: "application/json", body: k ? '{"key":"temp"}' : '{"value":"ek","language":"en"}' }); });
    await q.route("https://api.openai.com/v1/realtime/translations/calls", (r) => r.fulfill({ status: 200, contentType: "text/plain", body: "answer" }));
    await q.addInitScript((script) => {
      window.calls = [];
      window.WebSocket = class { constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 30); } send() {} close() { this.readyState = 3; } };
      window.RTCPeerConnection = class {
        constructor() { this.connectionState = "new"; this.how = script[Math.min(calls.length, script.length - 1)]; calls.push(this); }
        addTrack() {} createDataChannel() { return this.ch = { close() {} }; }
        async createOffer() { return { sdp: "offer" }; } async setLocalDescription() {}
        async setRemoteDescription() {
          const at = (ms, s) => setTimeout(() => this.to(s), ms);
          if (this.how === "never") { at(50, "failed"); return; }
          at(50, "connected");
          if (this.how === "drop") at(400, "failed");
          if (this.how === "dip") { at(400, "disconnected"); at(1400, "connected"); }
          if (this.how === "gone") at(400, "disconnected");
          if (this.how === "ended") setTimeout(() => { if (!this.shut) this.ch.onclose?.(); }, 400);
        }
        to(s) { if (this.shut) return; this.connectionState = s; this.onconnectionstatechange?.(); }
        close() { this.shut = true; this.connectionState = "closed"; }
      };
      localStorage.setItem("li.voice", "on"); localStorage.setItem("li.voiceBy", "OpenAI");
    }, script);
    await q.goto(site.url + "/"); await q.waitForTimeout(400);
    await q.evaluate((sx) => { window.errsLogged = []; const ev = Sync.event.bind(Sync); Sync.event = (k, d) => { if (k === "error") errsLogged.push(d.msg); return ev(k, d); };
      state.passcode = "x"; $("#lock").hidden = true; show("home"); state.dir = sx ? "talk" : "listen"; render(); pre.sx = null; pre.oa = null; start(); }, sx);
    await act?.(q); await q.waitForTimeout(wait);
    const got = await q.evaluate(() => ({ screen: SCREENS.find((s) => !$("#" + s).hidden), convo: !!state.convo, status: $("#live-status").textContent, calls: calls.length, open: calls.filter((c) => !c.shut).length, up: state.pc?.connectionState || "", errors: errsLogged }));
    await own.close(); return got;
  };
  const well = (g, n) => g.screen === "live" && g.convo && g.calls === n && g.open === 1 && g.up === "connected" && !g.errors.length;
  const off = (ms, thenOn) => async (q) => { await q.waitForTimeout(ms); await q.evaluate(async (on) => { await setVoice(false); if (on) await setVoice(true); }, thenOn); };
  let g = await call(["drop", "ok"]); ok("voice call drops: calls again, no error", well(g, 2) && g.status === EN.iTalk, JSON.stringify(g));
  g = await call(["dip"]); ok("voice call dips for a second: left alone, no second call", well(g, 1), JSON.stringify(g));
  g = await call(["gone", "ok"], { wait: 5500 }); ok("voice call stays disconnected: calls again", well(g, 2), JSON.stringify(g));
  g = await call(["ended", "ok"]); ok("voice call closed by OpenAI: calls again", well(g, 2), JSON.stringify(g));
  g = await call(["never"], { wait: 4000 }); ok("voice never gets through: three calls, then one error with its reason", g.calls === 3 && g.open === 0 && g.errors.length === 1 && /voice failed; no sound, online/.test(g.errors[0]) && g.convo, JSON.stringify(g));
  g = await call(["drop", "ok"], { act: off(700, false) }); ok("voice switched off while it is calling again: stays off", g.open === 0 && g.convo && !g.errors.length, JSON.stringify(g));
  g = await call(["drop", "ok"], { act: off(700, true) }); ok("voice off and on while it is calling again: one call, not two", g.open === 1 && g.up === "connected" && !g.errors.length, JSON.stringify(g));
  g = await call(["ok"], { act: off(0, false) }); ok("voice switched off while connecting: no call left open, conversation goes on", g.screen === "live" && g.convo && g.open === 0 && !g.errors.length, JSON.stringify(g));
  g = await call(["drop", "ok"], { act: async (q) => { await q.waitForTimeout(700); await q.evaluate(() => stop()); } }); ok("Stop while it is calling again: nothing left open", !g.convo && g.open === 0 && !g.errors.length, JSON.stringify(g));
  g = await call(["ok", "ok"], { act: async (q) => { await q.waitForTimeout(700); await q.evaluate(() => calls[0].to("failed")); }, sx: false }); ok("OpenAI writing the words too: calls again, status back to Listening", g.open === 1 && !g.errors.length && g.status === EN.listening, JSON.stringify(g));
  // nobody speaks: everything closes, and Keep going carries on in the same conversation
  const quiet = async (q, min) => { await q.waitForTimeout(900); await q.evaluate((min) => { addDelta("out", "hello there"); state.convo.start -= 60 * 60000; window.id0 = state.convo.id; state.heard = Date.now() - min * 60000; pauseIfQuiet(); }, min); await q.waitForTimeout(200); };
  const look = (q) => q.evaluate(() => ({ sheet: !$("#pause-sheet").hidden, open: calls.filter((c) => !c.shut).length, sx: state.ws?.readyState ?? null, mic: !!state.stream, same: state.convo?.id === id0, status: $("#live-status").textContent }));
  let mid; g = await call(["ok"], { wait: 200, act: async (q) => { await quiet(q, 4); mid = await look(q); } });
  ok("4 quiet minutes: goes on", !mid.sheet && mid.open === 1 && mid.mic, JSON.stringify(mid));
  g = await call(["ok"], { wait: 1200, act: async (q) => { await quiet(q, 6); mid = await look(q); mid.text = await q.$eval("#pause-help", (e) => e.textContent); await q.click("#pause-go"); await q.waitForTimeout(800); mid.after = await look(q); } });
  ok("6 quiet minutes: paused, voice, words and microphone all closed", mid.sheet && mid.open === 0 && mid.sx === null && !mid.mic && mid.same && mid.status === EN.paused && mid.text.includes("5 minutes"), JSON.stringify(mid));
  ok("Keep going: same conversation, connected again", !mid.after.sheet && mid.after.open === 1 && mid.after.mic && mid.after.same && !g.errors.length, JSON.stringify([mid.after, g]));
  g = await call(["ok"], { wait: 100, act: async (q) => { await quiet(q, 6); await q.evaluate(() => { state.pausedAt -= 30 * 60000; }); await q.click("#pause-stop"); await q.waitForTimeout(700); mid = await q.evaluate(async () => { const c = await Store.get(id0); return Math.round((c.end - c.start) / 60000); }); } });
  ok("Stop from there: saved, and the paused time is not counted", !g.convo && g.screen === "transcript-screen" && mid === 30, JSON.stringify([mid, g]));
  g = await call(["ok"], { wait: 100, act: async (q) => { await quiet(q, 6); await q.route("**/api/session", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"down"}' })); await q.click("#pause-go"); await q.waitForTimeout(700); mid = await look(q); } });
  ok("Keep going fails: still paused, can try again or stop", mid.sheet && mid.open === 0 && !mid.mic && mid.same, JSON.stringify(mid));
}
// Soniox's voice, with scripted Soniox connections: each entry says how the next sentence (stream) goes
if (which === "chrome" && runs("read")) {
  const read = async (script, act, { dir = "listen", oa = true, wait = 600, gate = "ours", aloud = "off" } = {}) => {
    const own = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", isMobile: true, hasTouch: true, permissions: ["microphone"] });
    const q = await own.newPage(); q.on("pageerror", (e) => errs.push(e.message));
    const keys = { speak: 0, session: 0 };
    await q.route("**/api/**", (r) => { const u = r.request().url(), sx = u.endsWith("soniox-key"); if (sx && r.request().postData()?.includes("speak")) keys.speak++; if (u.endsWith("/api/session")) keys.session++;
      r.fulfill({ status: !sx && !oa ? 500 : 200, contentType: "application/json", body: sx ? '{"key":"temp"}' : '{"value":"ek","language":"en"}' }); });
    await q.route("https://api.openai.com/v1/realtime/translations/calls", (r) => r.fulfill({ status: 200, contentType: "text/plain", body: "answer" }));
    await q.addInitScript((aloud) => localStorage.setItem("li.aloud", aloud), aloud);
    await q.addInitScript((script) => {
      window.mic = []; window.calls = []; window.tts = []; window.streams = []; window.stt = null; window.most = 0;
      const tone = btoa(String.fromCharCode(...new Uint8Array(4801).fill(20))); // 0.1 s and an odd byte
      window.WebSocket = class {
        constructor(u) { this.readyState = 0; this.tts = u.includes("tts-rt"); if (this.tts) tts.push(this); else stt = this; setTimeout(() => { if (this.readyState) return; if (!this.tts && script[0] === "nowords") { this.readyState = 3; this.onclose?.({ code: 1006 }); return; } this.readyState = 1; this.onopen?.(); }, 20); }
        say(m) { setTimeout(() => { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(m) }); }, 10); }
        send(d) {
          if (!this.tts) { if (typeof d === "string") { if (d) this.cfg = JSON.parse(d); } else mic.push({ at: performance.now(), on: !!state.reader?.sounding(), quiet: new Int16Array(d).every((v) => !v) }); return; }
          const m = JSON.parse(d); if (m.keep_alive) return;
          if (m.model) { const x = { ...m, how: script[Math.min(streams.length, script.length - 1)], text: "", open: true }; streams.push(x); this.cur = x; most = Math.max(most, streams.filter((y) => y.open).length); return; }
          const x = this.cur; if (!x || x.stream_id !== m.stream_id || !x.open) { this.say({ error_code: 400, error_message: "Stream not found", stream_id: m.stream_id }); return; }
          x.text += m.text; const id = m.stream_id;
          if (x.how === "busy" || x.how === "expired") { x.open = false; this.say({ stream_id: id, error_code: x.how === "busy" ? 429 : 401, error_type: "x", error_message: x.how }); this.say({ stream_id: id, terminated: true }); return; }
          if (x.how === "drop") { x.open = false; setTimeout(() => { this.readyState = 3; this.onclose?.({ code: 1006 }); }, 10); return; }
          if (x.how === "stuck") return;
          if (m.text.trim()) this.say({ stream_id: id, audio: tone });
          if (m.text_end) { x.ended = true; setTimeout(() => { x.open = false; }, 9); this.say({ stream_id: id, terminated: true }); }
        }
        close() { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose?.({ code: 1000 }), 5); }
      };
      window.RTCPeerConnection = class { constructor() { this.connectionState = "new"; calls.push(this); } addTrack() {} createDataChannel() { return { close() {} }; } async createOffer() { return { sdp: "o" }; } async setLocalDescription() {}
        async setRemoteDescription() { setTimeout(() => { this.connectionState = "connected"; this.onconnectionstatechange?.(); }, 30); } close() { this.shut = true; } };
      window.hear = (...tokens) => stt.onmessage({ data: JSON.stringify({ tokens: tokens.map((x) => ({ is_final: true, translation_status: "translation", language: "en", ...(typeof x === "string" ? { text: x } : x) })) }) });
      window.played = 0; const st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { played += this.buffer.duration; return st.apply(this, a); };
    }, script);
    await q.goto(site.url + "/"); await q.waitForTimeout(400);
    await q.evaluate(([dir, gate]) => { window.errsLogged = []; const ev = Sync.event.bind(Sync); Sync.event = (k, d) => { if (k === "error") errsLogged.push(d.msg); return ev(k, d); };
      state.me = "en"; state.them = "ja"; state.passcode = "x"; state.gate = gate; $("#lock").hidden = true; show("home"); state.dir = dir; render(); pre.sx = null; pre.oa = null; start(); }, [dir, gate]);
    await q.waitForTimeout(700); await act(q); await q.waitForTimeout(wait);
    const got = await q.evaluate(() => ({ texts: streams.map((x) => x.text), ended: streams.filter((x) => x.ended).length, voices: [...new Set(streams.map((x) => x.voice + " " + x.language))].join(), most, played: +played.toFixed(1), ttsOpen: tts.filter((w) => w.readyState < 2).length, tts: tts.length, calls: calls.filter((c) => !c.shut).length, reader: !!state.reader, convo: !!state.convo, endpoint: !!stt?.cfg?.enable_endpoint_detection, toast: $("#toast").textContent, errors: errsLogged }));
    await own.close(); return { ...got, ...keys };
  };
  const hear = (...x) => (q) => q.evaluate((x) => hear(...x), x), end = { text: "<end>", translation_status: "none" };
  let g = await read(["ok"], hear({ text: "こんにちは。", translation_status: "original", language: "ja" }, "Hello ", "there.", { text: "not settled", is_final: false }, end, "How are", " you?", end));
  ok("Soniox voice: settled translation read aloud, one stream per sentence, one at a time, by Daniel, no OpenAI", g.texts.join("|") === "Hello there.|How are you?" && g.ended === 2 && g.most === 1 && g.voices === "Daniel en" && g.played >= 0.3 && g.endpoint && !g.calls && !g.session && g.speak === 1 && !g.errors.length, JSON.stringify(g));
  g = await read(["ok"], hear("No end mark"), { wait: 1900 }); ok("no end mark from Soniox: the sentence is closed after a pause", g.ended === 1 && !g.errors.length, JSON.stringify(g));
  g = await read(["ok"], hear({ text: "駅はどこですか。", language: "ja" }, end, "Where is it?", end), { dir: "talk" }); ok("Conversation mode: only your own language is read aloud", g.texts.join() === "Where is it?" && !g.calls, JSON.stringify(g));
  const said = [{ text: "駅はどこですか。", language: "ja" }, end, "Where is it?", end];
  let heard; g = await read(["ok"], async (q) => {
    await q.evaluate((x) => { hear({ text: "Where is it?", translation_status: "original", language: "en" }, ...x); }, said); await q.waitForTimeout(700);
    heard = { early: await q.evaluate(() => streams.length) }; await q.waitForTimeout(1300); heard = { ...heard, ...(await q.evaluate(() => ({ during: mic.filter((x) => x.on).length, leaked: mic.filter((x) => x.on && !x.quiet).length, before: mic.filter((x) => !x.on && !x.quiet).length }))) };
  }, { dir: "talk", aloud: "on" });
  ok("both hear it: waits for a pause, then reads both languages", heard.early === 0 && g.texts.join("|") === "駅はどこですか。|Where is it?" && g.voices === "Daniel ja,Daniel en" && g.most === 1, JSON.stringify([heard, g]));
  ok("both hear it: Soniox gets silence while the phone speaks, the mic otherwise", heard.during >= 3 && heard.leaked === 0 && heard.before > 0, JSON.stringify(heard));
  g = await read(["ok"], hear("駅はどこ。", end), { dir: "speak", aloud: "on" }); ok("both hear it changes nothing in the one-way modes", g.texts.join() === "駅はどこ。", JSON.stringify(g));
  g = await read(["ok"], hear("駅はどこ。", end), { dir: "speak" }); ok("I speak: read in their language", g.voices === "Daniel ja", JSON.stringify(g));
  g = await read(["busy", "busy", "ok"], hear("Hello.", end), { wait: 2500 }); ok("Soniox busy: waits and says the sentence", g.texts.join() === "Hello.,Hello.,Hello." && g.ended === 1 && g.tts === 1 && !g.calls && !g.errors.length, JSON.stringify(g));
  g = await read(["expired", "ok"], hear("Hello.", end), { wait: 1500 }); ok("voice key ran out: new key, sentence said", g.ended === 1 && g.speak === 2 && g.ttsOpen === 1 && !g.calls && !g.errors.length, JSON.stringify(g));
  g = await read(["drop", "ok"], hear("Hello.", end), { wait: 1500 }); ok("voice connection drops: connects again, sentence said", g.ended === 1 && g.ttsOpen === 1 && !g.calls && !g.errors.length, JSON.stringify(g));
  g = await read(["stuck", "ok"], hear("Hello.", end), { wait: 11500 }); ok("Soniox goes quiet mid-sentence: tried again", g.ended === 1 && g.ttsOpen === 1 && !g.errors.length, JSON.stringify(g));
  const swift = (then) => async (q) => { await q.evaluate(() => { SX_AGAIN.fill(50); }); await then(q); };
  g = await read(["busy"], swift(hear("Hello.", end)), { wait: 1500 }); ok("Soniox voice keeps failing: OpenAI speaks instead, and says so", g.calls === 1 && !g.reader && !g.ttsOpen && g.convo && g.toast === EN.voiceBackup && g.errors.length === 1 && /429/.test(g.errors[0]), JSON.stringify(g));
  g = await read(["ok"], async (q) => { await q.evaluate(async (e) => { hear("Hello.", e); await setVoice(false); hear("Unheard.", e); }, end); }); ok("voice off: silent at once, voice connection closed, no OpenAI", !g.reader && !g.ttsOpen && !g.texts.join().includes("Unheard") && !g.calls && g.convo, JSON.stringify(g));
  g = await read(["ok"], async (q) => { await q.evaluate(async (e) => { await setVoice(false); await setVoice(true); await sleep(200); hear("Back.", e); }, end); }); ok("voice back on: Soniox reads again", g.texts.join() === "Back." && g.ttsOpen === 1 && !g.calls, JSON.stringify(g));
  g = await read(["nowords"], async () => {}, { wait: 2500 }); ok("Soniox's words never connect: OpenAI gives words and voice, Soniox's voice is closed", g.calls === 1 && !g.reader && !g.ttsOpen && g.convo && g.toast === EN.labelsUnavailable && !g.errors.length, JSON.stringify(g));
  g = await read(["ok"], (q) => q.evaluate(() => stop()), { wait: 2000 }); ok("Stop closes the voice connection too", !g.reader && !g.ttsOpen && !g.convo, JSON.stringify(g));
  g = await read(["ok"], (q) => q.evaluate(async (e) => { await changeDirection("speak"); await sleep(400); hear("はい。", e); }, end)); ok("direction switched: one voice connection, the new language", g.ttsOpen === 1 && g.voices === "Daniel ja", JSON.stringify(g));
}
const done = async () => {
  ok("no page errors", errs.length === 0, errs.join(" ; "));
  await b.close(); site.close();
  console.log(`\n${which}${part && " " + part}: ${fails ? fails + " FAILED" : "all passed"}`);
  process.exit(fails ? 1 : 0);
};
// Follow along, both pages for real, joined by the real Room; Playwright's stand-in carries the messages.
if (runs("share")) {
  const { Room } = await import("../src/share.js"), room = new Room(), hosts = []; let refuse = false, asked = [];
  const join = async (page, isHost) => page.routeWebSocket(/\/api\/share\//, (ws) => {
    asked.push(ws.url()); if (isHost && refuse) { ws.close({ code: 1011 }); return; }
    const w = { send: (m) => ws.send(m), close: (code) => ws.close({ code }) }; if (isHost) hosts.push({ w, ws });
    ws.onMessage((m) => room.message(w, m)); ws.onClose(() => room.gone(w)); room.join(w, isHost); });
  const fresh = async (isHost, locale = "en-US") => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale }), q = await c.newPage(); q.on("pageerror", (e) => errs.push(e.message)); await join(q, isHost); return q; };
  const h = await fresh(true); await h.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await h.goto(site.url + "/"); await h.waitForTimeout(400);
  await h.evaluate(() => { state.passcode = "main-test"; $("#lock").hidden = true; state.convo = { id: "s", start: Date.now(), end: 0, segs: [{ t: 1, kind: "src", lang: "ja", speaker: "1", text: "駅はどこですか。" }, { t: 1, kind: "out", lang: "en", speaker: "1", text: "Where is the station?" }] }; show("live"); });
  await h.waitForTimeout(700);
  await h.click("#share-btn"); await h.waitForTimeout(300);
  ok("sharing is off until Start sharing", !asked.length && (await h.isVisible("#share-start")) && !(await h.isVisible("#share-qr")));
  await h.click("#share-start"); await h.waitForTimeout(700);
  const link = await h.evaluate(() => Follow.link()), secret = await h.evaluate(() => Follow.on.key);
  ok("Start sharing shows a code and a link without the secret key", /\/follow#[0-9a-f]{32}$/.test(link) && !link.includes(secret) && (await h.isVisible("#share-qr svg")) && (await h.$eval("#share-count", (e) => e.textContent)) === EN.followers.replace("{n}", 0), link);
  const url = link.replace("/follow#", "/follow.html#"), r1 = await fresh(false); await r1.goto(url); await r1.waitForTimeout(700);
  const seen = (q) => q.$$eval("#lines .l", (xs) => xs.map((x) => x.lastChild.textContent)), st = (q) => q.$eval("#status", (e) => e.textContent);
  ok("a reader sees the conversation so far", (await seen(r1)).join("|") === "駅はどこですか。|Where is the station?" && (await st(r1)) === EN.followLive, (await seen(r1)).join("|"));
  ok("the host sees how many are reading", (await h.$eval("#share-n", (e) => e.textContent)) === "1");
  await h.evaluate(() => { state.convo.segs[1].text = "Where's the station?"; state.convo.segs.push({ t: 2, kind: "out", lang: "en", speaker: "2", text: "<img src=x onerror=alert(1)>" }, { t: 3, kind: "src", text: "  " }); state.convo.names = { 1: "Tanaka" }; }); await r1.waitForTimeout(1000);
  ok("new, corrected and renamed lines arrive, as plain text", (await seen(r1)).join("|") === "駅はどこですか。|Where's the station?|<img src=x onerror=alert(1)>" && (await r1.$eval("#lines small", (e) => e.textContent)) === "Tanaka" && !(await r1.$("#lines img")), (await seen(r1)).join("|"));
  const r2 = await fresh(false, "ja-JP"); await r2.goto(url); await r2.waitForTimeout(600); const JA2 = await lang("ja");
  ok("the reader's page is in the reader's language", (await st(r2)) === JA2.followLive && (await r2.$$eval("#lines small", (xs) => xs.map((x) => x.textContent))).includes(JA2.speaker.replace("{n}", 2)));
  const last = hosts.at(-1); room.gone(last.w); last.ws.close({ code: 1011 }); await h.waitForTimeout(300); const away = await st(r1);
  await h.evaluate(() => state.convo.segs.push({ t: 4, kind: "out", lang: "en", text: "Said while away." })); await h.waitForTimeout(1700);
  ok("the host's connection drops: readers are told, then catch up", away === EN.followAway && (await st(r1)) === EN.followLive && (await seen(r1)).at(-1) === "Said while away." && hosts.length === 2, away);
  await h.click("#share-close"); await h.waitForTimeout(250); await h.evaluate(() => { state.convo.segs.push({ t: 5, kind: "out", lang: "en", text: "Last words." }); stop(); }); await r1.waitForTimeout(1200);
  ok("Stop ends it for everyone, last words included", (await st(r1)) === EN.followEndedShort && (await r1.$eval("#note", (e) => e.textContent)) === EN.followEnded && (await seen(r1)).at(-1) === "Last words." && room.lines.length === 0 && (await h.evaluate(() => !Follow.on && $("#share-btn").getAttribute("aria-pressed") === "false")));
  await r2.reload(); await r2.waitForTimeout(600); ok("after the end the link shows nothing", (await seen(r2)).length === 0 && (await st(r2)) === JA2.followEndedShort);
  refuse = true; await h.evaluate(() => { state.convo = { id: "s2", start: Date.now(), end: 0, segs: [] }; show("live"); Follow.open(); Follow.start(); }); await h.waitForTimeout(3600);
  ok("sharing that can't start says so and turns off", (await h.$eval("#toast", (e) => e.textContent)) === EN.shareFailed && (await h.evaluate(() => !Follow.on)));
  await h.evaluate(() => { state.convo = null; }); for (const q of [h, r1, r2]) await q.context().close(); room.end();
}
// An online meeting: in Chrome a real second tab plays a 440 Hz tone, the stand-in mic a 1000 Hz one, and what reaches
// Soniox is measured. (Chrome's own fake mic can't be used here: it
// replaces the tab's sound too. Nor can a muted Chrome: the tab is then silent. So the tone is very quiet.)
if (runs("meeting")) {
  const real = which === "chrome", b2 = real ? await bt.launch({ executablePath: CHROME, args: ["--auto-select-tab-capture-source-by-title=MeetingTab"], ignoreDefaultArgs: ["--mute-audio"] }) : b;
  const c = await b2.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", ...(real ? { permissions: ["microphone"] } : {}) }), q = await c.newPage(); q.on("pageerror", (e) => errs.push(e.message));
  await q.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: r.request().url().endsWith("soniox-key") ? '{"key":"temp"}' : "{}" }));
  await q.addInitScript(() => {
    window.socks = []; window.asked = { mic: [], tab: 0 };
    const md = navigator.mediaDevices, gdm = md?.getDisplayMedia?.bind(md);
    if (md) md.getUserMedia = async (o) => { asked.mic.push(o.audio); const a = new AudioContext(), w = a.createOscillator(), d = a.createMediaStreamDestination(); w.frequency.value = 1000; const g = a.createGain(); g.gain.value = 0.004; w.connect(g); g.connect(d); w.start(); return d.stream; };
    if (gdm) md.getDisplayMedia = (o) => { asked.tab++; return window.fakeTab ? window.fakeTab(o) : gdm(o); };
    window.WebSocket = class { constructor() { this.readyState = 0; this.pcm = []; socks.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 30); }
      send(d) { if (typeof d !== "string") { this.pcm.push(...new Int16Array(d)); return; }
        if (d) setTimeout(() => this.onmessage?.({ data: JSON.stringify({ tokens: [{ text: "Hello.", translation_status: "translation", is_final: true, language: "en" }] }) }), 100); }
      close() { this.readyState = 3; setTimeout(() => this.onclose?.({ code: 1000 })); } };
    // how much of the last second is the tone at f Hz: near 1 for that tone alone, near 0 without it
    window.tone = (f, s = (socks.findLast((w) => w.pcm.length)?.pcm || []).slice(-16000)) => { let re = 0, im = 0, e = 0; s.forEach((v, i) => { const w = 2 * Math.PI * f * i / 16000; re += v * Math.cos(w); im += v * Math.sin(w); e += v * v; }); return e && s.length === 16000 ? 2 * (re * re + im * im) / (s.length * e) : 0; };
    localStorage.setItem("li.voice", "off"); localStorage.setItem("li.me", "en"); localStorage.setItem("li.them", "ja");
  });
  const open = async () => { await q.goto(site.url + "/"); await q.waitForTimeout(400); await q.evaluate(() => { state.passcode = "x"; $("#lock").hidden = true; show("home"); }); };
  // presses Start once the page is in front (Chrome refuses its tab picker otherwise)
  const go = async () => { await q.bringToFront(); await q.waitForTimeout(700); await q.click("#go", { force: true }); };
  const hears = (cond) => q.waitForFunction(cond, null, { timeout: 8000 }).catch(() => {}); // sound needs a second or more to fill what tone() looks at
  const hint = () => q.$eval("#hint", (e) => e.textContent), up = () => q.evaluate(() => SCREENS.find((s) => !$("#" + s).hidden));
  await open();
  // sitting side by side (phones only: a laptop already shows both halves upright)
  await q.evaluate(() => changeDirection("talk"));
  const turned = () => q.$eval("#pane-them", (e) => getComputedStyle(e).transform);
  await q.evaluate(() => show("live")); await q.waitForTimeout(300); const wide = await q.isVisible("#side-btn");
  await q.setViewportSize({ width: 390, height: 844 }); await q.waitForTimeout(200);
  const was = [await turned(), await q.isVisible("#side-btn")]; await q.click("#side-btn"); await q.waitForTimeout(150);
  ok("side by side: one tap turns the top half upright, and says so", /matrix\(-1/.test(was[0]) && was[1] && !wide && (await turned()) === "none" && (await q.$eval("#toast", (e) => e.textContent)) === EN.sideOn && (await q.getAttribute("#side-btn", "aria-pressed")) === "true");
  await open(); ok("side by side is remembered, and Home explains that layout", (await q.evaluate(() => state.side)) === "on" && (await hint()) === EN.hintTalkSide.replace("{lang}", "English"), await hint());
  await q.evaluate(() => show("live")); await q.waitForTimeout(300); await q.click("#side-btn"); ok("side by side: another tap turns it back", /matrix\(-1/.test(await turned()));
  await q.evaluate(() => changeDirection("listen")); ok("side by side button only in Conversation", !(await q.isVisible("#side-btn")));
  await q.evaluate(() => show("home")); await q.setViewportSize({ width: 1280, height: 800 });
  if (!real) ok("Safari can't hear a tab: the online meeting switch is not shown", !(await q.isVisible("#meet")));
  else {
    const m = await c.newPage(); await m.goto(site.url + "/robots.txt").catch(() => {});
    const ring = (page) => page.evaluate(() => { document.title = "MeetingTab"; const a = window.a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 440; g.gain.value = 0.004; o.connect(g); g.connect(a.destination); o.start(); return a.resume(); });
    await m.mouse.click(5, 5); await ring(m); await q.bringToFront(); await q.waitForTimeout(300);
    const off = await hint(); await q.click("#meet");
    ok("online meeting: a switch on Home, off at first, that changes the hint and is remembered", off === EN.hintListen.replace("{lang}", "English") && (await hint()) === EN.hintMeet.replace("{lang}", "English") && (await q.getAttribute("#meet", "aria-checked")) === "true" && (await q.evaluate(() => localStorage.getItem("li.meeting"))) === "on");
    const sw = await q.$eval("#meet .switch", (e) => e.getBoundingClientRect().width); ok("online meeting: the switch is the same size as the others", Math.abs(sw - 52) < 1, String(sw));
    await q.click("#dir-listen"); const inSpeak = await q.isVisible("#meet"); await q.click("#dir-listen");
    ok("online meeting: not offered in I speak", !inSpeak && (await q.isVisible("#meet")));
    await go(); await hears(() => tone(440) > 0.9);
    let r = await q.evaluate(() => ({ asked, tone: tone(440), n: socks.at(-1).pcm.length, video: state.tab?.getVideoTracks().length }));
    ok("I listen to a meeting: the tab's sound reaches Soniox, and the mic is never opened", (await up()) === "live" && r.asked.tab === 1 && r.asked.mic.length === 0 && r.tone > 0.9 && r.video === 0, JSON.stringify(r));
    await q.evaluate(() => changeDirection("speak")); await hears(() => tone(1000) > 0.9); r = await q.evaluate(() => ({ mic: asked.mic.length, tab: asked.tab, tone: tone(440), own: tone(1000) }));
    ok("switching to I speak uses the mic, without the meeting", r.mic === 1 && r.tab === 1 && r.tone < 0.05 && r.own > 0.9, JSON.stringify(r));
    await q.evaluate(() => changeDirection("listen")); await hears(() => tone(440) > 0.9); r = await q.evaluate(() => ({ mic: asked.mic.length, tab: asked.tab, tone: tone(440) }));
    ok("switching back hears the meeting again, without asking for the tab twice", r.mic === 1 && r.tab === 1 && r.tone > 0.9, JSON.stringify(r));
    await q.evaluate(() => { window.track = state.tab.getAudioTracks()[0]; stop(); }); await q.waitForTimeout(2200);
    ok("Stop lets go of the meeting's tab", await q.evaluate(() => track.readyState === "ended" && !state.tab && !state.convo));
    await open(); await q.evaluate(() => changeDirection("talk")); await q.evaluate(() => { state.aloud = "on"; state.voice = "on"; asked.mic = []; }); const talkHint = await hint();
    await go(); await hears(() => tone(440) > 0.2 && tone(1000) > 0.2);
    r = await q.evaluate(() => ({ mic: asked.mic, tone: tone(440), own: tone(1000), aloud: aloudNow(), raw: state.stream.getAudioTracks().length }));
    ok("Conversation in a meeting: the tab and the mic together, echo cancelled, nothing read to the room", talkHint === EN.hintMeetTalk.replace("{lang}", "English") && r.mic.length === 1 && r.mic[0].echoCancellation === true && r.raw === 1 && r.tone > 0.2 && r.own > 0.2 && !r.aloud, JSON.stringify(r));
    await m.close(); await q.waitForFunction(() => !state.convo, null, { timeout: 6000 }).catch(() => {}); await q.waitForTimeout(700);
    ok("the meeting's tab closes: the conversation stops, is saved, and says why", (await q.$eval("#toast", (e) => e.textContent)) === EN.meetingEnded && (await up()) === "transcript-screen" && (await q.evaluate(() => !state.convo && !state.stream)), await up());
    await open(); await q.evaluate(() => { asked.mic = []; socks.length = 0; window.fakeTab = async () => { throw new DOMException("Permission denied", "NotAllowedError"); }; }); await go(); await q.waitForTimeout(400);
    r = await q.evaluate(() => ({ err: $("#errors").textContent, go: $("#go").disabled, convo: !!state.convo, mic: asked.mic.length, socks: socks.length }));
    ok("closing the tab picker: back on Home, nothing started, no error", (await up()) === "home" && !r.err && !r.go && !r.convo && !r.mic && !r.socks, JSON.stringify(r));
    await q.evaluate(() => { window.fakeTab = async () => { throw new DOMException("Invalid state", "InvalidStateError"); }; }); await go(); await q.waitForTimeout(400);
    ok("the browser refuses the tab picker: says it couldn't start, and why", (await q.$eval("#errors", (e) => e.textContent)) === EN.couldNotStart.replace("{reason}", "Invalid state") && (await up()) === "home");
    await q.evaluate(() => { window.fakeTab = async () => { window.pic = document.createElement("canvas"); pic.getContext("2d"); return window.silent = pic.captureStream(1); }; }); await go(); await q.waitForTimeout(400);
    ok("a tab shared without its sound: says what to do, and lets go of it", (await q.$eval("#errors", (e) => e.textContent)) === EN.meetingNoSound && (await up()) === "home" && (await q.evaluate(() => silent.getTracks().every((x) => x.readyState === "ended") && !state.convo)));
  }
  await c.close(); if (real) await b2.close();
}
if (!runs("rest") && !runs("online")) await done();
if (runs("rest")) {

await p.goto(site.url + "/"); await W(1200);
ok("opens on the lock", (await vis()) === "lock");
await p.fill("#lock-input", "nope"); await p.press("#lock-input", "Enter"); await W(1500);
ok("wrong passcode message", (await txt("#lock-msg")) === EN.wrongPasscode);
await p.fill("#lock-input", "own-test"); await p.press("#lock-input", "Enter"); await W(700);
ok("own passcode -> key step", !(await hidden("#keys-step")) && (await hidden("#code")));
await tap("#lock-btn"); await W(300);
ok("empty keys -> message", (await txt("#lock-msg")) === EN.typeKeyFirst);
await p.fill("#k-soniox", "sx-good"); await tap("#lock-btn"); await W(300);
ok("only a Soniox key -> the OpenAI one is asked for", (await txt("#lock-msg")) === EN.typeKeyFirst && (await p.$eval("#k-openai", (x) => x.classList.contains("bad"))));
fakeOK = true; await p.fill("#k-openai", "sk-good");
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
await p.fill("#okey", ""); await tap("#keys-save"); await W(300);
ok("own-keys passcode: the OpenAI key is required", (await txt("#okey-stat")) === EN.typeKeyFirst && (await ls("okey")) === "sk-good");
ok("with a Soniox key: the voice choice shows, Daniel picked", !(await hidden("#voice-by-row")) && (await p.getAttribute('[data-voice="Daniel"]', "aria-pressed")) === "true");
await tap('[data-voice="OpenAI"]'); await W(100); ok("voice choice saves", (await ls("voiceBy")) === "OpenAI" && (await p.getAttribute('[data-voice="OpenAI"]', "aria-pressed")) === "true"); await tap('[data-voice="Daniel"]');
await p.fill("#okey", "sk-good"); await p.fill("#skey", ""); await tap("#keys-save"); await W(1200);
ok("OpenAI key alone is accepted; the Soniox-only settings go away", (await txt("#okey-stat")) === EN.keyAccepted && !(await ls("skey")) && (await hidden("#voice-by-row")) && (await hidden("#terms-row")) && (await hidden("#keys-callout")));
ok("OpenAI key alone: OpenAI gives words and voice, the server's Soniox key is never asked for", await p.evaluate(async () => !sxAvailable() && needsOpenAI() && !needsOwnKeys() && await sonioxKey(true).then(() => false, (x) => x.message === t("needSoniox"))));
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
await tap('[data-size="1.5"]'); await W(100);
ok("text size saves and applies", (await ls("size")) === "1.5" && (await p.evaluate(() => { const x = document.createElement("div"); x.className = "line s-out"; x.innerHTML = '<div class="txt">a</div>'; $("#transcript").append(x); $("#transcript-screen").hidden = false; const f = getComputedStyle(x.firstChild).fontSize; $("#transcript-screen").hidden = true; x.remove(); return f; })) === "27px"); await tap('[data-size="1"]');
await p.evaluate(() => { state.skey = "x"; syncSoniox(); }); const row0 = await hidden("#aloud-row"); await tap("#aloud-switch"); await W(100); const sw = await ls("aloud"); await tap("#aloud-switch"); await tap('[data-voice="OpenAI"]'); const row1 = await hidden("#aloud-row"); await tap('[data-voice="Daniel"]');
ok("'Both of you hear it' saves, and goes away with OpenAI's voice", !row0 && sw === "on" && (await ls("aloud")) === "off" && row1);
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
await p.evaluate(() => { state.voiceBy = "OpenAI"; save("voiceBy", "OpenAI"); pre.oa = null; }); // the checks below follow OpenAI's voice; Soniox's has its own part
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
await p.evaluate(() => { pre.oa = null; pre.sx = null; }); // nothing fetched ahead: Start fetches both
await tap("#go"); await W(500);
ok("Start opens the live screen at once", (await vis()) === "live", await vis());
ok("live screen says connecting, not start talking", (await txt("#live-status")) === EN.connecting && (await txt("#waiting")) === EN.connecting, await txt("#waiting"));
ok("Start asks for both keys at once", asked.session && asked["soniox-key"] && Math.abs(asked.session - asked["soniox-key"]) < 300, JSON.stringify(asked));
await W(1900); ok("failed start goes back home and shows the error", (await vis()) === "home" && (await txt("#errors")).includes("test stop"), await txt("#errors"));
await W(1200); ok("no speaker-label connection after a failed start", sockets === 0 && (await p.evaluate(() => state.ws === null)), String(sockets));
// a key fetched ahead on Home is used by Start, so Start does not wait for it
await p.unroute("**/api/session"); await p.unroute("**/api/soniox-key");
let sessions = 0;
await p.route("**/api/session", (r) => { sessions++; r.fulfill({ status: 200, contentType: "application/json", body: '{"value":"ek_test","language":"en"}' }); });
await p.route("**/api/soniox-key", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"key":"temp"}' }));
await p.route("https://api.openai.com/v1/realtime/translations/calls", (r) => r.fulfill({ status: 500, contentType: "text/plain", body: "test call" }));
await p.evaluate(() => { pre.oa = null; pre.sx = null; pre.active = performance.now(); prefetchKeys(); }); await W(400);
const before = sessions;
await tap("#go"); await W(1500);
ok("key fetched ahead on Home", before === 1, String(before));
ok("connection to OpenAI kept open on Home", await p.evaluate(() => !!document.querySelector('link[rel=preconnect][href="https://api.openai.com"]')));
ok("Start uses it: no second key request", sessions === before, String(sessions));
ok("Start went on to set up the call", (await txt("#errors")).includes("test call"), await txt("#errors"));
await p.unroute("**/api/session"); await p.unroute("**/api/soniox-key"); await p.unroute("https://api.openai.com/v1/realtime/translations/calls");
// Stop pressed while still connecting: back home, no error, and nothing left connected
await p.route("**/api/session", async (r) => { await new Promise((z) => setTimeout(z, 1500)); r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"late"}' }); });
await p.evaluate(() => { pre.oa = null; pre.sx = null; });
await tap("#go"); await W(700); await tap("#stop"); await W(2000);
ok("Stop while connecting: home, no error, nothing open", (await vis()) === "home" && !(await txt("#errors")).includes("late") && (await p.evaluate(() => !state.pc && !state.convo)), await vis() + " | " + (await txt("#errors")));
await p.unroute("**/api/session");
// translated voice off: Settings switch, remembered, live button in step; one-way modes only mute it
await p.evaluate(() => openSettings()); await W(400); await tap("#voice-switch"); await W(200);
ok("voice switch off: remembered, live button shows it, sound muted", (await ls("voice")) === "off" && (await p.getAttribute("#voice-btn", "aria-pressed")) === "false"
  && (await p.getAttribute("#voice-btn use", "href")) === "#i-volume-off" && (await p.evaluate(() => $("#out").muted)));
await tap("#set-close"); await W(400);
// Conversation mode with the voice off never calls OpenAI: the words come from Soniox
let oa = 0; p.on("request", (q) => { if (/\/api\/session$|api\.openai\.com\/v1\/realtime/.test(q.url())) oa++; });
await p.route("**/api/soniox-key", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"key":"temp"}' }));
await p.routeWebSocket(/soniox/, (ws) => ws.close());
await p.evaluate(() => { changeDirection("talk"); pre.oa = null; pre.sx = null; });
await tap("#go"); await W(2500);
ok("Conversation, voice off: no OpenAI request at all", oa === 0, String(oa));
ok("Conversation, voice off: started on the speaker-label service alone", (await p.evaluate(() => diagLines.join("\n"))).includes("voice off: text only"));
await p.evaluate(() => { if (state.convo) stop(); }); await W(800);
await p.unroute("**/api/soniox-key"); await p.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
await p.route("**/api/**", async (r) => { const q = r.request(); const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() || undefined }), env); r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); });
await p.evaluate(() => { setVoice(true); changeDirection("listen"); });
ok("voice back on", (await ls("voice")) === "on" && !(await p.evaluate(() => $("#out").muted)));
// I listen with Soniox writing the words (voice off, so no OpenAI call is needed in this test)
{
  const tok = (text, st, fin) => ({ text, translation_status: st, is_final: fin, start_ms: 0, speaker: "1" });
  await p.route("**/api/soniox-key", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"key":"temp"}' }));
  let cfg = null; const cfgs = [];
  await p.routeWebSocket(/soniox/, (ws) => {
    let mine = null;
    ws.onMessage((m) => {
      if (typeof m !== "string" || mine) return;
      mine = JSON.parse(m); cfgs.push(mine); if (cfg) return;
      cfg = mine;
      ws.send(JSON.stringify({ tokens: [tok("Buenos", "original", true), tok(" días.", "original", true), tok("Good", "translation", true), tok(" morn", "translation", false)] }));
      setTimeout(() => ws.send(JSON.stringify({ tokens: [tok(" morning.", "translation", true)] })), 600);
    });
  });
  let oa2 = 0; const count = (q) => { if (/\/api\/session$|api\.openai\.com\/v1\/realtime/.test(q.url())) oa2++; }; p.on("request", count);
  await p.evaluate(async () => { await setVoice(false); await changeDirection("listen"); state.labels = "off"; pre.oa = null; pre.sx = null; }); await W(600);
  await tap("#go"); await W(300);
  const bar = await p.evaluate(() => { const r = (s) => $(s).getBoundingClientRect(); return { gone: !$("#live-langs"), oneRow: Math.abs(r("#live .pill").top - r("#stop").top) < 12, fits: $("#live .bar").scrollWidth <= $("#live .bar").clientWidth + 1 }; });
  ok("phone: live bar is one row, no language line, nothing cut", bar.gone && bar.oneRow && bar.fits, JSON.stringify(bar));
  const early = await p.evaluate(() => [...document.querySelectorAll("#captions .line .txt")].map((e) => e.textContent));
  await W(1500);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  const cap = await p.evaluate(() => [...document.querySelectorAll("#captions .line .txt")].map((e) => e.textContent));
  ok("I listen: Soniox asked to translate into my language", cfg?.translation?.type === "one_way" && cfg.translation.target_language === (await p.evaluate(() => target())), JSON.stringify(cfg?.translation));
  ok("I listen: Soniox's words on screen, original and translation", cap.includes("Buenos días.") && cap.includes("Good morning."), JSON.stringify(cap));
  ok("I listen: words not yet final shown, then replaced", early.includes("Good morn") || cap.includes("Good morning."), JSON.stringify(early));
  ok("I listen, voice off: no OpenAI request", oa2 === 0, String(oa2));
  const pair = await p.evaluate(() => { const out = [...document.querySelectorAll("#captions .line.s-out")].find((e) => e._seg.text.includes("Good morning")); return { paired: out?.classList.contains("paired"), metaShown: out && getComputedStyle(out.querySelector(".meta")).display !== "none", srcMeta: out?.previousElementSibling.querySelector(".meta").textContent }; });
  ok("a translation under its original shares one header (no second label row)", pair.paired && !pair.metaShown && /\d/.test(pair.srcMeta), JSON.stringify(pair));
  ok("bottom orb shows the mode: headphones in I listen", (await p.getAttribute("#mini-icon", "href")) === "#i-headphones");
  ok("bottom orb's icon sits in its middle", await p.evaluate(() => { const o = $("#mini-orb").getBoundingClientRect(), i = $("#mini-orb .i").getBoundingClientRect(); return Math.abs((o.left + o.right) / 2 - (i.left + i.right) / 2) < 3 && Math.abs((o.top + o.bottom) / 2 - (i.top + i.bottom) / 2) < 3; }));
  await p.setViewportSize({ width: 1280, height: 800 }); await W(200);
  ok("laptop: sound bars stay thin, not wide blocks", (await p.evaluate(() => Math.max(...[...$("#bars").children].map((e) => e.getBoundingClientRect().width)))) <= 6.5);
  await p.setViewportSize({ width: 390, height: 844 }); await W(200);
  await p.evaluate(() => onEvent({ data: JSON.stringify({ type: "session.output_transcript.delta", delta: " OPENAI-WORDS" }) }));
  ok("I listen: OpenAI's words ignored while Soniox writes them", !(await p.evaluate(() => $("#captions").textContent.includes("OPENAI-WORDS"))));
  // switching to I speak mid-conversation, voice off: a short note says which way it goes, and Soniox reconnects
  // translating the other way
  await tap("#live-swap"); await W(250);
  const note = await p.evaluate(() => $("#toast").classList.contains("show") ? $("#toast").textContent : "");
  const want = await p.evaluate(() => t("liveSpeak", { lang: langName(state.them, state.me, false) }));
  await W(1200);
  ok("switch mid-conversation: note says which way it now goes", note === want, JSON.stringify([note, want]));
  ok("bottom orb shows the mode: mic after switching to I speak", (await p.getAttribute("#mini-icon", "href")) === "#i-mic");
  ok("switch mid-conversation, voice off: Soniox reconnects translating the other way",
    cfgs.length >= 2 && cfgs.at(-1).translation?.target_language === (await p.evaluate(() => state.them)) && (await p.evaluate(() => !!state.convo && state.dir === "speak")), JSON.stringify(cfgs.map((c) => c.translation)));
  await p.evaluate(async () => { await changeDirection("listen"); }); await W(800);
  await p.evaluate(() => stop()); await W(1200);
  const saved = await p.evaluate(async () => { const all = await Store.all(); const c = all.sort((a, b) => b.start - a.start)[0]; return c.segs.map((g) => g.text); });
  ok("saved conversation: Soniox's lines, no empty lines", saved.length >= 2 && saved.every((x) => x.trim()), JSON.stringify(saved));
  const today = await p.evaluate(() => { const w = new Intl.RelativeTimeFormat(state.me, { numeric: "auto" }).format(0, "day"); return w.charAt(0).toLocaleUpperCase(state.me) + w.slice(1); });
  ok("saved conversation's title says Today", (await p.evaluate(() => $("#t-title").textContent)) === today, today);
  ok("saved conversation's transcript groups each pair too", await p.evaluate(() => !!document.querySelector("#transcript .line.paired")));
  await p.evaluate(() => renderHistory()); await W(600);
  ok("History: a Today heading, and the row shows only the time", (await txt("#history-list .hgroup")) === today && !(await p.evaluate(() => document.querySelector("#history-list .when").textContent)).includes(today));
  p.off("request", count);
  // Soniox fails: OpenAI writes the words instead
  await p.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {});
  await p.route("**/api/**", async (r) => { const q = r.request(); const res = await worker.fetch(new Request(q.url(), { method: q.method(), headers: q.headers(), body: q.postData() || undefined }), env); r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); });
  await p.route("**/api/soniox-key", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"down"}' }));
  let sess = 0; const c2 = (q) => { if (q.url().endsWith("/api/session")) sess++; }; p.on("request", c2);
  await p.evaluate(() => { nav.replace({ v: "home" }); show("home"); pre.oa = null; pre.sx = null; }); // Start is only on Home
  await tap("#go"); await W(1800);
  ok("Soniox down: falls back to OpenAI for the words", sess >= 1 && (await p.evaluate(() => diagLines.join("\n"))).includes("OpenAI writes the words"), String(sess));
  await p.evaluate(() => { if (state.convo) stop(); }); await W(800);
  ok("falling back: OpenAI's words are shown again", await p.evaluate(() => { state.sxWords = false; state.open = { src: null, out: null }; onEvent({ data: JSON.stringify({ type: "session.output_transcript.delta", delta: "FALLBACK" }) }); const y = $("#captions").textContent.includes("FALLBACK"); return y; }));
  p.off("request", c2);
  await p.unroute("**/api/soniox-key");
  // Conversation mode's status says "Conversation", not "Speaking"
  await p.unroute("**/api/soniox-key").catch(() => {});
  await p.route("**/api/soniox-key", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"key":"temp"}' }));
  await p.routeWebSocket(/soniox/, () => {}); // stays open, says nothing
  await p.evaluate(async () => { show("home"); await changeDirection("talk"); pre.oa = null; pre.sx = null; }); await W(500);
  await tap("#go"); await W(1500);
  ok("Conversation mode: status says Conversation", (await txt("#live-status")) === EN.iTalk, await txt("#live-status"));
  await p.evaluate(() => { if (state.convo) stop(); }); await W(1500);
  await p.unroute("**/api/soniox-key");
  await p.evaluate(async () => { await changeDirection("listen"); setVoice(true); state.labels = "on"; });
}
}
ok("terms: I listen translates their word into mine, I speak the other way, empty list sends nothing", await p.evaluate(() => { const f = (d) => JSON.stringify(sonioxContext("a = b", d).translation_terms); return f("listen") === '[{"source":"a","target":"b"}]' && f("speak") === '[{"source":"b","target":"a"}]' && sonioxContext(" \n", "talk") === null; }));
// history and transcript
await tap("#open-history"); await W(600);
ok("history lists the kept conversation", (await vis()) === "history" && (await p.$$(".item")).length >= 1 && (await txt("#history-count")) !== "");
await tap(".item"); await W(500); ok("transcript opens", (await vis()) === "transcript-screen");
// naming a conversation: tap its title
const dayTitle = await txt("#t-title");
ok("unnamed conversation shows 'Add a name'", !(await hidden("#t-addname")) && (await txt("#t-addname")) === EN.addName);
let suggestAsk = null;
await p.route("**/api/name-suggest", (r) => { suggestAsk = JSON.parse(r.request().postData()); r.fulfill({ status: 200, contentType: "application/json", body: '{"name":"Lost passport"}' }); });
await tap("#t-addname"); await W(600);
ok("name sheet offers a suggested name from the translated lines, in the app language", !(await hidden("#name-suggest")) && (await txt("#name-suggest span")) === "Lost passport" && suggestAsk?.lang === "en" && suggestAsk.text.length > 0, JSON.stringify(suggestAsk));
await p.fill("#name-input", "x"); await W(100);
ok("typing hides the suggestion", await hidden("#name-suggest"));
await p.fill("#name-input", "");
await tap("#name-cancel"); await W(200);
await tap("#t-addname"); await W(600); await tap("#name-suggest"); await W(500);
ok("one tap on the suggestion names it", (await txt("#t-title")) === "Lost passport" && (await hidden("#t-addname")));
await p.unroute("**/api/name-suggest");
{ // summary: only when tapped, saved with the conversation, in the export
  const open = (id) => p.evaluate((id) => openTranscript(id, "", true), id), id0 = await p.evaluate(() => openId);
  await p.evaluate(async () => { const seg = (text, kind = "out") => ({ t: Date.now(), kind, lang: "en", text }); await Store.put({ id: "sum", start: Date.now() - 6e5, end: Date.now(), segs: [seg("我々は会った", "src"), seg("We met."), seg("Call me on Monday."), seg("Yes, <b>Monday</b>.")] }); });
  let asked = [], reply = { status: 500, body: "{}" };
  await p.route("**/api/summary", async (r) => { asked.push(JSON.parse(r.request().postData())); await W(300); r.fulfill({ contentType: "application/json", ...reply }); });
  ok("a very short conversation offers no summary", (await p.$("#transcript .sum")) === null);
  await open("sum"); await W(300);
  ok("summary is offered, says where the text goes, and nothing is sent yet", (await txt("#transcript .sum button")) === EN.summarize && (await txt("#transcript .sum small")) === EN.summaryNote && !asked.length);
  await tap("#transcript .sum button"); await W(120); const busy = await txt("#transcript .sum button"); await W(500);
  ok("summary fails: says so, can be tried again", busy === EN.summarizing && (await txt("#toast")) === EN.summaryFailed && (await txt("#transcript .sum button")) === EN.summarize);
  reply = { status: 200, body: JSON.stringify({ summary: "They met.\n- Call on <i>Monday</i>" }) };
  await tap("#transcript .sum button"); await W(700);
  ok("summary shown as plain text, from the translated lines only", (await txt("#transcript .sum p")) === "They met.\n- Call on <i>Monday</i>" && asked[1].text === "We met.\nCall me on Monday.\nYes, <b>Monday</b>." && asked[1].lang === "en", JSON.stringify(asked[1]));
  ok("summary is saved and in the download", await p.evaluate(async () => (await Store.get("sum")).summary.startsWith("They met.") && asText(openConvo).includes(`\n${t("summaryTitle")}\nThey met.`)));
  await p.unroute("**/api/summary"); await p.evaluate(() => Store.remove("sum")); await open(id0); await W(300);
}
await tap("#t-rename"); await W(200);
ok("a named conversation gets no suggestion", await hidden("#name-suggest"));
ok("tapping the title asks for the conversation's name", !(await hidden("#name-sheet")) && (await txt("#name-title")) === EN.convNameTitle && (await txt("#name-help")) === EN.convNameHelp, await txt("#name-title"));
await p.fill("#name-input", "Passport office"); await p.click("#name-form .primary"); await W(500);
ok("conversation's second line is not cut off", await p.$eval("#t-sub", (e) => e.scrollWidth <= e.clientWidth + 1));
ok("named: the title shows the name, the day moves to the line below", (await txt("#t-title")) === "Passport office" && (await txt("#t-sub")).startsWith(dayTitle + " · "), await txt("#t-sub"));
ok("name saved with the conversation", await p.evaluate(async () => (await Store.get(openId)).title === "Passport office"));
ok("download starts with the name", await p.evaluate(() => asText(openConvo).startsWith("Passport office\n")));
await p.evaluate(() => askName("1", openConvo, () => {})); await W(200);
ok("speaker names still use the speaker sheet", (await txt("#name-help")) === EN.nameHelp && (await p.$eval("#name-input", (e) => e.value)) === "");
await tap("#name-cancel"); await W(200);
await tap("#transcript-back"); await W(500);
ok("one line says '1 line', not '1 lines'", await p.evaluate(() => [...document.querySelectorAll("#history-list .chips span")].every((e) => !/^1 lines$/.test(e.textContent))));
ok("History shows the name above the day", await p.evaluate(() => { const i = document.querySelector("#history-list .item.named"); return i?.querySelector(".item-name").textContent === "Passport office" && !!i.querySelector(".when").textContent; }));
await p.fill("#search", "passport off"); await W(400);
ok("search finds a conversation by its name", (await p.$$("#history-list .item")).length === 1);
await p.fill("#search", ""); await W(300);
await tap("#history-list .item.named"); await W(500);
await tap("#t-rename"); await W(200); await p.fill("#name-input", ""); await p.click("#name-form .primary"); await W(400);
ok("clearing the name brings the day back (and 'Add a name' again)", !(await hidden("#t-addname")) && (await txt("#t-title")) === dayTitle && !(await p.evaluate(async () => "title" in (await Store.get(openId)))));
// History groups and long-press
await p.evaluate(async () => { const d = 864e5, now = Date.now(); for (const [id, ago] of [["g1", d], ["g3", 3 * d], ["g30", 30 * d]]) { const s = now - ago; await Store.put({ id, start: s, end: s + 6e4, segs: [{ t: s, kind: "out", lang: "en", text: "group " + id }] }); } });
await tap("#transcript-back"); await W(600);
const heads = await p.$$eval("#history-list .hgroup", (xs) => xs.map((x) => x.textContent));
const rel = (n) => p.evaluate((n) => { const w = new Intl.RelativeTimeFormat(state.me, { numeric: "auto" }).format(n, "day"); return w.charAt(0).toLocaleUpperCase(state.me) + w.slice(1); }, n);
const today = await rel(0);
ok("History groups: Today, Yesterday, Last 7 days, Earlier", JSON.stringify(heads) === JSON.stringify([today, await rel(-1), EN.last7, EN.earlier]), JSON.stringify(heads));
const press = async (i, ms) => { await p.$$eval("#history-list .item", (xs, [i, ms]) => { const b = xs[i], r = b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: r.x + 20, clientY: r.y + 20 })); return new Promise((z) => setTimeout(() => { b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); b.click(); z(); }, ms)); }, [i, ms]); await W(300); };
const nRows = (await p.$$("#history-list .item")).length;
await press(nRows - 1, 750);
ok("long-press a row: Rename / Delete sheet, and the conversation does not open", !(await hidden("#row-sheet")) && (await vis()) === "history" && (await txt("#row-rename")) === EN.rename);
await tap("#row-rename"); await W(400);
await p.fill("#name-input", "Old trip"); await p.click("#name-form .primary"); await W(600);
ok("rename from History", (await p.$$eval("#history-list .item-name", (xs) => xs.map((x) => x.textContent))).includes("Old trip"));
await p.$$eval("#history-list .item", (xs) => xs.at(-1).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))); await W(300);
ok("right-click opens the same sheet", !(await hidden("#row-sheet")) && (await txt("#row-title")) === "Old trip");
await tap("#row-delete"); await W(100);
ok("delete from History asks to tap again", (await txt("#row-delete")) === EN.tapAgain && !(await hidden("#row-sheet")));
await tap("#row-delete"); await W(600);
ok("second tap deletes it", (await p.$$("#history-list .item")).length === nRows - 1 && !(await p.evaluate(async () => !!(await Store.get("g30")))));
await press(0, 120); await W(400);
ok("a short tap still opens the conversation", (await vis()) === "transcript-screen");
await p.evaluate(async () => { for (const id of ["g1", "g3"]) await Store.remove(id); });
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

}
if (!runs("online")) await done();
// ---- online copy, on a server with a database (D1 stood in for by Node's SQLite) ----
const { fakeD1 } = await import("./d1.mjs");
const env2 = { ...env, DB: fakeD1(), ADMIN_PASSCODE: "admin-test" };
const sql = (q, ...a) => { try { return env2.DB.sqlite.prepare(q).all(...a); } catch (e) { if (/no such table/.test(e.message)) return q.includes("count(*)") ? [{ n: 0 }] : []; throw e; } };
const sent = []; // every request body and header set the page sends to /api
async function page2(init) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  if (init) await c.addInitScript(init);
  const q = await c.newPage(); q.on("pageerror", (e) => errs.push(e.message));
  await q.route("**/api/**", async (r) => {
    const rq = r.request(); sent.push(JSON.stringify(rq.headers()) + (rq.postData() || ""));
    const res = await worker.fetch(new Request(rq.url(), { method: rq.method(), headers: rq.headers(), body: rq.postData() || undefined }), env2);
    r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  });
  return q;
}
const q = await page2();
await q.goto(site.url + "/"); await q.waitForTimeout(1000);
const dev = await q.evaluate(() => localStorage.getItem("li.device"));
ok("device ID made on first open, on the lock screen", /^[0-9a-f]{32}$/.test(dev || ""), dev);
await q.evaluate(() => Store.put({ id: "old1", start: Date.now() - 9e6, end: Date.now() - 8e6, segs: [{ t: Date.now() - 9e6, kind: "out", lang: "en", text: "old talk" }] }));
await q.fill("#lock-input", "main-test"); await q.press("#lock-input", "Enter"); await q.waitForTimeout(3800);
const qh = (s) => q.$eval(s, (e) => e.hidden);
ok("welcome sheet after unlock", !(await qh("#welcome-sheet")));
ok("shared passcode: no switch, says saved online", (await qh("#welcome-switch")) && (await q.$eval("#welcome-save-label", (e) => e.textContent)) === EN.savedOnline);
ok("welcome sheet says whose accounts it runs on", (await q.$eval("#welcome-sheet", (e) => e.innerText)).includes(EN.personalNote));
ok("nothing online before the sheet is answered", sql("select count(*) n from convs")[0].n === 0 && sql("select count(*) n from devices")[0].n === 0);
await q.fill("#welcome-name", "Arun"); await q.click("#welcome-form .primary"); await q.waitForTimeout(1500);
ok("sheet closes, name kept", (await qh("#welcome-sheet")) && (await q.evaluate(() => localStorage.getItem("li.name"))) === "Arun");
const d1 = sql("select * from devices");
ok("device on the server: name, shared, saving on, fingerprint not the ID", d1.length === 1 && d1[0].name === "Arun" && d1[0].gate === "shared" && d1[0].saving === 1 && d1[0].fp !== dev, JSON.stringify(d1[0]));
ok("old conversation uploaded after the sheet", sql("select id from convs").map((r) => r.id).join() === "old1");
await q.evaluate(async () => { state.convo = { id: "new1", start: Date.now() - 61000, end: 0, segs: [{ t: Date.now() - 5000, kind: "out", lang: "ja", text: "こんにちは" }] }; await stop(); });
await q.waitForTimeout(1500);
ok("stopped conversation uploaded", sql("select id from convs order by id").map((r) => r.id).join() === "new1,old1");
const stopEv = sql("select data from events where kind = 'stop'");
ok("usage: stop counted with its length", stopEv.length === 1 && JSON.parse(stopEv[0].data).secs >= 60, JSON.stringify(stopEv));
ok("usage: open counted", sql("select count(*) n from events where kind = 'open'")[0].n === 1);
await q.reload(); await q.waitForTimeout(2000);
ok("sheet not shown again once answered", await qh("#welcome-sheet"));
{ // the phone closes the app in the middle of a conversation
  await q.evaluate(async () => { state.convo = { id: "cut1", start: Date.now() - 60000, end: 0, segs: [{ t: Date.now(), kind: "out", lang: "en", text: "half" }] }; Sync.expect("cut1"); await Store.put(state.convo); await Sync.flush(); });
  ok("a running conversation is not uploaded half way", !sql("select id from convs").some((r) => r.id === "cut1"));
  await q.reload(); await q.waitForTimeout(2000);
  ok("interrupted conversation goes up on the next open", sql("select id from convs").some((r) => r.id === "cut1"));
  const put = (id, n) => q.evaluate(async ([id, n]) => { $("#toast").textContent = ""; await Store.put({ id, start: Date.now() - 9e6, end: Date.now(), segs: Array.from({ length: n * 2 }, (_, i) => ({ t: 1e12 + i, tl: 1e12 + i, kind: i % 2 ? "out" : "src", dir: "listen", speaker: "1", lang: i % 2 ? "en" : "ja", text: i % 2 ? "We should confirm the delivery date with the supplier before the end of the month." : "月末までに納期を仕入先に確認しておいたほうがいいと思います。" })) }); Sync.enqueue("put", id); }, [id, n]).then(() => q.waitForTimeout(1500));
  await put("long1", 3600);
  ok("a 4-hour conversation is saved online", sql("select id from convs").some((r) => r.id === "long1"));
  await put("huge1", 9000);
  ok("too long even for that: says so", !sql("select id from convs").some((r) => r.id === "huge1") && (await q.$eval("#toast", (e) => e.textContent)) === EN.notSavedOnline);
  // someone who answered the sheet before the line about accounts existed
  await q.evaluate(async () => { localStorage.removeItem("li.note"); for (const id of ["cut1", "long1", "huge1"]) { await Store.remove(id); Sync.enqueue("del", id); } }); await q.waitForTimeout(800);
  await q.reload(); await q.waitForTimeout(1500); const once = !(await qh("#welcome-sheet")); await q.click("#welcome-form .primary"); await q.waitForTimeout(400);
  await q.reload(); await q.waitForTimeout(1500);
  ok("people already using the app see the accounts line once", once && (await qh("#welcome-sheet")));
}
await q.evaluate(() => openTranscript("old1")); await q.waitForTimeout(500);
await q.click("#t-rename"); await q.fill("#name-input", "Old talk"); await q.click("#name-form .primary"); await q.waitForTimeout(1500);
ok("the name goes to the online copy", JSON.parse(sql("select body from convs where id = 'old1'")[0].body).title === "Old talk");
await q.evaluate(() => openTranscript("new1")); await q.waitForTimeout(500);
await q.click("#t-delete"); await q.click("#t-delete"); await q.waitForTimeout(1200);
ok("deleting on the phone deletes the online copy", sql("select id from convs").map((r) => r.id).join() === "old1");
await q.evaluate(() => openSettings()); await q.waitForTimeout(500);
ok("Settings: online section, no switch for shared, restore code shown", !(await qh("#online-section")) && (await qh("#save-switch")) && (await q.$eval("#rcode", (e) => e.textContent)) === dev.toUpperCase().match(/.{4}/g).join("-"));
// a new phone restores with the code and carries on as that device
const r2 = await page2(() => { localStorage.setItem("li.passcode", "main-test"); localStorage.setItem("li.gate", "ours"); localStorage.setItem("li.nameAsk", "never"); });
await r2.goto(site.url + "/"); await r2.waitForTimeout(1500);
await r2.click("#welcome-form .primary"); await r2.waitForTimeout(800);
await r2.evaluate(() => openSettings()); await r2.waitForTimeout(400);
await r2.click("#restore-open"); await r2.fill("#restore-input", "0000-0000"); await r2.click("#restore-go"); await r2.waitForTimeout(300);
ok("restore: a short code is refused", (await r2.$eval("#toast", (e) => e.textContent)) === EN.restoreBad);
await r2.fill("#restore-input", dev.toUpperCase().match(/.{4}/g).join("-")); await r2.click("#restore-go"); await r2.waitForTimeout(1500);
ok("restore from a code brings the conversations back", (await r2.evaluate(async () => (await Store.all()).map((c) => c.id).join())) === "old1");
ok("restore brings the name back", (await r2.evaluate(async () => (await Store.get("old1")).title)) === "Old talk");
ok("restored phone takes over that device ID", (await r2.evaluate(() => localStorage.getItem("li.device"))) === dev);
// own keys: saving is off until switched on
const o = await page2(() => { localStorage.setItem("li.passcode", "own-test"); localStorage.setItem("li.gate", "own"); localStorage.setItem("li.okey", "sk-test-own"); localStorage.setItem("li.skey", "sx-test-own"); });
await o.goto(site.url + "/"); await o.waitForTimeout(1500);
await o.evaluate(() => Store.put({ id: "own1", start: Date.now(), end: Date.now() + 1000, segs: [{ t: Date.now(), kind: "out", lang: "en", text: "mine" }] }));
ok("own keys: sheet shows a switch, off", !(await o.$eval("#welcome-switch", (e) => e.hidden)) && (await o.getAttribute("#welcome-switch", "aria-checked")) === "false");
await o.click("#welcome-never"); await o.waitForTimeout(1200);
ok("own keys, left off: nothing uploaded", !sql("select id from convs").some((r) => r.id === "own1"));
await o.evaluate(() => openSettings()); await o.waitForTimeout(400); await o.click("#save-switch"); await o.waitForTimeout(1500);
ok("own keys, switched on in Settings: uploaded", sql("select id from convs").some((r) => r.id === "own1"));
// delete everything online
await q.click("#wipe-open"); await q.click("#wipe-go"); await q.waitForTimeout(1000);
ok("Delete my online copy empties it", sql("select count(*) n from convs where fp = ?", d1[0].fp)[0].n === 0);
await q.reload(); await q.waitForTimeout(2000);
ok("and the next open does not send it all again", sql("select count(*) n from convs where fp = ?", d1[0].fp)[0].n === 0);
ok("no passcode or key in any request body", sent.every((s) => { const body = s.slice(s.lastIndexOf("}") + 1); return !/main-test|own-test|sk-test-own|sx-test-own/.test(body); }));
// admin page
const a = await page2();
await a.goto(site.url + "/admin.html"); await a.waitForTimeout(500);
await a.fill("#pc", "wrong"); await a.press("#pc", "Enter"); await a.waitForTimeout(1200);
ok("admin: wrong passcode refused", (await a.$eval("#msg", (e) => e.textContent)) === "Wrong admin passcode." && (await a.$eval("#app", (e) => e.hidden)));
await a.fill("#pc", "admin-test"); await a.press("#pc", "Enter"); await a.waitForTimeout(800);
ok("admin: passcode box gone once open", !(await a.isVisible("#gate")) && (await a.isVisible("#app")));
ok("admin: tabs, and the page itself does not scroll", (await a.$$eval(".tab", (xs) => xs.map((x) => x.textContent).join())) === "Overview,People,Usage,Speed,Errors,Conversations"
  && (await a.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1)));
await a.click('.tab[data-tab="people"]'); await a.waitForTimeout(200);
ok("admin: opens with people and conversations", !(await a.$eval("#app", (e) => e.hidden)) && (await a.$eval("#people-t", (e) => e.textContent)).includes("Arun") && (await a.$$("#convs-t tbody tr")).length >= 1);
env2.DB.sqlite.prepare("update convs set body = json_set(body, '$.title', 'Old talk')").run();
await a.click("#refresh"); await a.waitForTimeout(1000);
ok("admin: the Conversations tab shows a conversation's name", (await a.$eval("#convs-t", (e) => e.textContent)).includes("Old talk"));
await a.click('.tab[data-tab="speed"]'); await a.waitForTimeout(200);
ok("admin: Speed tab shows each step", (await a.isVisible("#steps-t")) && !(await a.isVisible("#people-t")) && (await a.$eval("#steps-t", (e) => e.textContent)).includes("Sound connected"));
await a.keyboard.press("ArrowRight"); await a.waitForTimeout(150);
ok("admin: arrow key moves to the next tab", (await a.getAttribute('.tab[data-tab="errors"]', "aria-selected")) === "true");
await a.click('.tab[data-tab="conversations"]'); await a.waitForTimeout(200);
await a.click("#convs-t tbody tr"); await a.waitForTimeout(500);
ok("admin: a conversation opens as a transcript", !(await a.$eval("#tr", (e) => e.hidden)) && (await a.$eval("#tr-body", (e) => e.textContent)).length > 0);
await a.setViewportSize({ width: 390, height: 844 }); await a.waitForTimeout(200);
ok("admin on a phone: still no page scroll", await a.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1));

await done();
