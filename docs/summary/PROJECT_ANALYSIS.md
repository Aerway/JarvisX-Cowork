# JarvisX-Cowork 项目技术分析

> **分析视角**: Linus Torvalds
> **分析日期**: 2025-01-23
> **项目版本**: 0.1.0

---

## 【核心判断】

✅ **这是一个解决真实问题的项目**

Claude Code很强大,但只能在终端运行就是垃圾。这个项目用最直接的方式解决了问题 - 给它加个GUI。

**关键洞察**:
- 没有重新发明轮子,直接复用`~/.claude/settings.json`
- 没有过度设计,用Electron + React把终端搬到桌面
- 数据结构清晰: Session → Messages → Events,单向流动
- 每个模块做一件事,没有不必要的抽象

---

## 【项目本质】

**JarvisX-Cowork** 是Claude Code的桌面GUI版本,同时扩展了创意技能。

**能做什么?**
- 编写和编辑代码(任何语言)
- 管理文件(创建、移动、整理)
- 运行命令(构建、测试、部署)
- 图片处理(JarvisArt - Lightroom集成)
- 文生图/图生图(Nanobanana)
- 视频生成(Sora2)
- 网络搜索(WebSearch - Tavily API)

**本质是什么?**
> 把一个纯终端的AI助手变成桌面应用,顺便加了一些创意技能。

---

## 【技术架构】

### 技术栈评价

| 层级 | 技术 | 评价 |
|------|------|------|
| **框架** | Electron 39 | ✅ 桌面应用的标准选择,虽然臃肿但没办法 |
| **前端** | React 19 + Tailwind CSS 4 | ✅ React 19还行,Tailwind 4够简洁 |
| **状态管理** | Zustand | ✅ 简单就是好,比Redux那堆垃圾强多了 |
| **数据库** | better-sqlite3 (WAL模式) | ✅ SQLite就是本地存储的正确答案 |
| **AI SDK** | @anthropic-ai/claude-agent-sdk | ✅ 官方SDK,没理由不用 |
| **构建** | Vite + electron-builder | ✅ Vite快,electron-builder成熟 |

**没有发现的垃圾**:
- ❌ 没有用Redux(好)
- ❌ 没有用微内核架构(好)
- ❌ 没有过度抽象(好)
- ❌ 没有用了十几层依赖的"企业级"框架(好)

---

## 【代码入口点】

### 1. 应用启动

**Electron主进程**: `src/electron/main.ts`

```typescript
// 启动流程:
app.on("ready", () => {
    migrateUserData();              // 1. 迁移旧数据
    Menu.setApplicationMenu(null);   // 2. 隐藏菜单栏
    mainWindow = new BrowserWindow(); // 3. 创建窗口
    registerIPCHandlers();           // 4. 注册IPC handlers
    initLightroomServerManager();    // 5. 初始化Lightroom服务器
});
```

**位置**: `src/electron/main.ts:137-466`

### 2. 前端入口

**React渲染**: `src/ui/main.tsx`

```typescript
// 简单直接:
createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <App />
    </StrictMode>
)
```

**主组件**: `src/ui/App.tsx`
- 状态管理: `src/ui/store/useAppStore.ts`
- IPC通信: `src/ui/hooks/useIPC.ts`

### 3. 构建入口

**package.json**:
```json
{
    "main": "dist-electron/main.js",
    "scripts": {
        "dev": "bun run dev:react & bun run dev:electron",
        "build": "tsc -b && vite build"
    }
}
```

---

## 【核心数据流】

> "Bad programmers worry about the code. Good programmers worry about data structures."

### 数据流向

```
用户输入 (Prompt)
    ↓
IPC (client-event)
    ↓
ipc-handlers.ts
    ↓
runner.ts (Claude Agent SDK)
    ↓
session-store.ts (SQLite持久化)
    ↓
IPC (server-event)
    ↓
useAppStore.ts (Zustand状态)
    ↓
React UI更新
```

### 核心数据结构

#### 1. Session (会话)

```typescript
// src/electron/libs/session-store.ts:11-21
type Session = {
    id: string;                      // UUID
    title: string;                   // 会话标题
    claudeSessionId?: string;        // Claude的session ID
    status: SessionStatus;           // idle | running | error
    cwd?: string;                    // 工作目录
    allowedTools?: string;           // 允许的工具
    lastPrompt?: string;             // 最后的提示词
    pendingPermissions: Map<...>;    // 待处理的权限请求
    abortController?: AbortController; // 中断控制器
};
```

**评价**: ✅ 数据结构简单直接,字段都有明确用途。没有垃圾字段。

#### 2. StreamMessage (流式消息)

```typescript
type StreamMessage =
    | { type: "user_prompt"; prompt: string; imagePath?: string }
    | { type: "text"; text: string }
    | { type: "tool_use"; ... }
    | { type: "tool_result"; ... }
    | { type: "stream_event"; ... };
```

**评价**: ✅ 使用discriminated union,类型安全且可扩展。

#### 3. IPC通信事件

```typescript
// ClientEvent (前端 → 主进程)
type ClientEvent =
    | { type: "session.start"; payload: { cwd, title, prompt, ... } }
    | { type: "session.continue"; payload: { sessionId, prompt, ... } }
    | { type: "session.stop"; payload: { sessionId } }
    | { type: "permission.response"; payload: { ... } };

// ServerEvent (主进程 → 前端)
type ServerEvent =
    | { type: "session.list"; payload: { sessions } }
    | { type: "session.status"; payload: { sessionId, status, ... } }
    | { type: "stream.message"; payload: { sessionId, message } }
    | { type: "permission.request"; payload: { ... } };
```

**评价**: ✅ 单向数据流,前端发送`ClientEvent`,后端响应`ServerEvent`。干净。

---

## 【关键模块详解】

### 1. AI运行器 (`src/electron/libs/runner.ts`)

**职责**: 执行Claude Agent SDK,处理工具调用,流式输出

**核心逻辑**:
```typescript
export async function runClaude(options: RunnerOptions): Promise<RunnerHandle> {
    // 1. 加载API配置
    const apiConfig = getCurrentApiConfig();
    const env = buildEnvForConfig(apiConfig);

    // 2. 创建MCP Servers (技能)
    const jarvisArtServer = createJarvisArtServer(cwd);
    const nanobananaServer = createNanobananServer(cwd, apiKey);
    const webSearchServer = createWebSearchServer(apiKey);

    // 3. 调用Claude Agent SDK
    const result = await query({
        env,
        tools: [...jarvisArtServer.tools, ...nanobananaServer.tools, ...],
        onPrompt: (prompt) => onEvent({ type: "stream.user_prompt", ... }),
        onMessage: (message) => onEvent({ type: "stream.message", ... }),
        onPermissionRequest: (request) => handlePermission(request),
    });

    return { abort: () => abortController.abort() };
}
```

