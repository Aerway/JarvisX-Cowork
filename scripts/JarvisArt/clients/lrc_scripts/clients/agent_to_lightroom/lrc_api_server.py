import socket
import os
import time
import threading
import shutil
import glob
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import urllib.parse

class LightroomAPI:
    def __init__(self, host="127.0.0.1", port=7878):
        self.host = host
        self.port = port
        self.socket = None
        self.response_thread = None
        self.connected = False
        self.last_output_path = None  # 存储最后处理的图片输出路径
    
    def connect(self):
        """建立与服务器的连接"""
        if self.connected:
            return True
            
        try:
            self.socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.socket.settimeout(None)  # 禁用超时
            # 设置 TCP keepalive
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
            # 在 Linux 系统上设置更多的 keepalive 参数
            if hasattr(socket, 'TCP_KEEPIDLE'):
                self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPIDLE, 60)
            if hasattr(socket, 'TCP_KEEPINTVL'):
                self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPINTVL, 60)
            if hasattr(socket, 'TCP_KEEPCNT'):
                self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPCNT, 5)
            
            self.socket.connect((self.host, self.port))
            self.connected = True
            
            # 启动响应处理线程
            self.response_thread = threading.Thread(target=self._handle_responses)
            self.response_thread.daemon = True
            self.response_thread.start()
            
            return True
        except Exception as e:
            print(f"Connection error: {e}")
            self.connected = False
            if self.socket:
                try:
                    self.socket.close()
                except:
                    pass
            return False
    
    def _handle_responses(self):
        """处理服务器响应"""
        while self.connected:
            try:
                response = self.socket.recv(4096).decode().strip()
                if not response:
                    print("⚠️ Empty response from server, connection may be closed")
                    self.connected = False
                    break
                
                print(f"📥 Received response: {response}")
                status, *message = response.split('|')
                message = '|'.join(message) if message else ''
                
                if status == "success":
                    print(f"✅ Photo processed successfully!")
                    if message:
                        self.last_output_path = message  # 保存输出路径
                        print(f"💾 Output saved to: {message}")
                elif status == "error":
                    self.last_output_path = None
                    print(f"❌ Error: {message}")
                elif status == "pong":
                    print("🏓 Server is alive (received pong)")
                elif status == "ok":
                    print("✅ Server acknowledged connection")
                
            except socket.timeout:
                continue
            except Exception as e:
                print(f"❌ Error in response handler: {e}")
                self.connected = False
                break
    
    def send_request(self, message):
        """发送请求到服务器"""
        if not self.connected and not self.connect():
            print(f"❌ Not connected to Lightroom plugin, attempting to reconnect...")
            return None
            
        try:
            self.socket.sendall((message + "\n").encode())
            print(f"✅ Request sent to Lightroom plugin")
            return True
        except Exception as e:
            print(f"❌ Error sending request to Lightroom plugin: {e}")
            self.connected = False
            # 尝试重连一次
            print(f"🔄 Attempting to reconnect...")
            if self.connect():
                try:
                    self.socket.sendall((message + "\n").encode())
                    print(f"✅ Request sent after reconnection")
                    return True
                except Exception as retry_e:
                    print(f"❌ Reconnection failed: {retry_e}")
                    return None
            return None
    
    def process_photo(self, photo_path, xmp_path, output_dir=None, max_wait=30):
        """处理照片并返回唯一输出路径"""
        if not os.path.exists(photo_path):
            raise FileNotFoundError(f"Photo not found: {photo_path}")
        if not os.path.exists(xmp_path):
            raise FileNotFoundError(f"Preset not found: {xmp_path}")
        
        photo_path_obj = Path(photo_path).absolute()
        print(f"🔍 [DEBUG] Original photo path: {photo_path_obj}")

        # 使用 output_dir 或默认的 processed 目录
        if output_dir:
            lr_output_dir = Path(output_dir).absolute()
            print(f"🔍 [DEBUG] Using provided output_dir: {lr_output_dir}")
        else:
            lr_output_dir = photo_path_obj.parent / "processed"
            print(f"🔍 [DEBUG] Using default output_dir: {lr_output_dir}")
        os.makedirs(lr_output_dir, exist_ok=True)
        
        # 生成唯一标识符，将原图复制到 output_dir 中（保留原图不受影响）
        unique_id = f"{int(time.time()*1000)}"
        input_name = f"input_{unique_id}{photo_path_obj.suffix}"  # 保留原始扩展名
        source_photo = lr_output_dir / input_name
        print(f"🔍 [DEBUG] Copying photo to: {source_photo}")
        shutil.copy2(str(photo_path_obj), str(source_photo))
        print(f"🔍 [DEBUG] Photo copied successfully, file exists: {source_photo.exists()}")
        
        # Lightroom 会在输出目录下创建 processed/ 子目录，并保持源文件的基础名
        expected_output = lr_output_dir / "processed" / f"input_{unique_id}.jpg"
        print(f"🔍 [DEBUG] Expected output path: {expected_output}")
        
        # 发送处理请求
        self.last_output_path = None
        message = f"process|{source_photo}|{Path(xmp_path).absolute()}|{lr_output_dir}"
        print(f"🔍 [DEBUG] Sending message to Lightroom: {message}")
        if not self.send_request(message):
            return None, "❌ Failed to send request to Lightroom"
        
        # 轮询等待新文件生成
        print(f"⏳ Waiting for Lightroom (max {max_wait}s)...")
        for i in range(max_wait * 2):
            time.sleep(0.5)
            if expected_output.exists():
                file_size = expected_output.stat().st_size
                print(f"🔍 [DEBUG] Check {i+1}: File exists, size: {file_size} bytes")
                if file_size > 0:
                    print(f"✅ Output ready: {expected_output}")
                    break
            elif i % 10 == 0:  # 每5秒打印一次状态
                print(f"🔍 [DEBUG] Check {i+1}: File not found yet at {expected_output}")
                # 列出目录内容帮助调试
                if lr_output_dir.exists():
                    files = list(lr_output_dir.rglob("*.jpg"))
                    if files:
                        print(f"🔍 [DEBUG] Found .jpg files in output dir: {[str(f) for f in files[:5]]}")
        else:
            print(f"🔍 [DEBUG] Timeout reached. Final check - file exists: {expected_output.exists()}")
            # 列出实际生成的文件
            if lr_output_dir.exists():
                all_files = list(lr_output_dir.rglob("*"))
                print(f"🔍 [DEBUG] All files in output dir: {[str(f.relative_to(lr_output_dir)) for f in all_files if f.is_file()]}")
            return None, f"❌ Timeout: Lightroom did not generate output in {max_wait}s", None
        
        # 返回：(success, output_path, catalog_path)
        # output_path: 导出后的 JPG 图片路径（用于 UI 显示）
        # catalog_path: Lightroom Catalog 中的图片路径（用于跳转 Lightroom）
        return True, str(expected_output), str(source_photo)
    
    def close(self):
        """关闭连接"""
        self.connected = False
        if self.socket:
            try:
                self.socket.close()
            except:
                pass
        self.socket = None

