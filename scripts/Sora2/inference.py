#!/usr/bin/env python3
"""
Sora2 Video Generation Script
支持文生视频和图生视频两种模式

API 文档:
- 文生视频: https://gpt-best.apifox.cn/api-358024351
- 图生视频: https://gpt-best.apifox.cn/api-358024500
"""

import argparse
import os
import sys
import base64
import time
import requests
from pathlib import Path
from datetime import datetime


def encode_image_to_base64(image_path: str) -> str:
    """
    将图片编码为 base64 格式
    
    Args:
        image_path: 图片文件路径
        
    Returns:
        base64 编码的图片字符串
    """
    with open(image_path, 'rb') as f:
        return base64.b64encode(f.read()).decode('utf-8')


def download_video(url: str, save_path: str, proxy: str = None) -> str:
    """
    下载视频并保存到本地
    
    Args:
        url: 视频 URL
        save_path: 保存路径
        proxy: HTTP/HTTPS 代理地址 (如 http://127.0.0.1:7890)
        
    Returns:
        保存的文件路径
    """
    print(f"⬇️ Downloading video from: {url[:80]}...")
    
    session = requests.Session()
    
    # 设置代理（如果配置了）
    if proxy and proxy.strip():
        proxies = {
            'http': proxy,
            'https': proxy
        }
        session.proxies.update(proxies)
        print(f"🌐 Using proxy: {proxy}")
    # 如果没有配置代理，使用默认网络（包括系统代理）
    
    response = session.get(url, timeout=600, stream=True)
    response.raise_for_status()
    
    # 获取文件大小
    total_size = int(response.headers.get('content-length', 0))
    downloaded_size = 0
    last_printed_progress = -1
    start_time = time.time()
    
    # 显示文件大小
    if total_size > 0:
        size_mb = total_size / (1024 * 1024)
        print(f"📦 File size: {size_mb:.1f} MB")
    
    # 使用更大的 chunk_size (1MB) 提升下载效率
    chunk_size = 1024 * 1024  # 1MB
    
    with open(save_path, 'wb') as f:
        for chunk in response.iter_content(chunk_size=chunk_size):
            if chunk:
                f.write(chunk)
                downloaded_size += len(chunk)
                if total_size > 0:
                    progress = int(downloaded_size / total_size * 100)
                    # 每 5% 打印一次进度，减少日志量
                    if progress >= last_printed_progress + 5 or progress == 100:
                        elapsed = time.time() - start_time
                        speed = downloaded_size / elapsed / 1024 / 1024 if elapsed > 0 else 0
                        print(f"⬇️ Downloading: {progress}% ({speed:.1f} MB/s)")
                        last_printed_progress = progress
    
    elapsed = time.time() - start_time
    avg_speed = total_size / elapsed / 1024 / 1024 if elapsed > 0 and total_size > 0 else 0
    print(f"✅ Video downloaded: {save_path}")
    print(f"⏱️ Download completed in {elapsed:.1f}s (avg: {avg_speed:.1f} MB/s)")
    return save_path


