#!/usr/bin/env python3
"""
Nanobanana-Edit Image-to-Image Inference Script
基于参考图片进行生成式编辑

调用 Nano-banana Edit API 进行图生图
支持同步和异步两种模式

API 文档: 
- 同步: https://gpt-best.apifox.cn/api-341817449
- 异步: https://gpt-best.apifox.cn/api-339685644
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
    将图片编码为 base64
    
    Args:
        image_path: 图片路径
        
    Returns:
        base64 编码的字符串
    """
    with open(image_path, "rb") as f:
        return base64.b64encode(f.read()).decode("utf-8")


def get_image_mime_type(image_path: str) -> str:
    """
    根据文件扩展名获取 MIME 类型
    
    Args:
        image_path: 图片路径
        
    Returns:
        MIME 类型字符串
    """
    ext = Path(image_path).suffix.lower()
    mime_types = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif"
    }
    return mime_types.get(ext, "image/png")


def download_image(url: str, save_path: str) -> str:
    """
    下载图片并保存到本地
    
    Args:
        url: 图片 URL
        save_path: 保存路径
        
    Returns:
        保存的文件路径
    """
    session = requests.Session()
    session.trust_env = False  # 禁用代理
    
    response = session.get(url, timeout=120)
    response.raise_for_status()
    
    with open(save_path, 'wb') as f:
        f.write(response.content)
    
    return save_path


def save_base64_image(b64_data: str, save_path: str) -> str:
    """
    将 base64 图片数据保存到本地
    
    Args:
        b64_data: base64 编码的图片数据
        save_path: 保存路径
        
    Returns:
        保存的文件路径
    """
    image_data = base64.b64decode(b64_data)
    with open(save_path, 'wb') as f:
        f.write(image_data)
    return save_path


