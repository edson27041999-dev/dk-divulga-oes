# DK Divulgações

App para divulgação da loja: você escreve o texto da divulgação num chat, uma IA ajuda a deixá-lo pronto para locução, e o app transforma o texto em áudio MP3 com voz de IA.

## App Android (APK)

O GitHub Actions compila o app sozinho a cada envio para a `main` e em cada pull request.

1. Abra a aba **Actions** do repositório e clique no último build **Android**.
2. Em **Artifacts**, baixe `dk-divulgacoes-debug-...`. Dentro do zip está o APK.
3. Copie o APK para o celular e instale (o Android vai pedir para permitir instalar de fontes desconhecidas).

O APK de teste (debug) não precisa de nenhuma chave. Para rodar o build na hora, use **Run workflow** na aba Actions.

### Quando for criar a chave de release

O workflow já está pronto: basta criar a chave e cadastrar os secrets.

```bash
# 1. Criar a chave (guarde o arquivo e as senhas em lugar seguro: sem eles não dá para atualizar o app na Play Store)
keytool -genkeypair -v -keystore dk-release.jks -alias dk -keyalg RSA -keysize 2048 -validity 10000

# 2. Converter para base64
base64 -w 0 dk-release.jks > dk-release.jks.base64     # Linux
base64 -i dk-release.jks -o dk-release.jks.base64      # macOS
# Windows (PowerShell): [Convert]::ToBase64String([IO.File]::ReadAllBytes("dk-release.jks")) > dk-release.jks.base64
```

3. Em **Settings > Secrets and variables > Actions > New repository secret**, crie:

| Secret | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | conteúdo do arquivo `dk-release.jks.base64` |
| `ANDROID_KEYSTORE_PASSWORD` | senha do arquivo `.jks` |
| `ANDROID_KEY_ALIAS` | o alias (no exemplo, `dk`) |
| `ANDROID_KEY_PASSWORD` | senha da chave (pode ficar igual à do `.jks`) |

Com os secrets cadastrados, cada build também gera `dk-divulgacoes-release-...` com o APK assinado e o AAB para a Play Store. Nunca envie o `.jks` para o repositório.

### Compilar no seu computador (opcional)

Precisa de Node.js 24, JDK 21 e Android Studio. Depois de `npm install`, rode `npm run android:debug`. O APK sai em `android/app/build/outputs/apk/debug/`.

## Usar no navegador do computador

Precisa do [Node.js](https://nodejs.org) 24 ou mais novo.

```bash
npm install
npm start
```

Abra <http://localhost:3000> no navegador. No computador as chamadas passam pelo servidor local (`server.js`), porque os provedores bloqueiam chamadas feitas direto de páginas web. No app Android o celular fala direto com os provedores.

## Como usar

1. **Texto da divulgação**: escolha o provedor de IA (Claude, GPT, Gemini ou outro compatível com OpenAI), digite o modelo e cole sua chave de API. Escreva a ideia da divulgação e clique em **Pedir ajuda à IA**. A resposta traz o texto pronto num quadro com o botão **Usar este texto no áudio**. Se não quiser IA, clique em **Usar meu texto sem IA**.
2. **Áudio em MP3**: escolha o provedor de voz, cole a chave, clique em **Carregar vozes**, escolha uma voz e clique em **Gerar MP3**. Ouça no player e clique em **Baixar MP3** (no computador) ou **Compartilhar ou salvar MP3** (no celular, para mandar no WhatsApp, salvar no Drive ou em Arquivos).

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

- No celular, as chaves vão direto do aparelho para o provedor. No computador, passam pelo servidor local só para chamar o provedor, e ele não grava nenhuma chave.
- Se marcar **Lembrar**, as chaves ficam no `localStorage` do seu navegador. Não marque em computadores compartilhados.
- Nunca coloque chaves em arquivos do repositório.

## Estrutura

```
public/index.html      a página (a mesma no navegador e no app)
public/app.js          lógica da tela
public/providers.js    chamadas às IAs de texto e voz
public/style.css       visual
server.js              servidor local para usar no computador (repassa as chamadas)
capacitor.config.json  configuração do app Android (Capacitor)
android/               projeto Android
.github/workflows/android.yml  build do APK no GitHub Actions
```

## Dicas para a divulgação soar bem

- Frases curtas, uma ideia por frase.
- Preços e endereços por extenso ("noventa e nove reais", "rua das Flores, cento e vinte").
- Repita o nome da loja no começo e no fim.
- Para carro de som, um texto de 20 a 40 segundos (cerca de 60 a 100 palavras) funciona bem.
