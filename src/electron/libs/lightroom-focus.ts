/**
 * Lightroom Focus Module
 * 
 * 用于在 Lightroom Classic 中定位并选中指定图片，切换到 Develop 模块。
 * 通过 HTTP API 与 lrc_api_server.py 通信，再由其通过 Socket 与 Lightroom 插件交互。
 */

import { existsSync } from "fs";
import { shell } from "electron";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export interface FocusResult {
  success: boolean;
  message: string;
  photoPath?: string;
}

const LIGHTROOM_API_URL = "http://localhost:7777/focus";
const REQUEST_TIMEOUT = 5000; // 5 seconds

// Lightroom Classic 应用名称（不同平台可能不同）
const LIGHTROOM_APP_NAME_MAC = "Adobe Lightroom Classic";
const LIGHTROOM_APP_NAME_WIN = "Lightroom";

/**
 * 将 Lightroom 窗口激活到前台
 * 使用平台原生命令实现窗口聚焦
 */
async function activateLightroomWindow(): Promise<boolean> {
  const platform = process.platform;
  
  try {
    if (platform === "darwin") {
      // macOS: 使用 AppleScript 激活应用窗口
      const script = `tell application "${LIGHTROOM_APP_NAME_MAC}" to activate`;
      console.log("[LightroomFocus] Activating Lightroom window (macOS)...");
      await execAsync(`osascript -e '${script}'`);
      console.log("[LightroomFocus] Lightroom window activated");
      return true;
    } else if (platform === "win32") {
      // Windows: 使用 PowerShell 激活应用窗口
      // 首先尝试查找 Lightroom 窗口并激活
      const psScript = `
        $app = Get-Process | Where-Object { $_.MainWindowTitle -like "*${LIGHTROOM_APP_NAME_WIN}*" } | Select-Object -First 1
        if ($app) {
          $sig = '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);'
          Add-Type -MemberDefinition $sig -Name WinAPI -Namespace SetFG
          [SetFG.WinAPI]::SetForegroundWindow($app.MainWindowHandle)
        }
      `;
      console.log("[LightroomFocus] Activating Lightroom window (Windows)...");
      await execAsync(`powershell -Command "${psScript.replace(/\n/g, ' ')}"`);
      console.log("[LightroomFocus] Lightroom window activated");
      return true;
    } else {
      console.log("[LightroomFocus] Unsupported platform for window activation:", platform);
      return false;
    }
  } catch (error) {
    console.error("[LightroomFocus] Failed to activate Lightroom window:", error);
    return false;
  }
}

/**
 * 在 Lightroom 中定位并选中指定图片
 * 
 * @param photoPath - 要定位的图片文件路径
 * @returns Promise<FocusResult> - 操作结果
 */
export async function focusPhotoInLightroom(photoPath: string): Promise<FocusResult> {
  console.log("[LightroomFocus] Attempting to focus photo:", photoPath);
  
  // 验证文件路径
  if (!photoPath || typeof photoPath !== "string") {
    return {
      success: false,
      message: "Invalid photo path provided"
    };
  }
  
  // 验证文件存在
  if (!existsSync(photoPath)) {
    return {
      success: false,
      message: `Photo file not found: ${photoPath}`
    };
  }
  
  try {
    // 使用 AbortController 实现超时
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    
    const response = await fetch(LIGHTROOM_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ photo_path: photoPath }),
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    const result = await response.json();
    
    if (response.ok && result.status === "success") {
      console.log("[LightroomFocus] Successfully focused photo:", photoPath);
      
      // 激活 Lightroom 窗口，使其显示在前台
      await activateLightroomWindow();
      
      return {
        success: true,
        message: result.message || "Photo focused in Lightroom",
        photoPath
      };
    } else {
      console.error("[LightroomFocus] Focus failed:", result.error);
      return {
        success: false,
        message: result.error || "Failed to focus photo in Lightroom"
      };
    }
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    // 检查是否是连接错误（服务未运行）
    if (errorMessage.includes("ECONNREFUSED") || errorMessage.includes("fetch failed")) {
      console.error("[LightroomFocus] Cannot connect to Lightroom API server");
      return {
        success: false,
        message: "无法连接到 Lightroom 服务。请确保 Lightroom 已启动且 API 服务正在运行。"
      };
    }
    
    // 检查是否是超时错误
    if (errorMessage.includes("aborted") || errorMessage.includes("timeout")) {
      console.error("[LightroomFocus] Request timeout");
      return {
        success: false,
        message: "请求超时。Lightroom 可能未响应。"
      };
    }
    
    console.error("[LightroomFocus] Unexpected error:", error);
    return {
      success: false,
      message: `操作失败: ${errorMessage}`
    };
  }
}

/**
 * 降级方案：在系统文件管理器中显示文件
 * 
 * @param photoPath - 要显示的图片文件路径
 * @returns Promise<FocusResult> - 操作结果
 */
export async function showPhotoInFolder(photoPath: string): Promise<FocusResult> {
  console.log("[LightroomFocus] Showing photo in folder:", photoPath);
  
  if (!photoPath || typeof photoPath !== "string") {
    return {
      success: false,
      message: "Invalid photo path provided"
    };
  }
  
  if (!existsSync(photoPath)) {
    return {
      success: false,
      message: `Photo file not found: ${photoPath}`
    };
  }
  
  try {
    // 使用 Electron 的 shell 模块在文件管理器中显示文件
    shell.showItemInFolder(photoPath);
    
    return {
      success: true,
      message: "已在文件夹中显示",
      photoPath
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[LightroomFocus] Failed to show in folder:", error);
    return {
      success: false,
      message: `无法在文件夹中显示: ${errorMessage}`
    };
  }
}

/**
 * 尝试在 Lightroom 中打开图片，失败则降级为在文件夹中显示
 * 
 * @param photoPath - 图片文件路径
 * @returns Promise<FocusResult> - 操作结果
 */
export async function focusPhotoWithFallback(photoPath: string): Promise<FocusResult> {
  // 首先尝试在 Lightroom 中打开
  const lightroomResult = await focusPhotoInLightroom(photoPath);
  
  if (lightroomResult.success) {
    return lightroomResult;
  }
  
  // Lightroom 失败，尝试降级方案
  console.log("[LightroomFocus] Lightroom focus failed, falling back to folder view");
  const folderResult = await showPhotoInFolder(photoPath);
  
  if (folderResult.success) {
    return {
      success: true,
      message: "Lightroom 不可用，已在文件夹中显示图片",
      photoPath
    };
  }
  
  // 两种方式都失败
  return {
    success: false,
    message: `无法打开图片。Lightroom: ${lightroomResult.message}`
  };
}
