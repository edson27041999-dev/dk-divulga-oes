// Lógica da página do DK Divulgações.

import { chat, synthesize, listVoices } from "./providers.js";

const $ = (id) => document.getElementById(id);

// Modelos sugeridos ao trocar de provedor (o usuário pode digitar outro).
const CHAT_DEFAULTS = {
  anthropic: { model: "claude-opus-5-5" },
  openai: { model: "", placeholder: "nome do modelo na sua conta OpenAI" },
  gemini: { model: "", placeholder: "ex.: gemini-3.6-flash" },
  compatible: { model: "", placeholder: "ex.: deepseek/deepseek-chat", baseURL: "https://openrouter.ai/api/v1" },
};

const TTS_DEFAULTS = {
  elevenlabs: {
    model: "eleven_multilingual_v2",
    hint: "Boa escolha para português. Clique em Carregar vozes para ver as vozes da sua conta. Modelos: eleven_multilingual_v2 (estável) ou eleven_v3 (mais expressivo).",
  },
  google: {
    model: "",
    hint: "Usa a chave de API do Google Cloud com a Text-to-Speech API ativada. As vozes Chirp3-HD aparecem primeiro: são as mais naturais. O modelo vem do nome da voz.",
  },
  openai: {
    model: "gpt-4o-mini-tts",
    hint: "Atenção: a OpenAI avisa que os modelos de voz desta API serão desligados em 6 de janeiro de 2027. Use o campo Estilo para dar o tom da locução.",
  },
};

const STORAGE_KEY = "dk-divulgacoes-config";
const history = []; // mensagens da conversa com a IA
let keys = { chat: {}, tts: {} }; // chaves separadas por provedor

// ---------- Configurações ----------

function loadConfig() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { /* ignora */ }
  if (saved) {
    $("remember").checked = true;
    keys = saved.keys ?? keys;
    $("chat-provider").value = saved.chatProvider ?? "anthropic";
    $("tts-provider").value = saved.ttsProvider ?? "elevenlabs";
  }
  applyChatProvider(saved?.chatModel, saved?.chatBaseURL);
  applyTtsProvider(saved?.ttsModel, saved?.ttsVoice);
  if (saved?.ttsInstructions) $("tts-instructions").value = saved.ttsInstructions;
}

function saveConfig() {
  keys.chat[$("chat-provider").value] = $("chat-key").value;
  keys.tts[$("tts-provider").value] = $("tts-key").value;
  if (!$("remember").checked) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    keys,
    chatProvider: $("chat-provider").value,
    chatModel: $("chat-model").value,
    chatBaseURL: $("chat-baseurl").value,
    ttsProvider: $("tts-provider").value,
    ttsModel: $("tts-model").value,
    ttsVoice: $("tts-voice").value,
    ttsInstructions: $("tts-instructions").value,
  }));
}

function applyChatProvider(model, baseURL) {
  const p = $("chat-provider").value;
  const d = CHAT_DEFAULTS[p];
  $("chat-model").value = model ?? d.model;
  $("chat-model").placeholder = d.placeholder ?? "";
  $("chat-baseurl-row").hidden = p !== "compatible";
  $("chat-baseurl").value = baseURL ?? d.baseURL ?? "";
  $("chat-key").value = keys.chat[p] ?? "";
  $("chat-key").placeholder = p === "compatible" ? "Cole sua chave (vazio para Ollama local)" : "Cole sua chave aqui";
}

function applyTtsProvider(model, voice) {
  const p = $("tts-provider").value;
  const d = TTS_DEFAULTS[p];
  $("tts-model").value = model ?? d.model;
  $("tts-model").disabled = p === "google";
  $("tts-model").placeholder = p === "google" ? "definido pela voz escolhida" : "";
  $("tts-key").value = keys.tts[p] ?? "";
  $("tts-hint").textContent = d.hint;
  $("tts-instructions-row").hidden = p !== "openai";
  const select = $("tts-voice");
  select.innerHTML = "";
  if (p === "openai") {
    loadVoices(voice);
  } else {
    addOption(select, "", "Clique em Carregar vozes");
    if (voice) addOption(select, voice, voice, true);
  }
}

function addOption(select, value, label, selected = false) {
  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = label;
  opt.selected = selected;
  select.append(opt);
}

// ---------- Utilidades ----------

let toastTimer;
function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

function setBusy(button, busy, busyLabel) {
  if (busy) {
    button.dataset.label = button.textContent;
    button.textContent = busyLabel;
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
  }
  button.disabled = busy;
}

function useText(text) {
  $("tts-text").value = text.trim();
  updateCount();
  $("tts-text").focus();
  toast("Texto enviado para o áudio. Revise e clique em Gerar MP3.");
}

function updateCount() {
  $("char-count").textContent = $("tts-text").value.length;
}

// ---------- Chat ----------

