# JarvisArt Model Inference Server

This directory contains scripts and configuration files for deploying the JarvisArt model inference server on a remote server.

## Overview

JarvisArt is a multimodal vision-language model based on Qwen2.5-VL. This server setup allows you to run model inference via API endpoints.

## Prerequisites

- Linux server with NVIDIA GPU
- CUDA-compatible GPU drivers installed
- Conda/Miniconda installed
- Sufficient disk space for model checkpoints

## Option1: Environment Setup LLamafactory

### 1. Create Conda Environment

```bash
conda create -n jarvisart_sft python=3.11
conda activate jarvisart_sft
```

### 2. Install Dependencies

```bash
# Install basic dependencies
cd ./scripts/JarvisArt/servers
pip install -r envs/requirements_llamafactory.txt

# Navigate to llamafactory directory and install local package
cd llamafactory
pip install -e ".[torch,metrics]" --no-build-isolation
```

> **Note**: The paths above are relative to the JarvisArt model training library root directory, not this `servers` directory.

## Download Model Weights

To run the batch inference, you need to download the JarvisArt model weights from Hugging Face:

1. Create the weights directory (if it doesn't exist):
   ```bash
   cd JarvisArt/
   mkdir -p ./checkpoints/pretrained/JarvisArt/
   ```

2. Download the JarvisArt weights from [Hugging Face repository](https://huggingface.co/JarvisArt/JarvisArt-1208):
   ```bash
   # Using huggingface-cli (recommended)
   huggingface-cli download JarvisArt/JarvisArt-1208 --local-dir ./checkpoints/pretrained/JarvisArt
   
   # Or using git-lfs
   git lfs install
   git clone https://huggingface.co/JarvisArt/JarvisArt-1208 ./checkpoints/pretrained/JarvisArt
   ```

3. If you've placed the model weights in a different location, remember to update the `model_name_or_path` parameter in `src/inference/config/qwen2_vl.yaml` to point to your custom model directory.

## Model Inference

### Configuration

Before running inference, ensure your model checkpoint path is correctly set in the configuration file:

```yaml
# File: src/inference/config/qwen2_vl.yaml
model_name_or_path: your_path/JarvisArt
```

Update `model_name_or_path` to point to your actual model checkpoint location.

### Start Inference Server

Run the following command to start the API server:

```bash
DISABLE_VERSION_CHECK=1 API_PORT=8002 CUDA_VISIBLE_DEVICES=0 llamafactory-cli api src/inference/config/qwen2_vl.yaml
```

**Command Explanation:**
- `DISABLE_VERSION_CHECK=1` - Disables version compatibility checks
- `API_PORT=8002` - Sets the API server port to 8002
- `CUDA_VISIBLE_DEVICES=0` - Uses GPU device 0 (change as needed)
- `llamafactory-cli api` - Launches the LLaMA-Factory API server
- `src/inference/config/qwen2_vl.yaml` - Configuration file path

### Multi-GPU Setup

To use multiple GPUs, modify the `CUDA_VISIBLE_DEVICES` environment variable:

```bash
# Use GPUs 0 and 1
DISABLE_VERSION_CHECK=1 API_PORT=8002 CUDA_VISIBLE_DEVICES=0,1 llamafactory-cli api src/inference/config/qwen2_vl.yaml
```

```

## Verify Server Status

Once the server is running, you can verify it's working by sending a test request:

```bash
curl http://localhost:8002/v1/models
```

## Directory Structure

```
servers/
├── README.md                          # This file
├── llamafactory/                      # LLaMA-Factory framework
└── src/
    └── inference/
        └── config/
            └── qwen2_vl.yaml         # Model inference configuration
```

## Troubleshooting

### CUDA Out of Memory
- Reduce `max_new_tokens` in the config file
- Use a smaller batch size
- Switch to a GPU with more VRAM

### Port Already in Use
- Change the `API_PORT` environment variable
- Check for running processes: `lsof -i :8002`

### Model Loading Errors
- Verify the model checkpoint path in `qwen2_vl.yaml`
- Ensure sufficient disk space
- Check CUDA compatibility
