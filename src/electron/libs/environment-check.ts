/**
 * 环境检测模块（简化版）
 * 检测用户系统是否安装了必要的依赖（Python、pip 包）
 * 移除了 Conda 依赖，改为使用系统 Python
 */

import { exec } from "child_process";
import { promisify } from "util";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { app, shell } from "electron";

const execAsync = promisify(exec);

// ==================== 类型定义 ====================

// pip 包检测结果
export interface PipPackageStatus {
  name: string;
  installed: boolean;
  version?: string;
  tools: string[];
}

export interface PipCheckResult {
  pythonAvailable: boolean;
  pipAvailable: boolean;
  packages: PipPackageStatus[];
  missingPackages: string[];
  error?: string;
}

// 安装进度
export interface InstallProgress {
  step: string;
  current: number;
  total: number;
  message: string;
  status: 'pending' | 'running' | 'success' | 'error';
  error?: string;
}

// 安装结果
export interface PipInstallResult {
  success: boolean;
  error?: string;
  results?: Array<{
    package: string;
    success: boolean;
    error?: string;
  }>;
}

// 环境设置状态持久化
export interface EnvSetupState {
  version: string;
  timestamp: number;
  pythonInstalled: boolean;
  pipPackagesInstalled: string[];
  skipped: boolean;
}

// ==================== 常量定义 ====================

// pip 包与工具的映射
const PACKAGE_TOOL_MAP: Record<string, string[]> = {
  'requests': ['WebSearch', 'Sora2', 'Nanobanana', 'Nanobanana-Edit', 'JarvisArt'],
  'Pillow': ['JarvisArt', 'Nanobanana', 'Nanobanana-Edit'],
  'openai': ['JarvisArt'],
  'aiohttp': ['JarvisArt'],
  'json_repair': ['JarvisArt'],
  'tavily-python': ['WebSearch'],
};

// 兜底的核心包列表
export const FALLBACK_PACKAGES = [
  'requests',
  'Pillow', 
  'openai',
  'aiohttp',
  'json_repair',
  'tavily-python'
];

// ==================== 统一 requirements 文件读取 ====================

/**
 * 获取统一 requirements 文件路径
 * 支持开发模式和打包后的路径
 */
export function getUnifiedRequirementsPath(): string {
  const isDev = !app.isPackaged;
  
  if (isDev) {
    return join(app.getAppPath(), 'scripts/requirements.txt');
  } else {
    const appPath = app.getAppPath();
    const unpackedPath = appPath.replace('app.asar', 'app.asar.unpacked');
    return join(unpackedPath, 'scripts/requirements.txt');
  }
}

/**
 * 从统一 requirements 文件读取所有依赖包
 * 返回包名列表（不含版本号）
 */
export function readUnifiedRequirements(): string[] {
  try {
    const filePath = getUnifiedRequirementsPath();
    console.log(`[EnvCheck] Reading requirements from: ${filePath}`);
    
    if (!existsSync(filePath)) {
      console.warn(`[EnvCheck] Requirements file not found: ${filePath}, using fallback`);
      return FALLBACK_PACKAGES;
    }
    
    const content = readFileSync(filePath, 'utf-8');
    const packages: string[] = [];
    
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      // 跳过空行和注释
      if (!trimmed || trimmed.startsWith('#')) continue;
      
      // 提取包名（去除版本约束）
      const match = trimmed.match(/^([a-zA-Z0-9_-]+)/);
      if (match) {
        packages.push(match[1]);
      }
    }
    
    console.log(`[EnvCheck] Found ${packages.length} packages in requirements`);
    return packages.length > 0 ? packages : FALLBACK_PACKAGES;
    
  } catch (error) {
    console.error(`[EnvCheck] Error reading requirements file:`, error);
    return FALLBACK_PACKAGES;
  }
}

// ==================== Python 检测 ====================

// 缓存 Python 命令
let cachedPythonCmd: string | null | undefined = undefined;

/**
 * 检测可用的 Python 命令
 * @returns Python 命令 ("python3", "python", "py") 或 null
 */
