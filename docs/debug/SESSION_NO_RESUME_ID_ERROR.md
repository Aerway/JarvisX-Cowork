# "Session has no resume id yet" 错误排查指南

## 错误描述

用户在 JarvisX-Cowork 应用中发送消息后，界面显示红色错误提示：

```
Session has no resume id yet.
```

同时观察到：
- 发送消息后只显示 "Beginning of conversation" 和用户的消息
- AI 没有任何回复
- 后续尝试发送消息时出现此错误

## 错误原因分析

### 1. 根本原因

这个错误发生在 **`session.continue`** 事件处理中（`src/electron/ipc-handlers.ts`）：

```typescript
if (!session.claudeSessionId) {
  emit({
    type: "runner.error",
    payload: { sessionId: session.id, message: "Session has no resume id yet." }
  });
  return;
}
```

当用户尝试**继续一个现有会话**发送第二条消息时，系统会检查该会话是否已经获取到 Claude 的 `session_id`。如果第一条消息的 API 调用失败或没有收到响应，`claudeSessionId` 就不会被设置，导致后续消息无法发送。

### 2. `claudeSessionId` 的获取时机

`claudeSessionId` 是在 Claude SDK 返回的 `init` 消息中获取的（`src/electron/libs/runner.ts`）：

```typescript
for await (const message of q) {
  if (message.type === "system" && "subtype" in message && message.subtype === "init") {
    const sdkSessionId = message.session_id;
    if (sdkSessionId) {
      session.claudeSessionId = sdkSessionId;
      onSessionUpdate?.({ claudeSessionId: sdkSessionId });
    }
  }
  // ...
}
```

### 3. 可能导致问题的原因

| 原因 | 说明 |
|------|------|
| **API 调用失败** | 网络问题、API 密钥无效、配额不足等 |
| **代理配置问题** | 需要代理但未配置，或代理服务未运行 |
| **第三方 API 兼容性** | 第三方 API 代理不返回 `session_id` |
| **API 响应超时** | 请求时间过长导致超时 |

## 解决方案

### 方案 1：创建新会话

最简单的方法是**创建一个全新的会话**：

1. 点击左侧的 **"+ New Task"** 按钮
2. 选择工作目录
3. 发送消息

### 方案 2：清除旧会话数据

如果存在大量失败的旧会话，可以清除会话数据库：

```bash
rm ~/Library/Application\ Support/jarvisx-cowork/sessions.db*
```

然后重启应用。

### 方案 3：检查 API 配置

确保 API 配置正确：

1. 打开应用设置
2. 检查以下配置：
   - **Base URL**: API 地址是否正确
   - **API Key**: 密钥是否有效
   - **Model**: 模型名称是否正确
   - **HTTP Proxy**: 如果需要代理，确保代理地址正确且代理服务正在运行

### 方案 4：检查代理设置

如果使用官方 Anthropic API 且在中国网络环境下：

1. 确保配置了代理地址（如 `http://127.0.0.1:7897`）
2. 确保代理软件正在运行
3. 如果使用第三方 API 代理（如 `claude.sssaicode.com`），通常不需要配置代理

### 方案 5：查看详细日志

在终端中运行 `bun run dev` 启动应用，然后发送消息，查看日志中是否有以下输出：

```
[Runner] ========== Starting Claude Query ==========
[Runner] Session ID: xxx
[Runner] API Config loaded: { ... }
[Runner] Environment variables set: { ... }
[Runner] Query started, waiting for messages...
[Runner] Message #1 received: { type: "system", subtype: "init", ... }
[Runner] ✓ Claude session ID saved: xxx
```

如果看到错误信息如：

```
[Runner] ========== ERROR ==========
[Runner] Error name: xxx
[Runner] Error message: xxx
```

则说明 API 调用失败，需要根据具体错误信息排查。

## 代码修改记录

为了支持打包后的应用独立工作，我们进行了以下修改：

### 1. `config-store.ts` - 添加代理字段

```typescript
export type ApiConfig = {
  apiKey: string;
  baseURL: string;
  model: string;
  apiType?: ApiType;
  // 新增字段
  httpProxy?: string;   // HTTP/HTTPS 代理地址
  apiTimeout?: number;  // API 超时时间（毫秒）
};
```

### 2. `claude-settings.ts` - 使用 UI 配置的代理设置

```typescript
export function buildEnvForConfig(config: ApiConfig): Record<string, string> {
  const baseEnv = { ...process.env } as Record<string, string>;

  // 设置 API 认证
  baseEnv.ANTHROPIC_AUTH_TOKEN = config.apiKey;
  baseEnv.ANTHROPIC_BASE_URL = config.baseURL;
  baseEnv.ANTHROPIC_MODEL = config.model;
  
  // 设置代理（从 UI 配置中获取）
  if (config.httpProxy) {
    baseEnv.HTTP_PROXY = config.httpProxy;
    baseEnv.HTTPS_PROXY = config.httpProxy;
    baseEnv.http_proxy = config.httpProxy;
    baseEnv.https_proxy = config.httpProxy;
  }
  
  // 设置 API 超时（默认 10 分钟）
  baseEnv.API_TIMEOUT_MS = String(config.apiTimeout || 600000);

  return baseEnv;
}
```

### 3. `SettingsModal.tsx` - 添加代理配置 UI

在设置界面中添加了两个新字段：
- **HTTP Proxy (可选)** - 代理地址输入框
- **API 超时 (ms)** - 超时时间输入框

### 4. `runner.ts` - 添加详细调试日志

在 `runClaude` 函数中添加了详细的日志输出，便于排查问题：

```typescript
console.log("[Runner] ========== Starting Claude Query ==========");
console.log("[Runner] Session ID:", session.id);
console.log("[Runner] API Config loaded:", { ... });
console.log("[Runner] Environment variables set:", { ... });
console.log("[Runner] Query started, waiting for messages...");
console.log("[Runner] Message #N received:", { ... });
```

## 配置文件示例

`~/Library/Application Support/jarvisx-cowork/api-config.json`:

```json
{
  "apiKey": "sk-your-api-key",
  "baseURL": "https://api.anthropic.com",
  "model": "claude-sonnet-4-5-20250929",
  "apiType": "anthropic",
  "httpProxy": "http://127.0.0.1:7897",
  "apiTimeout": 600000
}
```

## 总结

"Session has no resume id yet" 错误本质上是因为**第一条消息的 API 调用没有成功**，导致会话没有获取到 Claude 的 `session_id`。解决方法是：

1. 确保 API 配置正确
2. 确保网络/代理正常
3. 创建新会话而不是继续失败的旧会话
4. 查看详细日志定位具体问题
