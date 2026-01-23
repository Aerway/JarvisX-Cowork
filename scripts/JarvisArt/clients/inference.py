import os
import json
import base64
import random
import shutil
from utils.system_prompt import SHORT_SYSTEM_PROMPT_WITH_THINKING
from utils.lua_converter import LuaConverter
from utils.image_converter import ImageFormatConverter, check_and_convert_image
import requests
from openai import OpenAI
import re
import sys
from tools.lua2lrt import lua_to_lrtemplate

def extract_json_from_answer(answer):
    """
    Extract configuration data from the answer string and convert to JSON
    Args:
        answer (str): The answer string containing configuration data
    Returns:
        list: List with exactly one configuration object
    """
    import ast
    import re
    
    def find_complete_dict(text, start_pos=0):
        """Find complete dictionary, handling nested cases"""
        brace_count = 0
        start_found = False
        start_idx = 0
        
        for i in range(start_pos, len(text)):
            char = text[i]
            if char == '{':
                if not start_found:
                    start_idx = i
                    start_found = True
                brace_count += 1
            elif char == '}':
                brace_count -= 1
                if brace_count == 0 and start_found:
                    return text[start_idx:i+1]
        
        return None
    
    # Method 1: Find complete dictionary structure
    dict_start = answer.find('{')
    if dict_start != -1:
        complete_dict_str = find_complete_dict(answer, dict_start)
        if complete_dict_str:
            try:
                config_dict = ast.literal_eval(complete_dict_str)
                if isinstance(config_dict, dict) and len(config_dict) > 0:
                    return [config_dict]
            except Exception as e:
                print(f"⚠️ Failed to parse complete dict: {str(e)[:100]}...")
    
    # Method 2: Fallback to original method (if new method fails)
    
    # Find Python dict pattern in answer
    # Look for patterns like "{'key': value, ...}"
    dict_pattern = r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}'
    
    matches = re.findall(dict_pattern, answer, re.DOTALL)
    
    # Find the largest match
    largest_match = None
    largest_size = 0
    
    for match in matches:
        try:
            # Try to parse as Python dict using ast.literal_eval
            config_dict = ast.literal_eval(match)
            
            if isinstance(config_dict, dict) and len(config_dict) > largest_size:
                largest_match = config_dict
                largest_size = len(config_dict)
        except Exception as e:
            print(f"⚠️ Failed to parse dict: {str(e)[:50]}...")
            continue
    
    if largest_match:
        return [largest_match]
    
    print("❌ No valid configuration data found in answer")
    return []

def json_to_lua(json_data, save_folder, filepath="config.lua"):
    """
    Convert JSON data to Lua format and save to file
    Args:
        json_data (dict or str): JSON data to convert
        save_folder (str): Folder to save the Lua file
        filename (str): Filename for the Lua file
    Returns:
        tuple: (file_path, error_message)
    """
    try:
        # Ensure save folder exists
        os.makedirs(save_folder, exist_ok=True)
        
        # Parse JSON if it's a string
        if isinstance(json_data, str):
            try:
                json_obj = json.loads(json_data)
            except:
                return None, f"Error parsing JSON: Invalid JSON format"
        else:
            json_obj = json_data
        
        
        # Convert to Lua format using LuaConverter
        try:
            lua_content = LuaConverter.to_lua(json_obj)
            with open(filepath, "w", encoding="utf-8") as f:
                f.write('return %s' % lua_content)
            
            return filepath, None
        except Exception as e:
            return None, f"Error writing Lua file: {str(e)}"
    
    except Exception as e:
        return None, f"Error in json_to_lua: {str(e)}"

