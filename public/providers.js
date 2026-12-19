// Chamadas aos provedores de IA.
// No celular (app Android) o pedido sai direto do aparelho pelo HTTP nativo do Capacitor.
// No navegador do computador ele passa pelo servidor local (server.js), porque os
// provedores bloqueiam chamadas diretas de páginas web (CORS).

const native = () => window.Capacitor?.isNativePlatform?.() === true;

/**
 * Faz um pedido HTTP. Devolve { status, data }.
 * data é o JSON da resposta, ou o conteúdo em base64 quando binary = true.
 */
async function http(url, { method = "POST", headers = {}, body, binary = false } = {}) {
  if (native()) {
    const { CapacitorHttp } = window.Capacitor.Plugins;
    const r = await CapacitorHttp.request({
      url,
      method,
      headers: { "Content-Type": "application/json", ...headers },
      data: body,
      responseType: binary ? "blob" : "json",
    });
    let data = r.data;
    if (!binary && typeof data === "string") {
      try { data = JSON.parse(data); } catch { /* deixa como texto */ }
    }
    return { status: r.status, data };
  }
  const r = await fetch("/api/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, method, headers, body, binary }),
  });
  const out = await r.json();
  if (out.proxyError) throw new Error(out.proxyError);
  return out;
}

function fail(provider, { status, data }) {
  if (status === 401 || status === 403) return new Error(`${provider}: chave de API inválida ou sem permissão.`);
  if (status === 404) return new Error(`${provider}: modelo ou voz não encontrado. Confira o nome.`);
  if (status === 429) return new Error(`${provider}: limite ou crédito esgotado. Tente mais tarde.`);
  const detail =
    data?.error?.message || data?.detail?.message || data?.detail ||
    (typeof data === "string" ? data.slice(0, 200) : "");
  return new Error(`${provider} respondeu ${status}${detail ? `: ${detail}` : ""}`);
}

export const SYSTEM_PROMPT = `Você é um redator publicitário brasileiro que ajuda lojistas a criar textos de divulgação para serem LIDOS EM VOZ ALTA (carro de som, rádio, WhatsApp, Instagram).
Regras:
- Escreva em português do Brasil, com frases curtas e naturais de falar.
- Escreva números, preços e horários por extenso quando isso ajudar a locução (ex.: "dezenove e noventa").
- Evite emojis, hashtags, listas e símbolos, porque o texto vira áudio.
- Deixe claro: nome da loja, oferta, prazo e como chegar ou contatar.
- Quando entregar um texto pronto para gravar, coloque-o entre as marcas <locucao> e </locucao>, sem nada além do texto dentro.
- Seja breve nas explicações fora da locução.`;

// ---------- Assistente de texto ----------

async function chatAnthropic({ apiKey, model, messages }) {
  const r = await http("https://api.anthropic.com/v1/messages", {
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: { model, max_tokens: 16000, system: SYSTEM_PROMPT, messages },
  });
  if (r.status !== 200) throw fail("Claude", r);
  if (r.data.stop_reason === "refusal") {
    throw new Error("O Claude recusou este pedido. Tente reformular o texto.");
  }
  return r.data.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
}

async function chatOpenAICompatible({ apiKey, model, messages, baseURL }, label = "OpenAI") {
  const base = (baseURL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const r = await http(`${base}/chat/completions`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    body: { model, messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages] },
  });
  if (r.status !== 200) throw fail(label, r);
  return r.data.choices?.[0]?.message?.content ?? "";
}

async function chatGemini({ apiKey, model, messages }) {
  const r = await http(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      headers: { "x-goog-api-key": apiKey },
      body: {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      },
    },
  );
  if (r.status !== 200) throw fail("Gemini", r);
  return (r.data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
}

const CHAT = {
  anthropic: chatAnthropic,
  openai: (o) => chatOpenAICompatible({ ...o, baseURL: "" }, "OpenAI"),
  gemini: chatGemini,
  compatible: (o) => chatOpenAICompatible(o, "Provedor"),
};

