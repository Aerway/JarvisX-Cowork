#!/usr/bin/env python3
"""
WebSearch Tool - Tavily API Integration

使用 Tavily API 进行网络搜索，支持通用搜索、新闻搜索和图片搜索。

使用方法:
python inference.py \
  --api_key "tvly-xxxxx" \
  --query "今天纽约天气" \
  --search_type general \
  --max_results 5 \
  --output_dir ./output \
  --download_images

依赖安装:
pip install tavily-python requests

获取 API Key:
https://tavily.com/ (免费 1000 次/月)
"""

import argparse
import json
import os
import sys
import requests
from datetime import datetime

# 尝试导入 tavily
try:
    from tavily import TavilyClient
except ImportError:
    print("[WEBSEARCH_ERROR]:" + json.dumps({
        "success": False,
        "error": "tavily-python package not installed. Run: pip install tavily-python"
    }, ensure_ascii=False))
    sys.exit(1)


def search_general(client, query, max_results, search_depth, include_domains, exclude_domains):
    """执行通用搜索"""
    try:
        response = client.search(
            query=query,
            max_results=max_results,
            search_depth=search_depth,
            include_domains=include_domains if include_domains else [],
            exclude_domains=exclude_domains if exclude_domains else [],
            include_answer=True,
            include_images=False
        )
        return response
    except Exception as e:
        raise Exception(f"General search failed: {str(e)}")


def search_news(client, query, max_results):
    """执行新闻搜索"""
    try:
        response = client.search(
            query=query,
            max_results=max_results,
            topic="news",
            include_answer=True
        )
        return response
    except Exception as e:
        raise Exception(f"News search failed: {str(e)}")


def search_images(client, query, max_results):
    """执行图片搜索"""
    try:
        # Tavily 图片搜索 API
        response = client.search(
            query=query,
            max_results=max_results,
            include_images=True,
            include_answer=False
        )
        # 提取图片结果
        images = response.get("images", [])
        return {"images": images}
    except Exception as e:
        raise Exception(f"Image search failed: {str(e)}")


def download_image(url, output_dir, index):
    """下载图片到本地"""
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
        response = requests.get(url, timeout=30, headers=headers)
        response.raise_for_status()
        
        # 从 URL 或 Content-Type 推断扩展名
        content_type = response.headers.get('content-type', '').lower()
        ext = '.jpg'
        if 'png' in content_type:
            ext = '.png'
        elif 'gif' in content_type:
            ext = '.gif'
        elif 'webp' in content_type:
            ext = '.webp'
        elif 'jpeg' in content_type or 'jpg' in content_type:
            ext = '.jpg'
        else:
            # 尝试从 URL 获取扩展名
            url_lower = url.lower()
            for e in ['.png', '.gif', '.webp', '.jpg', '.jpeg']:
                if e in url_lower:
                    ext = e if e != '.jpeg' else '.jpg'
                    break
        
        filename = f"image_{index:03d}{ext}"
        filepath = os.path.join(output_dir, filename)
        
        with open(filepath, 'wb') as f:
            f.write(response.content)
        
        print(f"[WEBSEARCH_INFO]: Downloaded image to {filepath}", file=sys.stderr)
        return filepath
        
    except requests.exceptions.Timeout:
        print(f"[WEBSEARCH_WARNING]: Timeout downloading {url}", file=sys.stderr)
        return None
    except requests.exceptions.RequestException as e:
        print(f"[WEBSEARCH_WARNING]: Failed to download {url}: {e}", file=sys.stderr)
        return None
    except Exception as e:
        print(f"[WEBSEARCH_WARNING]: Unexpected error downloading {url}: {e}", file=sys.stderr)
        return None


def format_results(results):
    """格式化搜索结果"""
    formatted = []
    for item in results:
        formatted.append({
            "title": item.get("title", ""),
            "url": item.get("url", ""),
            "content": item.get("content", ""),
            "score": item.get("score", 0),
            "published_date": item.get("published_date", "")
        })
    return formatted


