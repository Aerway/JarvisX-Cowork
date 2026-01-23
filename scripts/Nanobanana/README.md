# Nanobanana Text-to-Image Module

A text-to-image generation module based on the Nano-banana API.

## Features

- Generate images from pure text descriptions
- Support multiple aspect ratios (1:1, 4:3, 16:9, etc.)
- Support standard and HD (4K) modes

## Install Dependencies

```bash
pip install -r requirements.txt
```

## Usage

### Command Line

```bash
# Basic usage
python inference.py \
  --api_base_url https://api.bltcy.ai \
  --api_key YOUR_API_KEY_HERE \
  --prompt "a cute cat playing in the sunshine" \
  --output_dir ./output

# Specify aspect ratio and model
python inference.py \
  --api_base_url https://api.bltcy.ai \
  --api_key YOUR_API_KEY_HERE \
  --prompt "sunset over the ocean, dramatic lighting" \
  --output_dir ./output \
  --aspect_ratio 16:9 \
  --model nano-banana-hd
```

### Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `--api_key` | ✅ | - | Nano-banana API key |
| `--prompt` | ✅ | - | Image description text |
| `--output_dir` | ✅ | - | Output directory |
| `--api_base_url` | ❌ | `https://api.gpt.ge` | API base URL |
| `--model` | ❌ | `nano-banana` | Model: `nano-banana` or `nano-banana-hd` |
| `--aspect_ratio` | ❌ | `1:1` | Image aspect ratio |
| `--response_format` | ❌ | `url` | Response format: `url` or `b64_json` |
| `--image_size` | ❌ | - | Image size (nano-banana-2 only) |

### Supported Aspect Ratios

- `1:1` - Square
- `4:3` - Standard landscape
- `3:4` - Standard portrait
- `16:9` - Widescreen landscape
- `9:16` - Widescreen portrait
- `2:3` / `3:2`
- `4:5` / `5:4`
- `21:9` - Ultra-wide

## Output Format

The script outputs special markers for upstream parsing:

```
[NANOBANANA_OUTPUT_IMAGE]:/path/to/generated_image.png
```

## API Documentation

- [Nano-banana API](https://gpt-best.apifox.cn/api-341817446)

## License

MIT

---

中文版本请参考 [README_ZH.md](./README_ZH.md)