def submit_video_task(
    api_key: str,
    api_base_url: str,
    prompt: str,
    model: str = "sora-2",
    aspect_ratio: str = "16:9",
    duration: str = "10",
    hd: bool = False,
    image_path: str = None,
    watermark: bool = False,
    private: bool = False,
    proxy: str = None
) -> dict:
    """
    提交视频生成任务
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        prompt: 视频描述文本
        model: 模型名称 (sora-2 / sora-2-pro)
        aspect_ratio: 画面比例 (16:9 / 9:16)
        duration: 视频时长 (10 / 15 / 25)
        hd: 是否高清 (仅 sora-2-pro 支持)
        image_path: 参考图片路径 (图生视频时提供)
        watermark: 是否添加水印
        private: 是否隐藏视频
        proxy: HTTP/HTTPS 代理地址 (如 http://127.0.0.1:7890)
        
    Returns:
        dict: 包含 task_id 或错误信息
    """
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    
    # 构建请求体
    payload = {
        "model": model,
        "prompt": prompt,
        "aspect_ratio": aspect_ratio,
        "duration": duration,
        "watermark": watermark,
        "private": private
    }
    
    # 仅 sora-2-pro 支持 HD
    if hd and model == "sora-2-pro":
        payload["hd"] = True
    
    # 图生视频：添加图片
    if image_path:
        if not os.path.exists(image_path):
            return {
                "success": False,
                "error": f"Image file not found: {image_path}"
            }
        
        # 将图片编码为 base64
        try:
            image_base64 = encode_image_to_base64(image_path)
            payload["image"] = image_base64
            print(f"🖼️ Image encoded: {image_path}")
        except Exception as e:
            return {
                "success": False,
                "error": f"Failed to encode image: {str(e)}"
            }
    
    mode = "图生视频" if image_path else "文生视频"
    print(f"🎬 Submitting {mode} task...")
    print(f"📝 Prompt: {prompt[:100]}{'...' if len(prompt) > 100 else ''}")
    print(f"📐 Aspect ratio: {aspect_ratio}")
    print(f"⏱️ Duration: {duration}s")
    print(f"🤖 Model: {model}")
    if hd and model == "sora-2-pro":
        print(f"📺 HD: True")
    
    try:
        session = requests.Session()
        
        # 设置代理（如果配置了）
        if proxy and proxy.strip():
            # 确保代理 URL 格式正确
            proxy_url = proxy.strip()
            if not proxy_url.startswith('http://') and not proxy_url.startswith('https://'):
                proxy_url = f"http://{proxy_url}"
            proxies = {
                'http': proxy_url,
                'https': proxy_url
            }
            session.proxies.update(proxies)
            print(f"🌐 Using proxy for API request: {proxy_url}")
        # 如果没有配置代理，使用默认网络（包括系统代理）
        
        api_url = f"{api_base_url}/v2/videos/generations"
        print(f"📤 Sending request to: {api_url}")
        
        response = session.post(
            api_url,
            headers=headers,
            json=payload,
            timeout=60
        )
        
        if response.status_code != 200:
            error_msg = f"API returned status {response.status_code}"
            try:
                error_detail = response.json()
                error_msg += f": {error_detail}"
            except:
                error_msg += f": {response.text[:200]}"
            
            return {
                "success": False,
                "error": error_msg
            }
        
        result = response.json()
        print(f"📥 Response: {result}")
        
        if "task_id" in result:
            return {
                "success": True,
                "task_id": result["task_id"]
            }
        else:
            return {
                "success": False,
                "error": f"No task_id in response: {result}"
            }
            
    except requests.exceptions.Timeout:
        return {
            "success": False,
            "error": "API request timeout (60 seconds)"
        }
    except requests.exceptions.ConnectionError as e:
        return {
            "success": False,
            "error": f"Cannot connect to API server: {api_base_url}"
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Request failed: {str(e)}"
        }