# API client class, used to replace ChatModel
class APIClient:
    def __init__(self, api_endpoint, api_port, model_name="qwen2_vl", api_key="0"):
        """
        Initialize API client
        Args:
            api_endpoint (str): API server address
            api_port (int): API server port
            model_name (str): Model name
            api_key (str): API key
        """
        self.model_name = model_name
        self.api_endpoint = api_endpoint
        self.api_port = api_port
        self.api_connected = False
        
        try:
            import httpx
            # 创建禁用代理的 httpx 客户端
            # 使用空字典明确禁用所有代理
            http_client = httpx.Client(
                transport=httpx.HTTPTransport(proxy=None),
                timeout=30.0
            )

            self.client = OpenAI(
                api_key=api_key,
                base_url=f"http://{api_endpoint}:{api_port}/v1",
                timeout=30.0,  # Increase timeout to 30 seconds
                http_client=http_client
            )
            
            # Test API connection (non-blocking)
            try:
                self.api_connected = True
            except Exception as e:
                print(f"⚠️ API connection test failed: {str(e)}")
                self.api_connected = False
                
        except Exception as e:
            print(f"❌ API client initialization failed: {str(e)}")
            print("⚠️ Program will continue to start, but API functionality is unavailable")
            self.client = None
            self.api_connected = False
    
    def chat(self, messages, system=None, images=None, **kwargs):
        """
        Chat with model via API
        
        Args:
            messages (list): Message list
            system (str): System prompt
            images (list): Image path list
            **kwargs: Other parameters
            
        Returns:
            list: List containing Response objects
        """
        try:
            # Prepare message format
            formatted_messages = []
            
            # Add system message
            if system:
                formatted_messages.append({
                    "role": "system",
                    "content": system
                })
            
            # Process user messages and images
            for msg in messages:
                if images and msg["role"] == "user":
                    # If there are images, add them to user message
                    content = []
                    
                    # Add images
                    for img_path in images:
                        # 获取正确的 MIME 类型
                        mime_type = ImageFormatConverter.get_mime_type(img_path)
                        
                        # Read and encode image
                        with open(img_path, "rb") as img_file:
                            img_base64 = base64.b64encode(img_file.read()).decode("utf-8")
                        
                        content.append({
                            "type": "image_url",
                            "image_url": {
                                "url": f"data:{mime_type};base64,{img_base64}"
                            }
                        })
                    
                    # Add text
                    content.append({
                        "type": "text",
                        "text": msg["content"]
                    })
                    
                    formatted_messages.append({
                        "role": msg["role"],
                        "content": content
                    })
                else:
                    # Regular text message
                    formatted_messages.append(msg)
            
            # Call API
            response = self.client.chat.completions.create(
                model=self.model_name,
                messages=formatted_messages,
                stream=False,
                timeout=180,  # Increase timeout
                **kwargs
            )
            
            # Create Response object for compatibility with existing code
            class Response:
                def __init__(self, text):
                    self.response_text = text
            
            # Return list containing Response object
            return [Response(response.choices[0].message.content)]
        
        except Exception as e:
            print(f"❌ API call failed: {str(e)}")
            return [Response(f"Error occurred during API call: {str(e)}")]

def process_with_local_lightroom_api(image_path, lua_path, task_id, output_dir=None, api_url="http://localhost:7777"):
    """
    调用本地 Lightroom API 处理图片
    返回: (success, output_path_or_error, catalog_path_or_none)
    - output_path: 导出后的 JPG 图片路径（用于 UI 显示）
    - catalog_path: Lightroom Catalog 中的图片路径（用于跳转 Lightroom）
    """
    from pathlib import Path
    
    request_data = {
        "photo_path": str(Path(image_path).absolute()),
        "xmp_path": str(Path(lua_path).absolute()),
        "task_id": str(task_id)
    }
    if output_dir:
        request_data["output_dir"] = str(Path(output_dir).absolute())
    
    print(f"📤 Lightroom API: {request_data['photo_path']}")
    
    try:
        session = requests.Session()
        session.trust_env = False  # 禁用代理
        response = session.post(api_url, json=request_data, timeout=120)
        result = response.json()
        
        if result.get("status") == "success":
            output_path = result.get("output_path")
            catalog_path = result.get("catalog_path")  # Lightroom Catalog 中的图片路径
            if output_path and os.path.exists(output_path):
                print(f"✅ Output: {output_path}")
                print(f"📂 Catalog: {catalog_path}")
                return True, output_path, catalog_path
            return False, f"Output file not found: {output_path}", None
        else:
            error = result.get("error", "Unknown error")
            print(f"❌ {error}")
            return False, error, None
            
    except requests.exceptions.ConnectionError:
        return False, "Cannot connect to Lightroom API (is lrc_api_server.py running?)", None
    except Exception as e:
        return False, str(e), None

