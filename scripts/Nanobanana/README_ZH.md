# Nanobanana 文生图模块

基于 Nano-banana API 的文生图功能模块。

## 功能

- 从纯文本描述生成图片
- 支持多种图片比例 (1:1, 4:3, 16:9 等)
- 支持标准和高清 (4K) 两种模式

## 安装依赖

```bash
pip install -r requirements.txt
```

## 使用方法

### 命令行使用

```bash
# 基本用法
python inference.py \
  --api_base_url https://api.bltcy.ai \
  --api_key YOUR_API_KEY_HERE \
  --prompt "一只可爱的猫咪在阳光下玩耍" \
  --output_dir ./output

# 指定比例和模型
python inference.py \
  --api_base_url https://api.bltcy.ai \
  --api_key YOUR_API_KEY_HERE \
  --prompt "sunset over the ocean, dramatic lighting" \
  --output_dir ./output \
  --aspect_ratio 16:9 \
  --model nano-banana-hd
```

### 参数说明

| 参数 | 必需 | 默认值 | 说明 |
|------|------|--------|------|
| `--api_key` | ✅ | - | Nano-banana API 密钥 |
| `--prompt` | ✅ | - | 图片描述文本 |
| `--output_dir` | ✅ | - | 输出目录 |
| `--api_base_url` | ❌ | `https://api.gpt.ge` | API 基础 URL |
| `--model` | ❌ | `nano-banana` | 模型: `nano-banana` 或 `nano-banana-hd` |
| `--aspect_ratio` | ❌ | `1:1` | 图片比例 |
| `--response_format` | ❌ | `url` | 响应格式: `url` 或 `b64_json` |
| `--image_size` | ❌ | - | 图片尺寸 (仅 nano-banana-2) |

### 支持的比例

- `1:1` - 正方形
- `4:3` - 标准横向
- `3:4` - 标准纵向
- `16:9` - 宽屏横向
- `9:16` - 宽屏纵向
- `2:3` / `3:2`
- `4:5` / `5:4`
- `21:9` - 超宽屏

## 输出格式

脚本会输出特殊标记供上层调用解析:

```
[NANOBANANA_OUTPUT_IMAGE]:/path/to/generated_image.png
```

## API 文档

- [Nano-banana API](https://gpt-best.apifox.cn/api-341817446)

## 许可证

MIT

---

For English version, please refer to [README.md](./README.md)
