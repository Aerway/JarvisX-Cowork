<div align="center">

<img src="assets/logo/jarvisx-color.png" alt="JarvisX-Cowork Logo" width="120">

# JarvisX-Cowork

**Open Claude Cowork: A Personal AI Creative Assistant for Everyone**

Turn a terminal-only AI into a **visual, collaborative, and creative** desktop teammate.

[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![Electron](https://img.shields.io/badge/Electron-39-47848f.svg)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)

English | [中文](README_ZH.md)

</div>

---

## 💡 What we’re building (and why it’s different)

Many “cowork / office agents” stop at emails, docs, and workflow automation.  
**JarvisX-Cowork aims further: a personal AI creative assistant for everyone.** When you’re out of inspiration, it can search the web. When you need output, it can go from text → visuals → refined assets.

Think of it as a single creative pipeline:

**No idea → WebSearch for references → generate images → refine (Lightroom-friendly) → generate videos → build stunning demos / decks / docs**

It still keeps what you love from Open Claude Cowork:
- **Anthropic-compatible config**: reuse `~/.claude/settings.json`
- **Desktop visibility**: streaming output, session history, visual tool results
- **Human-in-the-loop control**: approvals for sensitive tool operations

---

## ✨ What you can do with it

- **Creative & content**: write briefs, scripts, docs, and deck outlines; produce assets for demos and product showcases
- **Visual creation**: text-to-image, image editing, and a refine-first workflow (with pro editing integration)
- **Video generation**: create short videos from text or images for marketing and storytelling
- **Real-time knowledge**: search the web for references and cite sources
- **Dev collaboration**: code, run commands, manage files — with a UI that makes it reviewable

---

## ✅ Creative tools

| Feature | What it does | 📖 Docs |
|:---|:---|:---|
| **JarvisArt** | AI retouching, color grading, Lightroom workflow | [🚀 Model deployment](scripts/JarvisArt/servers/README.md) · [💻 Client usage](scripts/JarvisArt/clients/README.md) |
| **WebSearch** | Web/news/image search (Tavily API) | [📖 Guide](scripts/WebSearch/README.md) |
| **Nanobanana** | Text-to-Image generation | [📖 Guide](scripts/Nanobanana/README.md) |
| **Nanobanana-Edit** | Image-to-Image editing, mask support | [📖 Guide](scripts/Nanobanana-Edit/README.md) |
| **Sora2** | Text-to-Video / Image-to-Video | [📖 Guide](scripts/Sora2/README.md) |

> The table above focuses on **creative capabilities**. This project also includes common baseline capabilities from the Claude Code / Claude Agent ecosystem (files, commands, web, tasks, etc.).

### Claude Code (baseline capabilities) overview

| Category | What it enables (examples) |
|---|---|
| **File operations** | Read/write/edit files, search and locate issues (e.g., Read/Write/Edit/Glob/Grep) |
| **Command execution** | Run builds, scripts, automation flows (e.g., Bash) |
| **Web access** | Fetch web pages for references and context (e.g., WebFetch) |
| **Task planning** | Break down goals into steps and make progress (e.g., Task/Todo) |
| **Safety approvals** | Human-in-the-loop confirmations for sensitive actions |

---

## 🚀 Quick Start

### Option 1: Download Release

👉 [Go to Releases](https://github.com/DevAgentForge/JarvisX-Cowork/releases)

### Option 2: Build from Source

#### Prerequisites

- [Bun](https://bun.sh/) or Node.js 22+
- Optional: if you already have `~/.claude/settings.json`, you can reuse your existing API config
- Python 3.11+ (required for creative skills)

```bash
# Clone the repository
git clone https://github.com/DevAgentForge/JarvisX-Cowork.git
cd JarvisX-Cowork

# Install dependencies
bun install

# Development mode
bun run dev

# Build production binaries
bun run dist:mac-arm64    # macOS Apple Silicon

# Start application
open "dist/mac-arm64/JarvisX-Cowork.app"
```

#### China Users: Mirror Configuration

```bash
# Configure mirrors
echo "electron_mirror=https://npmmirror.com/mirrors/electron/" > .npmrc
echo "registry=https://registry.npmmirror.com" >> .npmrc

# Reinstall
bun install
```

---

## ⚙️ Configuration

### API Configuration

JarvisX-Cowork can reuse the following configuration file:

```bash
~/.claude/settings.json
```

You can also configure everything in the **Settings** panel inside the app:
- **One-click import**: import `configs/jarvisx-config.example.json` (then replace with your own keys/URLs)
- **Manual input**: fill API Key / Base URL / Model, etc. directly in the UI

### In-app setup (recommended)

- **Option 1: Import JSON**: App → Settings → Import config, choose `configs/jarvisx-config.example.json`, then replace placeholder keys/URLs with your own.
- **Option 2: Manual input**: fill API Key / Base URL / Model in the same Settings page, and enable skills as needed.

![API config import guidance](assets/api-config-guidance.png)

### Skills Configuration

```bash
# Copy example config
cp configs/skills.config.example.json configs/skills.config.json

# Edit with your API keys
```

<details>
<summary>📋 Configuration Fields</summary>

```json
{
  "nanobanana": {
    "enabled": true,
    "apiKey": "your-api-key",
    "baseUrl": "https://api.bltcy.ai",
    "defaultModel": "nano-banana"
  },
  "websearch": {
    "enabled": true,
    "apiKey": "tvly-your-api-key",
    "provider": "tavily"
  },
  "jarvisart": {
    "enabled": true,
    "apiEndpoint": "localhost",
    "apiPort": 8002
  },
  "sora2": {
    "enabled": true,
    "apiKey": "your-api-key"
  }
}
```

</details>

---

### Test API mirrors (optional)

To make the project easier to reproduce in a test environment, you may use third‑party API mirrors (**not official, not required**).  
We provide these links for convenience only — **no endorsement**. Please evaluate reliability, compliance, and data security risks on your own.

- **OpenAI/Anthropic-compatible API (test)**: [`https://www.sssaicode.com/`](https://www.sssaicode.com/)
- **Generative model API (Nanobanana / Sora, test)**: [`https://api.bltcy.ai/`](https://api.bltcy.ai/)

> Tip: For production, prefer official or self-hosted services and keep your keys private. Do not commit keys into the repo.

## 🛠️ Development

```bash
# Start dev server (hot reload)
bun run dev

# TypeScript compilation
bun run build

# Linting
bun run lint
```

More implementation details: `docs/summary/PROJECT_ANALYSIS.md`

---

## 🤝 Contributing

PRs are welcome!

1. Fork the repository
2. Create your feature branch `git checkout -b feature/xxx`
3. Commit your changes `git commit -m 'Add xxx'`
4. Push to the branch `git push origin feature/xxx`
5. Open a Pull Request

---

## 🙏 Acknowledgements

JarvisX-Cowork is a secondary development based on **Claude-Cowork**.  
Credit and thanks to the original project: [DevAgentForge/Claude-Cowork](https://github.com/DevAgentForge/Claude-Cowork?tab=readme-ov-file).

We also took inspiration from Anthropic’s official Claude Cowork research preview post — [Cowork: Claude Code for the rest of your work](https://claude.com/blog/cowork-research-preview) — for product narrative, use-case presentation, and documentation structure.

---

## 📄 License

MIT License - See [LICENSE](LICENSE)

---

<div align="center">

**If this project helps you, please give it a ⭐ Star!**

[Report Issues](https://github.com/DevAgentForge/JarvisX-Cowork/issues) · [Feature Requests](https://github.com/DevAgentForge/JarvisX-Cowork/discussions)

</div>
