import socket
import os
import sys
import time
import threading
import shutil
import glob
import logging
import collections
import argparse
import signal
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
from enum import Enum
import json
import urllib.parse

# 信号处理函数
def signal_handler(sig, frame):
    """优雅退出处理"""
    print(f"\n收到信号 {sig}，正在优雅关闭...")
    sys.exit(0)

# 注册信号处理器
signal.signal(signal.SIGTERM, signal_handler)
signal.signal(signal.SIGINT, signal_handler)

# 默认配置
DEFAULT_CONFIG = {
    'pluginHost': '127.0.0.1',
    'pluginPort': 7878,
    'apiHost': 'localhost',
    'apiPort': 7777,
    'reconnect': {
        'baseRetryDelay': 2.0,
        'maxRetryDelay': 60.0,
        'retryMultiplier': 1.5,
        'healthCheckInterval': 30.0
    },
    'processing': {
        'maxWaitTime': 30,
        'defaultOutputDir': '/tmp/lightroom_processed'
    },
    'logging': {
        'level': 'INFO',
        'enableDebug': False
    }
}

# 全局配置变量
config = DEFAULT_CONFIG.copy()
logger = None  # 将在 setup_logging() 中初始化


def load_config_file(config_path=None):
    """加载配置文件"""
    global config

    if config_path is None:
        # 尝试从多个位置加载配置
        possible_paths = [
            # 1. 项目根目录的 configs/skills.config.json
            Path(__file__).parent.parent.parent.parent.parent.parent / 'configs' / 'skills.config.json',
            # 2. 当前目录的 config.json
            Path(__file__).parent / 'config.json',
            # 3. 用户主目录
            Path.home() / '.lightroom_api' / 'config.json'
        ]

        for path in possible_paths:
            if path.exists():
                config_path = path
                break

    if config_path and Path(config_path).exists():
        try:
            with open(config_path, 'r', encoding='utf-8') as f:
                full_config = json.load(f)

            # 提取 lightroom 配置
            if 'lightroom' in full_config:
                lightroom_config = full_config['lightroom']

                # 合并配置（保留默认值，只覆盖提供的值）
                if 'pluginHost' in lightroom_config:
                    config['pluginHost'] = lightroom_config['pluginHost']
                if 'pluginPort' in lightroom_config:
                    config['pluginPort'] = lightroom_config['pluginPort']
                if 'apiHost' in lightroom_config:
                    config['apiHost'] = lightroom_config['apiHost']
                if 'apiPort' in lightroom_config:
                    config['apiPort'] = lightroom_config['apiPort']

                if 'reconnect' in lightroom_config:
                    config['reconnect'].update(lightroom_config['reconnect'])
                if 'processing' in lightroom_config:
                    config['processing'].update(lightroom_config['processing'])
                if 'logging' in lightroom_config:
                    config['logging'].update(lightroom_config['logging'])

                print(f"✅ Loaded configuration from: {config_path}")
                return True
        except Exception as e:
            print(f"⚠️ Failed to load config from {config_path}: {e}")

    print(f"ℹ️ Using default configuration")
    return False


def setup_logging():
    """设置日志系统"""
    global logger

    log_level = getattr(logging, config['logging']['level'].upper(), logging.INFO)

    logging.basicConfig(
        level=log_level,
        format='%(asctime)s - %(levelname)s - %(message)s',
        handlers=[
            logging.StreamHandler()
        ]
    )
    logger = logging.getLogger(__name__)

    if config['logging']['enableDebug']:
        logger.setLevel(logging.DEBUG)