def poll_task_status(
    api_key: str,
    api_base_url: str,
    task_id: str,
    timeout: int = 600,
    poll_interval: int = 5,
    proxy: str = None
) -> dict:
    """
    轮询任务状态直到完成或超时
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        task_id: 任务 ID
        timeout: 超时时间（秒）
        poll_interval: 轮询间隔（秒）
        proxy: HTTP/HTTPS 代理地址
        
    Returns:
        dict: 包含视频 URL 或错误信息
    """
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    
    start_time = time.time()
    last_progress = -1
    last_full_log_time = 0  # 用于控制完整日志输出频率
    
    print(f"⏳ Polling task status: {task_id}")
    print(f"⏰ Timeout: {timeout}s, Poll interval: {poll_interval}s")
    print(f"[SORA2_PROGRESS]:0")  # 初始进度
    
    session = requests.Session()
    
    # 设置代理（如果配置了）
    if proxy and proxy.strip():
        proxy_url = proxy.strip()
        if not proxy_url.startswith('http://') and not proxy_url.startswith('https://'):
            proxy_url = f"http://{proxy_url}"
        proxies = {
            'http': proxy_url,
            'https': proxy_url
        }
        session.proxies.update(proxies)
        print(f"🌐 Using proxy for polling: {proxy_url}")
    # 如果没有配置代理，使用默认网络（包括系统代理）
    
    # 定义完成状态集合（支持大小写和各种变体）
    SUCCESS_STATUSES = {"completed", "success", "SUCCESS", "COMPLETED", "SUCCEED", "succeed", "done", "DONE"}
    FAILED_STATUSES = {"failed", "error", "FAILED", "ERROR", "FAILURE", "failure", "FAIL", "fail", 
                       "CANCELLED", "cancelled", "CANCELED", "canceled", "rejected", "REJECTED",
                       "CONTENT_MODERATION", "content_moderation", "moderation_failed"}
    PENDING_STATUSES = {"pending", "processing", "running", "queued", 
                        "NOT_START", "IN_PROGRESS", "PENDING", "PROCESSING", "RUNNING", "QUEUED",
                        "not_start", "in_progress", "waiting", "WAITING", "started", "STARTED"}
    
    while True:
        elapsed = time.time() - start_time
        if elapsed >= timeout:
            return {
                "success": False,
                "error": f"Task timeout after {timeout} seconds. "
                         f"For sora-2-pro model with longer videos, try increasing timeout to 1200-1800 seconds "
                         f"in Settings > Skills > Sora2 > 超时时间 (Timeout)"
            }
        
        try:
            # 查询任务状态
            api_url = f"{api_base_url}/v2/videos/generations/{task_id}"
            response = session.get(api_url, headers=headers, timeout=30)
            
            if response.status_code != 200:
                print(f"⚠️ Status query returned {response.status_code}, retrying...")
                time.sleep(poll_interval)
                continue
            
            result = response.json()
            status = result.get("status", "unknown")
            progress = result.get("progress", 0)
            
            # 处理进度值（可能带 % 符号）
            if isinstance(progress, str):
                progress = int(progress.replace('%', '').strip())
            
            # 输出进度供 TypeScript 解析
            if progress != last_progress:
                print(f"[SORA2_PROGRESS]:{progress}")
                last_progress = progress
            
            # 特殊检查：如果进度是 100% 且有视频 URL，尝试提取（无论状态如何）
            if progress >= 100:
                video_url_check = (result.get("video_url") or 
                                  result.get("url") or 
                                  result.get("output") or
                                  result.get("data", {}).get("output") or
                                  result.get("data", {}).get("video_url") or
                                  result.get("data", {}).get("url"))
                if video_url_check:
                    print(f"✅ Found video URL at 100% progress: {video_url_check[:80]}...")
                    return {
                        "success": True,
                        "video_url": video_url_check,
                        "result": result
                    }
            
            # 成功状态
            if status in SUCCESS_STATUSES:
                # 尝试多个可能的 URL 字段（包括 data.output）
                video_url = (result.get("video_url") or 
                            result.get("url") or 
                            result.get("output_url") or
                            result.get("output") or
                            result.get("result_url") or
                            result.get("data", {}).get("video_url") or
                            result.get("data", {}).get("url") or
                            result.get("data", {}).get("output") or  # API 实际返回的字段
                            result.get("data", {}).get("result"))
                
                if video_url:
                    print(f"✅ Task completed! Video URL: {video_url[:80]}...")
                    return {
                        "success": True,
                        "video_url": video_url,
                        "result": result
                    }
                else:
                    # 如果没有 URL，打印完整响应以便调试
                    print(f"⚠️ Task completed but no video URL found in response:")
                    print(f"📄 Full response: {result}")
                    return {
                        "success": False,
                        "error": f"Task completed but no video URL found. Response: {result}"
                    }
            
            # 失败状态
            elif status in FAILED_STATUSES:
                # 尝试多个可能的错误信息字段
                error = (result.get("error") or 
                        result.get("message") or 
                        result.get("error_message") or
                        result.get("fail_reason") or  # API 使用的字段
                        result.get("data", {}).get("error") or
                        result.get("data", {}).get("message") or
                        result.get("data", {}).get("fail_reason") or
                        "Unknown error")
                
                # 如果错误信息为空字符串，设置默认消息
                if not error or error.strip() == "":
                    error = f"Task failed with status: {status}"
                
                print(f"❌ Task failed: {error}")
                print(f"📄 Full response: {result}")
                
                # 检查是否是内容审核失败
                if "moderation" in str(result).lower() or "content" in str(error).lower():
                    error = f"内容审核失败 (Content Moderation): {error}"
                
                return {
                    "success": False,
                    "error": error,
                    "response": result
                }
            
            # 处理中状态
            elif status in PENDING_STATUSES:
                remaining = int(timeout - elapsed)
                status_emoji = "⏳" if status in ["NOT_START", "pending", "queued", "PENDING", "QUEUED"] else "🔄"
                print(f"{status_emoji} Status: {status}, Progress: {progress}%, Remaining: {remaining}s")
                
                # 每 60 秒打印一次完整的 API 响应，帮助调试
                current_time = time.time()
                if current_time - last_full_log_time >= 60:
                    print(f"📄 Full API response (debug): {result}")
                    last_full_log_time = current_time
            
            else:
                # 未知状态，打印详情继续轮询
                remaining = int(timeout - elapsed)
                print(f"❓ Unknown status: {status}, Progress: {progress}%, Remaining: {remaining}s")
                print(f"📄 Response: {result}")
            
            time.sleep(poll_interval)
            
        except requests.exceptions.Timeout:
            print(f"⚠️ Status query timeout, retrying...")
            time.sleep(poll_interval)
        except Exception as e:
            print(f"⚠️ Error polling status: {str(e)}, retrying...")
            time.sleep(poll_interval)


