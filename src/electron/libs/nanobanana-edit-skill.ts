import { spawn } from "child_process";
import { mkdirSync, existsSync } from "fs";
import { join } from "path";
import { app, BrowserWindow } from "electron";
import { getNanobananEditConfig } from "./skills-config.js";
import { getSkillScriptPath, getSkillScriptCwd } from "../util.js";

// 进度状态类型
type NanobananEditProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

interface NanobananEditProgressData {
  toolUseId: string;
  taskId?: string;
  progress: number;
  status: NanobananEditProgressStatus;
  message?: string;
  imagePath?: string;
  error?: string;
  model?: string;
}

// 发送进度事件到渲染进程
function sendProgressEvent(data: NanobananEditProgressData) {
  const windows = BrowserWindow.getAllWindows();
  console.log(`[Nanobanana-Edit] Sending progress event to ${windows.length} windows:`, JSON.stringify(data));
  windows.forEach(win => {
    if (!win.isDestroyed()) {
      win.webContents.send('nanobanana-edit-progress', data);
    }
  });
}

export interface NanobananEditOptions {
  prompt: string;
  imagePath: string;
  cwd?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  model?: "nano-banana" | "nano-banana-hd";
  maskPath?: string;
  responseFormat?: "url" | "b64_json";
  // 异步模式参数
  asyncMode?: boolean;
  pollInterval?: number;
  timeout?: number;
  toolUseId?: string;  // 用于匹配前端进度显示
}

export interface NanobananEditResult {
  success: boolean;
  message: string;
  outputPath?: string;
  editedImagePath?: string;
  revisedPrompt?: string;
  taskId?: string;
  error?: string;
  toolUseId?: string;  // 用于前端匹配进度事件
}

/**
 * 调用 Nanobanana-Edit 图生图编辑脚本
 * 支持同步和异步两种模式
 */
