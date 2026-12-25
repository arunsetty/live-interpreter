import { json, readPasscode } from "./guard.js";

// Follow along: other people read a running conversation on their own phones (public/follow.html).
//
// The host's page makes a random key; the link carries only the key's fingerprint (id), so a reader can't write. Text goes
// host -> Room -> readers and is held in memory only, never in storage: when the room is gone, so is the text. If the room
// restarts, the host's page connects again and sends everything again.
const MAX_READERS = 100;
const MAX_LINES = 8000;
const MAX_MESSAGE = 1_000_000; // characters
const AWAY_MS = 120_000; // the host's connection dropped: this long to come back before the sharing ends
const NEW_MS = 20_000; // a room that has just started (or restarted) waits this long for its host before saying it's over
const IDLE_MS = 30 * 60_000; // nothing new for this long: someone forgot to stop
const BEAT_MS = 30_000; // an empty message, so both ends notice a dead connection

const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const clean = (l) => ({ k: l?.k === "out" ? "out" : "src", x: str(l?.x, 4000), l: str(l?.l, 8), n: str(l?.n, 8), s: str(l?.s, 60), ...(l?.u ? { u: 1 } : {}) });

export class Room {
	constructor(times = {}) {
		this.t = { fresh: NEW_MS, away: AWAY_MS, idle: IDLE_MS, beat: BEAT_MS, ...times };
		this.lines = []; this.host = null; this.readers = new Set(); this.timers = {};
		this.fresh = true; // no host seen yet, and not ended
	}
	later(name, ms, f) { clearTimeout(this.timers[name]); this.timers[name] = ms ? setTimeout(f, ms) : null; }
	send(ws, m) { try { ws.send(JSON.stringify(m)); } catch { this.gone(ws); } }
	all(m) { for (const r of [...this.readers]) this.send(r, m); }
	beat() { this.later("beat", this.host || this.readers.size ? this.t.beat : 0, () => { if (this.host) this.send(this.host, {}); this.all({}); this.beat(); }); }
	count() { if (this.host) this.send(this.host, { readers: this.readers.size }); }
	join(ws, isHost) {
		if (isHost) {
			const old = this.host; this.host = ws; this.fresh = false;
			try { old?.close(4001, "replaced"); } catch {}
			this.later("away", 0); this.later("idle", this.t.idle, () => this.end());
			this.all({ away: false }); this.count();
		} else {
			if (this.fresh && !this.timers.away) this.later("away", this.t.fresh, () => this.end());
			const over = !this.host && !this.timers.away;
			if (over || this.readers.size >= MAX_READERS) { this.send(ws, over ? { end: true } : { full: true }); ws.close(1000, "closed"); return; }
			this.readers.add(ws); this.send(ws, { all: this.lines, away: !this.host }); this.count();
		}
		this.beat();
	}
	message(ws, data) {
		if (ws !== this.host) { if (this.readers.has(ws)) { this.gone(ws); ws.close(1008, "read only"); } return; }
		if (typeof data !== "string" || data.length > MAX_MESSAGE) return;
		let m; try { m = JSON.parse(data); } catch { return; }
		if (m?.end) { this.end(); return; }
		if (Array.isArray(m?.all)) { this.lines = m.all.slice(0, MAX_LINES).map(clean); this.all({ all: this.lines, away: false }); }
		else if (Array.isArray(m?.set)) {
			const set = m.set.filter((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < MAX_LINES).map(([i, l]) => [i, clean(l)]).sort((a, b) => a[0] - b[0]);
			for (const [i, l] of set) if (i <= this.lines.length) this.lines[i] = l;
			if (Number.isInteger(m.len) && m.len >= 0 && m.len < this.lines.length) this.lines.length = m.len;
			this.all({ set, len: this.lines.length });
		} else return;
		this.later("idle", this.t.idle, () => this.end());
	}
	gone(ws) {
		if (this.readers.delete(ws)) this.count();
		else if (ws === this.host) { this.host = null; this.all({ away: true }); this.later("away", this.t.away, () => this.end()); }
	}
	end() {
		const everyone = [...this.readers, ...(this.host ? [this.host] : [])];
		this.readers.clear(); this.host = null; this.lines = []; this.fresh = false;
		for (const n of ["away", "idle", "beat"]) this.later(n, 0);
		for (const ws of everyone) { try { ws.send('{"end":true}'); ws.close(1000, "ended"); } catch {} }
	}
}

// One Durable Object per shared conversation. It does not hibernate on purpose: hibernating clears the memory, and the
// text is not to be stored.
export class Share {
	constructor() { this.room = new Room(); }
	async fetch(request) {
		const [mine, theirs] = Object.values(new WebSocketPair());
		theirs.accept();
		theirs.addEventListener("message", (e) => this.room.message(theirs, e.data));
		theirs.addEventListener("close", () => { this.room.gone(theirs); try { theirs.close(); } catch {} });
		theirs.addEventListener("error", () => this.room.gone(theirs));
		this.room.join(theirs, request.headers.get("x-share-host") === "1");
		return new Response(null, { status: 101, webSocket: mine, headers: { "sec-websocket-protocol": "tomoni" } });
	}
}

async function idOf(key) {
	const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tomoni-share:" + key));
	return [...new Uint8Array(h).slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// A browser can't set headers on a WebSocket, so the host's key and passcode come as subprotocols ("key.…", "pass.…").
export async function handleShare(request, env, url, init) {
	const id = url.pathname.slice("/api/share/".length);
	if (!env.SHARE) return json({ error: "Sharing is not set up on this server." }, 501);
	if (!/^[0-9a-f]{32}$/.test(id) || request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "Bad request." }, 400);
	let from = ""; try { from = new URL(request.headers.get("origin")).host; } catch {}
	if (from !== url.host) return json({ error: "Wrong site." }, 403);
	const given = (request.headers.get("sec-websocket-protocol") || "").split(",").map((x) => x.trim());
	const part = (name) => given.find((x) => x.startsWith(name + "."))?.slice(name.length + 1) || "";
	const key = part("key");
	if (key) {
		let pass = ""; try { pass = new TextDecoder().decode(Uint8Array.from(atob(part("pass").replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))); } catch {}
		const headers = new Headers({ "cf-connecting-ip": request.headers.get("cf-connecting-ip") || "" });
		try { if (pass) headers.set("x-passcode", pass); } catch { return json({ error: "Wrong passcode." }, 401); }
		const who = readPasscode(new Request(url, { headers }), env, init), no = await who.no;
		if (no) return no;
		if (who.who === "none" && env.APP_PASSCODE) return json({ error: "Wrong passcode." }, 401);
		if ((await idOf(key)) !== id) return json({ error: "Wrong key." }, 403);
	}
	const headers = new Headers({ upgrade: "websocket", "x-share-host": key ? "1" : "0" }); // the passcode stops here
	return env.SHARE.get(env.SHARE.idFromName(id)).fetch(new Request(url, { headers }));
}
