// Fails if the inline script in public/index.html has a syntax error. Run: node scripts/check-page.mjs
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
new Function(code);
console.log("index.html script parses");