def main():
    parser = argparse.ArgumentParser(description='WebSearch Tool using Tavily API')
    parser.add_argument('--api_key', required=True, help='Tavily API key')
    parser.add_argument('--query', required=True, help='Search query')
    parser.add_argument('--search_type', default='general', 
                        choices=['general', 'news', 'images'],
                        help='Type of search to perform')
    parser.add_argument('--max_results', type=int, default=5,
                        help='Maximum number of results (1-10)')
    parser.add_argument('--search_depth', default='basic', 
                        choices=['basic', 'advanced'],
                        help='Search depth (basic is faster, advanced is more thorough)')
    parser.add_argument('--output_dir', default='./output',
                        help='Output directory for downloaded images')
    parser.add_argument('--include_domains', nargs='*', default=[],
                        help='Only include results from these domains')
    parser.add_argument('--exclude_domains', nargs='*', default=[],
                        help='Exclude results from these domains')
    parser.add_argument('--download_images', action='store_true',
                        help='Download images to local storage')
    
    args = parser.parse_args()
    
    # 限制 max_results 范围
    max_results = max(1, min(10, args.max_results))
    
    # 创建输出目录
    os.makedirs(args.output_dir, exist_ok=True)
    
    # 初始化结果结构
    result = {
        "success": True,
        "query": args.query,
        "search_type": args.search_type,
        "timestamp": datetime.now().isoformat(),
        "results": [],
        "images": [],
        "answer": None
    }
    
    try:
        # 初始化 Tavily 客户端
        client = TavilyClient(api_key=args.api_key)
        
        print(f"[WEBSEARCH_INFO]: Starting {args.search_type} search for: {args.query}", file=sys.stderr)
        
        if args.search_type == 'general':
            response = search_general(
                client, 
                args.query, 
                max_results, 
                args.search_depth, 
                args.include_domains, 
                args.exclude_domains
            )
            result["answer"] = response.get("answer")
            result["results"] = format_results(response.get("results", []))
            
            # 如果通用搜索返回了图片，也处理它们
            if response.get("images") and args.download_images:
                for idx, img_url in enumerate(response.get("images", [])[:5]):
                    image_data = {
                        "url": img_url,
                        "description": f"Image from search result"
                    }
                    local_path = download_image(img_url, args.output_dir, idx)
                    if local_path:
                        image_data["local_path"] = local_path
                    result["images"].append(image_data)
            
        elif args.search_type == 'news':
            response = search_news(client, args.query, max_results)
            result["answer"] = response.get("answer")
            result["results"] = format_results(response.get("results", []))
            
        elif args.search_type == 'images':
            response = search_images(client, args.query, max_results)
            images = response.get("images", [])
            
            for idx, img_url in enumerate(images):
                image_data = {
                    "url": img_url,
                    "description": f"Image {idx + 1} for: {args.query}"
                }
                
                if args.download_images:
                    local_path = download_image(img_url, args.output_dir, idx)
                    if local_path:
                        image_data["local_path"] = local_path
                
                result["images"].append(image_data)
        
        # 统计信息
        result["stats"] = {
            "results_count": len(result["results"]),
            "images_count": len(result["images"]),
            "has_answer": result["answer"] is not None
        }
        
        print(f"[WEBSEARCH_INFO]: Search completed. Results: {len(result['results'])}, Images: {len(result['images'])}", file=sys.stderr)
        
        # 输出结果标记 (用于 Node.js 解析)
        print(f"[WEBSEARCH_RESULT]:{json.dumps(result, ensure_ascii=False)}")
        
    except Exception as e:
        result["success"] = False
        result["error"] = str(e)
        print(f"[WEBSEARCH_ERROR]:{json.dumps(result, ensure_ascii=False)}")
        sys.exit(1)


if __name__ == "__main__":
    main()