def submit_async_edit_task(
    api_key: str,
    api_base_url: str,
    image_path: str,
    prompt: str,
    model: str = "nano-banana",
    mask_path: str = None
) -> dict:
    """
    提交异步图像编辑任务
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        image_path: 原始图片路径
        prompt: 编辑指令
        model: 模型名称
        mask_path: 可选的遮罩图片路径
        
    Returns:
        dict: 包含 success 和 task_id 或 error
    """
    headers = {
        "Authorization": f"Bearer {api_key}"
    }
    
    files_to_close = []
    
    try:
        session = requests.Session()
        session.trust_env = False
        
        # 异步模式：添加 async=true 参数
        api_url = f"{api_base_url}/v1/images/edits?async=true"
        print(f"📤 Submitting async edit task to: {api_url}")
        
        # 准备文件数据 (multipart/form-data)
        image_file = open(image_path, "rb")
        files_to_close.append(image_file)
        
        files = {
            "image": (
                os.path.basename(image_path),
                image_file,
                get_image_mime_type(image_path)
            )
        }
        
        # 如果有遮罩图片
        if mask_path and os.path.exists(mask_path):
            mask_file = open(mask_path, "rb")
            files_to_close.append(mask_file)
            files["mask"] = (
                os.path.basename(mask_path),
                mask_file,
                "image/png"
            )
            print(f"🎭 Using mask: {mask_path}")
        
        # 准备表单数据
        data = {
            "prompt": prompt,
            "model": model
        }
        
        response = session.post(
            api_url,
            headers=headers,
            files=files,
            data=data,
            timeout=60
        )
        
        # 关闭所有打开的文件
        for f in files_to_close:
            f.close()
        files_to_close = []
        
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
        
        # 解析 task_id - API 返回格式可能是 {"code": "0", "data": "task_id"} 或 {"task_id": "xxx"}
        task_id = None
        if "data" in result and isinstance(result["data"], str):
            task_id = result["data"]
        elif "task_id" in result:
            task_id = result["task_id"]
        
        if task_id:
            return {
                "success": True,
                "task_id": task_id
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
    finally:
        # 确保关闭所有文件
        for f in files_to_close:
            try:
                f.close()
            except:
                pass


def extract_image_data(result: dict) -> list:
    """
    从 API 响应中提取图像数据
    
    API 响应结构可能有多种形式:
    1. result['data'] 直接是图像数组
    2. result['data']['data'] 是图像数组
    3. result['data']['data']['data'] 是图像数组 (深度嵌套)
    
    Returns:
        图像数据数组，如果没找到返回空列表
    """
    if not result:
        return []
    
    try:
        # 路径 1: result['data']['data']['data'] (最深嵌套 - API 实际返回的格式)
        try:
            nested_data = result.get('data', {}).get('data', {}).get('data', [])
            if isinstance(nested_data, list) and len(nested_data) > 0:
                if isinstance(nested_data[0], dict) and ('url' in nested_data[0] or 'b64_json' in nested_data[0]):
                    return nested_data
        except (TypeError, AttributeError, KeyError):
            pass
        
        # 路径 2: result['data']['data'] 
        try:
            mid_data = result.get('data', {}).get('data', [])
            if isinstance(mid_data, list) and len(mid_data) > 0:
                if isinstance(mid_data[0], dict) and ('url' in mid_data[0] or 'b64_json' in mid_data[0]):
                    return mid_data
            elif isinstance(mid_data, dict) and ('url' in mid_data or 'b64_json' in mid_data):
                return [mid_data]
        except (TypeError, AttributeError, KeyError):
            pass
        
        # 路径 3: result['data']
        try:
            top_data = result.get('data', [])
            if isinstance(top_data, list) and len(top_data) > 0:
                if isinstance(top_data[0], dict) and ('url' in top_data[0] or 'b64_json' in top_data[0]):
                    return top_data
            elif isinstance(top_data, dict) and ('url' in top_data or 'b64_json' in top_data):
                return [top_data]
        except (TypeError, AttributeError, KeyError):
            pass
        
        # 路径 4: result 直接是列表
        if isinstance(result, list) and len(result) > 0:
            if isinstance(result[0], dict) and ('url' in result[0] or 'b64_json' in result[0]):
                return result
                
    except Exception as e:
        print(f"⚠️ Error extracting image data: {str(e)}")
    
    return []


def poll_task_status(
    api_key: str,
    api_base_url: str,
    task_id: str,
    timeout: int = 300,
    poll_interval: int = 3
) -> dict:
    """
    轮询任务状态直到完成或超时
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        task_id: 任务 ID
        timeout: 超时时间（秒）
        poll_interval: 轮询间隔（秒）
        
    Returns:
        dict: 包含 success 和图像数据或 error
    """
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    
    start_time = time.time()
    last_progress = -1
    
    print(f"⏳ Polling task status: {task_id}")
    print(f"⏰ Timeout: {timeout}s, Poll interval: {poll_interval}s")
    print(f"[NANOBANANA_EDIT_PROGRESS]:0")  # 初始进度
    
    session = requests.Session()
    session.trust_env = False
    
    # 定义状态集合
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
                         f"Try increasing timeout in Settings > Skills > Nanobanana-Edit"
            }
        
        try:
            # 查询任务状态
            api_url = f"{api_base_url}/v1/images/tasks/{task_id}"
            response = session.get(api_url, headers=headers, timeout=30)
            
            if response.status_code != 200:
                print(f"⚠️ Status query returned {response.status_code}, retrying...")
                time.sleep(poll_interval)
                continue
            
            result = response.json()
            
            # 获取状态和进度
            # 响应结构: {"code": "success", "data": {"status": "...", "progress": "...", "data": {...}}}
            task_data = result.get("data", result)
            if isinstance(task_data, dict):
                status = task_data.get("status", "unknown")
                progress = task_data.get("progress", 0)
            else:
                status = result.get("status", "unknown")
                progress = result.get("progress", 0)
            
            # 处理进度值（可能带 % 符号）
            if isinstance(progress, str):
                progress = int(progress.replace('%', '').strip())
            
            # 输出进度供 TypeScript 解析
            if progress != last_progress:
                print(f"[NANOBANANA_EDIT_PROGRESS]:{progress}")
                last_progress = progress
            
            # 尝试提取图像数据（使用统一的提取函数）
            image_data = extract_image_data(result)
            
            if image_data:
                print(f"✅ Task completed! Found {len(image_data)} image(s)")
                print(f"🔗 Image URL: {image_data[0].get('url', 'N/A')[:80]}...")
                return {
                    "success": True,
                    "data": image_data,
                    "result": result
                }
            
            # 成功状态但没找到图像数据
            if status in SUCCESS_STATUSES:
                # 再次尝试提取（可能是新的响应格式）
                image_data = extract_image_data(result)
                if image_data:
                    print(f"✅ Task completed! Found {len(image_data)} image(s) on retry")
                    return {
                        "success": True,
                        "data": image_data,
                        "result": result
                    }
                
                print(f"⚠️ Task completed but no image data found in response:")
                print(f"📄 Full response: {result}")
                return {
                    "success": False,
                    "error": f"Task completed but no image data found. Response: {result}"
                }
            
            # 失败状态
            elif status in FAILED_STATUSES:
                error = (task_data.get("error") if isinstance(task_data, dict) else None) or \
                        result.get("error") or \
                        result.get("message") or \
                        "Unknown error"
                
                if not error or error.strip() == "":
                    error = f"Task failed with status: {status}"
                
                print(f"❌ Task failed: {error}")
                print(f"📄 Full response: {result}")
                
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