def test_server_connection(api):
    """测试服务器连接"""
    print("🔌 Testing connection to Lightroom plugin...")
    
    if not api.connect():
        print("❌ Failed to establish socket connection to Lightroom plugin (port 7878)")
        print("💡 Please ensure:")
        print("   1. Lightroom Classic is running")
        print("   2. XMPlayer plugin is installed and enabled")
        print("   3. Plugin has started its socket server")
        return False
        
    # 发送 ping 请求
    result = api.send_request("ping")
    if result:
        print("✅ Lightroom plugin connection successful")
        print("   Socket server: 127.0.0.1:7878")
        return True
    
    print("❌ Could not communicate with Lightroom plugin")
    return False

class PhotoProcessHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # 静默普通日志
    
    def _send_json_response(self, code, data):
        """发送 JSON 响应"""
        self.send_response(code)
        self.send_header('Content-type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))
        print(f"📤 Response {code}: {data}")
    
    def _send_json_error(self, code, message, task_id=None):
        """发送 JSON 错误响应（前端可以展示错误信息）"""
        data = {"status": "error", "error": message}
        if task_id:
            data["task_id"] = task_id
        self._send_json_response(code, data)
    
    def do_OPTIONS(self):
        """处理 CORS 预检请求"""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()
    
    def _handle_focus_request(self):
        """处理 /focus 请求 - 在 Lightroom 中定位图片"""
        print(f"📸 === FOCUS REQUEST ===", flush=True)
        
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length == 0:
                self._send_json_error(400, "Empty request body")
                return
            
            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))
            
            photo_path = data.get('photo_path')
            print(f"   Photo path: {photo_path}")
            
            if not photo_path:
                self._send_json_error(400, "Missing photo_path parameter")
                return
            
            # 验证文件存在
            if not os.path.exists(photo_path):
                self._send_json_error(404, f"Photo file not found: {photo_path}")
                return
            
            # 检查 Lightroom 连接状态
            if not self.server.lightroom_api.connected:
                print(f"⚠️ Not connected to Lightroom, attempting to connect...")
                if not self.server.lightroom_api.connect():
                    self._send_json_error(503, "Cannot connect to Lightroom. Please ensure Lightroom is running and the XMPlayer plugin is enabled.")
                    return
            
            # 发送 focus 命令到 Lightroom
            message = f"focus|{photo_path}"
            print(f"   Sending focus command: {message}")
            
            result = self.server.lightroom_api.send_request(message)
            
            if result:
                self._send_json_response(200, {
                    "status": "success",
                    "message": "Photo focused in Lightroom",
                    "photo_path": photo_path
                })
            else:
                self._send_json_error(500, "Failed to send focus command to Lightroom")
                
        except json.JSONDecodeError as e:
            self._send_json_error(400, f"Invalid JSON: {str(e)}")
        except Exception as e:
            self._send_json_error(500, f"Focus request error: {str(e)}")
    
    def do_POST(self):
        print(f"\n🌐 === HTTP POST REQUEST RECEIVED ===", flush=True)
        print(f"   Time: {time.strftime('%Y-%m-%d %H:%M:%S')}", flush=True)
        print(f"   Client: {self.client_address}", flush=True)
        print(f"   Path: {self.path}", flush=True)
        
        # Handle /focus endpoint - locate photo in Lightroom
        if self.path == "/focus":
            self._handle_focus_request()
            return
        
        try:
            content_length = int(self.headers['Content-Length'])
            print(f"   Content-Length: {content_length}")
            
            post_data = self.rfile.read(content_length)
            print(f"   Raw data received: {len(post_data)} bytes")
            
            data = json.loads(post_data.decode('utf-8'))
            print(f"   JSON parsed successfully")
            
            photo_path = data.get('photo_path')
            xmp_path = data.get('xmp_path')
            output_dir = data.get('output_dir')  # 可选的自定义输出目录
            task_id = data.get('task_id', f"task_{int(time.time())}")
            
            print(f"   Photo: {photo_path}")
            print(f"   Preset: {xmp_path}")
            print(f"   Output dir: {output_dir}")
            print(f"   Task ID: {task_id}")
            print(f"   Socket status: {'✅ Connected' if self.server.lightroom_api.connected else '❌ Disconnected'}")
            
            if not photo_path or not xmp_path:
                print(f"❌ Missing required parameters")
                self.send_error(400, "Missing photo_path or xmp_path")
                return
                
            try:
                # 如果没有指定输出目录，使用默认的临时目录
                if not output_dir:
                    import platform
                    if platform.system() == "Darwin":  # macOS
                        output_dir = f"/tmp/lightroom_mac_processed/{task_id}"
                    else:
                        output_dir = f"/tmp/lightroom_processed/{task_id}"
                
                # process_photo 返回三元组: (success, output_path, catalog_path)
                process_result = self.server.lightroom_api.process_photo(photo_path, xmp_path, output_dir)
                
                # 处理失败情况 (返回 None 或两元组表示失败)
                if process_result[0] is None:
                    error_msg = process_result[1] if len(process_result) > 1 else "Lightroom processing failed"
                    print(f"❌ {error_msg}")
                    self._send_json_error(500, error_msg, task_id)
                    return
                
                result, output_path, catalog_path = process_result
                
                # 验证输出文件存在
                if not os.path.exists(output_path):
                    error_msg = f"Output file not found: {output_path}"
                    print(f"❌ {error_msg}")
                    self._send_json_error(500, error_msg, task_id)
                    return
                
                # 成功响应，包含 catalog_path 用于 Lightroom 跳转
                response_data = {
                    "status": "success",
                    "output_path": output_path,
                    "catalog_path": catalog_path,  # Lightroom Catalog 中的图片路径
                    "task_id": task_id
                }
                self._send_json_response(200, response_data)
            except FileNotFoundError as e:
                self._send_json_error(404, str(e), task_id)
            except Exception as e:
                self._send_json_error(500, str(e), task_id)
        except Exception as e:
            self._send_json_error(500, f"Request error: {e}")

