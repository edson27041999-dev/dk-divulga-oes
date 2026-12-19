// Servidor local do DK Divulgações, para usar o app no navegador do computador.
// (No app Android ele não é usado: o celular fala direto com os provedores.)
//
// Ele serve a página (public/) e repassa os pedidos aos provedores de IA, porque
// os provedores bloqueiam chamadas feitas direto de uma página web (CORS).
// As chaves de API chegam em cada pedido e NUNCA são gravadas aqui.

import express from "express";

// Só repassa para estes endereços, para o servidor não virar um proxy aberto.
const ALLOWED_HOSTS = new Set([
  "api.anthropic.com",
  "api.openai.com",
  "generativelanguage.googleapis.com",
  "texttospeech.googleapis.com",
  "api.elevenlabs.io",
  "openrouter.ai",
  "api.deepseek.com",
  "api.groq.com",
  ...(process.env.EXTRA_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
]);

function allowed(url) {
  if (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) return true; // Ollama
  return url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname);
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

app.post("/api/proxy", async (req, res) => {
  const { url, method = "POST", headers = {}, body, binary = false } = req.body ?? {};
  let target;
  try { target = new URL(url); } catch { return res.json({ proxyError: "Endereço inválido." }); }
  if (!allowed(target)) {
    return res.json({
      proxyError: `O servidor local não repassa para ${target.hostname}. Adicione em EXTRA_HOSTS ao iniciar.`,
    });
  }
  try {
    const r = await fetch(target, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    if (binary && r.ok) return res.json({ status: r.status, data: buf.toString("base64") });
    const text = buf.toString("utf8");
    let data = text;
    try { data = JSON.parse(text); } catch { /* resposta em texto */ }
    res.json({ status: r.status, data });
  } catch {
    res.json({ proxyError: "Não foi possível conectar ao provedor. Confira a internet e o endereço da API." });
  }
});

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "127.0.0.1";
app.listen(port, host, () => {
  console.log(`DK Divulgações rodando em http://localhost:${port}`);
});