def edit_image_async(
    api_key: str,
    api_base_url: str,
    image_path: str,
    prompt: str,
    output_dir: str,
    model: str = "nano-banana",
    mask_path: str = None,
    response_format: str = "url",
    poll_interval: int = 3,
    timeout: int = 300
) -> dict:
    """
    异步模式编辑图片
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        image_path: 原始图片路径
        prompt: 编辑指令描述
        output_dir: 输出目录
        model: 模型名称
        mask_path: 可选的遮罩图片路径
        response_format: 返回格式
        poll_interval: 轮询间隔
        timeout: 超时时间
        
    Returns:
        dict: 包含 success, message, output_path 等信息
    """
    # 验证图片文件
    if not os.path.exists(image_path):
        return {
            "success": False,
            "message": f"Image file not found: {image_path}",
            "error": "File not found"
        }
    
    # 创建输出目录
    os.makedirs(output_dir, exist_ok=True)
    
    print(f"🎨 Editing image with Nanobanana-Edit (Async Mode)...")
    print(f"📷 Source image: {image_path}")
    print(f"📝 Prompt: {prompt[:100]}{'...' if len(prompt) > 100 else ''}")
    print(f"🤖 Model: {model}")
    print(f"🌐 API: {api_base_url}")
    
    # Step 1: 提交异步任务
    submit_result = submit_async_edit_task(
        api_key=api_key,
        api_base_url=api_base_url,
        image_path=image_path,
        prompt=prompt,
        model=model,
        mask_path=mask_path
    )
    
    if not submit_result["success"]:
        return {
            "success": False,
            "message": "Failed to submit async task",
            "error": submit_result.get("error")
        }
    
    task_id = submit_result["task_id"]
    print(f"✅ Task submitted: {task_id}")
    print(f"[NANOBANANA_EDIT_TASK_ID]:{task_id}")
    
    # Step 2: 轮询任务状态
    poll_result = poll_task_status(
        api_key=api_key,
        api_base_url=api_base_url,
        task_id=task_id,
        timeout=timeout,
        poll_interval=poll_interval
    )
    
    if not poll_result["success"]:
        return {
            "success": False,
            "message": "Task failed or timeout",
            "error": poll_result.get("error"),
            "task_id": task_id
        }
    
    # Step 3: 处理图像数据
    image_data_list = poll_result.get("data", [])
    if not image_data_list or len(image_data_list) == 0:
        return {
            "success": False,
            "message": "No image data in response",
            "error": "Empty image data",
            "task_id": task_id
        }
    
    image_data = image_data_list[0]
    
    # 生成输出文件名
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"edited_{timestamp}.png"
    output_path = os.path.join(output_dir, filename)
    
    try:
        if "url" in image_data:
            # 下载图片
            image_url = image_data["url"]
            print(f"🔗 Image URL: {image_url[:100]}...")
            print(f"⬇️ Downloading image...")
            
            download_image(image_url, output_path)
            print(f"✅ Image downloaded: {output_path}")
            
        elif "b64_json" in image_data:
            # 保存 base64 图片
            print(f"💾 Saving base64 image...")
            save_base64_image(image_data["b64_json"], output_path)
            print(f"✅ Image saved: {output_path}")
            
        else:
            return {
                "success": False,
                "message": "Unexpected response format - no url or b64_json found",
                "error": str(image_data),
                "task_id": task_id
            }
        
        # 输出特殊标记供 TypeScript 解析
        print(f"[NANOBANANA_EDIT_OUTPUT_IMAGE]:{output_path}")
        
        # 返回修订后的 prompt（如果有）
        revised_prompt = image_data.get("revised_prompt", "")
        if revised_prompt:
            print(f"📝 Revised prompt: {revised_prompt}")
        
        return {
            "success": True,
            "message": "Image edited successfully",
            "output_path": output_path,
            "revised_prompt": revised_prompt,
            "task_id": task_id
        }
        
    except Exception as e:
        return {
            "success": False,
            "message": f"Failed to save image: {str(e)}",
            "error": str(e),
            "task_id": task_id
        }


