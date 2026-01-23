# Nanobanana-Edit 图生图编辑模块

基于 Nano-banana Edit API 的图生图生成式编辑功能模块。

## 功能

- 基于参考图片进行生成式编辑
- 支持背景替换、风格转换、元素添加/移除等
- 可选遮罩图片指定编辑区域
- 支持标准和高清 (4K) 两种模式

## 安装依赖

```bash
pip install -r requirements.txt
```

## 使用方法

### 命令行使用

```bash
# 基本用法 - 背景替换
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --prompt "把背景换成森林" \
  --output_dir ./output

# 风格转换
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --prompt "转换成动漫风格" \
  --output_dir ./output \
  --model nano-banana-hd

# 使用遮罩图片
python inference.py \
  --api_key YOUR_API_KEY \
  --image ./photo.jpg \
  --mask ./mask.png \
  --prompt "把这个区域变成火焰" \
  --output_dir ./output
```

### 参数说明

| 参数 | 必需 | 默认值 | 说明 |
|------|------|--------|------|
| `--api_key` | ✅ | - | Nano-banana API 密钥 |
| `--image` | ✅ | - | 要编辑的源图片路径 |
| `--prompt` | ✅ | - | 编辑指令描述 |
| `--output_dir` | ✅ | - | 输出目录 |
| `--api_base_url` | ❌ | `https://api.bltcy.ai` | API 基础 URL |
| `--model` | ❌ | `nano-banana` | 模型: `nano-banana` 或 `nano-banana-hd` |
| `--mask` | ❌ | - | 可选遮罩图片路径 (PNG 格式) |
| `--response_format` | ❌ | `url` | 响应格式: `url` 或 `b64_json` |

### 支持的图片格式

- PNG (推荐)
- JPEG / JPG
- WebP
- GIF (仅首帧)

### 遮罩图片说明

遮罩图片用于指定要编辑的区域：
- 格式：PNG
- 透明区域：将被编辑的区域
- 不透明区域：将保持不变的区域

## 使用场景示例

### 背景替换
```bash
--prompt "把背景换成星空"
--prompt "将室内场景改为户外海边"
```

### 风格转换
```bash
--prompt "转换成梵高星空的绘画风格"
--prompt "变成赛博朋克风格"
```

### 元素修改
```bash
--prompt "给猫戴上一顶红色的帽子"
--prompt "把照片中的车换成一辆跑车"
```

### 场景修改
```bash
--prompt "把白天改成夜晚"
--prompt "把夏天改成冬天下雪的场景"
```

## 输出格式

脚本会输出特殊标记供上层调用解析：

```
[NANOBANANA_EDIT_OUTPUT_IMAGE]:/path/to/edited_image.png
```

## 与其他工具的区别

| 工具 | 用途 | 输入 |
|------|------|------|
| **JarvisArt** | 专业调色、色彩校正 | 图片 + 调色描述 |
| **Nanobanana** | 从零生成图片 | 仅文字描述 |
| **Nanobanana-Edit** | 生成式编辑 | 图片 + 编辑描述 |

## API 文档

- [Nano-banana Edit API](https://gpt-best.apifox.cn/api-341817449)

## 许可证

MIT

---

For English version, please refer to [README.md](./README.md)