function renderMessage(role, content) {
  const box = document.createElement("div");
  box.className = `msg ${role}`;
  if (role !== "assistant") {
    box.textContent = content;
  } else {
    // Mostra os trechos <locucao> com um botão para mandar ao áudio.
    const parts = content.split(/<locucao>([\s\S]*?)<\/locucao>/i);
    parts.forEach((part, i) => {
      if (i % 2 === 0) {
        if (part.trim()) box.append(document.createTextNode(part.trim() + "\n"));
        return;
      }
      const script = document.createElement("span");
      script.className = "script";
      script.textContent = part.trim();
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Usar este texto no áudio";
      btn.addEventListener("click", () => useText(part));
      box.append(script, btn, document.createTextNode("\n"));
    });
    if (parts.length === 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Usar esta resposta no áudio";
      btn.addEventListener("click", () => useText(content));
      box.append(btn);
    }
  }
  $("messages").append(box);
  $("messages").scrollTop = $("messages").scrollHeight;
}

async function sendChat(event) {
  event.preventDefault();
  const text = $("chat-input").value.trim();
  if (!text) return;
  saveConfig();
  history.push({ role: "user", content: text });
  renderMessage("user", text);
  $("chat-input").value = "";
  const button = $("chat-send");
  setBusy(button, true, "Pensando...");
  try {
    const reply = await chat({
      provider: $("chat-provider").value,
      model: $("chat-model").value.trim(),
      baseURL: $("chat-baseurl").value.trim(),
      apiKey: $("chat-key").value.trim(),
      messages: history,
    });
    history.push({ role: "assistant", content: reply });
    renderMessage("assistant", reply);
  } catch (err) {
    history.pop(); // tira a mensagem que falhou para poder tentar de novo
    renderMessage("error", err.message);
    $("chat-input").value = text;
  } finally {
    setBusy(button, false);
  }
}

// ---------- Voz ----------

async function loadVoices(preferred) {
  const select = $("tts-voice");
  const button = $("load-voices");
  setBusy(button, true, "Carregando...");
  try {
    const voices = await listVoices({
      provider: $("tts-provider").value,
      apiKey: $("tts-key").value.trim(),
    });
    select.innerHTML = "";
    voices.forEach((v) => addOption(select, v.id, v.name, v.id === preferred));
    if (!voices.length) addOption(select, "", "Nenhuma voz encontrada");
  } catch (err) {
    toast(err.message);
  } finally {
    setBusy(button, false);
  }
}

let lastAudio = null; // { base64, fileName }

function audioFileName() {
  return `divulgacao-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.mp3`;
}

async function generateAudio() {
  const text = $("tts-text").value.trim();
  if (!text) { toast("Escreva ou escolha um texto primeiro."); return; }
  saveConfig();
  const button = $("tts-generate");
  setBusy(button, true, "Gerando áudio...");
  try {
    const base64 = await synthesize({
      provider: $("tts-provider").value,
      model: $("tts-model").value.trim(),
      apiKey: $("tts-key").value.trim(),
      voice: $("tts-voice").value,
      instructions: $("tts-instructions").value.trim(),
      text,
    });
    lastAudio = { base64, fileName: audioFileName() };
    const dataUrl = `data:audio/mpeg;base64,${base64}`;
    $("player").src = dataUrl;
    $("download").href = dataUrl;
    $("download").download = lastAudio.fileName;
    $("audio-result").hidden = false;
    $("player").play().catch(() => {});
  } catch (err) {
    toast(err.message);
  } finally {
    setBusy(button, false);
  }
}

// No celular: grava o MP3 e abre a tela de compartilhar (WhatsApp, Drive, Arquivos...).
async function shareAudio() {
  if (!lastAudio) return;
  const { Filesystem, Share } = window.Capacitor.Plugins;
  try {
    const { uri } = await Filesystem.writeFile({
      path: lastAudio.fileName,
      data: lastAudio.base64,
      directory: "CACHE",
    });
    await Share.share({ title: "Divulgação em áudio", files: [uri], dialogTitle: "Enviar ou salvar o MP3" });
  } catch (err) {
    if (!/cancel/i.test(err?.message ?? "")) toast(`Não foi possível compartilhar: ${err.message}`);
  }
}

// ---------- Eventos ----------

$("chat-form").addEventListener("submit", sendChat);
$("chat-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $("chat-form").requestSubmit();
});
$("use-raw").addEventListener("click", () => {
  const text = $("chat-input").value.trim();
  if (!text) { toast("Escreva o texto na caixa acima."); return; }
  useText(text);
});
$("chat-provider").addEventListener("change", () => { applyChatProvider(); saveConfig(); });
$("tts-provider").addEventListener("change", () => { applyTtsProvider(); saveConfig(); });
$("chat-key").addEventListener("change", saveConfig);
$("tts-key").addEventListener("change", saveConfig);
$("remember").addEventListener("change", saveConfig);
$("load-voices").addEventListener("click", () => loadVoices($("tts-voice").value));
$("tts-generate").addEventListener("click", generateAudio);
$("share").addEventListener("click", shareAudio);

// No app Android o botão de baixar não funciona; mostramos o de compartilhar.
if (window.Capacitor?.isNativePlatform?.()) {
  $("download").hidden = true;
  $("share").hidden = false;
}
$("tts-text").addEventListener("input", updateCount);

loadConfig();
