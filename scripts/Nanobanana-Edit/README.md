# Nanobanana-Edit Image-to-Image Editing Module

A generative image editing module based on the Nano-banana Edit API.

## Features

- Generative editing based on reference images
- Support background replacement, style transfer, element addition/removal, etc.
- Optional mask image to specify editing regions
- Support standard and HD (4K) modes

## Install Dependencies

```bash
pip install -r requirements.txt
```

## Usage

### Command Line

```bash
# Basic usage - Background replacement
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --prompt "replace the background with a forest" \
  --output_dir ./output

# Style transfer
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --prompt "convert to anime style" \
  --output_dir ./output \
  --model nano-banana-hd

# Using mask image
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --mask ./mask.png \
  --prompt "turn this area into flames" \
  --output_dir ./output
```

### Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `--api_key` | ✅ | - | Nano-banana API key |
| `--image` | ✅ | - | Source image path to edit |
| `--prompt` | ✅ | - | Editing instruction description |
| `--output_dir` | ✅ | - | Output directory |
| `--api_base_url` | ❌ | `https://api.bltcy.ai` | API base URL |
| `--model` | ❌ | `nano-banana` | Model: `nano-banana` or `nano-banana-hd` |
| `--mask` | ❌ | - | Optional mask image path (PNG format) |
| `--response_format` | ❌ | `url` | Response format: `url` or `b64_json` |

### Supported Image Formats

- PNG (recommended)
- JPEG / JPG
- WebP
- GIF (first frame only)

### Mask Image Description

Mask images are used to specify the editing region:
- Format: PNG
- Transparent area: Region to be edited
- Opaque area: Region to remain unchanged

## Use Case Examples

### Background Replacement
```bash
--prompt "replace the background with a starry sky"
--prompt "change the indoor scene to an outdoor beach"
```

### Style Transfer
```bash
--prompt "convert to Van Gogh's Starry Night painting style"
--prompt "transform into cyberpunk style"
```

### Element Modification
```bash
--prompt "put a red hat on the cat"
--prompt "replace the car in the photo with a sports car"
```

### Scene Modification
```bash
--prompt "change daytime to nighttime"
--prompt "change summer to a snowy winter scene"
```

## Output Format

The script outputs special markers for upstream parsing:

```
[NANOBANANA_EDIT_OUTPUT_IMAGE]:/path/to/edited_image.png
```

## Comparison with Other Tools

| Tool | Purpose | Input |
|------|---------|-------|
| **JarvisArt** | Professional color grading, color correction | Image + color description |
| **Nanobanana** | Generate images from scratch | Text description only |
| **Nanobanana-Edit** | Generative editing | Image + editing description |

## API Documentation

- [Nano-banana Edit API](https://gpt-best.apifox.cn/api-341817449)

## License

MIT

---

中文版本请参考 [README_ZH.md](./README_ZH.md)