def get_llm_response_with_custom_prompt(image_path, user_prompt, chat_model, lua_name, use_lightroom=False, output_dir=None, lightroom_api_url="http://localhost:7777"):
    """
    Get response from JarvisArt model using API client and optionally process with Lightroom
    Args:
        image_path (str): Path to the input image
        user_prompt (str): User-defined prompt for analysis
        chat_model (APIClient): Instance of the API client
        lua_name (str): Path to save the Lua configuration file
        use_lightroom (bool): Whether to process with local Lightroom API
        output_dir (str): Optional output directory for processed images
    Returns:
        str: Complete response from the model
    """
    try:
        # ==================== 图片格式检测与转换 ====================
        # 
        # JarvisArt 工作流程涉及两个系统，各有不同的格式要求：
        # 1. VLM 远程服务器（图片分析）：只支持 jpg/png
        # 2. Lightroom（图片处理）：支持 jpg/jpeg/raw 等，不支持 png
        #
        # 最佳策略：统一转换为 JPG，因为 JPG 同时被两个系统支持
        # ================================================================
        
        original_image_path = image_path  # 保存原始路径用于日志
        format_info = ImageFormatConverter.get_format_info(image_path)
        original_ext = format_info["extension"]
        
        # 检查是否需要转换（不被 VLM 或 Lightroom 支持）
        needs_conversion = (
            not ImageFormatConverter.is_vlm_supported(image_path) or
            not ImageFormatConverter.is_lightroom_supported(image_path)
        )
        
        if needs_conversion:
            if ImageFormatConverter.is_convertible(image_path):
                # 格式可转换
                reasons = []
                if not ImageFormatConverter.is_vlm_supported(image_path):
                    reasons.append("VLM 服务器 / VLM server")
                if not ImageFormatConverter.is_lightroom_supported(image_path):
                    reasons.append("Lightroom")
                
                print(f"⚠️ 图片格式 '{original_ext}' 不被以下系统直接支持:")
                print(f"   Image format '{original_ext}' is not directly supported by:")
                for r in reasons:
                    print(f"   - {r}")
                print(f"🔄 正在自动转换为 JPG 格式（同时兼容 VLM 和 Lightroom）...")
                print(f"   Auto-converting to JPG format (compatible with both VLM and Lightroom)...")
                
                # 确定转换输出目录
                convert_output_dir = output_dir if output_dir else os.path.dirname(image_path)
                
                success, result = ImageFormatConverter.convert_to_jpg(image_path, convert_output_dir)
                
                if success:
                    image_path = result  # 使用转换后的图片路径
                    print(f"✅ 使用转换后的图片 / Now using converted image: {image_path}")
                else:
                    # 转换失败，返回错误信息
                    error_msg = ImageFormatConverter.get_error_message(
                        "conversion_failed", 
                        f"{original_ext} - {result}"
                    )
                    print(error_msg)
                    return error_msg
            else:
                # 格式不支持且无法转换
                error_msg = ImageFormatConverter.get_error_message("unsupported", original_ext)
                print(error_msg)
                return error_msg
        else:
            print(f"✅ 图片格式支持 / Image format supported: {original_ext}")
            print(f"   VLM: ✓  Lightroom: ✓")
        # ==================== 格式检测结束 ====================
        
        # Prepare message format according to training format
        messages = [
            {
                "role": "user",
                "content": str(user_prompt)  # User prompt
            }
        ]

        # Prepare image input
        images = [image_path] if image_path else None

        # Use API client for inference
        responses = chat_model.chat(
            messages=messages,
            system=system_prompt,  # System prompt
            images=images,  # Image input
        )

        answer_match = re.search(r'<answer>(.*?)</answer>', responses[0].response_text, re.DOTALL)
        answer_content = answer_match.group(1).strip()
        json_objects = extract_json_from_answer(answer_content)
        _, error = json_to_lua(json_objects[0], os.path.dirname(image_path), lua_name)

        if error:
            return f"Error converting JSON to Lua: {error}"

        # Process with local Lightroom API if enabled
        if use_lightroom and os.path.exists(lua_name):
            try:
                print("🔄 Processing image with local Lightroom API...")
                
                # 生成唯一的 task_id
                import uuid
                task_id = str(uuid.uuid4())
                
                # 确定输出目录：如果指定了 output_dir，在其下创建 processed 子目录
                processed_output_dir = None
                if output_dir:
                    processed_output_dir = os.path.join(output_dir, "processed")
                    os.makedirs(processed_output_dir, exist_ok=True)
                
                # 调用本地 Lightroom API，传递输出目录
                success, result, catalog_path = process_with_local_lightroom_api(
                    image_path=image_path,
                    lua_path=lua_name,  # 直接传递 lua 文件,API 服务器支持
                    task_id=task_id,
                    output_dir=processed_output_dir,  # API 服务器会将图片复制到此目录
                    api_url=lightroom_api_url  # 使用传入的 API URL
                )
                
                if success:
                    # result 是处理后的图片路径（已经在指定目录中）
                    processed_image = result
                    
                    if os.path.exists(processed_image):
                        print(f"✅ Processed image saved: {processed_image}")
                        # 输出特殊标记，供 jarvisart-skill.ts 解析
                        # OUTPUT_IMAGE: 导出后的 JPG 图片（用于 UI 显示）
                        print(f"[JARVISART_OUTPUT_IMAGE]:{processed_image}")
                        # CATALOG_IMAGE: Lightroom Catalog 中的图片（用于跳转 Lightroom）
                        if catalog_path and os.path.exists(catalog_path):
                            print(f"[JARVISART_CATALOG_IMAGE]:{catalog_path}")
                    else:
                        print(f"⚠️ Processed image not found: {processed_image}")
                else:
                    print(f"⚠️ Lightroom processing failed: {result}")
                    
            except Exception as e:
                print(f"⚠️ Lightroom processing error: {e}")

        # Extract response text
        if responses and len(responses) > 0:
            return str(responses[0].response_text)
        else:
            return "Model did not return a valid response"

    except Exception as e:
        return f"Error occurred during inference: {str(e)}"

