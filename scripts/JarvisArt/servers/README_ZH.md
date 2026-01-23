# JarvisArt 模型推理服务器

本目录包含在远程服务器上部署 JarvisArt 模型推理服务的脚本和配置文件。

## 概述

JarvisArt 是一个基于 Qwen2.5-VL 的多模态视觉-语言模型。此服务器设置允许您通过 API 端点运行模型推理。

## 前置要求

- 配备 NVIDIA GPU 的 Linux 服务器
- 已安装 CUDA 兼容的 GPU 驱动
- 已安装 Conda/Miniconda
- 足够的磁盘空间存储模型检查点

## 选项1：环境配置 LLamafactory

### 1. 创建 Conda 环境

```bash
conda create -n jarvisart_sft python=3.11
conda activate jarvisart_sft
```

### 2. 安装依赖

```bash
# 安装基础依赖
cd ./scripts/JarvisArt/servers
pip install -r envs/requirements_llamafactory.txt

# 切换到 llamafactory 目录并安装本地包
cd llamafactory
pip install -e ".[torch,metrics]" --no-build-isolation
```

> **注意**：以上路径是相对于 JarvisArt 模型训练库的根目录，而不是此 `servers` 目录。

## 下载模型权重

要运行批量推理，您需要从 Hugging Face 下载 JarvisArt 模型权重：

1. 创建权重目录（如果不存在）：
   ```bash
   cd JarvisArt/
   mkdir -p ./checkpoints/pretrained/JarvisArt/
   ```

2. 从 [Hugging Face 仓库](https://huggingface.co/JarvisArt/JarvisArt-1208) 下载 JarvisArt 权重：
   ```bash
   # 使用 huggingface-cli（推荐）
   huggingface-cli download JarvisArt/JarvisArt-1208 --local-dir ./checkpoints/pretrained/JarvisArt

   # 或使用 git-lfs
   git lfs install
   git clone https://huggingface.co/JarvisArt/JarvisArt-1208 ./checkpoints/pretrained/JarvisArt
   ```

3. 如果您将模型权重放在不同的位置，请记得更新 `src/inference/config/qwen2_vl.yaml` 中的 `model_name_or_path` 参数，使其指向您的自定义模型目录。

## 模型推理

### 配置

在运行推理之前，请确保在配置文件中正确设置了模型检查点路径：

```yaml
# 文件路径：src/inference/config/qwen2_vl.yaml
model_name_or_path: your_path/JarvisArt
```

将 `model_name_or_path` 更新为您实际的模型检查点位置。

### 启动推理服务器

运行以下命令启动 API 服务器：

```bash
DISABLE_VERSION_CHECK=1 API_PORT=8002 CUDA_VISIBLE_DEVICES=0 llamafactory-cli api src/inference/config/qwen2_vl.yaml
```

**命令说明：**
- `DISABLE_VERSION_CHECK=1` - 禁用版本兼容性检查
- `API_PORT=8002` - 设置 API 服务器端口为 8002
- `CUDA_VISIBLE_DEVICES=0` - 使用 GPU 设备 0（根据需要更改）
- `llamafactory-cli api` - 启动 LLaMA-Factory API 服务器
- `src/inference/config/qwen2_vl.yaml` - 配置文件路径

### 多 GPU 配置

要使用多个 GPU，请修改 `CUDA_VISIBLE_DEVICES` 环境变量：

```bash
# 使用 GPU 0 和 1
DISABLE_VERSION_CHECK=1 API_PORT=8002 CUDA_VISIBLE_DEVICES=0,1 llamafactory-cli api src/inference/config/qwen2_vl.yaml
```

```

## 验证服务器状态

服务器运行后，您可以通过发送测试请求来验证其是否正常工作：

```bash
curl http://localhost:8002/v1/models
```

## 目录结构

```
servers/
├── README.md                          # 本文件
├── llamafactory/                      # LLaMA-Factory 框架
└── src/
    └── inference/
        └── config/
            └── qwen2_vl.yaml         # 模型推理配置
```

## 故障排除

### CUDA 内存不足
- 在配置文件中减小 `max_new_tokens` 的值
- 使用更小的批次大小
- 切换到具有更大显存的 GPU

### 端口已被占用
- 更改 `API_PORT` 环境变量
- 检查运行中的进程：`lsof -i :8002`

### 模型加载错误
- 验证 `qwen2_vl.yaml` 中的模型检查点路径
- 确保有足够的磁盘空间
- 检查 CUDA 兼容性
