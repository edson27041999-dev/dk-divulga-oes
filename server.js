// Servidor do DK Divulgações.
// Recebe pedidos da página (public/) e repassa para os provedores de IA.
// As chaves de API chegam em cada pedido e NUNCA são gravadas no servidor.

import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

const SYSTEM_PROMPT = `Você é um redator publicitário brasileiro que ajuda lojistas a criar textos de divulgação para serem LIDOS EM VOZ ALTA (carro de som, rádio, WhatsApp, Instagram).
Regras:
- Escreva em português do Brasil, com frases curtas e naturais de falar.
- Escreva números, preços e horários por extenso quando isso ajudar a locução (ex.: "dezenove e noventa").
- Evite emojis, hashtags, listas e símbolos, porque o texto vira áudio.
- Deixe claro: nome da loja, oferta, prazo e como chegar ou contatar.
- Quando entregar um texto pronto para gravar, coloque-o entre as marcas <locucao> e </locucao>, sem nada além do texto dentro.
- Seja breve nas explicações fora da locução.`;

// ---------- Assistente de texto ----------

async function chatAnthropic({ apiKey, model, messages }) {
  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model: model || "claude-opus-5-5",
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    messages,
  });
  if (response.stop_reason === "refusal") {
    throw new Error("O Claude recusou este pedido. Tente reformular o texto.");
  }
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

async function chatOpenAI({ apiKey, model, messages, baseURL }) {
  const client = new OpenAI({ apiKey, baseURL: baseURL || undefined });
  const completion = await client.chat.completions.create({
    model,
    messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
  });
  return completion.choices[0]?.message?.content ?? "";
}

async function chatGemini({ apiKey, model, messages }) {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model,
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    config: { systemInstruction: SYSTEM_PROMPT },
  });
  return response.text ?? "";
}

const CHAT_PROVIDERS = {
  anthropic: chatAnthropic,
  openai: chatOpenAI,
  gemini: chatGemini,
  compatible: chatOpenAI, // OpenRouter, DeepSeek, Groq, Ollama... (API no formato OpenAI)
};

app.post("/api/chat", async (req, res) => {
  const { provider, apiKey, model, baseURL, messages } = req.body ?? {};
  const run = CHAT_PROVIDERS[provider];
  if (!run) return res.status(400).json({ error: "Provedor de texto desconhecido." });
  if (!apiKey && provider !== "compatible") {
    return res.status(400).json({ error: "Informe a chave de API do provedor de texto." });
  }
  if (!model) return res.status(400).json({ error: "Informe o modelo de texto." });
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Escreva uma mensagem." });
  }
  try {
    const reply = await run({ apiKey: apiKey || "sem-chave", model, messages, baseURL });
    res.json({ reply });
  } catch (err) {
    res.status(502).json({ error: friendlyError(err) });
  }
});

// ---------- Voz (texto para MP3) ----------

async function ttsOpenAI({ apiKey, model, voice, text, instructions }) {
  const client = new OpenAI({ apiKey });
  const audio = await client.audio.speech.create({
    model: model || "gpt-4o-mini-tts",
    voice: voice || "marin",
    input: text,
    response_format: "mp3",
    ...(instructions ? { instructions } : {}),
  });
  return Buffer.from(await audio.arrayBuffer());
}

async function ttsElevenLabs({ apiKey, model, voice, text }) {
  if (!voice) throw new Error("Escolha uma voz da ElevenLabs (clique em Carregar vozes).");
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: model || "eleven_multilingual_v2" }),
  });
  if (!r.ok) throw new Error(`ElevenLabs respondeu ${r.status}: ${await r.text()}`);
  return Buffer.from(await r.arrayBuffer());
}

async function ttsGoogle({ apiKey, voice, text }) {
  const r = await fetch(
    `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "pt-BR", ...(voice ? { name: voice } : {}) },
        audioConfig: { audioEncoding: "MP3" },
      }),
    },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error?.message || `Google respondeu ${r.status}`);
  return Buffer.from(data.audioContent, "base64");
}

const TTS_PROVIDERS = { openai: ttsOpenAI, elevenlabs: ttsElevenLabs, google: ttsGoogle };

app.post("/api/tts", async (req, res) => {
  const { provider, apiKey, model, voice, text, instructions } = req.body ?? {};
  const run = TTS_PROVIDERS[provider];
  if (!run) return res.status(400).json({ error: "Provedor de voz desconhecido." });
  if (!apiKey) return res.status(400).json({ error: "Informe a chave de API do provedor de voz." });
  if (!text?.trim()) return res.status(400).json({ error: "Não há texto para transformar em áudio." });
  try {
    const mp3 = await run({ apiKey, model, voice, text: text.trim(), instructions });
    res.set("Content-Type", "audio/mpeg").send(mp3);
  } catch (err) {
    res.status(502).json({ error: friendlyError(err) });
  }
});

// Lista de vozes. OpenAI tem lista fixa; ElevenLabs e Google são buscadas com a chave.
const OPENAI_VOICES = [
  "marin", "cedar", "coral", "nova", "shimmer", "sage", "ballad",
  "verse", "ash", "alloy", "echo", "fable", "onyx",
].map((id) => ({ id, name: id }));

app.post("/api/voices", async (req, res) => {
  const { provider, apiKey } = req.body ?? {};
  try {
    if (provider === "openai") return res.json({ voices: OPENAI_VOICES });
    if (!apiKey) return res.status(400).json({ error: "Informe a chave de API para carregar as vozes." });
    if (provider === "elevenlabs") {
      const r = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", {
        headers: { "xi-api-key": apiKey },
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data?.detail?.message || `ElevenLabs respondeu ${r.status}`);
      return res.json({
        voices: data.voices.map((v) => ({ id: v.voice_id, name: v.name })),
      });
    }
    if (provider === "google") {
      const r = await fetch(
        `https://texttospeech.googleapis.com/v1/voices?languageCode=pt-BR&key=${encodeURIComponent(apiKey)}`,
      );
      const data = await r.json();
      if (!r.ok) throw new Error(data?.error?.message || `Google respondeu ${r.status}`);
      const voices = (data.voices ?? [])
        .map((v) => ({ id: v.name, name: `${v.name} (${v.ssmlGender === "FEMALE" ? "feminina" : "masculina"})` }))
        // Vozes Chirp3-HD e Studio soam mais humanas: aparecem primeiro.
        .sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
      return res.json({ voices });
    }
    res.status(400).json({ error: "Provedor de voz desconhecido." });
  } catch (err) {
    res.status(502).json({ error: friendlyError(err) });
  }
});

function rank(name) {
  if (name.includes("Chirp3-HD")) return 0;
  if (name.includes("Studio") || name.includes("Neural2")) return 1;
  return 2;
}

function friendlyError(err) {
  const status = err?.status;
  if (status === 401 || status === 403) return "Chave de API inválida ou sem permissão.";
  if (status === 404) return "Modelo não encontrado. Confira o nome do modelo.";
  if (status === 429) return "Limite ou crédito do provedor esgotado. Tente de novo mais tarde.";
  if (err?.message === "fetch failed" || err?.message === "Connection error.") {
    return "Não foi possível conectar ao provedor. Confira a internet e o endereço da API.";
  }
  return err?.message || "Erro desconhecido.";
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`DK Divulgações rodando em http://localhost:${port}`);
});
