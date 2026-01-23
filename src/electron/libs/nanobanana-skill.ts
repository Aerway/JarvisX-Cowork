import { spawn } from "child_process";
import { mkdirSync, existsSync } from "fs";
import { join } from "path";
import { app, BrowserWindow } from "electron";
import { getNanobananConfig } from "./skills-config.js";
import { getSkillScriptPath, getSkillScriptCwd } from "../util.js";

// 进度状态类型
type NanobananProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

interface NanobananProgressData {
  toolUseId: string;
  taskId?: string;
  progress: number;
  status: NanobananProgressStatus;
  message?: string;
  imagePath?: string;
  error?: string;
  model?: string;
}

// 发送进度事件到渲染进程
function sendProgressEvent(data: NanobananProgressData) {
  const windows = BrowserWindow.getAllWindows();
  console.log(`[Nanobanana] Sending progress event to ${windows.length} windows:`, JSON.stringify(data));
  windows.forEach(win => {
    if (!win.isDestroyed()) {
      win.webContents.send('nanobanana-progress', data);
    }
  });
}

export interface NanobananOptions {
  prompt: string;
  cwd?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  model?: "nano-banana" | "nano-banana-hd";
  aspectRatio?: "1:1" | "4:3" | "3:4" | "16:9" | "9:16" | "2:3" | "3:2" | "4:5" | "5:4" | "21:9";
  responseFormat?: "url" | "b64_json";
  imageSize?: "1K" | "2K" | "4K";
  // 异步模式参数
  asyncMode?: boolean;
  pollInterval?: number;
  timeout?: number;
  toolUseId?: string;  // 用于匹配前端进度显示
}

export interface NanobananResult {
  success: boolean;
  message: string;
  outputPath?: string;
  generatedImagePath?: string;
  taskId?: string;
  error?: string;
  toolUseId?: string;  // 用于前端匹配进度事件
}

/**
 * 调用 Nanobanana 文生图脚本
 * 支持同步和异步两种模式
 */