**评价**: ✅ 职责单一,每个技能作为独立的MCP Server。没有把所有东西塞进一个巨大的类里。

**位置**: `src/electron/libs/runner.ts:1-400+`

---

### 2. 会话存储 (`src/electron/libs/session-store.ts`)

**职责**: 管理会话状态,SQLite持久化

**数据表结构**:
```sql
CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    title TEXT,
    claude_session_id TEXT,
    status TEXT,
    cwd TEXT,
    allowed_tools TEXT,
    last_prompt TEXT,
    created_at INTEGER,
    updated_at INTEGER
);

CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT,
    type TEXT,
    data TEXT,  -- JSON格式存储
    timestamp INTEGER
);
```

**关键方法**:
- `createSession()`: 创建新会话
- `getSession()`: 获取会话(内存)
- `listSessions()`: 列出所有会话(DB查询)
- `deleteSession()`: 删除会话
- `recordMessage()`: 记录消息到DB

**评价**: ✅ 使用better-sqlite3的同步API,代码清晰。WAL模式提升并发性能。

**位置**: `src/electron/libs/session-store.ts:40-250+`

---

### 3. IPC处理器 (`src/electron/ipc-handlers.ts`)

**职责**: 处理前端事件,协调各个模块

**事件流**:
```typescript
export function handleClientEvent(event: ClientEvent) {
    switch (event.type) {
        case "session.start":
            // 1. 创建会话
            const session = sessions.createSession(...);
            // 2. 更新状态
            sessions.updateSession(session.id, { status: "running" });
            // 3. 启动AI运行器
            runClaude({ ... }).then(handle => runnerHandles.set(session.id, handle));
            // 4. 广播事件
            emit({ type: "session.status", ... });
            break;

        case "session.stop":
            // 中断运行器
            handle = runnerHandles.get(session.id);
            handle?.abort();
            sessions.updateSession(session.id, { status: "idle" });
            break;

        case "permission.response":
            // 解析权限请求Promise
            session.pendingPermissions.get(toolUseId)?.resolve(result);
            break;
    }
}
```

**评价**: ✅ 简单的switch-case,没有过度抽象。每个事件处理逻辑清晰。

**位置**: `src/electron/ipc-handlers.ts:62-251`

---

### 4. 前端状态管理 (`src/ui/store/useAppStore.ts`)

**职责**: 管理前端状态,响应server-event

**状态结构**:
```typescript
interface AppState {
    sessions: Record<string, SessionView>;  // 会话列表
    activeSessionId: string | null;          // 当前激活会话
    prompt: string;                          // 输入框内容
    cwd: string;                             // 工作目录
    imagePath: string | null;                // 图片路径(JarvisArt)
    permissionRequests: PermissionRequest[]; // 权限请求列表
}
```

**事件处理**:
```typescript
handleServerEvent: (event) => {
    switch (event.type) {
        case "session.list":
            // 更新会话列表
            set({ sessions: nextSessions });
            break;

        case "stream.message":
            // 追加消息到当前会话
            set(state => ({
                sessions: {
                    ...state.sessions,
                    [sessionId]: {
                        ...existing,
                        messages: [...existing.messages, message]
                    }
                }
            }));
            break;
    }
}
```

**评价**: ✅ Zustand用法正确,没有不必要的中间件。状态更新简洁。

**位置**: `src/ui/store/useAppStore.ts:55-271`

---

### 5. 技能系统

**架构**: 每个技能是一个独立的MCP Server

**已实现技能**:

| 技能 | 文件 | 功能 |
|------|------|------|
| **JarvisArt** | `jarvisart-skill.ts` | 图片调色(Lightroom集成) |
| **Nanobanana** | `nanobanana-skill.ts` | 文生图 |
| **Nanobanana-Edit** | `nanobanana-edit-skill.ts` | 图生图 |
| **Sora2** | `sora2-skill.ts` | 视频生成 |
| **WebSearch** | `websearch-skill.ts` | 网络搜索(Tavily API) |

**技能实现模式**:
```typescript
function createJarvisArtServer(cwd?: string) {
    return createSdkMcpServer({
        name: "jarvisart",
        version: "1.0.0",
        tools: [
            tool(
                "JarvisArt",
                "Tool description...",
                {
                    prompt: z.string(),
                    image_path: z.string()
                },
                async (args) => {
                    const result = await executeJarvisArt(args);
                    return { content: [{ type: "text", text: result }] };
                }
            )
        ]
    });
}
```

**评价**: ✅ 每个技能独立,易于扩展。配置与代码分离。

---

## 【项目结构】

```
JarvisX-Cowork/
├── src/
│   ├── electron/              # Electron主进程
│   │   ├── main.ts            # ✅ 主入口
│   │   ├── ipc-handlers.ts    # ✅ IPC事件处理
│   │   ├── types.ts           # 类型定义
│   │   └── libs/              # 核心库
│   │       ├── runner.ts              # ✅ AI运行器
│   │       ├── session-store.ts       # ✅ 会话存储
│   │       ├── claude-settings.ts     # Claude配置
│   │       ├── skills-config.ts       # 技能配置
│   │       ├── jarvisart-skill.ts     # JarvisArt技能
│   │       ├── nanobanana-skill.ts    # Nanobanana技能
│   │       ├── websearch-skill.ts     # WebSearch技能
│   │       └── lightroom-focus.ts     # Lightroom集成
│   │
│   └── ui/                    # React前端
│       ├── main.tsx           # ✅ 前端入口
│       ├── App.tsx            # ✅ 主组件
│       ├── components/        # UI组件
│       │   ├── Sidebar.tsx
│       │   ├── PromptInput.tsx
│       │   ├── EventCard.tsx
│       │   └── DecisionPanel.tsx
│       ├── hooks/
│       │   └── useIPC.ts      # IPC通信Hook
│       ├── store/
│       │   └── useAppStore.ts # ✅ Zustand主store
│       └── render/
│           └── markdown.tsx   # Markdown渲染
│
├── scripts/                   # Python后端
│   ├── JarvisArt/
│   │   └── clients/inference.py
│   ├── Nanobanana/
│   │   └── inference.py
│   └── WebSearch/
│       └── inference.py
│
├── configs/
│   └── skills.config.json     # 技能配置
│
├── package.json               # ✅ 项目配置
├── vite.config.ts             # Vite配置
└── electron-builder.json      # 打包配置
```

---

