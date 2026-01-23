# Sora2 Video Generation Script

Sora2 video generation script supporting both text-to-video and image-to-video modes.

## Features

- **Text-to-Video**: Generate videos from text descriptions
- **Image-to-Video**: Generate dynamic videos based on reference images

## API Documentation

- [Text-to-Video API](https://gpt-best.apifox.cn/api-358024351)
- [Image-to-Video API](https://gpt-best.apifox.cn/api-358024500)

## Install Dependencies

```bash
pip install -r requirements.txt
```

## Usage

### Text-to-Video

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "sunset beach video with waves gently lapping the shore" \
    --output_dir ./output
```

### Image-to-Video

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "animate the scene in the image, add falling snowflakes" \
    --image_path ./reference.jpg \
    --output_dir ./output
```

### HD Mode (sora-2-pro)

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "city night scene timelapse" \
    --model sora-2-pro \
    --hd \
    --duration 15 \
    --output_dir ./output
```

## Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `--api_key` | string | ✅ | - | Sora2 API key |
| `--api_base_url` | string | ❌ | https://api.bltcy.ai | API base URL |
| `--prompt` | string | ✅ | - | Video description text |
| `--output_dir` | string | ✅ | - | Output directory |
| `--model` | string | ❌ | sora-2 | Model: sora-2 / sora-2-pro |
| `--aspect_ratio` | string | ❌ | 16:9 | Aspect ratio: 16:9 / 9:16 |
| `--duration` | string | ❌ | 10 | Duration: 10 / 15 / 25 seconds |
| `--hd` | flag | ❌ | false | HD mode (sora-2-pro only) |
| `--image_path` | string | ❌ | - | Reference image path (image-to-video) |
| `--watermark` | flag | ❌ | false | Add watermark |
| `--poll_interval` | int | ❌ | 5 | Polling interval (seconds) |
| `--timeout` | int | ❌ | 600 | Timeout (seconds) |

## Model Specifications

| Model | Supported Duration | HD Support | Generation Speed | Description |
|-------|-------------------|------------|------------------|-------------|
| sora-2 | 10s, 15s | ❌ | Faster | Standard model |
| sora-2-pro | 10s, 15s, 25s | ✅ | Slower | Professional model with HD and longer duration support |

## Output Markers

The script outputs the following markers for TypeScript parsing:

- `[SORA2_TASK_ID]:xxx` - Task ID
- `[SORA2_PROGRESS]:xx` - Generation progress (percentage)
- `[SORA2_VIDEO]:path` - Generated video path

## Important Notes

### Content Moderation

Sora2 has three layers of content moderation:
1. **Image moderation**: Reference images cannot contain real human faces
2. **Prompt moderation**: Cannot contain violence, pornography, copyright, living celebrities, etc.
3. **Generated content moderation**: May fail at 90%+ due to content moderation

### Generation Time

| Configuration | Estimated Time |
|---------------|----------------|
| sora-2, 10s | 1-3 minutes |
| sora-2, 15s | 2-4 minutes |
| sora-2-pro, 10s | 2-5 minutes |
| sora-2-pro + HD | Additional +8 minutes |
| sora-2-pro, 25s | 5-10 minutes |

Set an appropriate `--timeout` parameter based on your needs.

## Error Handling

Common errors and solutions:

| Error | Possible Cause | Solution |
|-------|----------------|----------|
| content_moderation | Content moderation failed | Modify prompt or change image |
| timeout | Generation timeout | Increase --timeout parameter |
| rate_limit | Request rate limited | Wait and retry |
| invalid_image | Image format not supported | Use JPG/PNG format |

---

中文版本请参考 [README_ZH.md](./README_ZH.md)
