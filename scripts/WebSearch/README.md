# WebSearch Tool

A web search tool based on the Tavily API, supporting general search, news search, and image search.

## Features

- 🔍 **General Search**: Search web content with AI-generated summaries
- 📰 **News Search**: Dedicated search for latest news
- 🖼️ **Image Search**: Search and download related images
- 🌐 **Multi-language Support**: Support for Chinese, English, and other languages

## Install Dependencies

```bash
pip install -r requirements.txt
```

Or install manually:

```bash
pip install tavily-python requests
```

## Get API Key

1. Visit [Tavily](https://tavily.com/)
2. Register an account (free)
3. Get your API Key
4. Free tier: 1000 requests per month

## Usage

### Command Line

```bash
# General search
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "what's the weather like in New York today" \
  --search_type general \
  --max_results 5

# News search
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "latest AI news" \
  --search_type news \
  --max_results 5

# Image search (with download)
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "cute cats" \
  --search_type images \
  --max_results 5 \
  --output_dir ./images \
  --download_images
```

### Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `--api_key` | ✅ | - | Tavily API Key |
| `--query` | ✅ | - | Search query |
| `--search_type` | ❌ | general | Search type: general/news/images |
| `--max_results` | ❌ | 5 | Maximum results (1-10) |
| `--search_depth` | ❌ | basic | Search depth: basic/advanced |
| `--output_dir` | ❌ | ./output | Image download directory |
| `--include_domains` | ❌ | [] | Limit search to domains |
| `--exclude_domains` | ❌ | [] | Exclude domains from search |
| `--download_images` | ❌ | false | Whether to download images |

## Output Format

The script outputs JSON-formatted search results with special markers for Node.js parsing:

```
[WEBSEARCH_RESULT]:{"success": true, "results": [...], "answer": "..."}
```

### Result Structure

```json
{
  "success": true,
  "query": "search query",
  "search_type": "general",
  "results": [
    {
      "title": "Page title",
      "url": "https://example.com",
      "content": "Page content summary...",
      "score": 0.95,
      "published_date": "2024-01-20"
    }
  ],
  "images": [
    {
      "url": "https://example.com/image.jpg",
      "description": "Image description",
      "local_path": "./output/image_001.jpg"
    }
  ],
  "answer": "AI-generated answer summary..."
}
```

## Usage in Coworker-JarvisX

This tool is integrated into the Coworker-JarvisX project and can be automatically invoked by Claude:

1. Configure API Key:
   - Set environment variable `WEBSEARCH_API_KEY`
   - Or configure in `configs/skills.config.json`

2. Usage examples:
   - "Search for today's news"
   - "Look up React 19 new features"
   - "Find some landscape images"

## Troubleshooting

### Common Errors

1. **ModuleNotFoundError: No module named 'tavily'**
   ```bash
   pip install tavily-python
   ```

2. **Invalid API Key**
   - Check if the API Key is correct
   - Confirm Tavily account is activated

3. **Network Connection Failed**
   - Check network connection
   - Verify proxy settings

## License

MIT License

---

中文版本请参考 [README_ZH.md](./README_ZH.md)
