# JarvisArt（服务器端 + 本地端）

`scripts/JarvisArt/` 目录主要包含两部分：

| 部署端 | 运行环境 | 说明 |
|--------|----------|------|
| **服务器端** | Linux + NVIDIA GPU | 在远程服务器上部署 JarvisArt 模型推理 API 服务 |
| **本地端** | Mac / Windows | 在本地配置 Demo 环境，并导入 Lightroom 插件以实现联动 |

---

## 1）先部署服务器端推理服务（建议优先完成）

👉 **[服务器端部署指南](./servers/README_ZH.md)**

该文档包含：
- Conda 环境创建
- 依赖安装（LLaMA-Factory）
- 模型权重下载
- 配置文件 `model_name_or_path` 设置
- 启动 API 服务（例如 `API_PORT=8002`）

---

## 2）再配置本地 Mac/Windows 环境（然后运行 Demo）

👉 **[本地端部署指南](./clients/README_ZH.md)**

该文档包含：
- 本地 Conda 环境（`jarvisart_demo`）
- 依赖安装
- Lightroom 插件导入（导入后需保持 Lightroom 后台运行）