export async function executeNanobananEdit(options: NanobananEditOptions): Promise<NanobananEditResult> {
  // 从 skills-config 获取 Nanobanana-Edit 专属配置
  const skillConfig = getNanobananEditConfig();
  
  const {
    prompt,
    imagePath,
    apiKey,
    model = skillConfig.defaultModel,
    maskPath,
    responseFormat = "url",
    asyncMode = skillConfig.asyncMode ?? true,  // 从配置读取，默认启用
    pollInterval = skillConfig.pollInterval || 3,
    timeout = skillConfig.timeout || 300,
    toolUseId: providedToolUseId
  } = options;
  
  // 生成唯一的执行 ID（如果未提供）
  const toolUseId = providedToolUseId || `nanobanana-edit-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  
  // 从配置存储获取 API Base URL，如果未指定则使用配置文件值
  const apiBaseUrl = options.apiBaseUrl || skillConfig.baseUrl;

  return new Promise((resolve) => {
    try {
      // 验证 API Key
      if (!apiKey) {
        resolve({
          success: false,
          message: "API key is required",
          error: "No API key provided for Nanobanana-Edit. Please configure it in configs/skills.config.json"
        });
        return;
      }

      // 验证图片路径
      if (!existsSync(imagePath)) {
        resolve({
          success: false,
          message: "Image file not found",
          error: `Image path does not exist: ${imagePath}`
        });
        return;
      }

      // 创建输出目录
      const timestamp = Date.now().toString();
      let baseDir: string;
      
      if (options.cwd) {
        baseDir = join(options.cwd, "nanobanana-edit", "edited", timestamp);
      } else {
        baseDir = join(app.getPath("temp"), "nanobanana-edit", timestamp);
      }
      
      mkdirSync(baseDir, { recursive: true });

      // Nanobanana-Edit 脚本路径（处理 asar 打包后的路径）
      const scriptPath = getSkillScriptPath("Nanobanana-Edit");

      // 检查脚本是否存在
      if (!existsSync(scriptPath)) {
        resolve({
          success: false,
          message: "Nanobanana-Edit script not found",
          error: `Script path does not exist: ${scriptPath}`
        });
        return;
      }

      // 构建命令参数
      const scriptArgs = [
        scriptPath,
        "--api_key", apiKey,
        "--api_base_url", apiBaseUrl,
        "--image", imagePath,
        "--prompt", prompt,
        "--output_dir", baseDir,
        "--model", model,
        "--response_format", responseFormat
      ];

      // 如果有遮罩图片
      if (maskPath && existsSync(maskPath)) {
        scriptArgs.push("--mask", maskPath);
      }

      // 异步模式参数
      if (asyncMode) {
        scriptArgs.push("--poll_interval", pollInterval.toString());
        scriptArgs.push("--timeout", timeout.toString());
      } else {
        scriptArgs.push("--no_async");
      }

      console.log("[Nanobanana-Edit] Executing with image:", imagePath);
      console.log("[Nanobanana-Edit] Prompt:", prompt.substring(0, 50) + "...");
      console.log("[Nanobanana-Edit] Script path:", scriptPath);
      console.log("[Nanobanana-Edit] Output dir:", baseDir);
      console.log("[Nanobanana-Edit] Async mode:", asyncMode);

      // 执行 Python 脚本
      const pythonProcess = spawn("python3", scriptArgs, {
        cwd: getSkillScriptCwd("Nanobanana-Edit"),
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: "1"
        }
      });

      let stdout = "";
      let stderr = "";
      let taskId: string | undefined;
      let lastProgress = 0;
      let currentStatus: NanobananEditProgressStatus = 'submitting';
      let isDownloading = false;

      // 发送初始进度
      if (toolUseId) {
        sendProgressEvent({
          toolUseId,
          progress: 0,
          status: 'submitting',
          message: '正在提交编辑任务...',
          model
        });
      }

      pythonProcess.stdout.on("data", (data) => {
        const output = data.toString();
        stdout += output;
        console.log("[Nanobanana-Edit stdout]:", output);

        // 解析 task_id
        const taskIdMatch = output.match(/\[NANOBANANA_EDIT_TASK_ID\]:(.+)/);
        if (taskIdMatch && taskIdMatch[1]) {
          taskId = taskIdMatch[1].trim();
          console.log("[Nanobanana-Edit] Task ID:", taskId);
          
          // 获取到 task_id 后，状态变为 generating
          currentStatus = 'generating';
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: lastProgress,
              status: 'generating',
              message: '任务已提交，正在编辑图像...',
              model
            });
          }
        }

        // 解析进度
        const progressMatch = output.match(/\[NANOBANANA_EDIT_PROGRESS\]:(\d+)/);
        if (progressMatch && progressMatch[1]) {
          const newProgress = parseInt(progressMatch[1], 10);
          if (newProgress !== lastProgress) {
            lastProgress = newProgress;
            console.log("[Nanobanana-Edit] Progress:", lastProgress + "%");
            
            // 发送进度更新
            if (toolUseId) {
              let message = '正在编辑图像...';
              if (lastProgress < 30) {
                message = '正在分析原图...';
              } else if (lastProgress < 60) {
                message = '正在应用编辑...';
              } else if (lastProgress < 90) {
                message = '正在优化细节...';
              } else if (lastProgress < 100) {
                message = '即将完成...';
              } else {
                message = '编辑完成，准备下载...';
              }
              
              sendProgressEvent({
                toolUseId,
                taskId,
                progress: lastProgress,
                status: currentStatus,
                message,
                model
              });
            }
          }
        }
        
        // 检测下载状态
        if (output.includes('Downloading') && !isDownloading) {
          isDownloading = true;
          currentStatus = 'downloading';
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: 100,
              status: 'downloading',
              message: '正在下载编辑后的图像...',
              model
            });
          }
        }
      });

      pythonProcess.stderr.on("data", (data) => {
        const output = data.toString();
        stderr += output;
        console.error("[Nanobanana-Edit stderr]:", output);
      });

      pythonProcess.on("close", async (code) => {
        // 等待一小段时间确保文件写入完成
        await new Promise(r => setTimeout(r, 500));
        
        if (code === 0) {
          // 解析输出图片路径
          let editedImagePath: string | undefined;
          
          const outputImageMatch = stdout.match(/\[NANOBANANA_EDIT_OUTPUT_IMAGE\]:(.+)/);
          if (outputImageMatch && outputImageMatch[1]) {
            const candidatePath = outputImageMatch[1].trim();
            console.log("[Nanobanana-Edit] Found output image marker:", candidatePath);
            if (existsSync(candidatePath)) {
              editedImagePath = candidatePath;
              console.log("[Nanobanana-Edit] Verified output image exists:", editedImagePath);
            }
          }
          
          // 解析 revised prompt（如果有）
          let revisedPrompt: string | undefined;
          const revisedPromptMatch = stdout.match(/📝 Revised prompt: (.+)/);
          if (revisedPromptMatch && revisedPromptMatch[1]) {
            revisedPrompt = revisedPromptMatch[1].trim();
          }
          
          console.log("[Nanobanana-Edit] Final editedImagePath:", editedImagePath || "none");
          
          // 发送完成状态
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: 100,
              status: 'completed',
              message: '✅ 图像编辑完成！',
              imagePath: editedImagePath,
              model
            });
          }
          
          resolve({
            success: true,
            message: "Image edited successfully",
            outputPath: baseDir,
            editedImagePath,
            revisedPrompt,
            taskId,
            toolUseId
          });
        } else {
          // 发送失败状态
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: lastProgress,
              status: 'failed',
              message: '❌ 图像编辑失败',
              error: stderr || stdout,
              model
            });
          }
          
          resolve({
            success: false,
            message: `Nanobanana-Edit process exited with code ${code}`,
            error: stderr || stdout,
            taskId,
            toolUseId
          });
        }
      });

      pythonProcess.on("error", (error) => {
        resolve({
          success: false,
          message: "Failed to execute Nanobanana-Edit script",
          error: error.message
        });
      });

      // 设置超时（比 API timeout 更长以确保完成）
      const processTimeout = asyncMode ? (timeout + 60) * 1000 : 3 * 60 * 1000;
      setTimeout(() => {
        pythonProcess.kill();
        resolve({
          success: false,
          message: `Nanobanana-Edit execution timeout (${Math.round(processTimeout / 60000)} minutes)`,
          error: "Process timeout - image editing may take longer than expected",
          taskId,
          toolUseId
        });
      }, processTimeout);

    } catch (error) {
      resolve({
        success: false,
        message: "Error executing Nanobanana-Edit",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

/**
 * 验证 Nanobanana-Edit 环境是否可用
 */
export async function validateNanobananEditEnvironment(): Promise<{ valid: boolean; message: string }> {
  const scriptPath = getSkillScriptPath("Nanobanana-Edit");
  
  if (!existsSync(scriptPath)) {
    return {
      valid: false,
      message: `Nanobanana-Edit script not found at: ${scriptPath}`
    };
  }

  // 检查 Python3 是否可用
  return new Promise((resolve) => {
    const pythonCheck = spawn("python3", ["--version"]);
    
    let output = "";
    pythonCheck.stdout.on("data", (data) => {
      output += data.toString();
    });
    
    pythonCheck.stderr.on("data", (data) => {
      output += data.toString();
    });
    
    pythonCheck.on("close", (code) => {
      if (code === 0) {
        resolve({
          valid: true,
          message: `Nanobanana-Edit environment is ready (Python: ${output.trim()})`
        });
      } else {
        resolve({
          valid: false,
          message: `Python3 is not available. Output: ${output}`
        });
      }
    });

    pythonCheck.on("error", (error) => {
      resolve({
        valid: false,
        message: `Python3 is not installed or not in PATH: ${error.message}`
      });
    });
  });
}
