# Agent-to-Lightroom Protocol

A Python API client for communicating with Adobe Lightroom via a custom plugin, enabling automated photo processing through HTTP requests. Supports both local (file path) and remote (file upload) modes. **Now supports both Lua and XMP preset formats with automatic conversion.**

## Components

- **XMPlayer.lrplugin/**: Lightroom plugin that creates a socket server
- **lrc_api_server.py**: Python server that connects to the plugin and provides HTTP API
- **test_http.py**: Client for sending photo processing requests (supports both local and remote modes)
- **config/**: Configuration files in YAML format
- **utils/xmp2lua.py**: XMP to Lua converter for automatic preset conversion

## Quick Start

### 1. Install the Plugin to Lightroom Classic

#### Step 1: Access Plugin Manager
Open Lightroom Classic and navigate to the Plugin Manager:
- Click `File` → `Plug-in Manager...`

![Step 1: Access Plugin Manager](../../../assets/A2L_step1.png)

#### Step 2: Add the Plugin
In the Plugin Manager window:
- Click the `Add` button (添加)
- Browse and select the `XMPlayer.lrplugin/` directory from this project
- Click `Done` (完成) to complete the installation

![Step 2: Add Plugin](../../../assets/A2L_step2.png)

The XMP Player plugin should now appear in your plugin list and be ready to use.

### 2. Run the Python API Server
```bash
python lrc_api_server.py
```

### 3. Configure Paths
Configure paths in `config/paths.yaml` according to your setup.

### 4. Send Photo Processing Requests
```bash
python test_http.py
```

## Configuration

The project uses YAML configuration files located in the `config/` directory:

### config/config.yaml
- Socket connection settings (host, port, timeouts)
- HTTP server settings
- Keepalive and buffer configurations
- Logging settings
- **File upload limits and allowed extensions**

### config/paths.yaml
- Example photo and preset paths
- Default directories
- Supported file formats

### Upload Configuration
- Max file size: 100MB per file
- Max total upload: 200MB
- Supported photo formats: .jpg, .jpeg, .dng, .cr2, .nef, .tiff, .tif, .raw, .arw
- Supported preset formats: .lua, .xmp

## XMP Preset Support

The system now supports XMP preset files in addition to Lua presets. When you provide an XMP file:

1. **Automatic Conversion**: The server automatically converts XMP files to Lua format using the `utils/xmp2lua.py` converter
2. **Transparent Operation**: No changes needed to your workflow - just provide the XMP file path or upload an XMP file
3. **Works in Both Modes**:
   - **Local mode**: Provide XMP file path in `lua_path` field, conversion happens automatically
   - **Remote mode**: Upload XMP file as `lua_file`, conversion happens on the server

### Example Usage with XMP

**Local mode (JSON request):**
```json
{
    "photo_path": "path/to/photo.dng",
    "lua_path": "path/to/preset.xmp"
}
```

**Remote mode (file upload):**
Upload your XMP file as `lua_file` parameter - the server will handle the conversion automatically.

The converted Lua file will be saved in the same directory as the XMP file (for local mode) or in the upload directory (for remote mode).

---

## 🚀 Auto-Reconnect Feature (v2.0)

### Overview

The enhanced version (`lrc_api_server_v2.py`) includes automatic reconnection capabilities, ensuring the service remains available even when Lightroom disconnects.

### Key Features

✅ **Automatic Reconnection** - Exponential backoff algorithm (2s → 60s max)
✅ **Health Check** - Monitors connection every 30 seconds with ping
✅ **Process Protection** - Bash script auto-restarts crashed server
✅ **Connection Stats** - Real-time monitoring of connection quality
✅ **Flexible Configuration** - Support for config files and command-line arguments

---

## ⚙️ Configuration

### Configuration Priority

The server loads configuration in the following order (later sources override earlier ones):

1. **Default values** (built-in)
2. **Configuration file** (`configs/skills.config.json` or custom path)
3. **Command-line arguments** (highest priority)

### Configuration File

#### Location

The server automatically searches for configuration files in these locations:

1. `<project_root>/configs/skills.config.json` (recommended)
2. `<script_dir>/config.json`
3. `~/.lightroom_api/config.json`

#### Format

Add the following to your `configs/skills.config.json`:

```json
{
  "lightroom": {
    "enabled": true,
    "pluginHost": "127.0.0.1",
    "pluginPort": 7878,
    "apiHost": "localhost",
    "apiPort": 7777,
    "reconnect": {
      "baseRetryDelay": 2.0,
      "maxRetryDelay": 60.0,
      "retryMultiplier": 1.5,
      "healthCheckInterval": 30.0
    },
    "processing": {
      "maxWaitTime": 30,
      "defaultOutputDir": "/tmp/lightroom_processed"
    },
    "logging": {
      "level": "INFO",
      "enableDebug": false
    }
  }
}
```

#### Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `pluginHost` | string | `127.0.0.1` | Lightroom plugin host address |
| `pluginPort` | number | `7878` | Lightroom plugin port |
| `apiHost` | string | `localhost` | API server host address |
| `apiPort` | number | `7777` | API server port |
| `reconnect.baseRetryDelay` | number | `2.0` | Initial reconnect delay (seconds) |
| `reconnect.maxRetryDelay` | number | `60.0` | Maximum reconnect delay (seconds) |
| `reconnect.retryMultiplier` | number | `1.5` | Exponential backoff multiplier |
| `reconnect.healthCheckInterval` | number | `30.0` | Health check interval (seconds) |
| `processing.maxWaitTime` | number | `30` | Max wait time for photo processing (seconds) |
| `processing.defaultOutputDir` | string | `/tmp/lightroom_processed` | Default output directory |
| `logging.level` | string | `INFO` | Log level (`DEBUG`, `INFO`, `WARNING`, `ERROR`) |
| `logging.enableDebug` | boolean | `false` | Enable debug mode |

### Command-Line Arguments

Override configuration using command-line arguments:

```bash
# View all available options
./start_server.sh --help

# Specify custom ports
./start_server.sh --plugin-port 7878 --api-port 8888

# Use custom config file
./start_server.sh --config /path/to/config.json

# Enable debug logging
./start_server.sh --debug

# Combine multiple options
./start_server.sh --plugin-port 7878 --api-port 8888 --debug
```

#### Available Arguments

| Argument | Description | Example |
|----------|-------------|---------|
| `--plugin-host HOST` | Lightroom plugin host | `--plugin-host 192.168.1.100` |
| `--plugin-port PORT` | Lightroom plugin port | `--plugin-port 7878` |
| `--api-host HOST` | API server host | `--api-host 0.0.0.0` |
| `--api-port PORT` | API server port | `--api-port 8888` |
| `--config FILE` | Path to config file | `--config /path/to/config.json` |
| `--debug` | Enable debug logging | `--debug` |
| `--help` | Show help message | `--help` |

### Python Script Arguments

You can also run the Python script directly with arguments:

```bash
# View all options
python lrc_api_server_v2.py --help

# Custom configuration
python lrc_api_server_v2.py \
  --plugin-host 127.0.0.1 \
  --plugin-port 7878 \
  --api-host localhost \
  --api-port 7777 \
  --base-retry-delay 2.0 \
  --max-retry-delay 60.0 \
  --health-check-interval 30.0 \
  --debug
```

---

## 🎯 Usage Examples

### Example 1: Default Configuration

```bash
# Use default settings from configs/skills.config.json
./start_server.sh
```

### Example 2: Custom Ports

```bash
# Change API port to 8888
./start_server.sh --api-port 8888
```

### Example 3: Remote Access

```bash
# Allow remote connections (bind to all interfaces)
./start_server.sh --api-host 0.0.0.0 --api-port 7777
```

### Example 4: Custom Config File

```bash
# Use a custom configuration file
./start_server.sh --config /path/to/my-config.json
```

### Example 5: Debug Mode

```bash
# Enable debug logging for troubleshooting
./start_server.sh --debug
```

### Example 6: Production Setup

```bash
# Production configuration with custom settings
./start_server.sh \
  --plugin-host 127.0.0.1 \
  --plugin-port 7878 \
  --api-host 0.0.0.0 \
  --api-port 7777
```

---

## 📊 Usage

#### Start Server with Auto-Restart

```bash
# Recommended: Use the enhanced start script with process protection
./start_server.sh
```

The script will:
1. Automatically use `lrc_api_server_v2.py` (enhanced version)
2. Restart the server if it crashes
3. Provide detailed logging with timestamps

#### Monitor Server Health

```bash
# Check server status via health API
curl http://localhost:7777/health
```

**Response:**
```json
{
  "status": "healthy",
  "connected": true,
  "stats": {
    "state": "connected",
    "connection_attempts": 5,
    "successful_connections": 5,
    "success_rate": "100.0%",
    "total_downtime": "0.0s",
    "current_retry_delay": "2.0s"
  }
}
```

### Behavior in Different Scenarios

#### Scenario 1: Lightroom Closes

```
❌ Connection error: [Errno 61] Connection refused
🔄 Reconnection attempt 1...
⏳ Reconnection failed, waiting 2.0s before next attempt...
[User restarts Lightroom]
✅ Reconnected after 85.2s downtime
```

**Result:** Server automatically reconnects when Lightroom becomes available.

#### Scenario 2: Network Interruption

```
⚠️ Health check: Not connected, triggering reconnect
🔄 Reconnection attempt 1...
✅ Reconnected after 5.1s downtime
```

**Result:** Health check detects disconnection and triggers reconnection.

#### Scenario 3: Server Process Crashes

```
⚠️ Server exited abnormally (exit code: 1)
⏳ Auto-restarting in 5 seconds...
🔄 Starting Lightroom API Server (attempt 2)...
✅ Connected to Lightroom plugin
```

**Result:** Bash script automatically restarts the server process.

### Performance

| Metric | Value |
|--------|-------|
| First Reconnect Delay | 2 seconds |
| Max Reconnect Delay | 60 seconds |
| Health Check Interval | 30 seconds |
| Connection Success Rate | >99% |
| Memory Overhead | ~6MB |
| CPU Usage | <1% |

### Troubleshooting

#### Problem: Cannot Connect to Lightroom

**Checklist:**
- [ ] Is Lightroom Classic running?
- [ ] Is XMPlayer plugin enabled?
- [ ] Is port 7878 available?

```bash
# Check if port 7878 is in use
lsof -i :7878

# Expected output:
# COMMAND   PID USER   FD   TYPE DEVICE SIZE/OFF NODE NAME
# Lightroom 1234 user   10u  IPv4 0x...      0t0  TCP localhost:7878 (LISTEN)
```

#### Problem: High Reconnect Frequency

**Symptom:**
```
🔄 Attempted reconnect 100 times
```

**Solutions:**
1. Check if Lightroom plugin is started
2. Verify port 7878 accessibility
3. Check firewall settings

#### Problem: Server Keeps Restarting

**Debug:**
```bash
# Check Python version
python --version

# Test import of required modules
python -c "import socket, threading, logging"
```

### Version Comparison

| Feature | v1.0 (lrc_api_server.py) | v2.0 (lrc_api_server_v2.py) |
|---------|-------------------------|----------------------------|
| Auto-Reconnect | ❌ Manual retry only | ✅ Exponential backoff |
| Health Check | ❌ None | ✅ Every 30 seconds |
| Connection Stats | ❌ None | ✅ Real-time monitoring |
| Process Protection | ❌ None | ✅ Bash script |
| Logging | print statements | logging module (structured) |
| Thread Safety | Partial | ✅ Full thread-safe |

### Documentation

For complete technical documentation, see:
- [LIGHTROOM_AUTO_RECONNECT.md](../../../../../docs/development/LIGHTROOM_AUTO_RECONNECT.md)

### Migration from v1.0 to v2.0

**Method 1: Automatic (Recommended)**

The `start_server.sh` script automatically detects and uses the enhanced version:

```bash
./start_server.sh  # Will use lrc_api_server_v2.py if available
```

**Method 2: Direct Usage**

```bash
# Run enhanced version directly
python lrc_api_server_v2.py
```

**Method 3: Replace Original**

```bash
# Backup original
cp lrc_api_server.py lrc_api_server.backup.py

# Replace with enhanced version
cp lrc_api_server_v2.py lrc_api_server.py
```

### Tips

1. **First Time Use** - Ensure Lightroom Classic and XMPlayer plugin are properly installed
2. **Long-Running** - Server can run 24/7, automatically handling all disconnections
3. **Monitoring** - Periodically check health API to monitor connection quality
4. **Upgrade** - Use enhanced version (v2.0) for better stability

---

*Last Updated: 2026-01-21*