export async function detectPythonCommand(): Promise<string | null> {
  // ========== 诊断日志开始 ==========
  console.log('[EnvCheck] ========== Python Detection Start ==========');
  console.log('[EnvCheck] Platform:', process.platform);
  console.log('[EnvCheck] Original PATH:', process.env.PATH || '(empty)');
  
  // 使用缓存
  if (cachedPythonCmd !== undefined) {
    console.log('[EnvCheck] Using cached result:', cachedPythonCmd);
    return cachedPythonCmd;
  }
  
  // GUI 应用可能没有完整的 PATH，需要扩展搜索路径
  const extraPaths = process.platform === 'darwin' 
    ? '/usr/local/bin:/opt/homebrew/bin:/usr/bin'
    : process.platform === 'win32'
      ? ''
      : '/usr/local/bin:/usr/bin';
  
  const extendedPath = extraPaths 
    ? `${extraPaths}:${process.env.PATH || ''}`
    : process.env.PATH || '';
  
  console.log('[EnvCheck] Extended PATH:', extendedPath);
  
  const execOptions = { 
    timeout: 5000,
    env: { ...process.env, PATH: extendedPath }
  };
  
  // macOS 优先检查绝对路径（解决 GUI 应用 PATH 问题）
  const candidates = process.platform === 'win32' 
    ? ['py -3', 'python3', 'python']
    : ['/usr/bin/python3', '/usr/local/bin/python3', '/opt/homebrew/bin/python3', 'python3', 'python'];
  
  console.log('[EnvCheck] Candidates to check:', candidates);
  
  for (const cmd of candidates) {
    // 对于绝对路径，先检查文件是否存在
    if (cmd.startsWith('/')) {
      const fileExists = existsSync(cmd);
      console.log(`[EnvCheck] ${cmd} exists: ${fileExists}`);
      if (!fileExists) {
        continue;
      }
    }
    
    try {
      console.log(`[EnvCheck] Trying to execute: ${cmd} --version`);
      const { stdout, stderr } = await execAsync(`${cmd} --version`, execOptions);
      // Python 版本可能输出到 stdout 或 stderr
      const output = stdout || stderr;
      console.log(`[EnvCheck] ${cmd} output: stdout="${stdout}", stderr="${stderr}"`);
      
      const versionMatch = output.match(/Python (\d+)\.(\d+)/);
      if (versionMatch) {
        const major = parseInt(versionMatch[1]);
        if (major >= 3) {
          console.log(`[EnvCheck] ✓ Found Python: ${cmd} (${output.trim()})`);
          cachedPythonCmd = cmd;
          return cmd;
        } else {
          console.log(`[EnvCheck] ${cmd} is Python ${major}, need Python 3+`);
        }
      } else {
        console.log(`[EnvCheck] ${cmd} output did not match Python version pattern`);
      }
    } catch (error) {
      // 输出完整的错误信息
      console.error(`[EnvCheck] ✗ ${cmd} failed:`, error);
    }
  }
  
  console.log('[EnvCheck] ✗ Python 3 not found after checking all candidates');
  console.log('[EnvCheck] ========== Python Detection End ==========');
  cachedPythonCmd = null;
  return null;
}

/**
 * 清除 Python 命令缓存（用户安装 Python 后调用）
 */
export function clearPythonCommandCache(): void {
  cachedPythonCmd = undefined;
  console.log('[EnvCheck] Python command cache cleared');
}

// ==================== 基础环境检测 ====================

export interface CommandCheckResult {
  installed: boolean;
  version?: string;
  path?: string;
}

export interface PythonCheckResult {
  pythonAvailable: boolean;
  pythonVersion?: string;
  pipAvailable: boolean;
  pipVersion?: string;
  homebrewAvailable?: boolean;
  homebrewVersion?: string;
}

/**
 * 检测基础环境（Python、pip、Homebrew）
 */
export async function checkEnvironment(): Promise<PythonCheckResult> {
  console.log('[EnvCheck] checkEnvironment() called');
  
  const result: PythonCheckResult = {
    pythonAvailable: false,
    pipAvailable: false,
  };

  // 检测 Python
  const pythonCmd = await detectPythonCommand();
  console.log('[EnvCheck] detectPythonCommand returned:', pythonCmd);
  
  if (pythonCmd) {
    result.pythonAvailable = true;
    try {
      const { stdout } = await execAsync(`${pythonCmd} --version`);
      const versionMatch = stdout.match(/Python ([\d.]+)/);
      if (versionMatch) {
        result.pythonVersion = versionMatch[1];
      }
      console.log('[EnvCheck] Python version:', result.pythonVersion);
    } catch (error) {
      console.error('[EnvCheck] Failed to get Python version:', error);
    }
  }

  // 检测 pip
  if (result.pythonAvailable && pythonCmd) {
    try {
      const { stdout } = await execAsync(`${pythonCmd} -m pip --version`);
      result.pipAvailable = true;
      const versionMatch = stdout.match(/pip ([\d.]+)/);
      if (versionMatch) {
        result.pipVersion = versionMatch[1];
      }
      console.log('[EnvCheck] pip version:', result.pipVersion);
    } catch (error) {
      result.pipAvailable = false;
      console.error('[EnvCheck] pip not available:', error);
    }
  }

  // 检测 Homebrew (仅 macOS)
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execAsync('brew --version');
      result.homebrewAvailable = true;
      const versionMatch = stdout.match(/Homebrew ([\d.]+)/);
      if (versionMatch) {
        result.homebrewVersion = versionMatch[1];
      }
      console.log('[EnvCheck] Homebrew version:', result.homebrewVersion);
    } catch {
      result.homebrewAvailable = false;
      console.log('[EnvCheck] Homebrew not available');
    }
  }

  console.log('[EnvCheck] checkEnvironment() returning:', JSON.stringify(result));
  return result;
}