def edit_image_sync(
    api_key: str,
    api_base_url: str,
    image_path: str,
    prompt: str,
    output_dir: str,
    model: str = "nano-banana",
    mask_path: str = None,
    response_format: str = "url"
) -> dict:
    """
    同步模式编辑图片（原有逻辑）
    
    Args:
        api_key: API 密钥
        api_base_url: API 基础 URL
        image_path: 原始图片路径
        prompt: 编辑指令描述
        output_dir: 输出目录
        model: 模型名称
        mask_path: 可选的遮罩图片路径
        response_format: 返回格式
        
    Returns:
        dict: 包含 success, message, output_path 等信息
    """
    # 验证图片文件
    if not os.path.exists(image_path):
        return {
            "success": False,
            "message": f"Image file not found: {image_path}",
            "error": "File not found"
        }
    
    # 创建输出目录
    os.makedirs(output_dir, exist_ok=True)
    
    print(f"🎨 Editing image with Nanobanana-Edit (Sync Mode)...")
    print(f"📷 Source image: {image_path}")
    print(f"📝 Prompt: {prompt[:100]}{'...' if len(prompt) > 100 else ''}")
    print(f"🤖 Model: {model}")
    print(f"🌐 API: {api_base_url}")
    
    # 打开文件用于上传
    files_to_close = []
    
    try:
        session = requests.Session()
        session.trust_env = False  # 禁用代理
        
        api_url = f"{api_base_url}/v1/images/edits"
        print(f"📤 Sending request to: {api_url}")
        
        # 准备请求头
        headers = {
            "Authorization": f"Bearer {api_key}"
        }
        
        # 准备文件数据 (multipart/form-data)
        image_file = open(image_path, "rb")
        files_to_close.append(image_file)
        
        files = {
            "image": (
                os.path.basename(image_path),
                image_file,
                get_image_mime_type(image_path)
            )
        }
        
        # 如果有遮罩图片
        if mask_path and os.path.exists(mask_path):
            mask_file = open(mask_path, "rb")
            files_to_close.append(mask_file)
            files["mask"] = (
                os.path.basename(mask_path),
                mask_file,
                "image/png"
            )
            print(f"🎭 Using mask: {mask_path}")
        
        # 准备表单数据
        data = {
            "prompt": prompt,
            "model": model,
            "response_format": response_format
        }
        
        # 发送请求
        response = session.post(
            api_url,
            headers=headers,
            files=files,
            data=data,
            timeout=180  # 3分钟超时
        )
        
        # 关闭所有打开的文件
        for f in files_to_close:
            f.close()
        files_to_close = []
        
        # 检查响应状态
        if response.status_code != 200:
            error_msg = f"API returned status {response.status_code}"
            try:
                error_detail = response.json()
                error_msg += f": {error_detail}"
            except:
                error_msg += f": {response.text[:200]}"
            
            return {
                "success": False,
                "message": error_msg,
                "error": error_msg
            }
        
        result = response.json()
        print(f"📥 Received response: {str(result)[:200]}...")
        
        # 处理响应
        if "data" in result and len(result["data"]) > 0:
            image_data = result["data"][0]
            
            # 生成输出文件名
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            filename = f"edited_{timestamp}.png"
            output_path = os.path.join(output_dir, filename)
            
            if response_format == "url" and "url" in image_data:
                # 下载图片
                image_url = image_data["url"]
                print(f"🔗 Image URL: {image_url[:100]}...")
                print(f"⬇️ Downloading image...")
                
                download_image(image_url, output_path)
                print(f"✅ Image downloaded: {output_path}")
                
            elif "b64_json" in image_data:
                # 保存 base64 图片
                print(f"💾 Saving base64 image...")
                save_base64_image(image_data["b64_json"], output_path)
                print(f"✅ Image saved: {output_path}")
                
            else:
                return {
                    "success": False,
                    "message": "Unexpected response format - no url or b64_json found",
                    "error": str(result)
                }
            
            # 输出特殊标记供 TypeScript 解析
            print(f"[NANOBANANA_EDIT_OUTPUT_IMAGE]:{output_path}")
            
            # 返回修订后的 prompt（如果有）
            revised_prompt = image_data.get("revised_prompt", "")
            if revised_prompt:
                print(f"📝 Revised prompt: {revised_prompt}")
            
            return {
                "success": True,
                "message": "Image edited successfully",
                "output_path": output_path,
                "revised_prompt": revised_prompt
            }
        else:
            error_msg = "No image data in response"
            if "error" in result:
                error_msg = f"API Error: {result['error']}"
            
            return {
                "success": False,
                "message": error_msg,
                "error": str(result)
            }
            
    except requests.exceptions.Timeout:
        return {
            "success": False,
            "message": "API request timeout (180 seconds)",
            "error": "Request timeout"
        }
    except requests.exceptions.ConnectionError as e:
        return {
            "success": False,
            "message": f"Cannot connect to API server: {api_base_url}",
            "error": str(e)
        }
    except requests.exceptions.RequestException as e:
        return {
            "success": False,
            "message": f"API request failed: {str(e)}",
            "error": str(e)
        }
    except Exception as e:
        return {
            "success": False,
            "message": f"Error: {str(e)}",
            "error": str(e)
        }
    finally:
        # 确保关闭所有文件
        for f in files_to_close:
            try:
                f.close()
            except:
                pass


