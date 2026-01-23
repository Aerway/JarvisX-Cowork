# Sora2 视频生成脚本

Sora2 视频生成脚本，支持文生视频和图生视频两种模式。

## 功能

- **文生视频 (Text-to-Video)**：根据文字描述生成视频
- **图生视频 (Image-to-Video)**：基于参考图片生成动态视频

## API 文档

- [文生视频 API](https://gpt-best.apifox.cn/api-358024351)
- [图生视频 API](https://gpt-best.apifox.cn/api-358024500)

## 安装依赖

```bash
pip install -r requirements.txt
```

## 使用方法

### 文生视频

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "日落海滩的视频，波浪轻轻拍打沙滩" \
    --output_dir ./output
```

### 图生视频

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "让图片中的场景动起来，添加飘落的雪花效果" \
    --image_path ./reference.jpg \
    --output_dir ./output
```

### 高清模式 (sora-2-pro)

```bash
python inference.py \
    --api_key YOUR_API_KEY \
    --prompt "城市夜景延时摄影" \
    --model sora-2-pro \
    --hd \
    --duration 15 \
    --output_dir ./output
```

## 参数说明

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `--api_key` | string | ✅ | - | Sora2 API 密钥 |
| `--api_base_url` | string | ❌ | https://api.bltcy.ai | API 基础 URL |
| `--prompt` | string | ✅ | - | 视频描述文本 |
| `--output_dir` | string | ✅ | - | 输出目录 |
| `--model` | string | ❌ | sora-2 | 模型：sora-2 / sora-2-pro |
| `--aspect_ratio` | string | ❌ | 16:9 | 画面比例：16:9 / 9:16 |
| `--duration` | string | ❌ | 10 | 时长：10 / 15 / 25 秒 |
| `--hd` | flag | ❌ | false | 高清模式（仅 sora-2-pro） |
| `--image_path` | string | ❌ | - | 参考图片路径（图生视频） |
| `--watermark` | flag | ❌ | false | 添加水印 |
| `--poll_interval` | int | ❌ | 5 | 轮询间隔（秒） |
| `--timeout` | int | ❌ | 600 | 超时时间（秒） |

## 模型说明

| 模型 | 支持时长 | 支持 HD | 生成速度 | 说明 |
|------|---------|---------|----------|------|
| sora-2 | 10s, 15s | ❌ | 较快 | 标准模型 |
| sora-2-pro | 10s, 15s, 25s | ✅ | 较慢 | 专业模型，支持高清和更长时长 |

## 输出标记

脚本会输出以下标记供 TypeScript 解析：

- `[SORA2_TASK_ID]:xxx` - 任务 ID
- `[SORA2_PROGRESS]:xx` - 生成进度（百分比）
- `[SORA2_VIDEO]:path` - 生成的视频路径

## 注意事项

### 内容审核

Sora2 有三层内容审核：
1. **图片审核**：参考图片不能包含真人面孔
2. **提示词审核**：不能包含暴力、色情、版权、在世名人等内容
3. **生成结果审核**：生成到 90%+ 后可能因内容审核失败

### 生成耗时

| 配置 | 预估耗时 |
|------|---------|
| sora-2, 10s | 1-3 分钟 |
| sora-2, 15s | 2-4 分钟 |
| sora-2-pro, 10s | 2-5 分钟 |
| sora-2-pro + HD | 额外 +8 分钟 |
| sora-2-pro, 25s | 5-10 分钟 |

建议根据需求设置合适的 `--timeout` 参数。

## 错误处理

常见错误及解决方案：

| 错误 | 可能原因 | 解决方案 |
|------|---------|---------|
| content_moderation | 内容审核未通过 | 修改提示词或更换图片 |
| timeout | 生成超时 | 增加 --timeout 参数 |
| rate_limit | 请求频率限制 | 等待后重试 |
| invalid_image | 图片格式不支持 | 使用 JPG/PNG 格式 |

---

For English version, please refer to [README.md](./README.md)