## 【必读文件索引】

| 文件 | 作用 | 行数 |
|------|------|------|
| `src/electron/main.ts` | Electron主进程入口,IPC注册 | ~466行 |
| `src/electron/ipc-handlers.ts` | 事件处理核心 | ~293行 |
| `src/electron/libs/runner.ts` | AI运行器,技能集成 | ~400行 |
| `src/electron/libs/session-store.ts` | 会话存储,SQLite操作 | ~250行 |
| `src/ui/App.tsx` | React主组件 | ~400行 |
| `src/ui/store/useAppStore.ts` | 前端状态管理 | ~271行 |

---

## 【潜在问题与改进】

### 1. 数据迁移逻辑

**问题**: 迁移逻辑硬编码在主进程中,不够灵活。

**位置**: `src/electron/main.ts:75-123`

**建议**: 提取到独立的MigrationManager类。但这不是致命问题,迁移是一次性操作。

---

### 2. 错误处理

**问题**: 部分错误只打印到console,用户看不到。

**位置**: `src/electron/libs/runner.ts`

**建议**: 发送错误事件到前端UI显示。

---

### 3. 类型重复

**问题**: `src/ui/types.ts` 和 `src/electron/types.ts` 有重复定义。

**建议**: 提取共享类型到 `src/shared/types.ts`。

---

### 4. 测试覆盖

**问题**: 没有看到测试文件。

**建议**:
- 为`session-store.ts`添加单元测试
- 为`runner.ts`添加集成测试
- 为关键技能添加E2E测试

---

## 【配置指南】

### 1. Claude Code配置

**位置**: `~/.claude/settings.json`

```json
{
    "apiKey": "sk-ant-xxxxx",
    "baseUrl": "https://api.anthropic.com",
    "model": "claude-sonnet-4-5-20250929"
}
```

### 2. 技能配置

**位置**: `configs/skills.config.json`

```bash
# 从示例创建
cp configs/skills.config.example.json configs/skills.config.json
```

```json
{
    "nanobanana": {
        "apiKey": "your-api-key"
    },
    "websearch": {
        "tavilyApiKey": "your-tavily-key"
    },
    "lightroom": {
        "apiUrl": "http://localhost:5555",
        "catalogPath": "/path/to/Lightroom/Catalog.lrcat"
    }
}
```

---

## 【总结】

### 优点 ✅

1. **数据结构清晰**: Session → Messages → Events,单向流动
2. **没有过度设计**: 没用微内核,没用企业级框架
3. **职责分离**: runner, session-store, ipc-handlers各司其职
4. **配置复用**: 直接用Claude Code的配置,不重新发明
5. **技能扩展简单**: 添加新技能只需创建新的MCP Server

### 缺点 ⚠️

1. **缺少测试**: 没有看到测试文件
2. **错误处理不够友好**: 部分错误只打印到console
3. **类型重复**: 前后端类型定义有重复

### Linus的最终评价

**🟢 Good Taste**

这是一个**简洁且实用**的项目。没有过度设计,数据结构清晰,每个模块做一件事。

虽然可以改进(测试、错误处理、类型复用),但核心架构是正确的。

> "Perfect is the enemy of good."

**继续保持简单。**

---

## 【常见问题】

### Q1: 为什么不用Tauri?

**A**: Electron生态更成熟。Tauri虽然轻量,但对于这个项目来说,Electron的性能不是瓶颈。

### Q2: 为什么不用Redux?

**A**: Zustand更简单,不需要boilerplate。Redux对于这个项目来说过度设计了。

### Q3: 为什么不用Prisma/TypeORM?

**A**: better-sqlite3的同步API够用了,不需要ORM那一层抽象。

### Q4: 会支持其他AI模型吗?

**A**: 已经兼容任何支持Anthropic API的模型。只需修改`~/.claude/settings.json`。

---

**文档结束**

**生成时间**: 2025-01-23
**项目版本**: 0.1.0
|------|------|
| **功能类型** | Image-to-Image (图像处理) |
| **核心能力** | 专业调色、色彩校正、亮度/对比度调整、滤镜应用、图像增强 |
| **适用场景** | 照片后期处理、专业调色、图像质量提升 |
| **后端引擎** | Qwen2-VL 模型 + LLaMA-Factory 推理服务器 + Adobe Lightroom Classic |
| **特色功能** | ✨ **一键跳转 Lightroom** - 点击处理后的图片自动在 Lightroom 中打开并定位 |

**技术实现**:
```
用户输入 → Claude SDK → MCP Server → jarvisart-skill.ts
    → conda subprocess → Python inference.py
    → Qwen2-VL API → Lua 配置生成 → Lightroom 处理 → 输出图片

点击图片 → IPC → lightroom-focus.ts → HTTP API (lrc_api_server.py)
    → Socket → XMPlayer.lrplugin → Lightroom 定位图片 + 切换到 Develop 模块
```

**支持的图片格式**:
- **直接支持**: JPG, JPEG, DNG, CR2, NEF, TIFF, TIF, RAW, ARW
- **自动转换**: WebP, PNG, GIF, BMP (自动转换为 JPG 后处理)

**参数配置**:
- `apiEndpoint`: API 服务器地址 (默认: `10.26.62.140`)
- `apiPort`: API 端口 (默认: `8002`)
- `modelName`: 模型名称 (默认: `qwen2_vl`)
- `condaEnvName`: Conda 环境名称 (默认: `jarvisart_web`)

**Lightroom 跳转功能特性**:
- 🎯 **精确定位**: 通过 `catalog:findPhotoByPath()` 在 Catalog 中查找图片
- 🖼️ **自动切换模块**: 使用 `LrApplicationView.switchToModule("develop")` 进入 Develop 模块
- 🪟 **窗口激活**: macOS 使用 AppleScript 自动将 Lightroom 窗口置于前台
- 🔄 **双路径管理**:
  - `processedImagePath`: 导出后的 JPG (用于 UI 显示)
  - `catalogImagePath`: Lightroom Catalog 中的原图 (用于跳转定位)

**代码位置**:
- Skill 实现: [src/electron/libs/jarvisart-skill.ts](src/electron/libs/jarvisart-skill.ts)
- Lightroom 跳转: [src/electron/libs/lightroom-focus.ts](src/electron/libs/lightroom-focus.ts)
- Python 后端: [scripts/JarvisArt/clients/inference.py](scripts/JarvisArt/clients/inference.py)
- Lightroom API: [scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/lrc_api_server.py](scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/lrc_api_server.py)
- Lightroom 插件: [scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/XMPlayer.lrplugin/InitPlugin.lua](scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/XMPlayer.lrplugin/InitPlugin.lua)