export async function executeNanobanana(options: NanobananOptions): Promise<NanobananResult> {
  // 从 skills-config 获取配置
  const skillConfig = getNanobananConfig();
  
  const {
    prompt,
    apiKey,
    model = skillConfig.defaultModel,
    aspectRatio = skillConfig.defaultAspectRatio,
    responseFormat = "url",
    imageSize,
    asyncMode = skillConfig.asyncMode ?? true,  // 从配置读取，默认启用
    pollInterval = skillConfig.pollInterval || 3,
    timeout = skillConfig.timeout || 300,
    toolUseId: providedToolUseId
  } = options;
  
  // 生成唯一的执行 ID（如果未提供）
  const toolUseId = providedToolUseId || `nanobanana-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  
  // 从配置存储获取 API Base URL，如果未指定则使用配置文件值
  const apiBaseUrl = options.apiBaseUrl || skillConfig.baseUrl;

  return new Promise((resolve) => {
    try {
      // 验证 API Key
      if (!apiKey) {
        resolve({
          success: false,
          message: "API key is required",
          error: "No API key provided for Nanobanana. Please set NANOBANANA_API_KEY environment variable or configure it in settings."
        });
        return;
      }

      // 创建输出目录
      const timestamp = Date.now().toString();
      let baseDir: string;
      
      if (options.cwd) {
        baseDir = join(options.cwd, "nanobanana", "generated", timestamp);
      } else {
        baseDir = join(app.getPath("temp"), "nanobanana", timestamp);
      }
      
      mkdirSync(baseDir, { recursive: true });

      // Nanobanana 脚本路径（处理 asar 打包后的路径）
      const scriptPath = getSkillScriptPath("Nanobanana");

      // 检查脚本是否存在
      if (!existsSync(scriptPath)) {
        resolve({
          success: false,
          message: "Nanobanana script not found",
          error: `Script path does not exist: ${scriptPath}`
        });
        return;
      }

      // 构建命令参数
      const scriptArgs = [
        scriptPath,
        "--api_key", apiKey,
        "--api_base_url", apiBaseUrl,
        "--prompt", prompt,
        "--output_dir", baseDir,
        "--model", model,
        "--aspect_ratio", aspectRatio,
        "--response_format", responseFormat
      ];

      if (imageSize) {
        scriptArgs.push("--image_size", imageSize);
      }

      // 异步模式参数
      if (asyncMode) {
        scriptArgs.push("--poll_interval", pollInterval.toString());
        scriptArgs.push("--timeout", timeout.toString());
      } else {
        scriptArgs.push("--no_async");
      }

      console.log("[Nanobanana] Executing with prompt:", prompt.substring(0, 50) + "...");
      console.log("[Nanobanana] Script path:", scriptPath);
      console.log("[Nanobanana] Output dir:", baseDir);
      console.log("[Nanobanana] Async mode:", asyncMode);

      // 执行 Python 脚本
      const pythonProcess = spawn("python3", scriptArgs, {
        cwd: getSkillScriptCwd("Nanobanana"),
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: "1"
        }
      });

      let stdout = "";
      let stderr = "";
      let taskId: string | undefined;
      let lastProgress = 0;
      let currentStatus: NanobananProgressStatus = 'submitting';
      let isDownloading = false;

      // 发送初始进度
      if (toolUseId) {
        sendProgressEvent({
          toolUseId,
          progress: 0,
          status: 'submitting',
          message: '正在提交任务...',
          model
        });
      }

      pythonProcess.stdout.on("data", (data) => {
        const output = data.toString();
        stdout += output;
        console.log("[Nanobanana stdout]:", output);

        // 解析 task_id
        const taskIdMatch = output.match(/\[NANOBANANA_TASK_ID\]:(.+)/);
        if (taskIdMatch && taskIdMatch[1]) {
          taskId = taskIdMatch[1].trim();
          console.log("[Nanobanana] Task ID:", taskId);
          
          // 获取到 task_id 后，状态变为 generating
          currentStatus = 'generating';
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: lastProgress,
              status: 'generating',
              message: '任务已提交，正在生成图像...',
              model
            });
          }
        }

        // 解析进度
        const progressMatch = output.match(/\[NANOBANANA_PROGRESS\]:(\d+)/);
        if (progressMatch && progressMatch[1]) {
          const newProgress = parseInt(progressMatch[1], 10);
          if (newProgress !== lastProgress) {
            lastProgress = newProgress;
            console.log("[Nanobanana] Progress:", lastProgress + "%");
            
            // 发送进度更新
            if (toolUseId) {
              let message = '正在生成图像...';
              if (lastProgress < 30) {
                message = '正在初始化生成...';
              } else if (lastProgress < 60) {
                message = '正在处理图像...';
              } else if (lastProgress < 90) {
                message = '正在优化细节...';
              } else if (lastProgress < 100) {
                message = '即将完成...';
              } else {
                message = '图像生成完成，准备下载...';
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
              message: '正在下载图像...',
              model
            });
          }
        }
      });

      pythonProcess.stderr.on("data", (data) => {
        const output = data.toString();
        stderr += output;
        console.error("[Nanobanana stderr]:", output);
      });

      pythonProcess.on("close", async (code) => {
        // 等待一小段时间确保文件写入完成
        await new Promise(r => setTimeout(r, 500));
        
        if (code === 0) {
          // 解析输出图片路径
          let generatedImagePath: string | undefined;
          
          const outputImageMatch = stdout.match(/\[NANOBANANA_OUTPUT_IMAGE\]:(.+)/);
          if (outputImageMatch && outputImageMatch[1]) {
            const candidatePath = outputImageMatch[1].trim();
            console.log("[Nanobanana] Found output image marker:", candidatePath);
            if (existsSync(candidatePath)) {
              generatedImagePath = candidatePath;
              console.log("[Nanobanana] Verified output image exists:", generatedImagePath);
            }
          }
          
          console.log("[Nanobanana] Final generatedImagePath:", generatedImagePath || "none");
          
          // 发送完成状态
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: 100,
              status: 'completed',
              message: '✅ 图像生成完成！',
              imagePath: generatedImagePath,
              model
            });
          }
          
          resolve({
            success: true,
            message: "Image generated successfully",
            outputPath: baseDir,
            generatedImagePath,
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
              message: '❌ 图像生成失败',
              error: stderr || stdout,
              model
            });
          }
          
          resolve({
            success: false,
            message: `Nanobanana process exited with code ${code}`,
            error: stderr || stdout,
            taskId,
            toolUseId
          });
        }
      });

      pythonProcess.on("error", (error) => {
        resolve({
          success: false,
          message: "Failed to execute Nanobanana script",
          error: error.message
        });
      });

      // 设置超时（比 API timeout 更长以确保完成）
      const processTimeout = asyncMode ? (timeout + 60) * 1000 : 3 * 60 * 1000;
      setTimeout(() => {
        pythonProcess.kill();
        resolve({
          success: false,
          message: `Nanobanana execution timeout (${Math.round(processTimeout / 60000)} minutes)`,
          error: "Process timeout - image generation may take longer than expected",
          taskId,
          toolUseId
        });
      }, processTimeout);

    } catch (error) {
      resolve({
        success: false,
        message: "Error executing Nanobanana",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

/**
 * 验证 Nanobanana 环境是否可用
 */
export async function validateNanobananEnvironment(): Promise<{ valid: boolean; message: string }> {
  const scriptPath = getSkillScriptPath("Nanobanana");
  
  if (!existsSync(scriptPath)) {
    return {
      valid: false,
      message: `Nanobanana script not found at: ${scriptPath}`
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
          message: `Nanobanana environment is ready (Python: ${output.trim()})`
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
