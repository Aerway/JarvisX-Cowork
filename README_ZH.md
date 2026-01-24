<div align="center">

<img src="assets/logo/jarvisx-color.png" alt="JarvisX-Cowork Logo" width="120">

# JarvisX-Cowork

**Open Claude Cowork：每个人的 AI 创意助手**

把「只在终端里工作的 AI」变成一位**可视化、可协作、可创作**的桌面伙伴。

[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)](https://github.com/DevAgentForge/JarvisX-Cowork/releases)
[![Electron](https://img.shields.io/badge/Electron-39-47848f.svg)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)

[English](README.md) | 中文

</div>

---

## 🎬 演示视频

<div align="center">

[![观看演示视频](assets/demo1.png)](https://youtu.be/SiNsTmGbWlo)

*👆 点击上方图片观看演示视频*

</div>

---

## 💡 我们想做什么（以及为什么不一样）

市面上的很多 “cowork / 办公智能体” 更偏向写邮件、做表格、跑流程。  
**JarvisX-Cowork 想更进一步：为每个人打造一个「个人 AI 创意助手」**——当你没灵感时它能上网找资料；当你要产出时它能从文案到视觉一路帮你做完。

你可以把它理解为一条创意工作流：

**灵感空白 → WebSearch 搜资料/找参考 → 生图 → 精修（可衔接 Lightroom） → 做视频 → 做酷炫展示 / PPT / 文档**

同时，它依然保留了 “Open Claude Cowork” 的核心优点：  
- **兼容 Anthropic API 配置**：复用 `~/.claude/settings.json`（不重新发明轮子）  
- **桌面可视化**：流式输出、消息卡片、会话管理  
- **可控可审计**：关键工具操作需要你确认（权限面板）

---

## ✨ 你能用它做什么

- **创意与内容**：写文案、做方案、出脚本、生成海报/配图、制作演示稿/PPT 结构、产出项目文档  
- **视觉创作**：文生图、图生图编辑、从“能看”到“好看”的精修工作流（含专业修图工具衔接）  
- **视频能力**：用文字/图片生成短视频，用来做产品展示、活动预热视频、社媒内容  
- **实时信息**：搜索网页/新闻/图片，给出可引用的摘要与来源  
- **开发协作**：写代码、改代码、跑命令、整理文件（你熟悉的那套）

> 目标不仅仅是“替你办公”的助手，而是“帮你把想法做出来”。从灵感到产出，越少切换工具越好。

---

## ✅ 创意工具清单

| 功能 | 主要能力 | 📖 文档 |
|:---|:---|:---|
| **JarvisArt** | 智能修图、AI 调色、Lightroom 联动 | [🚀 模型部署](scripts/JarvisArt/servers/README_ZH.md) · [💻 客户端使用](scripts/JarvisArt/clients/README_ZH.md) |
| **WebSearch** | 网页/新闻/图片搜索（Tavily API） | [📖 使用说明](scripts/WebSearch/README.md) |
| **Nanobanana** | 文生图（Text-to-Image） | [📖 使用说明](scripts/Nanobanana/README.md) |
| **Nanobanana-Edit** | 图生图编辑、遮罩编辑 | [📖 使用说明](scripts/Nanobanana-Edit/README.md) |
| **Sora2** | 文生视频 / 图生视频 | [📖 使用说明](scripts/Sora2/README.md) |

> 上表聚焦“创意能力”。除此之外，本项目也继承了 Claude Code/Claude Agent 体系中常见的基础能力（文件/命令/网页/任务等）。

### Claude Code（基础能力）概览

| 能力类别 | 能做什么（示例） |
|---|---|
| **文件操作** | 读取/写入/编辑文件，批量检索与定位问题（如 Read/Write/Edit/Glob/Grep） |
| **命令执行** | 运行构建、安装依赖、脚本执行、自动化流水线（如 Bash） |
| **网页能力** | 抓取网页内容、用于检索参考资料与上下文（如 WebFetch） |
| **任务规划** | 将复杂目标拆分为步骤，持续推进并回报进度（如 Task/Todo） |
| **安全确认** | 对潜在破坏性操作进行确认与授权（Human-in-the-loop） |

## 🚀 快速开始

### 方式一：下载安装包

👉 [前往 Releases 下载](https://github.com/LYL1015/JarvisX-Cowork/releases/tag/v0.1.0)

### 方式二：从源码构建

#### 前置条件

- [Bun](https://bun.sh/) 或 Node.js 22+
- Python 3.11+（使用创意技能时需要）

```bash
# 克隆仓库
git clone https://github.com/DevAgentForge/JarvisX-Cowork.git
cd JarvisX-Cowork

# 安装依赖
bun install

# 开发模式
bun run dev

# 构建生产版本
bun run dist:mac-arm64    # macOS Apple Silicon
bun run dist:mac-x64      # macOS Intel

# 启动软件
open "dist/mac-arm64/JarvisX-Cowork.app" # macOS Apple Silicon
open "dist/mac/JarvisX-Cowork.app" # macOS Intel
```

#### Bun 安装/构建问题解决方案

如果你在使用 `bun install` 或 `bun run dist:*` 时遇到问题（如卡住、超时、构建失败），请参阅详细的故障排除指南：

👉 **[Bun 安装/构建问题解决方案](docs/debug/BUILD_TROUBLESHOOTING_ZH.md)**


---

## ⚙️ 配置说明

### 在 App 中配置

- **方式一：一键导入 JSON**：打开 App → 设置 → 导入配置，选择 `configs/jarvisx-config.example.json`，再把其中的占位 Key/URL 替换为你自己的。
- **方式二：手动填写**：在同一设置页直接填写 API Key / Base URL / Model，并按需启用各技能与填写对应 Key。

![API 配置导入示意](assets/api-config-guidance.png)


<details>
<summary>📋 示例配置结构（节选）</summary>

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

### 测试用 API 镜像（可选）

为方便复现实验环境，你可以在测试阶段使用第三方 API 镜像站（**非官方、非必需**）。  
我们**不做任何广告或背书**，请自行评估稳定性、合规性与数据安全风险。

- **OpenAI/Anthropic 兼容 API（测试）**：[`https://www.sssaicode.com/`](https://www.sssaicode.com/)
- **生成模型 API（Nanobanana / Sora 等，测试）**：[`https://api.bltcy.ai/`](https://api.bltcy.ai/)

> 建议：正式使用请优先选择你信任的官方或自建服务，并妥善保管密钥，避免将 Key 写入仓库。

---

## 🛠️ 开发指南

```bash
# 启动开发服务器 (热重载)
bun run dev

# TypeScript 编译
bun run build

# 代码检查
bun run lint
```

更多细节（架构/模块/技能扩展）见：`docs/summary/PROJECT_ANALYSIS.md`

---

## 🤝 贡献

项目正在持续优化中，欢迎感兴趣的小伙伴提交 PR！

---

## 🙏 致谢

JarvisX-Cowork 基于开源项目 **Claude-Cowork** 二次开发，在此向原作者与社区致谢。  
项目来源与灵感来自：[DevAgentForge/Claude-Cowork](https://github.com/DevAgentForge/Claude-Cowork?tab=readme-ov-file)。

同时，感谢 Anthropic 对 Claude Cowork 的出色产品：[Cowork: Claude Code for the rest of your work](https://claude.com/blog/cowork-research-preview)，在此一并致谢。

---

## 🌤️ 交流群

如果你在试用、运行或部署过程中有任何问题，欢迎加入我们的微信群讨论！

<div align="center">
  <table>
    <tr>
      <td align="center">
        <img src="assets/wechat_group0.jpg" alt="微信群 1" width="300px">
        <p>微信群 1</p>
      </td>
      <td align="center">
        <img src="assets/wechat_group.jpg" alt="微信群 2" width="300px">
        <p>微信群 2</p>
      </td>
    </tr>
  </table>
  <p>扫描二维码加入微信群讨论</p>
</div>


## 📄 许可证

MIT License - 详见 [LICENSE](LICENSE)

---

<div align="center">

**如果这个项目对你有帮助，请给个 ⭐ Star！**

[问题反馈](https://github.com/DevAgentForge/JarvisX-Cowork/issues) · [功能建议](https://github.com/DevAgentForge/JarvisX-Cowork/discussions)

</div>
