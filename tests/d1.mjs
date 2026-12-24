// A stand-in for Cloudflare D1 on Node's built-in SQLite, so the tests run the Worker's real SQL.
import { DatabaseSync } from "node:sqlite";

export function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
    async all() { return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
    async first(col) { const r = db.prepare(sql).get(...args); return r ? (col ? r[col] : { ...r }) : null; },
  });
  return { prepare: (sql) => stmt(sql), batch: (list) => Promise.all(list.map((s) => s.run())), sqlite: db };
}