# Avatar file path configuration
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
USER_AVATAR_PATH = os.path.join(SCRIPT_DIR, "assets", "user_avatar.svg")
AI_AVATAR_PATH = os.path.join(SCRIPT_DIR, "assets", "ai_avatar.svg")

# System prompt - pre-designed system prompt
system_prompt = SHORT_SYSTEM_PROMPT_WITH_THINKING

# Default user prompt
DEFAULT_USER_PROMPT = "I want a dreamy, romantic sunset vibe with soft, warm colors and gentle glow."



if __name__ == "__main__":
    import argparse
    
    # Argument parser for command line arguments
    parser = argparse.ArgumentParser(description="JarvisArt Inference Script")
    parser.add_argument("--api_endpoint", type=str, default="10.26.62.140", help="API server address")
    parser.add_argument("--api_port", type=int, default=8002, help="API server port")
    parser.add_argument("--model_name", type=str, default="qwen2_vl", help="Model name")
    parser.add_argument("--api_key", type=str, default="0", help="API key (if required)")
    parser.add_argument("--image_path", type=str, default="./input/before.jpg", help="Path to the input image")
    parser.add_argument("--user_prompt", type=str, default=None, help="Custom user prompt for image editing")
    parser.add_argument("--output_dir", type=str, default=None, help="Output directory for processed images")
    parser.add_argument("--lightroom_api_host", type=str, default="localhost", help="Lightroom API server host")
    parser.add_argument("--lightroom_api_port", type=int, default=7777, help="Lightroom API server port")
    
    args = parser.parse_args()
    

    chat_model = APIClient(
        api_endpoint=args.api_endpoint,
        api_port=args.api_port,
        model_name=args.model_name,
        api_key=args.api_key
    )

    # 构建 Lightroom API URL
    lightroom_api_url = f"http://{args.lightroom_api_host}:{args.lightroom_api_port}"
    print(f"🔗 Lightroom API URL: {lightroom_api_url}")

    # 检查是否为单文件处理模式(带 user_prompt 和 output_dir 参数)
    if args.user_prompt and args.output_dir:
        # 单文件处理模式
        print(f"🎨 Single file processing mode")
        print(f"📁 Image: {args.image_path}")
        print(f"💬 Prompt: {args.user_prompt}")
        print(f"📂 Output: {args.output_dir}")

        # 验证图片文件存在
        if not os.path.isfile(args.image_path):
            print(f"❌ Error: Image file not found: {args.image_path}")
            sys.exit(1)

        # 设置输出路径
        save_lua_path = os.path.join(args.output_dir, "config")
        save_text_path = os.path.join(args.output_dir, "txt_out")

        os.makedirs(save_lua_path, exist_ok=True)
        os.makedirs(save_text_path, exist_ok=True)

        # 使用命令行提供的 user_prompt
        user_prompt = args.user_prompt

        print(f"🚀 Processing image: {args.image_path}")

        # Get model response and process with Lightroom
        lua_file_path = f"{save_lua_path}/output_image.lua"
        response = get_llm_response_with_custom_prompt(
            args.image_path,
            user_prompt,
            chat_model,
            lua_file_path,
            use_lightroom=True,
            output_dir=args.output_dir,
            lightroom_api_url=lightroom_api_url
        )

        # 检查 lua 文件是否成功生成
        if os.path.exists(lua_file_path):
            lua_to_lrtemplate(lua_file_path)
            print(f"✅ Processing completed!")
            print(f"📄 Lua config: {lua_file_path}")
        else:
            print(f"⚠️ Lua file was not generated due to API error")
        
        # 保存响应文本
        with open(os.path.join(save_text_path, "response.txt"), "w", encoding="utf-8") as file:
            file.write(response)
        
        print(f"📄 Response: {save_text_path}/response.txt")
    
    else:
        # 批量目录处理模式(原有逻辑)
        print(f"📦 Batch directory processing mode")
        print(f"📁 Processing directory: {args.image_path}")
        
        path_list = sorted(os.listdir(args.image_path))
        for path in path_list:
                user_want_path_name = "user_want.txt"

                base_path = os.path.join(args.image_path, path)
                
                image_path = os.path.join(base_path, "before.jpg")
                save_lua_path = os.path.join(base_path, "config")
                save_text_path = os.path.join(base_path, "txt_out")
                user_prompt_path = os.path.join(base_path, user_want_path_name)

                os.makedirs(save_lua_path, exist_ok=True)
                os.makedirs(save_text_path, exist_ok=True)
                if not os.path.exists(image_path):
                    image_path = os.path.join(base_path, "before.png")
                
                print(f"Processing image: {image_path}")
                

                if os.path.isfile(user_prompt_path):
                    try:
                        with open(user_prompt_path, "r", encoding="utf-8") as f:
                            user_prompt = f.read()
                    except Exception as e:
                        print(f"Failed to read user prompt from {user_prompt_path}: {e}")
                        sys.exit()
                else:
                    user_prompt = DEFAULT_USER_PROMPT
                
                # Get model response and process with Lightroom
                lua_file_path = f"{save_lua_path}/output_image.lua"
                response = get_llm_response_with_custom_prompt(
                    image_path,
                    user_prompt,
                    chat_model,
                    lua_file_path,
                    use_lightroom=True,
                    output_dir=base_path,
                    lightroom_api_url=lightroom_api_url
                )

                # 检查 lua 文件是否成功生成
                if os.path.exists(lua_file_path):
                    lua_to_lrtemplate(lua_file_path)
                else:
                    print(f"⚠️ Lua file was not generated for {image_path}")
                
                with open(os.path.join(save_text_path, f"response.txt"), "w", encoding="utf-8") as file:
                    file.write(response)