export async function chat({ provider, apiKey, model, baseURL, messages }) {
  const run = CHAT[provider];
  if (!run) throw new Error("Provedor de texto desconhecido.");
  if (!apiKey && provider !== "compatible") throw new Error("Informe a chave de API do provedor de texto.");
  if (!model) throw new Error("Informe o modelo de texto.");
  if (provider === "compatible" && !baseURL) throw new Error("Informe o endereço da API.");
  return run({ apiKey, model, messages, baseURL });
}

// ---------- Voz (texto para MP3) ----------
// Cada função devolve o MP3 em base64.

async function ttsOpenAI({ apiKey, model, voice, text, instructions }) {
  const r = await http("https://api.openai.com/v1/audio/speech", {
    headers: { Authorization: `Bearer ${apiKey}` },
    body: {
      model: model || "gpt-4o-mini-tts",
      voice: voice || "marin",
      input: text,
      response_format: "mp3",
      ...(instructions ? { instructions } : {}),
    },
    binary: true,
  });
  if (r.status !== 200) throw fail("OpenAI", r);
  return r.data;
}

async function ttsElevenLabs({ apiKey, model, voice, text }) {
  if (!voice) throw new Error("Escolha uma voz da ElevenLabs (toque em Carregar vozes).");
  const r = await http(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
    {
      headers: { "xi-api-key": apiKey },
      body: { text, model_id: model || "eleven_multilingual_v2" },
      binary: true,
    },
  );
  if (r.status !== 200) throw fail("ElevenLabs", r);
  return r.data;
}

async function ttsGoogle({ apiKey, voice, text }) {
  const r = await http("https://texttospeech.googleapis.com/v1/text:synthesize", {
    headers: { "x-goog-api-key": apiKey },
    body: {
      input: { text },
      voice: { languageCode: "pt-BR", ...(voice ? { name: voice } : {}) },
      audioConfig: { audioEncoding: "MP3" },
    },
  });
  if (r.status !== 200) throw fail("Google", r);
  return r.data.audioContent;
}

const TTS = { openai: ttsOpenAI, elevenlabs: ttsElevenLabs, google: ttsGoogle };

export async function synthesize({ provider, apiKey, model, voice, text, instructions }) {
  const run = TTS[provider];
  if (!run) throw new Error("Provedor de voz desconhecido.");
  if (!apiKey) throw new Error("Informe a chave de API do provedor de voz.");
  if (!text?.trim()) throw new Error("Não há texto para transformar em áudio.");
  return run({ apiKey, model, voice, text: text.trim(), instructions });
}

// ---------- Lista de vozes ----------

const OPENAI_VOICES = [
  "marin", "cedar", "coral", "nova", "shimmer", "sage", "ballad",
  "verse", "ash", "alloy", "echo", "fable", "onyx",
].map((id) => ({ id, name: id }));

function rank(name) {
  if (name.includes("Chirp3-HD")) return 0;
  if (name.includes("Studio") || name.includes("Neural2")) return 1;
  return 2;
}

export async function listVoices({ provider, apiKey }) {
  if (provider === "openai") return OPENAI_VOICES;
  if (!apiKey) throw new Error("Informe a chave de API para carregar as vozes.");
  if (provider === "elevenlabs") {
    const r = await http("https://api.elevenlabs.io/v2/voices?page_size=100", {
      method: "GET",
      headers: { "xi-api-key": apiKey },
    });
    if (r.status !== 200) throw fail("ElevenLabs", r);
    return r.data.voices.map((v) => ({ id: v.voice_id, name: v.name }));
  }
  if (provider === "google") {
    const r = await http("https://texttospeech.googleapis.com/v1/voices?languageCode=pt-BR", {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
    });
    if (r.status !== 200) throw fail("Google", r);
    return (r.data.voices ?? [])
      .map((v) => ({
        id: v.name,
        name: `${v.name} (${v.ssmlGender === "FEMALE" ? "feminina" : "masculina"})`,
      }))
      .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
  }
  throw new Error("Provedor de voz desconhecido.");
}
