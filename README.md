# DK Divulgações

App para divulgação da loja: você escreve o texto da divulgação num chat, uma IA ajuda a deixá-lo pronto para locução, e o app transforma o texto em áudio MP3 com voz de IA.

## Como rodar

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm start
```

Abra <http://localhost:3000> no navegador.

## Como usar

1. **Texto da divulgação**: escolha o provedor de IA (Claude, GPT, Gemini ou outro compatível com OpenAI), digite o modelo e cole sua chave de API. Escreva a ideia da divulgação e clique em **Pedir ajuda à IA**. A resposta traz o texto pronto num quadro com o botão **Usar este texto no áudio**. Se não quiser IA, clique em **Usar meu texto sem IA**.
2. **Áudio em MP3**: escolha o provedor de voz, cole a chave, clique em **Carregar vozes**, escolha uma voz e clique em **Gerar MP3**. Ouça no player e clique em **Baixar MP3**.

Marque **Lembrar configurações e chaves neste navegador** para não precisar colar as chaves toda vez.

## Provedores

### Texto (assistente)

| Provedor | Onde pegar a chave | Modelo |
|---|---|---|
| Claude (Anthropic) | console.anthropic.com | `claude-opus-5-5` já vem preenchido |
| GPT (OpenAI) | platform.openai.com | digite o modelo da sua conta |
| Gemini (Google) | aistudio.google.com | ex.: `gemini-3.6-flash` |
| Compatível com OpenAI | OpenRouter, DeepSeek, Groq, Ollama... | preencha também o **Endereço da API** |

### Voz (MP3)

| Provedor | Observação |
|---|---|
| **ElevenLabs** | Vozes mais humanas em português. Modelos: `eleven_multilingual_v2` (estável) ou `eleven_v3` (mais expressivo). |
| **Google Cloud Text-to-Speech** | Chave do Google Cloud com a API Text-to-Speech ativada. As vozes `Chirp3-HD` em pt-BR são as mais naturais e aparecem primeiro. |
| **OpenAI** | Modelo `gpt-4o-mini-tts`, com o campo **Estilo da locução**. A OpenAI anunciou que os modelos desta API serão desligados em **6 de janeiro de 2027**. |

## Segurança das chaves

- As chaves vão do navegador para o servidor local só para chamar o provedor. O servidor não grava nenhuma chave.
- Se marcar **Lembrar**, as chaves ficam no `localStorage` do seu navegador. Não marque em computadores compartilhados.
- Nunca coloque chaves em arquivos do repositório.

## Estrutura

```
server.js          servidor Express: /api/chat, /api/tts, /api/voices
public/index.html  a página
public/app.js      lógica da página
public/style.css   visual
```

## Dicas para a divulgação soar bem

- Frases curtas, uma ideia por frase.
- Preços e endereços por extenso ("noventa e nove reais", "rua das Flores, cento e vinte").
- Repita o nome da loja no começo e no fim.
- Para carro de som, um texto de 20 a 40 segundos (cerca de 60 a 100 palavras) funciona bem.
