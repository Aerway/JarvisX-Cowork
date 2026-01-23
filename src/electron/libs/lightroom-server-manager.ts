import { spawn, ChildProcess, execSync } from 'child_process';
import { BrowserWindow, app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import treeKill from 'tree-kill';

export type ServerStatus = 'stopped' | 'starting' | 'running' | 'error';

export class LightroomServerManager {
  private serverProcess: ChildProcess | null = null;
  private status: ServerStatus = 'stopped';
  private mainWindow: BrowserWindow | null = null;
  private isOperating = false;  // 防止并发操作

  // 日志缓冲区（最多保留 500 条）
  private logBuffer: Array<{
    timestamp: string;
    message: string;
    type: 'info' | 'error' | 'warn';
  }> = [];
  private readonly MAX_LOG_BUFFER_SIZE = 500;

  constructor(private config: any) {}

  /**
   * 获取当前操作系统平台
   */
  private getPlatform(): 'windows' | 'unix' {
    return process.platform === 'win32' ? 'windows' : 'unix';
  }

  /**
   * 获取脚本路径（支持开发环境和打包后环境）
   * 增强版：支持多路径尝试和执行权限处理
   */
  private getScriptPath(): string {
    const isDev = !app.isPackaged;
    const platform = this.getPlatform();
    const scriptName = platform === 'windows' ? 'start_server.bat' : 'start_server.sh';

    // 开发环境
    if (isDev) {
      const devPath = path.join(
        app.getAppPath(),
        'scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom',
        scriptName
      );
      this.sendLog(`开发环境脚本路径: ${devPath}`, 'info');
      if (!fs.existsSync(devPath)) {
        throw new Error(`开发环境脚本文件不存在: ${devPath}`);
      }
      return devPath;
    }

    // 打包环境：尝试多个可能的路径
    const possiblePaths = [
      // 路径 1: Resources/app.asar.unpacked/scripts/（asarUnpack 配置）
      path.join(
        process.resourcesPath,
        'app.asar.unpacked/scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom',
        scriptName
      ),
      // 路径 2: Resources/scripts/（files 配置，备用）
      path.join(
        process.resourcesPath,
        'scripts/JarvisArt/clients/lrc_scripts/clients/agent_to_lightroom',
        scriptName
      )
    ];

    for (const testPath of possiblePaths) {
      this.sendLog(`尝试路径: ${testPath}`, 'info');
      if (fs.existsSync(testPath)) {
        this.sendLog(`找到脚本文件: ${testPath}`, 'info');

        // Unix 系统检查执行权限
        if (process.platform !== 'win32') {
          try {
            const stats = fs.statSync(testPath);
            const hasExecutePermission = (stats.mode & 0o111) !== 0;
            if (!hasExecutePermission) {
              this.sendLog('脚本缺少执行权限，正在修复...', 'warn');
              fs.chmodSync(testPath, 0o755);
              this.sendLog('执行权限已修复', 'info');
            }
          } catch (error: any) {
            this.sendLog(`权限检查失败: ${error.message}`, 'warn');
          }
        }

        return testPath;
      }
    }

    // 所有路径都失败
    const errorMsg = `脚本文件不存在，已尝试以下路径:\n${possiblePaths.join('\n')}`;
    this.sendLog(errorMsg, 'error');
    throw new Error(errorMsg);
  }

  setMainWindow(window: BrowserWindow) {
    this.mainWindow = window;
  }

  private sendLog(message: string, type: 'info' | 'error' | 'warn' = 'info') {
    const logEntry = {
      timestamp: new Date().toISOString(),
      message,
      type
    };

    // 添加到缓冲区
    this.logBuffer.push(logEntry);

    // 限制缓冲区大小
    if (this.logBuffer.length > this.MAX_LOG_BUFFER_SIZE) {
      this.logBuffer.shift(); // 移除最旧的日志
    }

    // 发送到前端
    if (this.mainWindow) {
      this.mainWindow.webContents.send('lightroom-server:log', { message, type });
    }

    console.log(`[Lightroom Server ${type.toUpperCase()}]`, message);
  }

  private updateStatus(status: ServerStatus) {
    this.status = status;
    if (this.mainWindow) {
      this.mainWindow.webContents.send('lightroom-server:status-change', status);
    }
  }

  async startServer(): Promise<{ success: boolean; error?: string }> {
    // 防止并发操作
    if (this.isOperating) {
      return { success: false, error: '操作进行中，请稍候...' };
    }

    if (this.status === 'starting') {
      return { success: false, error: '服务器正在启动中' };
    }

    if (this.status === 'running') {
      return { success: true };
    }

    this.isOperating = true;

    try {
      this.updateStatus('starting');
      this.sendLog('开始启动 Lightroom API 服务器...');

      // 1. 获取脚本路径
      const scriptPath = this.getScriptPath();
      const platform = this.getPlatform();

      // 2. 检查脚本文件是否存在
      if (!fs.existsSync(scriptPath)) {
        throw new Error(`脚本文件不存在: ${scriptPath}`);
      }
      this.sendLog(`脚本路径: ${scriptPath}`);

      // 3. 构建启动命令（根据平台）
      let command: string;
      let args: string[];

      if (platform === 'windows') {
        // Windows: 直接调用.bat文件
        command = scriptPath;
        args = [
          '--api-host', this.config.apiHost || 'localhost',
          '--api-port', (this.config.apiPort || 7777).toString()
        ];

        // 添加其他可选参数
        if (this.config.pluginHost) {
          args.push('--plugin-host', this.config.pluginHost);
        }
        if (this.config.pluginPort) {
          args.push('--plugin-port', this.config.pluginPort.toString());
        }
      } else {
        // Unix (macOS/Linux): 使用bash调用.sh文件
        command = 'bash';
        args = [
          scriptPath,
          '--api-host', this.config.apiHost || 'localhost',
          '--api-port', (this.config.apiPort || 7777).toString()
        ];

        // 添加其他可选参数
        if (this.config.pluginHost) {
          args.push('--plugin-host', this.config.pluginHost);
        }
        if (this.config.pluginPort) {
          args.push('--plugin-port', this.config.pluginPort.toString());
        }
      }

      this.sendLog(`启动命令: ${command} ${args.join(' ')}`);

      // 4. 启动进程
      this.serverProcess = spawn(command, args, {
        detached: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: platform === 'windows' // Windows需要shell环境
      });

      // 5. 监听 stdout
      this.serverProcess.stdout?.on('data', (data) => {
        const message = data.toString().trim();
        this.sendLog(message, 'info');
      });

      // 6. 监听 stderr
      this.serverProcess.stderr?.on('data', (data) => {
        const message = data.toString().trim();
        this.sendLog(message, 'error');
      });

      // 7. 监听进程退出
      this.serverProcess.on('exit', (code) => {
        this.sendLog(`服务器进程退出,代码: ${code}`, code === 0 ? 'info' : 'error');
        this.serverProcess = null;
        this.updateStatus(code === 0 ? 'stopped' : 'error');
      });

      // 8. 等待服务器启动
      const started = await this.waitForServerReady(30000);

      if (started) {
        this.updateStatus('running');
        this.sendLog('服务器启动成功!', 'info');
        return { success: true };
      } else {
        this.updateStatus('error');
        this.sendLog('服务器启动超时', 'error');
        return { success: false, error: '启动超时' };
      }

    } catch (error: any) {
      this.updateStatus('error');
      this.sendLog(`启动失败: ${error.message}`, 'error');
      return { success: false, error: error.message };
    } finally {
      this.isOperating = false;
    }
  }

  /**
   * 终止进程树（包括所有子进程）
   */
  private killProcessTree(pid: number, signal: string = 'SIGTERM'): Promise<void> {
    return new Promise((resolve, reject) => {
      treeKill(pid, signal, (error) => {
        if (error) {
          if (error.message && (error.message.includes('ESRCH') || error.message.includes('not found'))) {
            this.sendLog(`进程 ${pid} 已不存在`, 'info');
            resolve();
          } else {
            // 降级方案：使用系统命令
            this.sendLog('tree-kill 失败，使用系统命令降级', 'warn');
            try {
              if (process.platform === 'win32') {
                execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' });
              } else {
                try {
                  execSync(`pkill -P ${pid}`, { stdio: 'ignore' });
                } catch {
                  // 可能没有子进程
                }
                execSync(`kill -${signal} ${pid}`, { stdio: 'ignore' });
              }
              resolve();
            } catch (cmdError: any) {
              try {
                process.kill(pid, 0);
                reject(cmdError);
              } catch {
                this.sendLog(`进程 ${pid} 已不存在`, 'info');
                resolve();
              }
            }
          }
        } else {
          resolve();
        }
      });
    });
  }

  /**
   * 等待进程退出（基于事件监听）
   */
  private waitForProcessExit(timeout: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.serverProcess) {
        resolve();
        return;
      }

      const timer = setTimeout(() => {
        reject(new Error('进程退出超时'));
      }, timeout);

      this.serverProcess.once('exit', (code, signal) => {
        clearTimeout(timer);
        this.sendLog(`进程已退出 (code: ${code}, signal: ${signal})`, 'info');
        resolve();
      });
    });
  }

  /**
   * 清理僵尸进程（通过端口查找残留进程）
   */
  private async cleanupZombieProcesses(): Promise<void> {
    try {
      const platform = process.platform;
      const port = this.config.apiPort || 7777;

      if (platform === 'darwin' || platform === 'linux') {
        const result = execSync(`lsof -ti :${port}`, { encoding: 'utf-8' }).trim();
        if (result) {
          const pids = result.split('\n').filter(pid => pid.trim());
          for (const pidStr of pids) {
            const pid = parseInt(pidStr);
            if (!isNaN(pid)) {
              this.sendLog(`发现残留进程 PID ${pid}，正在清理...`, 'warn');
              await this.killProcessTree(pid, 'SIGKILL');
            }
          }
        }
      } else if (platform === 'win32') {
        const result = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf-8' }).trim();
        if (result) {
          const lines = result.split('\n');
          const pids = new Set<number>();
          for (const line of lines) {
            const match = line.match(/\s+(\d+)\s*$/);
            if (match) {
              pids.add(parseInt(match[1]));
            }
          }
          for (const pid of pids) {
            this.sendLog(`发现残留进程 PID ${pid}，正在清理...`, 'warn');
            await this.killProcessTree(pid, 'SIGKILL');
          }
        }
      }
    } catch (error: any) {
      if (!error.message.includes('No such process') && !error.message.includes('not found')) {
        this.sendLog(`僵尸进程检查失败: ${error.message}`, 'warn');
      }
    }
  }

  async stopServer(): Promise<void> {
    // 防止并发操作
    if (this.isOperating) {
      this.sendLog('操作进行中，请稍候...', 'warn');
      return;
    }

    if (!this.serverProcess) {
      this.sendLog('服务器未运行');
      this.updateStatus('stopped');
      return;
    }

    this.isOperating = true;
    this.sendLog('正在停止服务器...');

    try {
      const pid = this.serverProcess.pid;

      if (!pid) {
        this.sendLog('无法获取进程 PID', 'error');
        this.serverProcess = null;
        this.updateStatus('stopped');
        return;
      }

      // Windows 平台特殊处理：直接使用 SIGKILL
      const signal = process.platform === 'win32' ? 'SIGKILL' : 'SIGTERM';

      // 步骤 1：终止进程树
      this.sendLog(`发送 ${signal} 信号到进程 ${pid}...`, 'info');
      await this.killProcessTree(pid, signal);

      // 步骤 2：等待进程退出（5 秒超时）
      try {
        await this.waitForProcessExit(5000);
        this.sendLog('进程已正常退出', 'info');
      } catch (error) {
        // 超时后强制 SIGKILL
        this.sendLog('进程未在超时内退出，强制终止...', 'warn');
        await this.killProcessTree(pid, 'SIGKILL');

        // 再等待 2 秒
        try {
          await this.waitForProcessExit(2000);
        } catch {
          this.sendLog('强制终止后进程仍未退出', 'error');
        }
      }

      // 步骤 3：清理僵尸进程（兜底方案）
      await this.cleanupZombieProcesses();

      // 清理状态
      this.serverProcess = null;
      this.updateStatus('stopped');
      this.sendLog('服务器已停止', 'info');

    } catch (error: any) {
      this.sendLog(`停止失败: ${error.message}`, 'error');
      this.updateStatus('error');
    } finally {
      this.isOperating = false;
    }
  }

  getStatus(): ServerStatus {
    return this.status;
  }

  /**
   * 获取缓存的日志
   */
  getLogs(): Array<{timestamp: string; message: string; type: 'info' | 'error' | 'warn'}> {
    return [...this.logBuffer]; // 返回副本
  }

  /**
   * 清空日志缓冲区
   */
  clearLogs(): void {
    this.logBuffer = [];
    if (this.mainWindow) {
      this.mainWindow.webContents.send('lightroom-server:logs-cleared');
    }
  }

  /**
   * 更新配置（不重新创建实例）
   */
  updateConfig(newConfig: any): void {
    this.config = newConfig;
    this.sendLog('配置已更新', 'info');

    // 如果服务器正在运行，提示用户需要重启
    if (this.status === 'running') {
      this.sendLog('配置已更新，重启服务器后生效', 'warn');
    }
  }

  private async findCondaPath(): Promise<string> {
    // 尝试常见的 conda 路径
    const possiblePaths = [
      '/opt/homebrew/bin/conda',
      '/usr/local/bin/conda',
      '/opt/anaconda3/bin/conda',
      '/opt/miniconda3/bin/conda',
      process.env.HOME + '/anaconda3/bin/conda',
      process.env.HOME + '/miniconda3/bin/conda'
    ];

    for (const condaPath of possiblePaths) {
      if (fs.existsSync(condaPath)) {
        return condaPath;
      }
    }

    // 尝试从 PATH 中查找
    return 'conda';
  }

  private async waitForServerReady(timeout: number): Promise<boolean> {
    const startTime = Date.now();
    const checkInterval = 1000;

    while (Date.now() - startTime < timeout) {
      if (await this.checkHealth()) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    return false;
  }

  private async checkHealth(): Promise<boolean> {
    try {
      const url = `http://${this.config.apiHost || 'localhost'}:${this.config.apiPort || 7777}/health`;
      const response = await fetch(url, { method: 'GET' });
      return response.ok;
    } catch {
      return false;
    }
  }
}

// 全局实例
let serverManager: LightroomServerManager | null = null;

export function initLightroomServerManager(config: any, mainWindow: BrowserWindow) {
  serverManager = new LightroomServerManager(config);
  serverManager.setMainWindow(mainWindow);
  return serverManager;
}

export function getLightroomServerManager(): LightroomServerManager | null {
  return serverManager;
}