// ==================== pip 包检测 ====================

/**
 * 检测系统 pip 包安装状态
 */
export async function checkPipPackages(
  onProgress?: (progress: InstallProgress) => void
): Promise<PipCheckResult> {
  const result: PipCheckResult = {
    pythonAvailable: false,
    pipAvailable: false,
    packages: [],
    missingPackages: [],
  };

  // 检测 Python
  const pythonCmd = await detectPythonCommand();
  if (!pythonCmd) {
    result.error = 'Python 3 not found';
    return result;
  }
  result.pythonAvailable = true;

  // 从统一 requirements 文件读取需要的包
  const requiredPackages = readUnifiedRequirements();
  console.log(`[EnvCheck] Checking ${requiredPackages.length} required packages`);

  onProgress?.({
    step: 'pip-check',
    current: 0,
    total: requiredPackages.length,
    message: '正在检测 Python 包...',
    status: 'running',
  });

  // 获取已安装的包列表
  const installedPackages: Map<string, string> = new Map();
  try {
    const { stdout } = await execAsync(`${pythonCmd} -m pip list --format=json`, {
      timeout: 30000,
    });
    result.pipAvailable = true;

    const packageList = JSON.parse(stdout) as Array<{ name: string; version: string }>;
    for (const pkg of packageList) {
      installedPackages.set(pkg.name.toLowerCase(), pkg.version);
    }
  } catch (error) {
    result.error = `Failed to get pip package list: ${error}`;
    return result;
  }

  // 检查每个必需的包
  for (let i = 0; i < requiredPackages.length; i++) {
    const pkgName = requiredPackages[i];
    const normalizedName = pkgName.toLowerCase();
    const version = installedPackages.get(normalizedName);
    const isInstalled = !!version;

    result.packages.push({
      name: pkgName,
      installed: isInstalled,
      version: version,
      tools: PACKAGE_TOOL_MAP[pkgName] || [],
    });

    if (!isInstalled) {
      result.missingPackages.push(pkgName);
    }

    onProgress?.({
      step: 'pip-check',
      current: i + 1,
      total: requiredPackages.length,
      message: `检测 ${pkgName}...`,
      status: 'running',
    });
  }

  onProgress?.({
    step: 'pip-check',
    current: requiredPackages.length,
    total: requiredPackages.length,
    message: result.missingPackages.length > 0 
      ? `发现 ${result.missingPackages.length} 个缺失的包`
      : '所有依赖包已安装',
    status: 'success',
  });

  return result;
}

// ==================== pip 包安装 ====================

/**
 * 安装 pip 包（批量安装 + 降级策略）
 */
export async function installPipPackages(
  packages: string[],
  onProgress?: (progress: InstallProgress) => void
): Promise<PipInstallResult> {
  const pythonCmd = await detectPythonCommand();
  if (!pythonCmd) {
    return { success: false, error: 'Python 3 未安装' };
  }

  if (packages.length === 0) {
    return { success: true, results: [] };
  }

  onProgress?.({
    step: 'pip-install',
    current: 0,
    total: packages.length,
    message: '正在批量安装依赖...',
    status: 'running',
  });

  // 优先批量安装（更快）
  const packagesStr = packages.join(' ');
  try {
    console.log(`[EnvCheck] Batch installing: ${packagesStr}`);
    await execAsync(
      `${pythonCmd} -m pip install --user ${packagesStr}`,
      { timeout: 300000 }  // 5分钟超时
    );
    
    onProgress?.({
      step: 'pip-install',
      current: packages.length,
      total: packages.length,
      message: '所有依赖安装完成！',
      status: 'success',
    });
    
    return { 
      success: true, 
      results: packages.map(p => ({ package: p, success: true })) 
    };
    
  } catch (batchError) {
    console.log('[EnvCheck] Batch install failed, falling back to one-by-one...');
    
    // 降级：逐个安装以定位失败的包
    return installPackagesOneByOne(packages, pythonCmd, onProgress);
  }
}

/**
 * 逐个安装 pip 包（用于批量安装失败时的降级）
 */
