// Mints a short-lived OpenAI translation key for the page; the real key never leaves the Worker.
const CLIENT_SECRETS_URL = "https://api.openai.com/v1/realtime/translations/client_secrets";
const MODEL = "gpt-realtime-translate";
// The 13 output languages OpenAI lists for this model; codes are ISO 639-1 (not confirmed by the docs).
const OUTPUT_LANGUAGES = new Set(["en", "ja", "es", "pt", "fr", "ru", "zh", "de", "ko", "hi", "id", "vi", "it"]);

function json(body, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", "cache-control": "no-store" },
	});
}

function sameSecret(a, b) {
	const x = new TextEncoder().encode(a);
	const y = new TextEncoder().encode(b);
	if (x.length !== y.length) return false;
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
	return diff === 0;
}

async function createSession(request, env) {
	if (!env.OPENAI_API_KEY || !env.APP_PASSCODE) {
		return json({ error: "Server is missing OPENAI_API_KEY or APP_PASSCODE." }, 500);
	}
	const given = request.headers.get("x-passcode") || "";
	if (!sameSecret(given, env.APP_PASSCODE)) {
		return json({ error: "Wrong passcode." }, 401);
	}
	const body = await request.json().catch(() => ({}));
	const language = OUTPUT_LANGUAGES.has(body.language) ? body.language : env.OUTPUT_LANGUAGE || "en";
	const noiseReduction = body.noiseReduction === "near_field" ? "near_field" : "far_field";

	const upstream = await fetch(CLIENT_SECRETS_URL, {
		method: "POST",
		headers: {
			authorization: `Bearer ${env.OPENAI_API_KEY}`,
			"content-type": "application/json",
		},
		body: JSON.stringify({
			session: {
				model: MODEL,
				audio: {
					input: {
						transcription: { model: "gpt-realtime-whisper" },
						noise_reduction: { type: noiseReduction },
					},
					output: { language },
				},
			},
		}),
	});
	const text = await upstream.text();
	if (!upstream.ok) {
		return json({ error: `OpenAI ${upstream.status}: ${text.slice(0, 500)}` }, 502);
	}
	const data = JSON.parse(text);
	const value = data.value ?? data.client_secret?.value;
	if (!value) return json({ error: "OpenAI response had no client secret value." }, 502);
	return json({ value, language, noiseReduction });
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.pathname === "/api/session" && request.method === "POST") {
			return createSession(request, env);
		}
		return env.ASSETS.fetch(request);
	},
};