---

### 2. Nanobanana - 文生图工具

| 属性 | 描述 |
|------|------|
| **功能类型** | Text-to-Image (文生图) |
| **核心能力** | 根据文本描述从零生成新图像 |
| **适用场景** | 创意设计、概念图生成、艺术创作 |
| **后端引擎** | Nano-banana API (OpenAI 兼容格式) |

**技术实现**:
```
文本描述 → Claude SDK → MCP Server → nanobanana-skill.ts
    → Python3 subprocess → inference.py
    → Nano-banana API → 图片下载/Base64 解码 → 保存输出
```

**支持的参数**:
- `prompt`: 图片描述文本
- `aspect_ratio`: 宽高比 (1:1, 4:3, 16:9, 9:16 等 10 种)
- `model`: 模型选择 (`nano-banana` / `nano-banana-hd`)
- `response_format`: 响应格式 (`url` / `b64_json`)
- `image_size`: 图片尺寸 (1K / 2K / 4K, 仅 HD 模型)

**代码位置**:
- Skill 实现: [src/electron/libs/nanobanana-skill.ts](src/electron/libs/nanobanana-skill.ts)
- Python 后端: [scripts/Nanobanana/inference.py](scripts/Nanobanana/inference.py)

---

### 3. Nanobanana-Edit - 图生图编辑工具

| 属性 | 描述 |
|------|------|
| **功能类型** | Image-to-Image (生成式编辑) |
| **核心能力** | 基于参考图进行生成式修改(换背景、添加物体、风格转换等)|
| **适用场景** | 背景替换、元素增删、风格迁移、创意编辑 |
| **后端引擎** | Nano-banana Edit API (Multipart/form-data) |

**技术实现**:
```
参考图 + 编辑指令 → Claude SDK → MCP Server → nanobanana-edit-skill.ts
    → Python3 subprocess → inference.py
    → Nano-banana Edit API → 编辑后图片 → 保存输出
```

**支持的参数**:
- `image_path`: 源图片路径
- `prompt`: 编辑指令描述
- `model`: 模型选择 (`nano-banana` / `nano-banana-hd`)
- `mask_path`: 可选遮罩图片路径 (指定编辑区域)

**代码位置**:
- Skill 实现: [src/electron/libs/nanobanana-edit-skill.ts](src/electron/libs/nanobanana-edit-skill.ts)
- Python 后端: [scripts/Nanobanana-Edit/inference.py](scripts/Nanobanana-Edit/inference.py)

---

### 4. WebSearch - 网络搜索工具

| 属性 | 描述 |
|------|------|
| **功能类型** | Web Search (实时信息获取) |
| **核心能力** | 搜索网页、新闻、图片,返回 AI 摘要和来源引用 |
| **适用场景** | 实时信息查询、新闻搜索、资料查找、图片搜索 |
| **后端引擎** | Tavily API (AI 优化搜索引擎) |

**技术实现**:
```
搜索查询 → Claude SDK → MCP Server → websearch-skill.ts
    → Python3 subprocess → inference.py
    → Tavily API → 搜索结果 + AI 摘要 → 格式化输出
```

**支持的参数**:
- `query`: 搜索查询(支持中英文)
- `search_type`: 搜索类型 (`general` / `news` / `images`)
- `max_results`: 最大结果数 (1-10, 默认: 5)
- `search_depth`: 搜索深度 (`basic` / `advanced`)
- `download_images`: 是否下载图片到本地 (默认: `false`)
- `include_domains`: 只包含指定域名的结果 (可选)
- `exclude_domains`: 排除指定域名的结果 (可选)
- `timeout`: 请求超时时间 (默认: 30000ms)

**配置说明**:
```json
{
  "websearch": {
    "enabled": true,
    "apiKey": "tvly-xxxxx",
    "provider": "tavily",
    "defaultSearchType": "general",
    "defaultMaxResults": 5,
    "searchDepth": "basic",
    "downloadImages": false,
    "timeout": 30000
  }
}
```

