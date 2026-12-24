// Passcode checks, with a limit on guessing: after 10 different wrong passcodes from one address in 15 minutes, every
// passcode from there is refused until the window has passed, the right one too (or guessing could go on). Only
// DIFFERENT wrong ones count: a phone that still sends an old passcode after a change is one guess, however often it asks.
//
// Counted twice: in memory, at once, so a burst of guesses sent together is stopped too; and in the database (when there
// is one), which all of Cloudflare's copies of this Worker share. Addresses and guesses are kept only as keyed
// fingerprints, and deleted after the window.
const MAX_WRONG = 10;
const WINDOW_MS = 15 * 60_000;
export const TRIES_TABLE = "CREATE TABLE IF NOT EXISTS tries (who TEXT NOT NULL, guess TEXT NOT NULL, ts INTEGER, PRIMARY KEY (who, guess))";

export function json(body, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
export function sameSecret(a, b) {
	const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
	if (x.length !== y.length) return false;
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
	return diff === 0;
}

// One home or phone usually holds a whole IPv6 /64, so those count as one address.
export function network(ip) {
	if (!ip.includes(":")) return ip;
	const [head, tail] = ip.split("::");
	const h = head ? head.split(":") : [];
	const t = tail ? tail.split(":") : [];
	const all = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
	return all.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "").toLowerCase()).join(":");
}
async function keyed(env, text) {
	const secret = `tomoni-tries:${env.APP_PASSCODE || ""}:${env.ADMIN_PASSCODE || ""}`;
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
	return [...new Uint8Array(mac).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const memory = new Map(); // who -> Map(guess -> time)
function remembered(who, now) {
	const m = memory.get(who);
	if (!m) return 0;
	for (const [g, ts] of m) if (ts <= now - WINDOW_MS) m.delete(g);
	if (!m.size) memory.delete(who);
	return m.size;
}
const tooMany = () => json({ error: "Too many wrong tries. Wait 15 minutes, then try again." }, 429);

// null when this passcode may be used, else the answer to send. `init` makes sure the tables exist.
async function limit(request, env, init, kind, given, right) {
	const [who, guess] = await Promise.all([
		keyed(env, `${kind}|${network(request.headers.get("cf-connecting-ip") || "")}`), keyed(env, `guess|${given}`),
	]);
	const now = Date.now();
	if (remembered(who, now) >= MAX_WRONG) return tooMany();
	if (!right) { // no await between the check above and this, so guesses sent together can't slip past
		if (memory.size > 5000) for (const w of [...memory.keys()]) remembered(w, now);
		if (!memory.has(who)) memory.set(who, new Map());
		memory.get(who).set(guess, now);
	}
	if (env.DB) {
		try {
			await init(env.DB);
			const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM tries WHERE who = ? AND ts > ?").bind(who, now - WINDOW_MS).first("n");
			if (n >= MAX_WRONG) return tooMany();
			if (!right) {
				await env.DB.prepare("DELETE FROM tries WHERE ts <= ?").bind(now - WINDOW_MS).run();
				await env.DB.prepare("INSERT INTO tries (who, guess, ts) VALUES (?, ?, ?) ON CONFLICT (who, guess) DO UPDATE SET ts = excluded.ts").bind(who, guess, now).run();
			}
		} catch (e) { console.error("tries: " + e.message); } // the database is down: the count in memory still holds
	}
	return right ? null : json({ error: kind === "admin" ? "Wrong admin passcode." : "Wrong passcode." }, 401);
}

// Which passcode came with the request: "shared" (this server's keys), "own" (the visitor's own keys), "none" or
// "wrong". `no` resolves to the refusal, or null when the request may go on.
export function readPasscode(request, env, init) {
	const given = request.headers.get("x-passcode") || "";
	if (!given || !env.APP_PASSCODE) return { who: "none", no: Promise.resolve(null) };
	const who = sameSecret(given, env.APP_PASSCODE) ? "shared"
		: env.APP_PASSCODE_OWN_KEYS && sameSecret(given, env.APP_PASSCODE_OWN_KEYS) ? "own" : "wrong";
	return { who, no: limit(request, env, init, "app", given, who !== "wrong") };
}
export function readAdmin(request, env, init) {
	const given = request.headers.get("x-admin") || "";
	return limit(request, env, init, "admin", given, sameSecret(given, env.ADMIN_PASSCODE));
}
