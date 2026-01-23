# JarvisArt 环境设置指南

本指南提供了在 Mac/Windows 系统上设置 JarvisArt 环境的说明。

## 前置要求

- macOS 或 Windows 操作系统
- 已安装 Anaconda 或 Miniconda
- 系统已安装 Git

## 步骤 1：安装

### 1. Conda 环境设置

在运行演示之前，请先设置 conda 环境并安装所需的依赖项。

```bash
# 创建一个新的 conda 环境，使用 Python 3.11
conda create -n jarvisart_demo python=3.11

# 激活环境
conda activate jarvisart_demo

# 安装所需的依赖项
cd ./scripts/JarvisArt/clients
pip install -r envs/requirements_demo.txt

```

### 2. 安装 Adobe Lightroom

请从 [官方网站](https://www.adobe.com/products/photoshop-lightroom.html) 下载并在本地机器上安装 Adobe Lightroom。

安装完成后，使用您的 Adobe 账户凭据登录。

## 步骤 2：导入 Lightroom 插件

为了让 JarvisArt 能够与 Adobe Lightroom 交互，您需要在 Lightroom 中导入插件。

请按照 [Lightroom 插件设置指南](./lrc_scripts/clients/agent_to_lightroom/README.md) 中的详细说明进行操作。

**重要提示：** 导入插件后，请保持 Adobe Lightroom 在后台运行。插件需要 Lightroom 处于活动状态才能正常工作。

## 下一步

完成上述安装步骤后，您可以继续运行 JarvisArt 演示程序。

---

英文版本请参考 [README.md](./README.md)