def generate_video(
    api_key: str,
    api_base_url: str,
    prompt: str,
    output_dir: str,
    model: str = "sora-2",
    aspect_ratio: str = "16:9",
    duration: str = "10",
    hd: bool = False,
    image_path: str = None,
    watermark: bool = False,
    poll_interval: int = 5,
    timeout: int = 600,
    proxy: str = ""
) -> dict:
    """
    生成视频的完整流程
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        prompt: 视频描述
        output_dir: 输出目录
        model: 模型名称
        aspect_ratio: 画面比例
        duration: 视频时长
        hd: 是否高清
        image_path: 参考图片路径
        watermark: 是否添加水印
        poll_interval: 轮询间隔
        timeout: 超时时间
        proxy: 代理地址 (用于 API 请求和下载)
        
    Returns:
        dict: 包含视频路径或错误信息
    """
    # 创建输出目录
    os.makedirs(output_dir, exist_ok=True)
    
    # Step 1: 提交任务
    submit_result = submit_video_task(
        api_key=api_key,
        api_base_url=api_base_url,
        prompt=prompt,
        model=model,
        aspect_ratio=aspect_ratio,
        duration=duration,
        hd=hd,
        image_path=image_path,
        watermark=watermark,
        proxy=proxy
    )
    
    if not submit_result["success"]:
        return {
            "success": False,
            "message": "Failed to submit task",
            "error": submit_result.get("error")
        }
    
    task_id = submit_result["task_id"]
    print(f"✅ Task submitted: {task_id}")
    
    # 输出 task_id 供 TypeScript 解析
    print(f"[SORA2_TASK_ID]:{task_id}")
    
    # Step 2: 轮询状态
    poll_result = poll_task_status(
        api_key=api_key,
        api_base_url=api_base_url,
        task_id=task_id,
        timeout=timeout,
        poll_interval=poll_interval,
        proxy=proxy
    )
    
    if not poll_result["success"]:
        return {
            "success": False,
            "message": "Task failed or timeout",
            "error": poll_result.get("error"),
            "task_id": task_id
        }
    
    video_url = poll_result["video_url"]
    
    # Step 3: 下载视频
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"video_{timestamp}.mp4"
    output_path = os.path.join(output_dir, filename)
    
    try:
        download_video(video_url, output_path, proxy=proxy)
        
        # 输出视频路径供 TypeScript 解析
        print(f"[SORA2_VIDEO]:{output_path}")
        
        return {
            "success": True,
            "message": "Video generated successfully",
            "video_path": output_path,
            "task_id": task_id,
            "video_url": video_url
        }
        
    except Exception as e:
        return {
            "success": False,
            "message": "Failed to download video",
            "error": str(e),
            "task_id": task_id,
            "video_url": video_url
        }