**API 获取**:
- 访问 [Tavily](https://app.tavily.com/home) 免费注册
- 免费套餐提供每月 1000 次搜索额度

**代码位置**:
- Skill 实现: [src/electron/libs/websearch-skill.ts](src/electron/libs/websearch-skill.ts:1)
- Python 后端: [scripts/WebSearch/inference.py](scripts/WebSearch/inference.py:1)

**使用示例**:
```typescript
// 通用搜索
await executeWebSearch({
  query: "React 19 新特性",
  searchType: "general",
  maxResults: 5
});

// 新闻搜索
await executeWebSearch({
  query: "AI 最新进展",
  searchType: "news",
  maxResults: 10
});

// 图片搜索 + 下载
await executeWebSearch({
  query: "风景照片",
  searchType: "images",
  maxResults: 5,
  downloadImages: true
});
```

---

### Tools 使用场景对比

| 场景 | 推荐工具 |
|------|----------|
| "生成一张猫的图片" | **Nanobanana** |
| "把这张照片调成暖色调" | **JarvisArt** |
| "把背景换成森林" | **Nanobanana-Edit** |
| "提高照片的对比度和饱和度" | **JarvisArt** |
| "把图中的人变成卡通风格" | **Nanobanana-Edit** |
| "创建一幅赛博朋克城市夜景" | **Nanobanana** |
| "今天纽约天气怎么样" | **WebSearch** (general) |
| "搜索最近的 AI 新闻" | **WebSearch** (news) |
| "查一下 React 19 的新特性" | **WebSearch** (general) |
| "找一些风景图片" | **WebSearch** (images) |
| "搜索 Python 教程" | **WebSearch** (general) |

---

## 🏗️ 系统架构深度解析

### 1. 整体架构图

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        React UI 层 (渲染进程)                                │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  组件层: Sidebar | PromptInput | EventCard | SettingsModal          │  │
│  │  状态层: Zustand Store (sessions, messages, imagePath)              │  │
│  │  通信层: useIPC Hook (sendEvent, onEvent)                           │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │ IPC 双向通信
                                  │ • ClientEvent (session.start, continue...)
                                  │ • ServerEvent (stream.message, status...)
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Electron 主进程层 (Node.js)                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  ipc-handlers.ts - 事件路由中心                                      │  │
│  │  • handleClientEvent() - 处理前端请求                                │  │
│  │  • broadcast() - 广播服务器事件                                      │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  session-store.ts - 会话管理                                         │  │
│  │  • SQLite 数据库 (sessions 表 + messages 表)                        │  │
│  │  • createSession(), recordMessage(), getSessionHistory()            │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  runner.ts - Claude SDK 集成核心                                     │  │
│  │  • runClaude() - 启动 Agent 循环                                     │  │
│  │  • query() 配置: cwd, mcpServers, canUseTool, permissionMode        │  │
│  │  • MCP Server 创建: createJarvisArtServer(), createNanobananServer()│  │
│  │                     createWebSearchServer()                          │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  skills-config.ts - 配置管理                                         │  │
│  │  • 多层配置覆盖: 环境变量 > 配置文件 > 默认值                        │  │
│  │  • 5秒 TTL 缓存机制                                                  │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │ subprocess.spawn()
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                   Claude Agent SDK (cli.js)                                 │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  SDK 内置工具 (12个)                                                 │  │
│  │  • 文件操作: Read, Write, Edit, Glob, Grep                          │  │
│  │  • 命令执行: Bash                                                    │  │
│  │  • 网络访问: WebFetch                                                │  │
│  │  • 智能代理: Task                                                    │  │
│  │  • 项目管理: TodoWrite, AskUserQuestion                              │  │
│  │  • 特殊功能: EnterPlanMode, Skill                                    │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  MCP Server 扩展工具 (4个)                                           │  │
│  │  • JarvisArt - 专业图像调色 (jarvisart-skill.ts)                    │  │
│  │  • Nanobanana - 文生图 (nanobanana-skill.ts)                        │  │
│  │  • Nanobanana-Edit - 图生图编辑 (nanobanana-edit-skill.ts)          │  │
│  │  • WebSearch - 实时搜索 (websearch-skill.ts)                        │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────┬───────────────────────────────────────────┘
                                  │ child_process.spawn()
                                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                        Python 后端服务层                                     │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  JarvisArt Backend (conda 环境)                                      │  │
│  │  • inference.py - 主推理脚本                                         │  │
│  │  • Qwen2-VL API 调用 (LLaMA-Factory 服务器)                         │  │
│  │  • Lightroom API 集成 (lrc_api_server.py)                           │  │
│  │  • XMPlayer.lrplugin - Lightroom 插件 (Lua)                         │  │
│  │  • Lua 配置生成 (json_to_lua)                                        │  │
│  │  • 图片格式自动转换 (WebP/PNG/GIF/BMP → JPG)                        │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  Nanobanana Backend (python3)                                        │  │
│  │  • inference.py - 文生图脚本                                         │  │
│  │  • OpenAI SDK 调用 (兼容格式)                                        │  │
│  │  • 图片下载和 Base64 解码                                            │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │  WebSearch Backend (python3)                                         │  │
│  │  • inference.py - 搜索脚本                                           │  │
│  │  • Tavily API 调用                                                   │  │
│  │  • 图片下载和结果格式化                                              │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 2. 数据流转详解

#### 2.1 用户输入到 AI 响应的完整流程

```
1. 用户输入
   ├─ PromptInput.tsx: 用户输入文本 + 可选图片
   ├─ useAppStore: 存储 imagePath 到 Zustand
   └─ sendEvent({ type: "session.start", payload: { prompt, imagePath } })
        ↓
2. IPC 传输
   ├─ preload.cts: 通过 contextBridge 暴露 electron.sendClientEvent()
   ├─ ipcMain.on("client-event"): 主进程接收事件
   └─ handleClientEvent(): 路由到对应处理器
        ↓
3. 会话创建
   ├─ SessionStore.createSession(): 创建会话记录
   ├─ SQLite INSERT: 写入 sessions 表
   └─ broadcast({ type: "stream.user_prompt" }): 回显用户输入
        ↓
4. Claude SDK 启动
   ├─ runClaude(): 初始化 Agent 循环
   ├─ query({ prompt, options }): 调用 SDK
   ├─ pathToClaudeCodeExecutable: 指向 cli.js
   └─ mcpServers: 注册自定义工具
        ↓
5. Agent 推理循环 (Thought → Action → Observation)
   ├─ Claude 分析用户意图
   ├─ 选择合适的工具 (基于工具描述匹配)
   ├─ 执行工具 (SDK 内置 或 MCP 扩展)
   └─ 获取工具结果 (Observation)
        ↓
6. 工具执行 (以 WebSearch 为例)
   ├─ MCP Server 调用 executeWebSearch()
   ├─ spawn("python3", ["inference.py", ...args])
   ├─ Python 脚本调用 Tavily API
   ├─ 下载图片(如果 downloadImages=true)
   └─ 返回搜索结果 JSON
        ↓
7. 流式响应
   ├─ for await (const message of q): 遍历 SDK 流
   ├─ broadcast({ type: "stream.message", payload: message })
   ├─ SessionStore.recordMessage(): 持久化消息
   └─ 前端 useIPC 接收并更新 UI
        ↓
8. UI 渲染
   ├─ EventCard.tsx: 渲染不同类型的消息
   ├─ ReactMarkdown: 渲染文本内容
   ├─ 图片预览: Base64 编码显示 (安全要求)
   └─ 自动滚动到最新消息
```

#### 2.2 IPC 事件类型定义

**ClientEvent (前端 → 主进程)**

```typescript
type ClientEvent =
  | { type: "session.start"; payload: { title: string; prompt: string; cwd?: string; imagePath?: string } }
  | { type: "session.continue"; payload: { sessionId: string; prompt: string; imagePath?: string } }
  | { type: "session.stop"; payload: { sessionId: string } }
  | { type: "session.delete"; payload: { sessionId: string } }
  | { type: "session.list" }
  | { type: "session.history"; payload: { sessionId: string } }
  | { type: "permission.response"; payload: { sessionId: string; toolUseId: string; result: PermissionResult } };
```

**ServerEvent (主进程 → 前端)**

```typescript
type ServerEvent =
  | { type: "stream.message"; payload: { sessionId: string; message: StreamMessage } }
  | { type: "stream.user_prompt"; payload: { sessionId: string; prompt: string; imagePath?: string } }
  | { type: "session.status"; payload: { sessionId: string; status: SessionStatus } }
  | { type: "session.list"; payload: { sessions: SessionInfo[] } }
  | { type: "session.history"; payload: { sessionId: string; messages: StreamMessage[] } }
  | { type: "permission.request"; payload: { sessionId: string; toolUseId: string; toolName: string; input: unknown } };
```

### 3. Agent 循环原理 (Thought → Action → Observation)

项目遵循标准的 AI Agent 循环模式:

```
┌─────────────────────────────────────────────────────────────────┐
│                       Agent 循环                                 │
│                                                                 │
│   1. 用户输入 → 2. Claude 推理 → 3. 选择工具 → 4. 执行工具     │
│         ↑                                        │              │
│         │                                        ▼              │
│   7. 任务完成 ← 6. 继续推理 ← 5. 返回结果 (Observation)        │
│                     ↓                                           │
│              (如果需要更多步骤,回到步骤 3)                      │
└─────────────────────────────────────────────────────────────────┘
```

**Claude 如何选择工具?**

每个工具都有一个 `description` 字段,Claude 根据用户意图匹配最合适的工具:

```typescript
tool(
  "WebSearch",  // 工具名称
  "Search the web for real-time information, news, and images. Use this when the user asks about current events, latest information, or needs to search for content online.",  // 描述
  { /* Zod Schema 参数定义 */ },
  async (args) => { /* 执行逻辑 */ }
)
```

**工具选择示例**:
- 用户: "把这张照片调成暖色调" → Claude 选择 `JarvisArt` (关键词: 调色)
- 用户: "生成一张猫的图片" → Claude 选择 `Nanobanana` (关键词: 生成)
- 用户: "把背景换成森林" → Claude 选择 `Nanobanana-Edit` (关键词: 换背景)
- 用户: "今天纽约天气怎么样" → Claude 选择 `WebSearch` (关键词: 实时信息)
- 用户: "搜索最新的 AI 新闻" → Claude 选择 `WebSearch` (关键词: 搜索、新闻)

---

## 🎨 特色功能深度解析

### JarvisArt + Lightroom 深度集成

#### 功能概述

项目实现了 **JarvisArt AI 调色** 与 **Adobe Lightroom Classic** 的深度集成,用户点击处理后的图片即可自动跳转到 Lightroom 进行二次精细调整,实现了从 AI 智能处理到专业修图的无缝衔接。

#### 技术架构

```
┌─────────────────────────────────────────────────────────────────┐
│                    JarvisArt 处理流程                           │
└─────────────────────────────────────────────────────────────────┘
用户输入 + 图片
    ↓
Claude SDK → MCP Server → jarvisart-skill.ts
    ↓
Python subprocess (conda 环境)
    ↓
┌─────────────────────────────────────────────────────────────────┐
│  VLM 模型分析 (Qwen2-VL)                                        │
│  ↓                                                              │
│  生成 Lua 调色配置参数                                          │
│  ↓                                                              │
│  HTTP POST → lrc_api_server.py (:7777)                         │
│  ↓                                                              │
│  Socket → XMPlayer.lrplugin (:7878)                            │
│  ↓                                                              │
│  Lightroom 执行调色操作:                                        │
│    1. 导入图片到 Catalog                                        │
│    2. 应用 Lua 配置参数                                         │
│    3. 导出处理后的 JPG                                          │
│  ↓                                                              │
│  返回两个路径:                                                  │
│    • processedImagePath: 导出的 JPG (UI 显示)                  │
│    • catalogImagePath: Catalog 中的原图 (Lightroom 跳转)       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│               点击图片跳转 Lightroom 流程                       │
└─────────────────────────────────────────────────────────────────┘
用户点击图片 (EventCard.tsx)
    ↓ IPC invoke
Electron 主进程
    ↓
lightroom-focus.ts
    ↓ HTTP POST
lrc_api_server.py (/focus endpoint)
    ↓ Socket
XMPlayer.lrplugin (focus 命令)
    ↓
Lightroom 执行操作:
  1. catalog:findPhotoByPath() - 在 Catalog 中查找图片
  2. catalog:setSelectedPhotos() - 选中图片
  3. LrApplicationView.switchToModule("develop") - 切换到 Develop 模块
    ↓
activateLightroomWindow() (macOS)
    ↓ AppleScript
osascript -e 'tell application "Adobe Lightroom Classic" to activate'
    ↓
✅ Lightroom 窗口显示在前台，定位到指定图片
```

#### 关键技术点

**1. 双路径管理系统**

```typescript
// jarvisart-skill.ts 返回两个路径
interface JarvisArtResult {
  success: boolean;
  processedImagePath: string;  // 导出后的 JPG (用于 UI 显示)
  catalogImagePath: string;    // Catalog 中的原图 (用于 Lightroom 跳转)
  ...
}

// runner.ts 传递两个标记到前端
const imageTag = result.processedImagePath
  ? `\n\n[JARVISART_PROCESSED_IMAGE:${result.processedImagePath}]`
  : "";
const catalogTag = result.catalogImagePath
  ? `[JARVISART_CATALOG_IMAGE:${result.catalogImagePath}]`
  : "";
```

**2. Lightroom SDK API 使用**

```lua
-- InitPlugin.lua 中的核心逻辑
local LrApplication = import 'LrApplication'
local LrApplicationView = import 'LrApplicationView'

-- 1. 获取当前 Catalog
local catalog = LrApplication.activeCatalog()

-- 2. 在 Catalog 中查找图片
local photo = catalog:findPhotoByPath(photoPath)

-- 3. 选中图片
catalog:setSelectedPhotos(photo, {photo})

-- 4. 切换到 Develop 模块
LrApplicationView.switchToModule("develop")
```

**3. 跨平台窗口激活**

```typescript
// lightroom-focus.ts
async function activateLightroomWindow(): Promise<boolean> {
  if (process.platform === "darwin") {
    // macOS: 使用 AppleScript
    const command = `osascript -e 'tell application "Adobe Lightroom Classic" to activate'`;
    await execAsync(command);
    return true;
  } else if (process.platform === "win32") {
    // Windows: 使用 PowerShell + Win32 API
    const command = `powershell -Command "(Add-Type -Name Win32 -MemberDefinition '[DllImport(\\\"user32.dll\\\")] public static extern bool SetForegroundWindow(IntPtr hWnd);' -PassThru)::SetForegroundWindow((Get-Process 'Lightroom').MainWindowHandle)"`;
    await execAsync(command);
    return true;
  }
  return false;
}
```

**4. 图片格式自动转换**

```python
# inference.py
SUPPORTED_DIRECT_FORMATS = {'.jpg', '.jpeg', '.dng', '.cr2', '.nef', '.tiff', '.tif', '.raw', '.arw'}
AUTO_CONVERT_FORMATS = {'.webp', '.png', '.gif', '.bmp'}

def convert_image_to_jpg(image_path: str) -> str:
    """自动转换 WebP/PNG/GIF/BMP 为 JPG"""
    from PIL import Image
    jpg_path = image_path.rsplit('.', 1)[0] + '.jpg'
    Image.open(image_path).convert('RGB').save(jpg_path, 'JPEG', quality=95)
    return jpg_path
```

#### 用户体验流程

```
1. 用户上传图片并输入调色指令
   例如: "把这张照片调成暖色调,提高对比度"

2. JarvisArt 处理中...
   • UI 显示处理进度
   • Python 后端调用 Qwen2-VL 模型分析图片
   • 生成 Lightroom Lua 配置参数
   • Lightroom 执行调色并导出 JPG

3. 处理完成,显示结果
   • UI 显示处理后的图片
   • 提供 "🎨 处理后的图片" 标签
   • 鼠标悬浮提示: "点击在 Lightroom 中打开"

4. 点击图片跳转
   • 发送 focus 命令到 Lightroom 插件
   • Lightroom 自动选中图片
   • 切换到 Develop 模块
   • 窗口自动显示在前台

5. 用户在 Lightroom 中二次调整
   • 基于AI调色结果继续精细调整
   • 使用 Lightroom 专业工具
   • 无需重新导入和定位图片
```

#### 实现难点与解决方案

| 难点 | 解决方案 |
|------|---------|
| **路径不一致** | 维护 `processedImagePath` (UI 显示) 和 `catalogImagePath` (跳转定位) 两个路径 |
| **窗口不激活** | macOS 使用 AppleScript `tell application to activate` |
| **API 命名错误** | 修正 `LrApplication.switchToModule` → `LrApplicationView.switchToModule` |
| **格式兼容性** | 自动转换 WebP/PNG/GIF/BMP → JPG (使用 Pillow) |
| **异步操作** | 所有 Lightroom 操作在 `LrTasks.startAsyncTask` 中执行 |
| **CORS 问题** | lrc_api_server.py 添加 CORS 支持 (`Access-Control-Allow-Origin: *`) |

#### 相关文件

| 文件 | 说明 |
|------|------|
| [src/electron/libs/jarvisart-skill.ts](src/electron/libs/jarvisart-skill.ts) | JarvisArt 技能实现,格式转换,双路径管理 |
| [src/electron/libs/lightroom-focus.ts](src/electron/libs/lightroom-focus.ts) | Lightroom 跳转核心逻辑,HTTP API 调用,窗口激活 |
| [scripts/JarvisArt/clients/inference.py](scripts/JarvisArt/clients/inference.py) | Python 推理脚本,VLM 模型调用,格式转换 |
| [scripts/.../lrc_api_server.py](scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/lrc_api_server.py) | HTTP API 服务器,/process 和 /focus endpoints |
| [scripts/.../InitPlugin.lua](scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom/XMPlayer.lrplugin/InitPlugin.lua) | Lightroom 插件,Socket 通信,调色和定位逻辑 |
| [src/ui/components/EventCard.tsx](src/ui/components/EventCard.tsx) | 图片点击交互,状态提示,降级处理 |

---

## 💻 技术栈详解

### 前端技术

| 技术 | 版本 | 用途 |
|------|------|------|
| **React** | 19.2.3 | UI 框架 |
| **TypeScript** | 5.9.3 | 类型安全 |
| **Tailwind CSS** | 4.1.18 | 样式框架 |
| **Vite** | 7.3.1 | 构建工具 |
| **Zustand** | 5.0.10 | 全局状态管理 |
| **React Markdown** | 10.1.0 | Markdown 渲染 |
| **Radix UI** | - | 无障碍 UI 组件 |

### 桌面端技术

| 技术 | 版本 | 用途 |
|------|------|------|
| **Electron** | 39.2.7 | 跨平台桌面应用 |
| **electron-builder** | 26.4.0 | 应用打包分发 |
| **better-sqlite3** | 12.6.2 | 本地数据库 (会话存储) |

### AI/SDK 技术

| 技术 | 版本 | 用途 |
|------|------|------|
| **@anthropic-ai/claude-agent-sdk** | 0.2.6 (patched) | Claude AI 集成 |
| **Zod** | - | 参数验证 (Schema 定义) |
| **MCP Server** | - | 工具注册和调用 |

### Python 后端技术

| 技术 | 用途 |
|------|------|
| **Python 3.11** | 脚本运行环境 |
| **OpenAI SDK** | API 客户端 (兼容格式) |
| **tavily-python** | Tavily API 客户端 |
| **requests** | HTTP 请求 |
| **Conda** | 环境管理 (JarvisArt) |
| **LLaMA-Factory** | 模型推理服务 |

---

## 📁 项目目录结构

```
Cowoker-JarvisX/
├── src/
│   ├── electron/                    # Electron 主进程
│   │   ├── main.ts                 # 应用入口、窗口管理
│   │   ├── ipc-handlers.ts         # IPC 事件路由
│   │   ├── types.ts                # 后端类型定义
│   │   ├── preload.cts             # 预加载脚本
│   │   └── libs/
│   │       ├── runner.ts           # Claude SDK 集成、MCP 服务器
│   │       ├── jarvisart-skill.ts  # JarvisArt 技能实现
│   │       ├── lightroom-focus.ts  # Lightroom 跳转功能
│   │       ├── nanobanana-skill.ts # Nanobanana 技能实现
│   │       ├── nanobanana-edit-skill.ts  # Nanobanana-Edit 技能
│   │       ├── websearch-skill.ts  # WebSearch 技能实现
│   │       ├── skills-config.ts    # 技能配置管理
│   │       ├── session-store.ts    # SQLite 会话存储
│   │       └── claude-settings.ts  # API 配置加载
│   │
│   └── ui/                          # React 前端
│       ├── App.tsx                 # 主组件
│       ├── components/             # UI 组件
│       │   ├── PromptInput.tsx    # 输入框组件
│       │   ├── EventCard.tsx      # 消息卡片
│       │   ├── Sidebar.tsx        # 侧边栏
│       │   ├── StartSessionModal.tsx
│       │   └── SettingsModal.tsx
│       ├── store/
│       │   └── useAppStore.ts     # Zustand 状态管理
│       ├── hooks/
│       │   ├── useIPC.ts          # IPC 通信 Hook
│       │   └── useMessageWindow.ts
│       └── render/
│           └── markdown.tsx        # Markdown 渲染
│
├── scripts/
│   ├── JarvisArt/                  # JarvisArt Python 后端
│   │   ├── clients/
│   │   │   ├── inference.py       # 主推理脚本
│   │   │   ├── utils/             # 工具函数
│   │   │   └── lrc_scripts/       # Lightroom 集成
│   │   │       └── clients/agent_to_lightroom/
│   │   │           ├── lrc_api_server.py      # HTTP API 服务器 (:7777)
│   │   │           └── XMPlayer.lrplugin/     # Lightroom 插件
│   │   │               └── InitPlugin.lua     # 插件核心逻辑 (Socket :7878)
│   │   └── servers/
│   │       └── llamafactory/      # LLaMA-Factory 服务
│   │
│   ├── Nanobanana/                 # 文生图 Python 脚本
│   │   └── inference.py
│   │
│   ├── Nanobanana-Edit/            # 图生图 Python 脚本
│   │   └── inference.py
│   │
│   └── WebSearch/                  # 网络搜索 Python 脚本
│       └── inference.py
│
├── configs/
│   ├── skills.config.json         # 技能配置文件
│   ├── skills.config.example.json # 配置示例
│   ├── skills.schema.json         # 配置 Schema
│   └── README.md                  # 配置文档
│
├── dist-electron/                   # 编译后的 Electron 代码
├── patches/                         # SDK 补丁
└── package.json
```

---

## 🚀 开发流程

### 添加新 Skill 的步骤

1. **创建 Skill 实现文件** (`src/electron/libs/xxx-skill.ts`)
   ```typescript
   export interface XxxOptions { ... }
   export interface XxxResult { success: boolean; message: string; ... }
   export async function executeXxx(options: XxxOptions): Promise<XxxResult> { ... }
   ```

2. **在 runner.ts 中注册 MCP Server**
   ```typescript
   function createXxxServer(cwd?: string) {
     return createSdkMcpServer({
       name: "xxx",
       tools: [
         tool("Xxx", "Description...", { /* Zod Schema */ }, async (args) => { ... })
       ]
     });
   }
   ```

3. **添加配置支持** (`skills-config.ts`)
   ```typescript
   export interface XxxSkillConfig { enabled: boolean; ... }
   export function getXxxConfig(): XxxSkillConfig { ... }
   ```

4. **创建 Python 后端脚本** (`scripts/Xxx/inference.py`)

5. **更新配置 Schema** (`configs/skills.schema.json`)

---

## 🔐 安全考虑

1. **API Key 保护**: 前端只暴露 `hasApiKey` 布尔值,不暴露实际密钥
2. **权限控制**: 使用 Claude SDK 的 `canUseTool` 回调控制工具执行权限
3. **进程隔离**: Python 脚本在子进程中执行,与主进程隔离
4. **超时保护**: 所有技能都有执行超时限制 (30秒 - 5分钟)
5. **文件验证**: 执行前验证图片文件存在性
6. **输入验证**: 使用 Zod Schema 验证工具参数

---

## 📊 性能特点

| 特性 | 实现 |
|------|------|
| **配置缓存** | 5秒 TTL 缓存避免重复读取配置文件 |
| **流式输出** | Claude SDK 支持流式响应,实时显示 |
| **虚拟滚动** | 消息列表支持分页加载和历史回溯 |
| **自动滚动** | 智能判断是否自动滚动到新消息 |
| **会话持久化** | SQLite 数据库持久化会话和消息 |
| **并发处理** | Python 子进程异步执行,不阻塞主进程 |

---

## 🎯 总结

Coworker-JarvisX 是一个**站在 Claude Agent SDK 肩膀上**的 AI 桌面应用项目:

### 工具体系总览

| 工具类别 | 来源 | 数量 | 能力范围 |
|----------|------|------|----------|
| **文件操作** | SDK 内置 | 5 个 | Read, Write, Edit, Glob, Grep |
| **命令执行** | SDK 内置 | 1 个 | Bash |
| **网络访问** | SDK 内置 | 1 个 | WebFetch |
| **智能代理** | SDK 内置 | 1 个 | Task (子代理) |
| **项目管理** | SDK 内置 | 2 个 | TodoWrite, AskUserQuestion |
| **特殊功能** | SDK 内置 | 2 个 | EnterPlanMode, Skill |
| **图像处理** | MCP 扩展 | 3 个 | JarvisArt, Nanobanana, NanobananEdit |
| **网络搜索** | MCP 扩展 | 1 个 | WebSearch (Tavily API) |

**总计: 17 个工具**,覆盖从代码开发、文件管理、AI 图像生成到实时信息获取的完整工作流。

### 技术架构特点

- **前端**: React 19 + TypeScript + Zustand 提供现代化 UI
- **桌面**: Electron 39 实现跨平台桌面应用
- **AI 核心**: Claude Agent SDK 提供完整的 Agent 能力和内置工具
- **能力扩展**: MCP 协议扩展专业图像处理和实时搜索工具
- **后端处理**: Python subprocess 执行复杂 AI 任务
- **数据持久化**: SQLite 存储会话和消息历史

### 核心价值

1. **不是从零开发** - 继承了 Claude Agent SDK 的全部生产力工具
2. **专注于差异化** - 通过 MCP 协议扩展专业的多模态图像能力和实时信息检索
3. **可视化体验** - 将命令行 Claude Code 转化为友好的桌面应用
4. **智能工具选择** - Claude 根据工具描述自动匹配用户意图
5. **实时信息获取** - 集成 Tavily API 突破 Claude 的知识截止日期限制
6. **专业工作流集成** - JarvisArt 与 Adobe Lightroom Classic 深度集成，实现 AI 调色到专业修图的无缝衔接
7. **格式兼容性强** - 自动转换 WebP/PNG/GIF/BMP 等格式，降低使用门槛

### 扩展性设计

添加新工具只需:
1. 创建 `*-skill.ts` 实现文件
2. 使用 `createSdkMcpServer` + `tool()` 注册
3. 在 `query()` 的 `mcpServers` 中添加

这种架构使得项目可以轻松扩展到其他领域(如音频处理、视频生成、数据分析等)。

---

## 📝 更新日志

### v0.1.0 (2026-01-21)

**新增功能**:
- ✅ JarvisArt 与 Adobe Lightroom Classic 深度集成
- ✅ 点击处理后的图片自动跳转到 Lightroom 并定位
- ✅ 支持 WebP/PNG/GIF/BMP 格式自动转换为 JPG
- ✅ 双路径管理系统 (UI 显示路径 + Lightroom 跳转路径)
- ✅ macOS 窗口自动激活功能 (AppleScript)
- ✅ Lightroom 插件扩展 focus 命令
- ✅ HTTP API 新增 /focus endpoint

**技术改进**:
- 修复 Lightroom SDK API 命名错误 (`LrApplication.switchToModule` → `LrApplicationView.switchToModule`)
- 优化图片格式兼容性处理
- 增强错误处理和降级方案
- 完善 CORS 支持

**文档更新**:
- 新增 JarvisArt + Lightroom 深度集成章节
- 更新技术架构图
- 补充实现难点与解决方案
- 完善目录结构说明

---

**文档生成时间**: 2026-01-21
**最后更新**: 2026-01-21
**项目版本**: v0.1.0
**维护者**: JarvisX Team
