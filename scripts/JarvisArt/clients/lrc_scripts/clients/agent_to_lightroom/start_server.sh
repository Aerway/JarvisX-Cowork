#!/bin/bash

# ===================== Lightroom API Server 自动重启脚本 =====================
# 功能：启动 Lightroom API 服务器，并在进程退出时自动重启
# 作者：Claude Code
# 版本：2.1 - 支持配置参数
# ============================================================================

# 默认配置
DEFAULT_PLUGIN_HOST="127.0.0.1"
DEFAULT_PLUGIN_PORT="7878"
DEFAULT_API_HOST="localhost"
DEFAULT_API_PORT="7777"
DEFAULT_CONFIG_FILE=""

# 全局变量
PYTHON_PID=""
CLEANUP_DONE=""

# ==================== Python 命令检测 ====================
# 检测可用的 Python 命令（优先使用 python3）
detect_python() {
    if command -v python3 &> /dev/null; then
        echo "python3"
    elif command -v python &> /dev/null; then
        # 验证是 Python 3.x
        local version=$(python --version 2>&1 | grep -oE '[0-9]+\.[0-9]+' | head -1)
        local major=$(echo "$version" | cut -d. -f1)
        if [ "$major" -ge 3 ] 2>/dev/null; then
            echo "python"
        else
            echo ""
        fi
    else
        echo ""
    fi
}

PYTHON_CMD=$(detect_python)

if [ -z "$PYTHON_CMD" ]; then
    echo "❌ 错误: 未找到 Python 3"
    echo ""
    echo "请安装 Python 3 后重试："
    echo "  macOS:   brew install python3"
    echo "  或访问:  https://www.python.org/downloads/"
    echo ""
    exit 1
fi

echo "✅ 检测到 Python: $PYTHON_CMD ($($PYTHON_CMD --version 2>&1))"

# 解析命令行参数
while [[ $# -gt 0 ]]; do
    case $1 in
        --plugin-host)
            PLUGIN_HOST="$2"
            shift 2
            ;;
        --plugin-port)
            PLUGIN_PORT="$2"
            shift 2
            ;;
        --api-host)
            API_HOST="$2"
            shift 2
            ;;
        --api-port)
            API_PORT="$2"
            shift 2
            ;;
        --config)
            CONFIG_FILE="$2"
            shift 2
            ;;
        --debug)
            DEBUG_MODE="--debug"
            shift
            ;;
        --help)
            echo "Usage: $0 [options]"
            echo ""
            echo "Options:"
            echo "  --plugin-host HOST    Lightroom plugin host (default: 127.0.0.1)"
            echo "  --plugin-port PORT    Lightroom plugin port (default: 7878)"
            echo "  --api-host HOST       API server host (default: localhost)"
            echo "  --api-port PORT       API server port (default: 7777)"
            echo "  --config FILE         Path to configuration file"
            echo "  --debug               Enable debug logging"
            echo "  --help                Show this help message"
            echo ""
            echo "Examples:"
            echo "  # Use default configuion"
            echo "  $0"
            echo ""
            echo "  # Specify custom ports"
            echo "  $0 --plugin-port 7878 --api-port 8888"
            echo ""
            echo "  # Use custom config file"
            echo "  $0 --config /path/to/config.json"
            echo ""
            echo "  # Enable debug mode"
            echo "  $0 --debug"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            echo "Use --help for usage information"
            exit 1
            ;;
    esac
done

# 设置默认值
PLUGIN_HOST=${PLUGIN_HOST:-$DEFAULT_PLUGIN_HOST}
PLUGIN_PORT=${PLUGIN_PORT:-$DEFAULT_PLUGIN_PORT}
API_HOST=${API_HOST:-$DEFAULT_API_HOST}
API_PORT=${API_PORT:-$DEFAULT_API_PORT}
CONFIG_FILE=${CONFIG_FILE:-$DEFAULT_CONFIG_FILE}

echo "🚀 Starting Lightroom API Server with Auto-Restart..."
echo ""
echo "📋 Configuration:"
echo "   Plugin: ${PLUGIN_HOST}:${PLUGIN_PORT}"
echo "   API Server: ${API_HOST}:${API_PORT}"
if [ -n "$CONFIG_FILE" ]; then
    echo "   Config File: ${CONFIG_FILE}"
fi
if [ -n "$DEBUG_MODE" ]; then
    echo "   Debug Mode: Enabled"
fi
echo ""
echo "📋 Prerequisites:"
echo "   1. Lightroom Classic is running"
echo "   2. XMPlayer plugin is installed and enabled"
echo "   3. Plugin socket server is listening on port ${PLUGIN_PORT}"
echo ""
echo "Press Ctrl+C to stop the server"
echo ""

# 获取脚本所在目录
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# 使用增强版的服务器脚本（带自动重连功能）
PYTHON_SCRIPT="$SCRIPT_DIR/lrc_api_server_v2.py"

