@echo off
REM ===================== Lightroom API Server 启动脚本 (Windows) =====================
REM 功能：启动 Lightroom API 服务器
REM 作者：Claude Code
REM 版本：1.0 - Windows版本
REM ==================================================================================

setlocal enabledelayedexpansion

REM 默认配置
set DEFAULT_PLUGIN_HOST=127.0.0.1
set DEFAULT_PLUGIN_PORT=7878
set DEFAULT_API_HOST=localhost
set DEFAULT_API_PORT=7777
set DEFAULT_CONFIG_FILE=

REM 初始化变量
set PLUGIN_HOST=%DEFAULT_PLUGIN_HOST%
set PLUGIN_PORT=%DEFAULT_PLUGIN_PORT%
set API_HOST=%DEFAULT_API_HOST%
set API_PORT=%DEFAULT_API_PORT%
set CONFIG_FILE=%DEFAULT_CONFIG_FILE%
set DEBUG_MODE=
set PYTHON_CMD=

REM ==================== Python 命令检测 ====================
REM 检测可用的 Python 命令（优先使用 py, 然后 python3, 最后 python）
echo Detecting Python...

REM 尝试 py (Python Launcher for Windows)
where py >nul 2>&1
if %ERRORLEVEL% equ 0 (
    py -3 --version >nul 2>&1
    if %ERRORLEVEL% equ 0 (
        set PYTHON_CMD=py -3
        goto python_found
    )
)

REM 尝试 python3
where python3 >nul 2>&1
if %ERRORLEVEL% equ 0 (
    set PYTHON_CMD=python3
    goto python_found
)

REM 尝试 python
where python >nul 2>&1
if %ERRORLEVEL% equ 0 (
    REM 验证是 Python 3.x
    python --version 2>&1 | findstr /R "Python 3\." >nul
    if %ERRORLEVEL% equ 0 (
        set PYTHON_CMD=python
        goto python_found
    )
)

REM Python 未找到
echo.
echo ============================================
echo  ERROR: Python 3 not found
echo ============================================
echo.
echo Please install Python 3 and try again:
echo   1. Download from: https://www.python.org/downloads/
echo   2. During installation, check "Add Python to PATH"
echo   3. Restart this script
echo.
exit /b 1

:python_found
for /f "tokens=*" %%i in ('%PYTHON_CMD% --version 2^>^&1') do set PYTHON_VERSION=%%i
echo Found Python: %PYTHON_CMD% (%PYTHON_VERSION%)
echo.

REM 解析命令行参数
:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--plugin-host" (
    set PLUGIN_HOST=%~2
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--plugin-port" (
    set PLUGIN_PORT=%~2
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--api-host" (
    set API_HOST=%~2
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--api-port" (
    set API_PORT=%~2
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--config" (
    set CONFIG_FILE=%~2
    shift
    shift
    goto parse_args
)
if /i "%~1"=="--debug" (
    set DEBUG_MODE=--debug
    shift
    goto parse_args
)
if /i "%~1"=="--help" (
    echo Usage: %~nx0 [options]
    echo.
    echo Options:
    echo   --plugin-host HOST    Lightroom plugin host (default: 127.0.0.1^)
    echo   --plugin-port PORT    Lightroom plugin port (default: 7878^)
    echo   --api-host HOST       API server host (default: localhost^)
    echo   --api-port PORT       API server port (default: 7777^)
    echo   --config FILE         Path to configuration file
    echo   --debug               Enable debug logging
    echo   --help                Show this help message
    echo.
    echo Examples:
    echo   # Use default configuration
    echo   %~nx0
    echo.
    echo   # Specify custom ports
    echo   %~nx0 --plugin-port 7878 --api-port 8888
    echo.
    echo   # Use custom config file
    echo   %~nx0 --config C:\path\to\config.json
    echo.
    echo   # Enable debug mode
    echo   %~nx0 --debug
    exit /b 0
)
echo Unknown option: %~1
echo Use --help for usage information
exit /b 1

:args_done

echo.
echo ========================================
echo  Lightroom API Server (Windows)
echo ========================================
echo.
echo Configuration:
echo   Plugin: %PLUGIN_HOST%:%PLUGIN_PORT%
echo   API Server: %API_HOST%:%API_PORT%
if not "%CONFIG_FILE%"=="" echo   Config File: %CONFIG_FILE%
if not "%DEBUG_MODE%"=="" echo   Debug Mode: Enabled
echo.
echo Prerequisites:
echo   1. Lightroom Classic is running
echo   2. XMPlayer plugin is installed and enabled
echo   3. Plugin socket server is listening on port %PLUGIN_PORT%
echo.
echo Press Ctrl+C to stop the server
echo.

REM 获取脚本所在目录
set SCRIPT_DIR=%~dp0

REM 使用增强版的服务器脚本（带自动重连功能）
set PYTHON_SCRIPT=%SCRIPT_DIR%lrc_api_server_v2.py

REM 检查增强版脚本是否存在
if not exist "%PYTHON_SCRIPT%" (
    echo Warning: Enhanced version not found, using original version...
    set PYTHON_SCRIPT=%SCRIPT_DIR%lrc_api_server.py
)

REM 检查Python脚本是否存在
if not exist "%PYTHON_SCRIPT%" (
    echo Error: Python script not found: %PYTHON_SCRIPT%
    exit /b 1
)

REM 构建 Python 命令参数
set PYTHON_ARGS=
if not "%PLUGIN_HOST%"=="" set PYTHON_ARGS=%PYTHON_ARGS% --plugin-host %PLUGIN_HOST%
if not "%PLUGIN_PORT%"=="" set PYTHON_ARGS=%PYTHON_ARGS% --plugin-port %PLUGIN_PORT%
if not "%API_HOST%"=="" set PYTHON_ARGS=%PYTHON_ARGS% --api-host %API_HOST%
if not "%API_PORT%"=="" set PYTHON_ARGS=%PYTHON_ARGS% --api-port %API_PORT%
if not "%CONFIG_FILE%"=="" set PYTHON_ARGS=%PYTHON_ARGS% --config "%CONFIG_FILE%"
if not "%DEBUG_MODE%"=="" set PYTHON_ARGS=%PYTHON_ARGS% %DEBUG_MODE%

echo Starting Lightroom API Server...
echo Command: %PYTHON_CMD% "%PYTHON_SCRIPT%" %PYTHON_ARGS%
echo.

REM 运行 Python 服务器
%PYTHON_CMD% "%PYTHON_SCRIPT%" %PYTHON_ARGS%

set EXIT_CODE=%ERRORLEVEL%

if %EXIT_CODE% equ 0 (
    echo.
    echo Server exited normally
) else (
    echo.
    echo Server exited with error code: %EXIT_CODE%
)

exit /b %EXIT_CODE%