async function installPackagesOneByOne(
  packages: string[],
  pythonCmd: string,
  onProgress?: (progress: InstallProgress) => void
): Promise<PipInstallResult> {
  const result: PipInstallResult = {
    success: true,
    results: [],
  };

  for (let i = 0; i < packages.length; i++) {
    const packageName = packages[i];

    onProgress?.({
      step: 'pip-install',
      current: i + 1,
      total: packages.length,
      message: `正在安装 ${packageName}...`,
      status: 'running',
    });

    try {
      await execAsync(
        `${pythonCmd} -m pip install --user ${packageName}`,
        { timeout: 120000 }  // 2分钟超时
      );
      
      result.results?.push({
        package: packageName,
        success: true,
      });
      
      console.log(`[EnvCheck] ✓ Installed ${packageName}`);
      
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      result.results?.push({
        package: packageName,
        success: false,
        error: errorMsg,
      });
      result.success = false;
      
      console.error(`[EnvCheck] ✗ Failed to install ${packageName}: ${errorMsg}`);
    }
  }

  const failedPackages = result.results?.filter(r => !r.success).map(r => r.package) || [];
  
  onProgress?.({
    step: 'pip-install',
    current: packages.length,
    total: packages.length,
    message: result.success 
      ? '所有依赖安装完成！'
      : `部分包安装失败: ${failedPackages.join(', ')}`,
    status: result.success ? 'success' : 'error',
  });

  return result;
}

// ==================== Homebrew 安装 ====================

/**
 * 使用 Homebrew 安装 Python (仅 macOS)
 */
export async function installPythonWithHomebrew(): Promise<{ success: boolean; error?: string }> {
  if (process.platform !== 'darwin') {
    return { success: false, error: 'Homebrew is only available on macOS' };
  }

  try {
    // 检查 Homebrew 是否安装
    await execAsync('brew --version');
  } catch {
    return { success: false, error: 'Homebrew is not installed' };
  }

  try {
    console.log('[EnvCheck] Installing Python via Homebrew...');
    await execAsync('brew install python3', { timeout: 300000 });
    
    // 清除缓存以便重新检测
    clearPythonCommandCache();
    
    return { success: true };
  } catch (error) {
    return { 
      success: false, 
      error: error instanceof Error ? error.message : String(error) 
    };
  }
}

/**
 * 打开外部链接（用于引导用户下载安装）
 */
export async function openInstallUrl(url: string): Promise<void> {
  await shell.openExternal(url);
}

// ==================== 状态持久化 ====================

const ENV_STATE_FILE = 'env-setup-state.json';

function getEnvStateFilePath(): string {
  return join(app.getPath('userData'), ENV_STATE_FILE);
}

/**
 * 保存环境设置状态
 */
export function saveEnvSetupState(state: EnvSetupState): void {
  try {
    const filePath = getEnvStateFilePath();
    writeFileSync(filePath, JSON.stringify(state, null, 2));
    console.log('[EnvCheck] Saved env setup state');
  } catch (error) {
    console.error('[EnvCheck] Failed to save env setup state:', error);
  }
}

/**
 * 加载环境设置状态
 */
export function loadEnvSetupState(): EnvSetupState | null {
  try {
    const filePath = getEnvStateFilePath();
    if (!existsSync(filePath)) {
      return null;
    }
    const content = readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as EnvSetupState;
  } catch (error) {
    console.error('[EnvCheck] Failed to load env setup state:', error);
    return null;
  }
}

/**
 * 判断是否需要显示环境设置向导
 */
export async function shouldShowEnvSetupWizard(): Promise<boolean> {
  const state = loadEnvSetupState();
  
  // 如果没有保存的状态，显示向导
  if (!state) {
    console.log('[EnvCheck] No saved state, should show wizard');
    return true;
  }

  // 如果用户选择了跳过，不显示
  if (state.skipped) {
    console.log('[EnvCheck] User skipped, not showing wizard');
    return false;
  }

  // 如果版本不匹配，显示向导
  const currentVersion = app.getVersion();
  if (state.version !== currentVersion) {
    console.log(`[EnvCheck] Version mismatch (${state.version} vs ${currentVersion}), should show wizard`);
    return true;
  }

  // 如果 Python 已安装且所有包都已安装，不显示
  if (state.pythonInstalled && state.pipPackagesInstalled.length > 0) {
    // 重新检测确认
    const pythonCmd = await detectPythonCommand();
    if (pythonCmd) {
      const requiredPackages = readUnifiedRequirements();
      const allInstalled = requiredPackages.every(pkg => 
        state.pipPackagesInstalled.includes(pkg.toLowerCase())
      );
      if (allInstalled) {
        console.log('[EnvCheck] All packages installed, not showing wizard');
        return false;
      }
    }
  }

  console.log('[EnvCheck] Should show wizard');
  return true;
}

// ==================== 导出兼容性别名 ====================

// 为了兼容旧代码，保留这些导出
export const REQUIRED_PIP_PACKAGES = FALLBACK_PACKAGES;