# 检查增强版脚本是否存在
if [ ! -f "$PYTHON_SCRIPT" ]; then
    echo "⚠️ Enhanced version not found, using original version..."
    PYTHON_SCRIPT="$SCRIPT_DIR/lrc_api_server.py"
fi

# 构建 Python 命令参数
PYTHON_ARGS=""
if [ -n "$PLUGIN_HOST" ]; then
    PYTHON_ARGS="$PYTHON_ARGS --plugin-host $PLUGIN_HOST"
fi
if [ -n "$PLUGIN_PORT" ]; then
    PYTHON_ARGS="$PYTHON_ARGS --plugin-port $PLUGIN_PORT"
fi
if [ -n "$API_HOST" ]; then
    PYTHON_ARGS="$PYTHON_ARGS --api-host $API_HOST"
fi
if [ -n "$API_PORT" ]; then
    PYTHON_ARGS="$PYTHON_ARGS --api-port $API_PORT"
fi
if [ -n "$CONFIG_FILE" ]; then
    PYTHON_ARGS="$PYTHON_ARGS --config $CONFIG_FILE"
fi
if [ -n "$DEBUG_MODE" ]; then
    PYTHON_ARGS="$PYTHON_ARGS $DEBUG_MODE"
fi

# 创建启动函数，支持无限自动重启
start_lightroom_api() {
    local restart_count=0
    local max_restarts=0  # 0 表示无限重试
    local base_delay=5     # 重启延迟（秒）

    while true; do
        restart_count=$((restart_count + 1))
        echo "$(date '+%Y-%m-%d %H:%M:%S') - 🔄 Starting Lightroom API Server (attempt ${restart_count})..."
        echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

        # 启动 Python 进程并记录 PID
        $PYTHON_CMD "$PYTHON_SCRIPT" $PYTHON_ARGS &
        PYTHON_PID=$!

        echo "$(date '+%Y-%m-%d %H:%M:%S') - 📝 Python process started with PID: $PYTHON_PID"

        # 等待 Python 进程退出
        wait $PYTHON_PID
        EXIT_CODE=$?

        # 清空 PID
        PYTHON_PID=""

        # 检查退出码
        if [ $EXIT_CODE -eq 0 ]; then
            echo "$(date '+%Y-%m-%d %H:%M:%S') - ✅ Server exited normally"
            break
        elif [ $EXIT_CODE -eq 130 ]; then
            echo "$(date '+%Y-%m-%d %H:%M:%S') - 🛑 User interrupted (Ctrl+C)"
            break
        else
            echo "$(date '+%Y-%m-%d %H:%M:%S') - ⚠️ Server exited abnormally (exit code: $EXIT_CODE)"

            # 检查是否达到最大重启次数
            if [ $max_restarts -gt 0 ] && [ $restart_count -ge $max_restarts ]; then
                echo "$(date '+%Y-%m-%d %H:%M:%S') - ❌ Maximum restart count ($max_restarts) reached, stopping retries"
                break
            fi

            # 使用固定延迟时间
            echo "$(date '+%Y-%m-%d %H:%M:%S') - ⏳ Auto-restarting in ${base_delay} seconds..."
            echo ""

            # 每30次重启打印一次统计信息
            if [ $((restart_count % 30)) -eq 0 ]; then
                echo "$(date '+%Y-%m-%d %H:%M:%S') - 🔄 Server has been restarted $restart_count times"
                echo "$(date '+%Y-%m-%d %H:%M:%S') - 💡 If this continues, check:"
                echo "   1. Is Lightroom Classic running?"
                echo "   2. Is XMPlayer plugin enabled?"
                echo "   3. Is port ${PLUGIN_PORT} available?"
                echo ""
            fi

            sleep $base_delay
        fi
    done
}

# 设置清理函数
cleanup() {
    # 防止重复调用
    if [ -n "$CLEANUP_DONE" ]; then
        return
    fi
    CLEANUP_DONE=1

    echo ""
    echo "🧹 Cleaning up..."

    # 如果 Python 进程还在运行，主动终止
    if [ -n "$PYTHON_PID" ]; then
        echo "$(date '+%Y-%m-%d %H:%M:%S') - 🛑 Terminating Python process (PID: $PYTHON_PID)..."
        kill -TERM $PYTHON_PID 2>/dev/null || true

        # 等待 2 秒
        sleep 2

        # 如果还没退出，强制 kill
        if kill -0 $PYTHON_PID 2>/dev/null; then
            echo "$(date '+%Y-%m-%d %H:%M:%S') - ⚠️ Force killing Python process..."
            kill -KILL $PYTHON_PID 2>/dev/null || true
        fi
    fi

    echo "$(date '+%Y-%m-%d %H:%M:%S') - 👋 Lightroom API Server stopped"
    exit 0
}

# 设置信号处理
trap cleanup SIGINT SIGTERM

# 启动服务器（带自动重启）
start_lightroom_api

# 清理并退出
cleanup
