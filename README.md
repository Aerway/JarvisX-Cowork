<div align="center">

<img src="assets/logo/jarvisx-color.png" alt="JarvisX-Cowork Logo" width="120">

# JarvisX-Cowork

**Open Claude Cowork: A Personal AI Creative Assistant for Everyone**

Turn a terminal-only AI into a **visual, collaborative, and creative** desktop companion.

[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![Electron](https://img.shields.io/badge/Electron-39-47848f.svg)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)

English | [中文](README_ZH.md)

</div>

---

## 🎬 Demo Video

<div align="center">

[![Watch the Demo](assets/demo1.png)](https://youtu.be/SiNsTmGbWlo)

*👆 Click the image above to watch the demo video*

</div>


<details open><summary>💡 Our JarvisX series work that may interest you ✨. </summary><p>
<!--  may -->

> [**JarvisEvo: Towards a Self-Evolving Photo Editing Agent with Synergistic Editor-Evaluator Optimization**](https://arxiv.org/pdf/2511.23002) <br>
> Yunlong Lin, Lingqing Wang, Zixu Lin and Kunjie Lin, etc. <br>
[![github](https://img.shields.io/badge/-Github-black?logo=github)](https://github.com/LYL1015/JarvisEvo)  [![github](https://img.shields.io/github/stars/LYL1015/JarvisEvo.svg?style=social)](https://github.com/LYL1015/JarvisEvo) [![arXiv](https://img.shields.io/badge/Arxiv-2511.23002-b31b1b.svg?logo=arXiv)](https://arxiv.org/pdf/2511.23002) [![Project Page](https://img.shields.io/badge/Project%20Page-Visit-blue)](https://jarvisevo.vercel.app/) <br>
> </p></details>


> [**[NeurIPS' 2025] JarvisArt: Liberating Human Artistic Creativity via an Intelligent Photo Retouching Agent**](https://arxiv.org/pdf/2506.17612) <br>
> Yunlong Lin, Zixu Lin and Kunjie Lin, etc. <br>
[![github](https://img.shields.io/badge/-Github-black?logo=github)](https://github.com/LYL1015/JarvisArt)  [![github](https://img.shields.io/github/stars/LYL1015/JarvisArt.svg?style=social)](https://github.com/LYL1015/JarvisArt) [![arXiv](https://img.shields.io/badge/Arxiv-2506.03147-b31b1b.svg?logo=arXiv)](https://arxiv.org/pdf/2506.17612) [![Project Page](https://img.shields.io/badge/Project%20Page-Visit-blue)](https://jarvisart.vercel.app/) [![Hugging Face Space](https://img.shields.io/badge/🤗-Space-yellow)](https://huggingface.co/spaces/LYL1015/JarvisArt-Preview) <br>
> </p></details>

---

## 💡 What We're Building (And Why It's Different)

Many "cowork / office agents" focus on writing emails, filling spreadsheets, and running workflows.  
**JarvisX-Cowork goes further: building a "Personal AI Creative Assistant" for everyone** — when you're out of ideas, it can search the web for references; when you need output, it can take you from copy to visuals all the way through.

Think of it as a creative workflow:

**Blank canvas → WebSearch for references → generate images → refine (Lightroom integration) → create videos → build stunning demos / decks / docs**

At the same time, it keeps the core strengths of "Open Claude Cowork":  
- **Anthropic API compatible**: reuses `~/.claude/settings.json` (no reinventing the wheel)  
- **Desktop visualization**: streaming output, message cards, session management  
- **Controllable & auditable**: key tool operations require your confirmation (permission panel)

---

## ✨ What You Can Do With It

- **Creative & content**: write copy, proposals, scripts, generate posters/illustrations, create presentation/PPT structures, produce project documentation  
- **Visual creation**: text-to-image, image-to-image editing, a refinement workflow from "decent" to "polished" (with professional editing tool integration)  
- **Video capabilities**: generate short videos from text/images for product showcases, event teasers, social media content  
- **Real-time information**: search web/news/images and provide citable summaries with sources  
- **Dev collaboration**: write code, edit code, run commands, organize files (the workflow you know)

> The goal isn't just an assistant that "does your office work", but one that "helps you bring ideas to life". From inspiration to output, the fewer tools you switch between, the better.

---

## ✅ Creative Tools Checklist

| Feature | Main Capabilities | 📖 Docs |
|:---|:---|:---|
| **JarvisArt** | Smart retouching, AI color grading, Lightroom integration | [🚀 Model Deployment](scripts/JarvisArt/servers/README.md) · [💻 Client Usage](scripts/JarvisArt/clients/README.md) |
| **WebSearch** | Web/news/image search (Tavily API) | [📖 Guide](scripts/WebSearch/README.md) |
| **Nanobanana** | Text-to-Image generation | [📖 Guide](scripts/Nanobanana/README.md) |
| **Nanobanana-Edit** | Image-to-image editing, mask editing | [📖 Guide](scripts/Nanobanana-Edit/README.md) |
| **Sora2** | Text-to-Video / Image-to-Video | [📖 Guide](scripts/Sora2/README.md) |

> The table above focuses on "creative capabilities". Beyond this, the project also inherits common baseline capabilities from the Claude Code/Claude Agent ecosystem (files/commands/web/tasks, etc.).

### Claude Code (Baseline Capabilities) Overview

| Category | What It Does (Examples) |
|---|---|
| **File operations** | Read/write/edit files, batch search and locate issues (e.g., Read/Write/Edit/Glob/Grep) |
| **Command execution** | Run builds, install dependencies, script execution, automation pipelines (e.g., Bash) |
| **Web capabilities** | Fetch web content for reference retrieval and context (e.g., WebFetch) |
| **Task planning** | Break down complex goals into steps, continuously push forward and report progress (e.g., Task/Todo) |
| **Safety confirmation** | Confirm and authorize potentially destructive operations (Human-in-the-loop) |

## 🚀 Quick Start

### Option 1: Download Release

👉 [Go to Releases](https://github.com/LYL1015/JarvisX-Cowork/releases/tag/v0.1.0)

### Option 2: Build from Source

#### Prerequisites

- [Bun](https://bun.sh/) or Node.js 22+
- Python 3.11+ (required when using creative skills)

```bash
# Clone the repository
git clone https://github.com/DevAgentForge/JarvisX-Cowork.git
cd JarvisX-Cowork

# Install dependencies
bun install

# Development mode
bun run dev

# Build production version
bun run dist:mac-arm64    # macOS Apple Silicon
bun run dist:mac-x64      # macOS Intel


# Start the app
open "dist/mac-arm64/JarvisX-Cowork.app"
open "dist/mac/JarvisX-Cowork.app"
```

#### Troubleshooting Bun Install/Build Issues

If you encounter issues with `bun install` or `bun run dist:*` (such as hanging, timeout, or build failures), please refer to the detailed troubleshooting guide:

👉 **[Bun Install/Build Troubleshooting Guide](docs/debug/BUILD_TROUBLESHOOTING.md)**

---

## ⚙️ Configuration

### In-App Configuration

- **Option 1: One-click JSON Import**: Open App → Settings → Import Config, select `configs/jarvisx-config.example.json`, then replace the placeholder Keys/URLs with your own.
- **Option 2: Manual Input**: Fill in API Key / Base URL / Model directly on the same settings page, and enable skills and fill in corresponding keys as needed.

![API config import guidance](assets/api-config-guidance.png)


<details>
<summary>📋 Example Configuration Structure (Excerpt)</summary>

```json
{
  "$schema": "jarvisx-config-v1",
  "version": "1.0",
  "api": {
    "baseURL": "https://api.anthropic.com",
    "apiKey": "sk-your-anthropic-api-key-here",
    "model": "claude-sonnet-4-5-20250929",
    "apiType": "anthropic"
  },
  "skills": {
    "websearch": { "enabled": true, "apiKey": "tvly-your-tavily-api-key-here" },
    "nanobanana": { "enabled": true, "apiKey": "sk-your-nanobanana-api-key-here" }
  }
}
```

</details>

### Test API Mirrors (Optional)

To make the experimental environment easier to reproduce, you can use third-party API mirror sites during testing (**unofficial, not required**).  
We make **no advertisement or endorsement**; please evaluate stability, compliance, and data security risks on your own.

- **OpenAI/Anthropic compatible API (test)**: [`https://www.sssaicode.com/`](https://www.sssaicode.com/)
- **Generative model API (Nanobanana / Sora, etc., test)**: [`https://api.bltcy.ai/`](https://api.bltcy.ai/)

> Tip: For production use, prefer official or self-hosted services you trust, keep your keys secure, and avoid committing keys to the repository.

---

## 🛠️ Development Guide

```bash
# Start development server (hot reload)
bun run dev

# TypeScript compilation
bun run build

# Linting
bun run lint
```

More details (architecture/modules/skill extensions): `docs/summary/PROJECT_ANALYSIS.md`

---

## 🤝 Contributing

The project is continuously being improved. PRs from interested contributors are welcome!

---

## 🙏 Acknowledgements

JarvisX-Cowork is a secondary development based on the open-source project **Claude-Cowork**. Thanks to the original authors and community.  
Project origin and inspiration: [DevAgentForge/Claude-Cowork](https://github.com/DevAgentForge/Claude-Cowork?tab=readme-ov-file).

We also thank Anthropic for their excellent Claude Cowork product: [Cowork: Claude Code for the rest of your work](https://claude.com/blog/cowork-research-preview).

---

## 🌤️ Discussion Group

If you have any questions during the trial, running or deployment, feel free to join our WeChat group discussion! 

<div align="center">
  <table>
    <tr>
      <td align="center">
        <img src="assets/wechat_group0.jpg" alt="WeChat Group 1" width="300px">
        <p>WeChat Group 1</p>
      </td>
      <td align="center">
        <img src="assets/wechat_group.jpg" alt="WeChat Group 2" width="300px">
        <p>WeChat Group 2</p>
      </td>
    </tr>
  </table>
  <p>Scan QR code to join WeChat group discussion</p>
</div>

## 📄 License

MIT License - See [LICENSE](LICENSE)

---

<div align="center">

**If this project helps you, please give it a ⭐ Star!**

[Report Issues](https://github.com/DevAgentForge/JarvisX-Cowork/issues) · [Feature Requests](https://github.com/DevAgentForge/JarvisX-Cowork/discussions)

</div>