def parse_arguments():
    """解析命令行参数"""
    parser = argparse.ArgumentParser(
        description='Lightroom API Server with Auto-Reconnect',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
Examples:
  # Use default configuration
  python lrc_api_server_v2.py

  # Specify custom ports
  python lrc_api_server_v2.py --plugin-port 7878 --api-port 7777

  # Use custom config file
  python lrc_api_server_v2.py --config /path/to/config.json

  # Enable debug logging
  python lrc_api_server_v2.py --debug
        '''
    )

    parser.add_argument('--config', type=str, help='Path to configuration file')
    parser.add_argument('--plugin-host', type=str, help='Lightroom plugin host (default: 127.0.0.1)')
    parser.add_argument('--plugin-port', type=int, help='Lightroom plugin port (default: 7878)')
    parser.add_argument('--api-host', type=str, help='API server host (default: localhost)')
    parser.add_argument('--api-port', type=int, help='API server port (default: 7777)')
    parser.add_argument('--base-retry-delay', type=float, help='Initial reconnect delay in seconds (default: 2.0)')
    parser.add_argument('--max-retry-delay', type=float, help='Maximum reconnect delay in seconds (default: 60.0)')
    parser.add_argument('--health-check-interval', type=float, help='Health check interval in seconds (default: 30.0)')
    parser.add_argument('--debug', action='store_true', help='Enable debug logging')

    return parser.parse_args()


def apply_cli_arguments(args):
    """应用命令行参数覆盖配置"""
    global config

    if args.plugin_host:
        config['pluginHost'] = args.plugin_host
    if args.plugin_port:
        config['pluginPort'] = args.plugin_port
    if args.api_host:
        config['apiHost'] = args.api_host
    if args.api_port:
        config['apiPort'] = args.api_port
    if args.base_retry_delay:
        config['reconnect']['baseRetryDelay'] = args.base_retry_delay
    if args.max_retry_delay:
        config['reconnect']['maxRetryDelay'] = args.max_retry_delay
    if args.health_check_interval:
        config['reconnect']['healthCheckInterval'] = args.health_check_interval
    if args.debug:
        config['logging']['enableDebug'] = True
        config['logging']['level'] = 'DEBUG'


class ConnectionState(Enum):
    """连接状态枚举"""
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    CONNECTED = "connected"
    RECONNECTING = "reconnecting"
    FAILED = "failed"


class LightroomAPI:
    """
    Lightroom API 客户端 - 支持自动重连和健康检查
    """

    def __init__(self, host=None, port=None):
        # 使用全局配置或参数
        self.host = host or config['pluginHost']
        self.port = port or config['pluginPort']
        self.socket = None
        self.response_thread = None
        self.connected = False
        self.last_output_path = None  # 存储最后处理的图片输出路径

        # 重连配置（从全局配置读取）
        self.base_retry_delay = config['reconnect']['baseRetryDelay']
        self.max_retry_delay = config['reconnect']['maxRetryDelay']
        self.retry_multiplier = config['reconnect']['retryMultiplier']
        self.current_retry_delay = self.base_retry_delay

        # 连接状态管理
        self.is_reconnecting = False
        self.should_stop_reconnecting = False
        self.reconnect_thread = None
        self.connection_lock = threading.RLock()  # 可重入锁
        self.state = ConnectionState.DISCONNECTED

        # 健康检查配置（从全局配置读取）
        self.health_check_interval = config['reconnect']['healthCheckInterval']
        self.health_check_thread = None
        self.last_ping_time = 0

        # 统计信息
        self.connection_attempts = 0
        self.successful_connections = 0
        self.failed_connections = 0
        self.total_downtime = 0.0
        self.last_disconnect_time = None

    def connect(self):
        """建立与服务器的连接"""
        with self.connection_lock:
            if self.connected:
                return True

            self.state = ConnectionState.CONNECTING
            self.connection_attempts += 1

            try:
                self.socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                self.socket.settimeout(5.0)  # 设置5秒超时

                # 设置 TCP keepalive
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)

                # macOS 系统的 TCP keepalive 参数
                try:
                    # TCP_KEEPIDLE (0x10 on macOS)
                    self.socket.setsockopt(socket.IPPROTO_TCP, 0x10, 60)
                    # TCP_KEEPINTVL (0x101 on macOS)
                    self.socket.setsockopt(socket.IPPROTO_TCP, 0x101, 60)
                    # TCP_KEEPCNT (0x102 on macOS)
                    self.socket.setsockopt(socket.IPPROTO_TCP, 0x102, 5)
                except (OSError, AttributeError):
                    # Linux 系统的 TCP keepalive 参数
                    if hasattr(socket, 'TCP_KEEPIDLE'):
                        self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPIDLE, 60)
                    if hasattr(socket, 'TCP_KEEPINTVL'):
                        self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPINTVL, 60)
                    if hasattr(socket, 'TCP_KEEPCNT'):
                        self.socket.setsockopt(socket.IPPROTO_TCP, socket.TCP_KEEPCNT, 5)

                self.socket.connect((self.host, self.port))
                self.connected = True
                self.state = ConnectionState.CONNECTED
                self.successful_connections += 1

                # 记录停机时间
                if self.last_disconnect_time:
                    downtime = time.time() - self.last_disconnect_time
                    self.total_downtime += downtime
                    logger.info(f"✅ Reconnected after {downtime:.1f}s downtime")
                    self.last_disconnect_time = None
                else:
                    logger.info(f"✅ Connected to Lightroom plugin at {self.host}:{self.port}")

                # 重置重连延迟
                self.current_retry_delay = self.base_retry_delay
                self.is_reconnecting = False

                # 启动响应处理线程
                self.response_thread = threading.Thread(target=self._handle_responses, daemon=True)
                self.response_thread.start()

                # 启动健康检查线程
                if not self.health_check_thread or not self.health_check_thread.is_alive():
                    self.health_check_thread = threading.Thread(target=self._health_check_loop, daemon=True)
                    self.health_check_thread.start()

                return True

            except Exception as e:
                logger.error(f"❌ Connection error: {e}")
                self.connected = False
                self.state = ConnectionState.FAILED
                self.failed_connections += 1

                if not self.last_disconnect_time:
                    self.last_disconnect_time = time.time()

                if self.socket:
                    try:
                        self.socket.close()
                    except:
                        pass
                    self.socket = None

                return False

    def _handle_responses(self):
        """处理服务器响应"""
        while self.connected:
            try:
                response = self.socket.recv(4096).decode().strip()
                if not response:
                    logger.warning("⚠️ Empty response from server, connection may be closed")
                    self.connected = False
                    self._trigger_reconnect()
                    break

                logger.debug(f"📥 Received response: {response}")
                status, *message = response.split('|')
                message = '|'.join(message) if message else ''

                if status == "success":
                    logger.info(f"✅ Photo processed successfully!")
                    if message:
                        self.last_output_path = message  # 保存输出路径
                        logger.info(f"💾 Output saved to: {message}")
                elif status == "error":
                    self.last_output_path = None
                    logger.error(f"❌ Error: {message}")
                elif status == "pong":
                    logger.debug("🏓 Server is alive (received pong)")
                    self.last_ping_time = time.time()
                elif status == "ok":
                    logger.debug("✅ Server acknowledged connection")

            except socket.timeout:
                continue
            except Exception as e:
                logger.error(f"❌ Error in response handler: {e}")
                self.connected = False
                self._trigger_reconnect()
                break

    def _health_check_loop(self):
        """健康检查循环 - 定期 ping 服务器"""
        check_count = 0
        failure_count = 0

        while not self.should_stop_reconnecting:
            try:
                time.sleep(self.health_check_interval)
                check_count += 1

                if not self.connected:
                    logger.warning("⚠️ Health check: Not connected, triggering reconnect")
                    self._trigger_reconnect()
                    continue

                # 发送 ping 检测
                if not self._send_ping():
                    failure_count += 1
                    logger.error(f"❌ Health check failed (failure #{failure_count})")
                    self.connected = False
                    self._trigger_reconnect()
                else:
                    logger.debug(f"✅ Health check #{check_count} passed")

            except Exception as e:
                logger.error(f"❌ Health check error: {e}")
                self.connected = False
                self._trigger_reconnect()

    def _send_ping(self):
        """发送 ping 请求检测连接"""
        try:
            with self.connection_lock:
                if self.connected and self.socket:
                    self.socket.sendall(b"ping\n")
                    return True
        except Exception as e:
            logger.debug(f"Ping failed: {e}")
        return False

    def _trigger_reconnect(self):
        """触发异步重连流程"""
        with self.connection_lock:
            if self.should_stop_reconnecting:
                logger.info("🛑 Reconnect stopped by flag")
                return

            if self.is_reconnecting:
                logger.debug("⏳ Reconnection already in progress")
                return

            if self.connected:
                logger.debug("✅ Already connected, no need to reconnect")
                return

            self.is_reconnecting = True
            self.state = ConnectionState.RECONNECTING

        # 在新线程中执行重连，避免阻塞
        if not self.reconnect_thread or not self.reconnect_thread.is_alive():
            self.reconnect_thread = threading.Thread(target=self._reconnect_loop, daemon=True)
            self.reconnect_thread.start()

    def _reconnect_loop(self):
        """无限重连循环 - 使用指数退避算法"""
        attempt = 0

        while not self.should_stop_reconnecting:
            attempt += 1
            logger.info(f"🔄 Reconnection attempt {attempt}...")

            # 尝试连接
            if self.connect():
                logger.info("✅ Reconnected successfully!")
                self.is_reconnecting = False
                self.state = ConnectionState.CONNECTED
                return

            # 计算退避延迟
            delay = min(
                self.current_retry_delay * self.retry_multiplier,
                self.max_retry_delay
            )
            self.current_retry_delay = delay

            logger.warning(f"⏳ Reconnection failed, waiting {delay:.1f}s before next attempt...")
            time.sleep(delay)

            # 每30次尝试打印一次统计信息
            if attempt % 30 == 0:
                logger.info(f"🔄 Attempted reconnect {attempt} times, current delay: {delay:.1f}s")

        logger.info("🛑 Reconnection loop stopped")
        self.is_reconnecting = False

    def send_request(self, message):
        """发送请求到服务器 - 带自动重连"""
        with self.connection_lock:
            if not self.connected and not self.connect():
                logger.error("❌ Not connected to Lightroom plugin")
                # 触发异步重连
                self._trigger_reconnect()
                return None

        try:
            with self.connection_lock:
                if self.connected and self.socket:
                    self.socket.sendall((message + "\n").encode())
                    logger.debug(f"✅ Request sent: {message[:50]}...")
                    return True

        except Exception as e:
            logger.error(f"❌ Error sending request: {e}")
            self.connected = False
            # 触发异步重连
            self._trigger_reconnect()

            # 尝试立即重连一次
            logger.info("🔄 Attempting immediate reconnect...")
            if self.connect():
                try:
                    with self.connection_lock:
                        if self.connected and self.socket:
                            self.socket.sendall((message + "\n").encode())
                            logger.info("✅ Request sent after reconnection")
                            return True
                except Exception as retry_e:
                    logger.error(f"❌ Reconnection failed: {retry_e}")

            return None

    def process_photo(self, photo_path, xmp_path, output_dir=None, max_wait=30):
        """处理照片并返回唯一输出路径"""
        if not os.path.exists(photo_path):
            raise FileNotFoundError(f"Photo not found: {photo_path}")
        if not os.path.exists(xmp_path):
            raise FileNotFoundError(f"Preset not found: {xmp_path}")

        photo_path_obj = Path(photo_path).absolute()
        logger.debug(f"🔍 Original photo path: {photo_path_obj}")

        # 使用 output_dir 或默认的 processed 目录
        if output_dir:
            lr_output_dir = Path(output_dir).absolute()
            logger.debug(f"🔍 Using provided output_dir: {lr_output_dir}")
        else:
            lr_output_dir = photo_path_obj.parent / "processed"
            logger.debug(f"🔍 Using default output_dir: {lr_output_dir}")
        os.makedirs(lr_output_dir, exist_ok=True)

        # 生成唯一标识符，将原图复制到 output_dir 中（保留原图不受影响）
        unique_id = f"{int(time.time()*1000)}"
        input_name = f"input_{unique_id}{photo_path_obj.suffix}"  # 保留原始扩展名
        source_photo = lr_output_dir / input_name
        logger.debug(f"🔍 Copying photo to: {source_photo}")
        shutil.copy2(str(photo_path_obj), str(source_photo))
        logger.debug(f"🔍 Photo copied successfully, file exists: {source_photo.exists()}")

        # Lightroom 会在输出目录下创建 processed/ 子目录，并保持源文件的基础名
        expected_output = lr_output_dir / "processed" / f"input_{unique_id}.jpg"
        logger.debug(f"🔍 Expected output path: {expected_output}")

        # 发送处理请求
        self.last_output_path = None
        message = f"process|{source_photo}|{Path(xmp_path).absolute()}|{lr_output_dir}"
        logger.debug(f"🔍 Sending message to Lightroom: {message}")

        if not self.send_request(message):
            return None, "❌ Failed to send request to Lightroom", None

        # 轮询等待新文件生成
        logger.info(f"⏳ Waiting for Lightroom (max {max_wait}s)...")
        for i in range(max_wait * 2):
            time.sleep(0.5)
            if expected_output.exists():
                file_size = expected_output.stat().st_size
                logger.debug(f"🔍 Check {i+1}: File exists, size: {file_size} bytes")
                if file_size > 0:
                    logger.info(f"✅ Output ready: {expected_output}")
                    break
            elif i % 10 == 0:  # 每5秒打印一次状态
                logger.debug(f"🔍 Check {i+1}: File not found yet at {expected_output}")
                # 列出目录内容帮助调试
                if lr_output_dir.exists():
                    files = list(lr_output_dir.rglob("*.jpg"))
                    if files:
                        logger.debug(f"🔍 Found .jpg files: {[str(f) for f in files[:5]]}")
        else:
            logger.debug(f"🔍 Timeout reached. Final check - file exists: {expected_output.exists()}")
            # 列出实际生成的文件
            if lr_output_dir.exists():
                all_files = list(lr_output_dir.rglob("*"))
                logger.debug(f"🔍 All files in output dir: {[str(f.relative_to(lr_output_dir)) for f in all_files if f.is_file()]}")
            return None, f"❌ Timeout: Lightroom did not generate output in {max_wait}s", None

        # 返回：(success, output_path, catalog_path)
        return True, str(expected_output), str(source_photo)

    def get_connection_stats(self):
        """获取连接统计信息"""
        success_rate = 0.0
        if self.connection_attempts > 0:
            success_rate = (self.successful_connections / self.connection_attempts) * 100

        return {
            'state': self.state.value,
            'connected': self.connected,
            'connection_attempts': self.connection_attempts,
            'successful_connections': self.successful_connections,
            'failed_connections': self.failed_connections,
            'success_rate': f"{success_rate:.1f}%",
            'total_downtime': f"{self.total_downtime:.1f}s",
            'current_retry_delay': f"{self.current_retry_delay:.1f}s"
        }

    def close(self):
        """关闭连接"""
        logger.info("🛑 Closing Lightroom API connection...")
        self.should_stop_reconnecting = True
        self.connected = False
        self.state = ConnectionState.DISCONNECTED

        if self.socket:
            try:
                self.socket.close()
                logger.info("✅ Socket closed")
            except:
                pass
            self.socket = None

        # 等待重连线程结束
        if self.reconnect_thread and self.reconnect_thread.is_alive():
            logger.info("⏳ Waiting for reconnect thread to stop...")
            self.reconnect_thread.join(timeout=2.0)


def test_server_connection(api):
    """测试服务器连接"""
    logger.info("🔌 Testing connection to Lightroom plugin...")

    if not api.connect():
        logger.error("❌ Failed to establish socket connection to Lightroom plugin (port 7878)")
        logger.info("💡 Please ensure:")
        logger.info("   1. Lightroom Classic is running")
        logger.info("   2. XMPlayer plugin is installed and enabled")
        logger.info("   3. Plugin has started its socket server")
        return False

    # 发送 ping 请求
    result = api.send_request("ping")
    if result:
        logger.info("✅ Lightroom plugin connection successful")
        logger.info("   Socket server: 127.0.0.1:7878")
        return True

    logger.error("❌ Could not communicate with Lightroom plugin")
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
        logger.debug(f"📤 Response {code}: {data}")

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
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS, GET')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        """处理 GET 请求 - 健康检查"""
        if self.path == "/health" or self.path == "/":
            api = self.server.lightroom_api
            stats = api.get_connection_stats()

            response_data = {
                "status": "healthy" if api.connected else "unhealthy",
                "connected": api.connected,
                "stats": stats
            }

            self._send_json_response(200 if api.connected else 503, response_data)
        else:
            self.send_error(404, "Not found")

    def _handle_focus_request(self):
        """处理 /focus 请求 - 在 Lightroom 中定位图片"""
        logger.info("📸 === FOCUS REQUEST ===")

        try:
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length == 0:
                self._send_json_error(400, "Empty request body")
                return

            post_data = self.rfile.read(content_length)
            data = json.loads(post_data.decode('utf-8'))

            photo_path = data.get('photo_path')
            logger.info(f"   Photo path: {photo_path}")

            if not photo_path:
                self._send_json_error(400, "Missing photo_path parameter")
                return

            # 验证文件存在
            if not os.path.exists(photo_path):
                self._send_json_error(404, f"Photo file not found: {photo_path}")
                return

            # 检查 Lightroom 连接状态
            if not self.server.lightroom_api.connected:
                logger.warning("⚠️ Not connected to Lightroom, attempting to connect...")
                self._send_json_error(503, "Lightroom disconnected. Reconnecting in background...")
                self.server.lightroom_api._trigger_reconnect()
                return

            # 发送 focus 命令到 Lightroom
            message = f"focus|{photo_path}"
            logger.info(f"   Sending focus command: {message}")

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
        logger.info("🌐 === HTTP POST REQUEST RECEIVED ===")
        logger.info(f"   Time: {time.strftime('%Y-%m-%d %H:%M:%S')}")
        logger.info(f"   Client: {self.client_address}")
        logger.info(f"   Path: {self.path}")

        # Handle /focus endpoint - locate photo in Lightroom
        if self.path == "/focus":
            self._handle_focus_request()
            return

        try:
            content_length = int(self.headers['Content-Length'])
            logger.info(f"   Content-Length: {content_length}")

            post_data = self.rfile.read(content_length)
            logger.info(f"   Raw data received: {len(post_data)} bytes")

            data = json.loads(post_data.decode('utf-8'))
            logger.info(f"   JSON parsed successfully")

            photo_path = data.get('photo_path')
            xmp_path = data.get('xmp_path')
            output_dir = data.get('output_dir')  # 可选的自定义输出目录
            task_id = data.get('task_id', f"task_{int(time.time())}")

            logger.info(f"   Photo: {photo_path}")
            logger.info(f"   Preset: {xmp_path}")
            logger.info(f"   Output dir: {output_dir}")
            logger.info(f"   Task ID: {task_id}")
            logger.info(f"   Socket status: {'✅ Connected' if self.server.lightroom_api.connected else '❌ Disconnected'}")

            if not photo_path or not xmp_path:
                logger.error("❌ Missing required parameters")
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
                    logger.error(f"❌ {error_msg}")
                    self._send_json_error(500, error_msg, task_id)
                    return

                result, output_path, catalog_path = process_result

                # 验证输出文件存在
                if not os.path.exists(output_path):
                    error_msg = f"Output file not found: {output_path}"
                    logger.error(f"❌ {error_msg}")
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


def run_http_server(api, host=None, port=None):
    """运行HTTP服务器"""
    host = host or config['apiHost']
    port = port or config['apiPort']

    server = HTTPServer((host, port), PhotoProcessHandler)
    server.lightroom_api = api  # 将API实例附加到服务器
    logger.info(f"🌐 Starting HTTP server on {host}:{port}")
    server.serve_forever()


def main():
    # 解析命令行参数
    args = parse_arguments()

    # 加载配置文件
    load_config_file(args.config)

    # 应用命令行参数覆盖
    apply_cli_arguments(args)

    # 设置日志
    setup_logging()

    # 打印配置信息
    logger.info("=" * 60)
    logger.info("Lightroom API Server Configuration:")
    logger.info(f"  Plugin: {config['pluginHost']}:{config['pluginPort']}")
    logger.info(f"  API Server: {config['apiHost']}:{config['apiPort']}")
    logger.info(f"  Reconnect:")
    logger.info(f"    - Base Delay: {config['reconnect']['baseRetryDelay']}s")
    logger.info(f"    - Max Delay: {config['reconnect']['maxRetryDelay']}s")
    logger.info(f"    - Health Check: {config['reconnect']['healthCheckInterval']}s")
    logger.info(f"  Processing:")
    logger.info(f"    - Max Wait: {config['processing']['maxWaitTime']}s")
    logger.info(f"  Logging: {config['logging']['level']}")
    logger.info("=" * 60)

    # 创建API客户端
    api = LightroomAPI()

    try:
        # 测试连接
        if not test_server_connection(api):
            logger.error("Error: Could not connect to the Lightroom plugin server")
            logger.info("🔄 Auto-reconnect will keep trying in the background...")

        # 启动HTTP服务器
        http_thread = threading.Thread(target=run_http_server, args=(api,))
        http_thread.daemon = True
        http_thread.start()

        # 等待HTTP服务器启动
        time.sleep(0.5)

        print("\n" + "="*60)
        print(f"✅ HTTP server is running on http://{config['apiHost']}:{config['apiPort']}")
        print(f"   Health check: http://{config['apiHost']}:{config['apiPort']}/health")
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
        ''')

        # 保持主程序运行
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\n🛑 Shutting down...")

    except Exception as e:
        logger.error(f"Unexpected error: {e}")
    finally:
        api.close()


if __name__ == "__main__":
    # 强制标准输出unbuffered，确保日志实时显示
    sys.stdout.reconfigure(line_buffering=True)
    sys.stderr.reconfigure(line_buffering=True)
    main()