def main():
    """主入口函数"""
    parser = argparse.ArgumentParser(
        description="Nanobanana-Edit Image-to-Image Generation",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  # 异步模式（默认）
  python inference.py --api_key YOUR_KEY --image ./photo.jpg --prompt "把背景换成森林" --output_dir ./output
  
  # 同步模式
  python inference.py --api_key YOUR_KEY --image ./cat.png --prompt "给猫戴上帽子" --output_dir ./output --no_async
  
  # 自定义轮询参数
  python inference.py --api_key YOUR_KEY --image ./photo.jpg --prompt "增加亮度" --output_dir ./output --poll_interval 5 --timeout 600
        """
    )
    
    parser.add_argument(
        "--api_key", 
        type=str, 
        required=True, 
        help="Nano-banana API key"
    )
    parser.add_argument(
        "--api_base_url", 
        type=str, 
        default="https://api.bltcy.ai", 
        help="API base URL (default: https://api.bltcy.ai)"
    )
    parser.add_argument(
        "--image", 
        type=str, 
        required=True, 
        help="Source image path to edit"
    )
    parser.add_argument(
        "--prompt", 
        type=str, 
        required=True, 
        help="Edit instruction prompt"
    )
    parser.add_argument(
        "--output_dir", 
        type=str, 
        required=True, 
        help="Output directory for edited images"
    )
    parser.add_argument(
        "--model", 
        type=str, 
        default="nano-banana",
        choices=["nano-banana", "nano-banana-hd"],
        help="Model name (default: nano-banana)"
    )
    parser.add_argument(
        "--mask", 
        type=str, 
        default=None,
        help="Optional mask image path (PNG format, transparent area = edit area)"
    )
    parser.add_argument(
        "--response_format", 
        type=str, 
        default="url",
        choices=["url", "b64_json"],
        help="Response format (default: url)"
    )
    # 异步模式参数
    parser.add_argument(
        "--no_async",
        action="store_true",
        help="Disable async mode, use sync mode instead"
    )
    parser.add_argument(
        "--poll_interval",
        type=int,
        default=3,
        help="Task status polling interval in seconds (default: 3)"
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=300,
        help="Task timeout in seconds (default: 300)"
    )
    
    args = parser.parse_args()
    
    print("=" * 60)
    print("🖌️ Nanobanana-Edit Image-to-Image Editor")
    mode = "Sync" if args.no_async else "Async"
    print(f"📡 Mode: {mode}")
    print("=" * 60)
    
    if args.no_async:
        # 同步模式
        result = edit_image_sync(
            api_key=args.api_key,
            api_base_url=args.api_base_url,
            image_path=args.image,
            prompt=args.prompt,
            output_dir=args.output_dir,
            model=args.model,
            mask_path=args.mask,
            response_format=args.response_format
        )
    else:
        # 异步模式
        result = edit_image_async(
            api_key=args.api_key,
            api_base_url=args.api_base_url,
            image_path=args.image,
            prompt=args.prompt,
            output_dir=args.output_dir,
            model=args.model,
            mask_path=args.mask,
            response_format=args.response_format,
            poll_interval=args.poll_interval,
            timeout=args.timeout
        )
    
    print("=" * 60)
    
    if result["success"]:
        print(f"✅ {result['message']}")
        print(f"📁 Output: {result['output_path']}")
        if result.get('revised_prompt'):
            print(f"📝 Revised prompt: {result['revised_prompt']}")
        if result.get('task_id'):
            print(f"📋 Task ID: {result['task_id']}")
        sys.exit(0)
    else:
        print(f"❌ {result['message']}")
        if result.get('error'):
            print(f"🔍 Error details: {result['error']}")
        if result.get('task_id'):
            print(f"📋 Task ID: {result['task_id']}")
        sys.exit(1)


if __name__ == "__main__":
    main()
