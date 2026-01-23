# Bun 安装/构建问题解决方案

如果你在使用 `bun install` 或 `bun run dist:*` 时遇到问题（如卡住、超时、构建失败）。

## 完整的一键安装脚本

```bash
#!/bin/bash
# JarvisX-Cowork 一键安装脚本

cd /path/to/JarvisX-Cowork

# 清理环境
rm -rf node_modules bun.lockb dist/

# 清理可能损坏的 Electron 缓存
rm -rf ~/Library/Caches/electron/electron-v*-darwin-arm64.zip 2>/dev/null

# 生成 package-lock.json
npm install --package-lock-only

# 设置镜像并安装
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/

bun install

# 构建 (以 macOS ARM64 为例)
bun run dist:mac-arm64

echo "构建完成！应用位于 dist/mac-arm64/JarvisX-Cowork.app"
```

---


## 手动配置 Step 1：启用镜像源配置

编辑项目根目录的 `.npmrc` 文件，取消注释镜像源配置：

```ini
registry=https://registry.npmmirror.com
electron_mirror=https://npmmirror.com/mirrors/electron/
electron_builder_binaries_mirror=https://npmmirror.com/mirrors/electron-builder-binaries/
better_sqlite3_binary_host=https://npmmirror.com/mirrors/better-sqlite3
```

## Step 2：创建 bun 镜像配置

在项目根目录创建 `bunfig.toml` 文件：

```toml
[install]
registry = "https://registry.npmmirror.com"
```

## Step 3：生成 package-lock.json（关键步骤）

electron-builder 与 bun 不完全兼容，需要 `package-lock.json` 辅助依赖解析：

```bash
npm install --package-lock-only
```

## Step 4：设置代理环境变量（如果使用代理）

bun 不会自动读取系统代理设置，需要手动设置环境变量：

```bash
# 如果你使用了代理（如 Clash/Surge 等），设置代理环境变量
export HTTP_PROXY=http://127.0.0.1:7897
export HTTPS_PROXY=http://127.0.0.1:7897

# 如果不使用代理，确保清除代理环境变量
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY
```

## Step 5：安装依赖

```bash
# 清理旧文件
rm -rf node_modules bun.lockb dist/

# 设置镜像环境变量并安装
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ bun install
```

## Step 6：如果某个包下载失败

如果出现类似 `FailedToOpenSocket downloading tarball xxx` 的错误，可以用 npm 单独安装失败的包：

```bash
# 例如 caniuse-lite 下载失败
npm install caniuse-lite --save-dev

# 然后重新运行 bun install
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ bun install
```

## Step 7：如果构建时报 ENOENT 错误（关键）

如果构建时出现类似 `ENOENT: no such file or directory, rename '...MacOS/Electron'` 的错误，说明 Electron 缓存可能损坏，需要清理：

```bash
# 清理损坏的 Electron 缓存
rm -rf ~/Library/Caches/electron/electron-v*-darwin-arm64.zip
rm -rf ~/Library/Caches/electron/*darwin-arm64*

# 清理构建产物
rm -rf dist/

# 然后重新构建
```

## Step 8：构建应用

```bash
# macOS Apple Silicon
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
bun run dist:mac-arm64

# macOS Intel
bun run dist:mac-x64

# Windows
bun run dist:win

# Linux
bun run dist:linux
```

---


## 常见问题速查表

| 问题 | 解决方案 |
|------|---------|
| `bun install` 卡住 | 设置代理环境变量 + 使用镜像源 |
| `FailedToOpenSocket` 错误 | 用 npm 单独安装失败的包 |
| `ENOENT: rename ...Electron` 错误 | 清理 Electron 缓存后重建 |
| `cannot find path for dependency` | 确保 `package-lock.json` 存在 |