def main():
    """主入口函数"""
    parser = argparse.ArgumentParser(
        description="Sora2 Video Generation (Text-to-Video & Image-to-Video)",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  # 文生视频
  python inference.py --api_key YOUR_KEY --prompt "日落海滩的视频" --output_dir ./output
  
  # 图生视频
  python inference.py --api_key YOUR_KEY --prompt "让图片动起来" --image_path ./image.jpg --output_dir ./output
  
  # 使用高清模式 (sora-2-pro)
  python inference.py --api_key YOUR_KEY --prompt "城市夜景" --model sora-2-pro --hd --duration 15 --output_dir ./output
        """
    )
    
    parser.add_argument(
        "--api_key", 
        type=str, 
        required=True, 
        help="Sora2 API key"
    )
    parser.add_argument(
        "--api_base_url", 
        type=str, 
        default="https://api.bltcy.ai", 
        help="API base URL (default: https://api.bltcy.ai)"
    )
    parser.add_argument(
        "--prompt", 
        type=str, 
        required=True, 
        help="Video description prompt"
    )
    parser.add_argument(
        "--output_dir", 
        type=str, 
        required=True, 
        help="Output directory for generated videos"
    )
    parser.add_argument(
        "--model", 
        type=str, 
        default="sora-2",
        choices=["sora-2", "sora-2-pro"],
        help="Model name (default: sora-2)"
    )
    parser.add_argument(
        "--aspect_ratio", 
        type=str, 
        default="16:9",
        choices=["16:9", "9:16"],
        help="Video aspect ratio (default: 16:9)"
    )
    parser.add_argument(
        "--duration", 
        type=str, 
        default="10",
        choices=["10", "15", "25"],
        help="Video duration in seconds (default: 10)"
    )
    parser.add_argument(
        "--hd", 
        action="store_true",
        help="Enable HD mode (only for sora-2-pro)"
    )
    parser.add_argument(
        "--image_path", 
        type=str, 
        default=None,
        help="Reference image path for image-to-video mode"
    )
    parser.add_argument(
        "--watermark", 
        action="store_true",
        help="Add watermark to the video"
    )
    parser.add_argument(
        "--poll_interval", 
        type=int, 
        default=5,
        help="Task status polling interval in seconds (default: 5)"
    )
    parser.add_argument(
        "--timeout", 
        type=int, 
        default=600,
        help="Task timeout in seconds (default: 600)"
    )
    parser.add_argument(
        "--proxy", 
        type=str, 
        default="",
        help="HTTP/HTTPS proxy for downloading (e.g., http://127.0.0.1:7890)"
    )
    
    args = parser.parse_args()
    
    print("=" * 60)
    print("🎬 Sora2 Video Generator")
    print("=" * 60)
    
    mode = "Image-to-Video" if args.image_path else "Text-to-Video"
    print(f"📽️ Mode: {mode}")
    
    result = generate_video(
        api_key=args.api_key,
        api_base_url=args.api_base_url,
        prompt=args.prompt,
        output_dir=args.output_dir,
        model=args.model,
        aspect_ratio=args.aspect_ratio,
        duration=args.duration,
        hd=args.hd,
        image_path=args.image_path,
        watermark=args.watermark,
        poll_interval=args.poll_interval,
        timeout=args.timeout,
        proxy=args.proxy
    )
    
    print("=" * 60)
    
    if result["success"]:
        print(f"✅ {result['message']}")
        print(f"📁 Output: {result['video_path']}")
        sys.exit(0)
    else:
        print(f"❌ {result['message']}")
        if result.get('error'):
            print(f"🔍 Error: {result['error']}")
        if result.get('task_id'):
            print(f"📋 Task ID: {result['task_id']}")
        sys.exit(1)


if __name__ == "__main__":
    main()
