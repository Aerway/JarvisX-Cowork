# WebSearch 网络搜索工具

基于 Tavily API 的网络搜索工具，支持通用搜索、新闻搜索和图片搜索。

## 功能特点

- 🔍 **通用搜索**: 搜索网页内容，返回 AI 生成的摘要
- 📰 **新闻搜索**: 专门搜索最新新闻
- 🖼️ **图片搜索**: 搜索并可下载相关图片
- 🌐 **多语言支持**: 支持中文、英文等多种语言查询

## 安装依赖

```bash
pip install -r requirements.txt
```

或手动安装：

```bash
pip install tavily-python requests
```

## 获取 API Key

1. 访问 [Tavily](https://tavily.com/)
2. 注册账号（免费）
3. 获取 API Key
4. 免费层：每月 1000 次请求

## 使用方法

### 命令行使用

```bash
# 通用搜索
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "今天纽约天气怎么样" \
  --search_type general \
  --max_results 5

# 新闻搜索
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "人工智能最新新闻" \
  --search_type news \
  --max_results 5

# 图片搜索（带下载）
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "可爱的猫咪" \
  --search_type images \
  --max_results 5 \
  --output_dir ./images \
  --download_images
```

### 参数说明

| 参数 | 必填 | 默认值 | 说明 |
|------|------|--------|------|
| `--api_key` | ✅ | - | Tavily API Key |
| `--query` | ✅ | - | 搜索查询 |
| `--search_type` | ❌ | general | 搜索类型: general/news/images |
| `--max_results` | ❌ | 5 | 最大结果数 (1-10) |
| `--search_depth` | ❌ | basic | 搜索深度: basic/advanced |
| `--output_dir` | ❌ | ./output | 图片下载目录 |
| `--include_domains` | ❌ | [] | 限制搜索域名 |
| `--exclude_domains` | ❌ | [] | 排除搜索域名 |
| `--download_images` | ❌ | false | 是否下载图片 |

## 输出格式

脚本输出 JSON 格式的搜索结果，通过特殊标记供 Node.js 解析：

```
[WEBSEARCH_RESULT]:{"success": true, "results": [...], "answer": "..."}
```

### 结果结构

```json
{
  "success": true,
  "query": "搜索查询",
  "search_type": "general",
  "results": [
    {
      "title": "页面标题",
      "url": "https://example.com",
      "content": "页面内容摘要...",
      "score": 0.95,
      "published_date": "2024-01-20"
    }
  ],
  "images": [
    {
      "url": "https://example.com/image.jpg",
      "description": "图片描述",
      "local_path": "./output/image_001.jpg"
    }
  ],
  "answer": "AI 生成的答案摘要..."
}
```

## 在 Coworker-JarvisX 中使用

此工具已集成到 Coworker-JarvisX 项目中，可通过 Claude 自动调用：

1. 配置 API Key:
   - 设置环境变量 `WEBSEARCH_API_KEY`
   - 或在 `configs/skills.config.json` 中配置

2. 使用示例:
   - "搜索今天的新闻"
   - "查一下 React 19 的新特性"
   - "找一些风景图片"

## 故障排除

### 常见错误

1. **ModuleNotFoundError: No module named 'tavily'**
   ```bash
   pip install tavily-python
   ```

2. **API Key 无效**
   - 检查 API Key 是否正确
   - 确认 Tavily 账户是否激活

3. **网络连接失败**
   - 检查网络连接
   - 确认代理设置

## 许可证

MIT License

---

For English version, please refer to [README.md](./README.md)
