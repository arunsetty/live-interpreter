// The online copy of conversations and the usage counts, in Cloudflare D1 (binding DB). Optional: without DB the
// /api/sync/* endpoints answer 503 and the app keeps everything on the device, as before.
//
// Who is who: each device makes a random 128-bit ID. The server stores only its SHA-256 fingerprint, so the ID itself
// works as the device's restore code and nothing here can be turned back into it. API keys, passcodes and audio are
// never stored: a passcode arrives only as the x-passcode header, to tell the shared passcode from the others.

import { json, readAdmin, readPasscode, TRIES_TABLE } from "./guard.js";

const SCHEMA = [
	`CREATE TABLE IF NOT EXISTS devices (fp TEXT PRIMARY KEY, name TEXT, gate TEXT, saving INTEGER NOT NULL DEFAULT 0,
		first_seen INTEGER, last_seen INTEGER, platform TEXT, lang TEXT, country TEXT)`,
	`CREATE TABLE IF NOT EXISTS convs (fp TEXT NOT NULL, id TEXT NOT NULL, start INTEGER, end_ts INTEGER, lines INTEGER,
		langs TEXT, bytes INTEGER, body TEXT, updated INTEGER, PRIMARY KEY (fp, id))`,
	`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, fp TEXT, ts INTEGER, kind TEXT, data TEXT, country TEXT)`,
	`CREATE INDEX IF NOT EXISTS events_ts ON events (ts)`,
	`CREATE INDEX IF NOT EXISTS convs_start ON convs (start)`,
	TRIES_TABLE,
];
const ready = new WeakMap();
export function init(db) {
	if (!ready.has(db)) ready.set(db, db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => { ready.delete(db); throw e; }));
	return ready.get(db);
}

// Limits, so no one device can fill the database.
const MAX_CONV_BYTES = 1_900_000; // one conversation, as JSON: about 5 hours of steady talk (a D1 row holds 2 MB)
const MAX_DEVICE_BYTES = 200_000_000; // all of one device's conversations
const MAX_CONVS = { shared: 5000, own: 500 }; // per device
const MAX_EVENTS_PER_DAY = 300; // per device
const EVENT_KINDS = new Set(["open", "start", "connected", "stop", "error"]);

