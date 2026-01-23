# JarvisArt (Server + Local Client)

`scripts/JarvisArt/` contains two parts:

| Deployment | Environment | Description |
|------------|-------------|-------------|
| **Server** | Linux + NVIDIA GPU | Deploy the JarvisArt model inference API on a remote server |
| **Local Client** | Mac / Windows | Set up the local demo environment and Lightroom plugin |

---

## 1) Deploy the inference server (recommended first)

👉 **[Server Deployment Guide](./servers/README.md)**

This document covers:
- Conda environment setup
- Dependencies installation (LLaMA-Factory)
- Model weights download
- Config file `model_name_or_path` setting
- Starting the API server (e.g. `API_PORT=8002`)

---

## 2) Set up local Mac/Windows environment (then run demo)

👉 **[Local Client Setup Guide](./clients/README.md)**

This document covers:
- Local conda environment (`jarvisart_demo`)
- Dependencies installation
- Adobe Lightroom plugin import (keep Lightroom running after import)