def run_http_server(api, port=7777):
    """运行HTTP服务器"""
    server = HTTPServer(('localhost', port), PhotoProcessHandler)
    server.lightroom_api = api  # 将API实例附加到服务器
    print(f"🌐 Starting HTTP server on port {port}")
    server.serve_forever()

def main():
    # 创建API客户端
    api = LightroomAPI()
    
    try:
        # 测试连接
        if not test_server_connection(api):
            print("Error: Could not connect to the Lightroom plugin server")
            return
            
        # 启动HTTP服务器
        http_thread = threading.Thread(target=run_http_server, args=(api,))
        http_thread.daemon = True
        http_thread.start()
        
        # 等待HTTP服务器启动
        time.sleep(0.5)
        
        print("\n" + "="*60)
        print("✅ HTTP server is running on http://localhost:7777")
        print("="*60)
        print("\n📖 Example POST request:")
        print('''
        {
            "photo_path": "path/to/photo.dng",
            "xmp_path": "path/to/preset.xmp",
            "task_id": "optional_task_id",
            "output_dir": "optional/custom/output/directory"
        }
        
        📝 Parameters:
        - photo_path (required): Path to the input photo
        - xmp_path (required): Path to the preset file (.lua or .xmp)
        - task_id (optional): Unique task identifier
        - output_dir (optional): Custom output directory for processed image
          If specified, the processed image will be copied here with a unique filename
          Format: {original_stem}_{timestamp}.{ext}
        ''')
        
        # 保持主程序运行
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\nShutting down...")
            
    except Exception as e:
        print(f"Unexpected error: {e}")
    finally:
        api.close()

if __name__ == "__main__":
    # 强制标准输出unbuffered，确保日志实时显示
    import sys
    sys.stdout.reconfigure(line_buffering=True)
    sys.stderr.reconfigure(line_buffering=True)
    main() 