async function fingerprint(device) {
	const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tomoni-device:" + device));
	return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const num = (v) => (Number.isFinite(v) ? Math.round(v) : null);

// Saving is always on for the shared passcode unless SHARED_SAVE is "off" (a Worker variable, so it changes for
// everyone on the shared passcode without new code). For everyone else it is the device's own choice.
const sharedSaveOn = (env) => env.SHARED_SAVE !== "off";

async function readDevice(request, env) {
	const body = await request.json().catch(() => null);
	if (!body || typeof body.device !== "string" || !/^[0-9a-f]{32}$/.test(body.device)) return { error: json({ error: "Bad device." }, 400) };
	// A wrong passcode (an old one, after a change) is treated like none, unless the address is locked for guessing.
	const pass = readPasscode(request, env, init), no = await pass.no;
	if (no?.status === 429) return { error: no };
	return { body, fp: await fingerprint(body.device), shared: pass.who === "shared" };
}
async function device(env, fp) {
	return env.DB.prepare("SELECT * FROM devices WHERE fp = ?").bind(fp).first();
}
const savingOn = (row, shared, env) => (shared && sharedSaveOn(env)) || row?.saving === 1;

async function hello(request, env) {
	const { body, fp, shared, error } = await readDevice(request, env);
	if (error) return error;
	const gate = shared ? "shared" : "own";
	const saving = (shared && sharedSaveOn(env)) || body.saving === true ? 1 : 0;
	const now = Date.now();
	await env.DB.prepare(
		`INSERT INTO devices (fp, name, gate, saving, first_seen, last_seen, platform, lang, country) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (fp) DO UPDATE SET name = COALESCE(excluded.name, devices.name), gate = excluded.gate, saving = excluded.saving, last_seen = excluded.last_seen,
		 platform = excluded.platform, lang = excluded.lang, country = excluded.country`,
	).bind(fp, str(body.name, 60) || null, gate, saving, now, now, str(body.platform, 60) || null, str(body.lang, 8) || null, request.cf?.country || null).run();
	return json({ saving: saving === 1, shared });
}

async function putConv(request, env) {
	const { body, fp, shared, error } = await readDevice(request, env);
	if (error) return error;
	const row = await device(env, fp);
	if (!row) return json({ error: "Say hello first." }, 409);
	if (!savingOn(row, shared, env)) return json({ error: "Saving online is off." }, 403);
	const c = body.conv;
	const id = str(c?.id, 40);
	if (!id || !Array.isArray(c.segs) || !Number.isFinite(c.start)) return json({ error: "Bad conversation." }, 400);
	const text = JSON.stringify({ id, start: c.start, end: num(c.end), names: c.names && typeof c.names === "object" ? c.names : undefined, title: str(c.title, 80) || undefined, summary: str(c.summary, 6000) || undefined, segs: c.segs });
	const bytes = new TextEncoder().encode(text).length;
	if (bytes > MAX_CONV_BYTES) return json({ error: "Conversation too large." }, 413);
	const others = (await env.DB.prepare("SELECT SUM(bytes) AS n FROM convs WHERE fp = ? AND id <> ?").bind(fp, id).first("n")) || 0;
	if (others + bytes > MAX_DEVICE_BYTES) return json({ error: "Online copy is full." }, 507);
	const exists = await env.DB.prepare("SELECT 1 AS x FROM convs WHERE fp = ? AND id = ?").bind(fp, id).first();
	if (!exists) {
		const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM convs WHERE fp = ?").bind(fp).first("n")) || 0;
		if (n >= MAX_CONVS[shared ? "shared" : "own"]) return json({ error: "Online copy is full." }, 507);
	}
	const outs = c.segs.filter((g) => g && g.kind === "out");
	const langs = [...new Set(outs.map((g) => str(g.lang, 8)).filter(Boolean))].join(",");
	await env.DB.prepare(
		`INSERT INTO convs (fp, id, start, end_ts, lines, langs, bytes, body, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (fp, id) DO UPDATE SET end_ts = excluded.end_ts, lines = excluded.lines, langs = excluded.langs,
		 bytes = excluded.bytes, body = excluded.body, updated = excluded.updated`,
	).bind(fp, id, num(c.start), num(c.end), outs.length, langs || null, bytes, text, Date.now()).run();
	return json({ ok: true });
}

async function deleteConv(request, env) {
	const { body, fp, error } = await readDevice(request, env);
	if (error) return error;
	if (body.all === true) await env.DB.prepare("DELETE FROM convs WHERE fp = ?").bind(fp).run();
	else await env.DB.prepare("DELETE FROM convs WHERE fp = ? AND id = ?").bind(fp, str(body.id, 40)).run();
	return json({ ok: true });
}

async function restore(request, env) {
	const { fp, error } = await readDevice(request, env);
	if (error) return error;
	const { results } = await env.DB.prepare("SELECT body FROM convs WHERE fp = ? ORDER BY start DESC LIMIT 5000").bind(fp).all();
	if (!results.length) await new Promise((r) => setTimeout(r, 400)); // a code that matches nothing answers slowly
	return json({ convs: results.map((r) => JSON.parse(r.body)) });
}

async function event(request, env) {
	const { body, fp, shared, error } = await readDevice(request, env);
	if (error) return error;
	if (!EVENT_KINDS.has(body.kind)) return json({ error: "Unknown event." }, 400);
	const row = await device(env, fp);
	if (!row || !savingOn(row, shared, env)) return json({ ok: false }, 202);
	const since = Date.now() - 86_400_000;
	const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE fp = ? AND ts > ?").bind(fp, since).first("n")) || 0;
	if (n >= MAX_EVENTS_PER_DAY) return json({ ok: false }, 202);
	const data = JSON.stringify(body.data && typeof body.data === "object" ? body.data : {}).slice(0, 2000);
	await env.DB.prepare("INSERT INTO events (fp, ts, kind, data, country) VALUES (?, ?, ?, ?, ?)").bind(fp, Date.now(), body.kind, data, request.cf?.country || null).run();
	return json({ ok: true });
}

// ---- admin: the owner's view, behind ADMIN_PASSCODE ----
async function adminGate(request, env) {
	if (!env.ADMIN_PASSCODE) return json({ error: "Server is missing ADMIN_PASSCODE." }, 503);
	const no = await readAdmin(request, env, init);
	if (no) await new Promise((r) => setTimeout(r, 700));
	return no;
}
async function adminSummary(env) {
	const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).all().then((r) => r.results);
	const since = Date.now() - 30 * 86_400_000;
	const [devices, days, langs, connect, errors, convs] = await Promise.all([
		q(`SELECT d.fp, d.name, d.gate, d.saving, d.first_seen, d.last_seen, d.platform, d.lang, d.country,
			(SELECT COUNT(*) FROM convs c WHERE c.fp = d.fp) AS convs,
			(SELECT COALESCE(SUM(json_extract(e.data, '$.secs')), 0) FROM events e WHERE e.fp = d.fp AND e.kind = 'stop') AS secs
			FROM devices d ORDER BY d.last_seen DESC LIMIT 500`),
		q(`SELECT date(ts / 1000, 'unixepoch') AS day, COUNT(DISTINCT fp) AS devices,
			SUM(kind = 'start') AS starts, SUM(kind = 'error') AS errors,
			COALESCE(SUM(CASE WHEN kind = 'stop' THEN json_extract(data, '$.secs') END), 0) AS secs
			FROM events WHERE ts > ? GROUP BY day ORDER BY day DESC`, since),
		q(`SELECT json_extract(data, '$.me') AS me, json_extract(data, '$.them') AS them, json_extract(data, '$.mode') AS mode, COUNT(*) AS n
			FROM events WHERE kind = 'start' AND ts > ? GROUP BY me, them, mode ORDER BY n DESC LIMIT 50`, since),
		q(`SELECT e.ts, e.data, d.name, d.platform FROM events e LEFT JOIN devices d ON d.fp = e.fp
			WHERE e.kind = 'connected' AND e.ts > ? ORDER BY e.ts DESC LIMIT 300`, since),
		q(`SELECT e.ts, e.data, e.country, d.name, d.platform FROM events e LEFT JOIN devices d ON d.fp = e.fp
			WHERE e.kind = 'error' ORDER BY e.ts DESC LIMIT 50`),
		q(`SELECT c.fp, c.id, c.start, c.end_ts, c.lines, c.langs, json_extract(c.body, '$.title') AS title, d.name FROM convs c LEFT JOIN devices d ON d.fp = c.fp
			ORDER BY c.start DESC LIMIT 200`),
	]);
	return json({ devices, days, langs, connect, errors, convs });
}
async function adminConv(request, env) {
	const body = await request.json().catch(() => ({}));
	const row = await env.DB.prepare("SELECT body FROM convs WHERE fp = ? AND id = ?").bind(str(body.fp, 64), str(body.id, 40)).first();
	return row ? json(JSON.parse(row.body)) : json({ error: "Not found." }, 404);
}

const ROUTES = { "/api/sync/hello": hello, "/api/sync/put": putConv, "/api/sync/delete": deleteConv, "/api/sync/restore": restore, "/api/sync/event": event };

export async function handleStore(request, env, path) {
	if (request.method !== "POST") return json({ error: "POST only." }, 405);
	if (!env.DB) return json({ error: "Online saving is not set up on this server." }, 503);
	if (path.startsWith("/api/admin/")) {
		const denied = await adminGate(request, env);
		if (denied) return denied;
		await init(env.DB);
		if (path === "/api/admin/summary") return adminSummary(env);
		if (path === "/api/admin/conv") return adminConv(request, env);
		return json({ error: "Not found." }, 404);
	}
	const route = ROUTES[path];
	if (!route) return json({ error: "Not found." }, 404);
	await init(env.DB);
	return route(request, env);
}

export const storeConfig = (env) => ({ sync: Boolean(env.DB), sharedSave: sharedSaveOn(env) });
