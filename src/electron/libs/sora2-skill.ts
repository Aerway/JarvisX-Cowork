import { spawn } from "child_process";
import { mkdirSync, existsSync } from "fs";
import { join } from "path";
import { app, BrowserWindow } from "electron";
import { getSora2Config } from "./skills-config.js";
import { getSkillScriptPath, getSkillScriptCwd } from "../util.js";

// 进度状态类型
type Sora2ProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

interface Sora2ProgressData {
  toolUseId: string;
  taskId?: string;
  progress: number;
  status: Sora2ProgressStatus;
  message?: string;
  videoPath?: string;
  error?: string;
  model?: string;  // 实际使用的模型
  hd?: boolean;    // 是否启用 HD
}

// 发送进度事件到渲染进程
function sendProgressEvent(data: Sora2ProgressData) {
  const windows = BrowserWindow.getAllWindows();
  console.log(`[Sora2] Sending progress event to ${windows.length} windows:`, JSON.stringify(data));
  windows.forEach(win => {
    if (!win.isDestroyed()) {
      win.webContents.send('sora2-progress', data);
    }
  });
}

export interface Sora2Options {
  prompt: string;
  imagePath?: string;  // 图生视频时提供
  cwd?: string;
  apiKey?: string;
  apiBaseUrl?: string;
  model?: "sora-2" | "sora-2-pro";
  aspectRatio?: "16:9" | "9:16";
  duration?: "10" | "15" | "25";
  hd?: boolean;
  watermark?: boolean;
  pollInterval?: number;
  timeout?: number;
  toolUseId?: string;  // 用于匹配前端进度显示
}

export interface Sora2Result {
  success: boolean;
  message: string;
  taskId?: string;
  videoPath?: string;
  outputDir?: string;
  videoUrl?: string;
  error?: string;
  toolUseId?: string;  // 用于前端匹配进度事件
}

/**
 * 执行 Sora2 视频生成
 * 支持文生视频和图生视频两种模式
 */
export async function executeSora2(options: Sora2Options): Promise<Sora2Result> {
  // 从 skills-config 获取配置
  const skillConfig = getSora2Config();
  
  const {
    prompt,
    imagePath,
    apiKey,
    model = skillConfig.defaultModel,
    aspectRatio = skillConfig.defaultAspectRatio,
    duration = skillConfig.defaultDuration,
    watermark = false,
    pollInterval = skillConfig.pollInterval,
    timeout = skillConfig.timeout,
    toolUseId: providedToolUseId
  } = options;
  
  // 当使用 sora-2-pro 时，默认启用 HD（除非用户明确设置为 false）
  const hd = options.hd !== undefined ? options.hd : (model === "sora-2-pro");
  
  // 生成唯一的执行 ID（如果未提供）
  const toolUseId = providedToolUseId || `sora2-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  
  // 从配置存储获取 API Base URL，如果未指定则使用配置文件值
  const apiBaseUrl = options.apiBaseUrl || skillConfig.baseUrl;

  return new Promise((resolve) => {
    try {
      // 验证 API Key
      if (!apiKey) {
        resolve({
          success: false,
          message: "API key is required",
          error: "No API key provided for Sora2. Please configure it in settings."
        });
        return;
      }

      // 验证图片路径（如果提供）
      if (imagePath && !existsSync(imagePath)) {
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
        baseDir = join(options.cwd, "sora2", "generated", timestamp);
      } else {
        baseDir = join(app.getPath("temp"), "sora2", timestamp);
      }
      
      mkdirSync(baseDir, { recursive: true });

      // Sora2 脚本路径（处理 asar 打包后的路径）
      const scriptPath = getSkillScriptPath("Sora2");

      // 检查脚本是否存在
      if (!existsSync(scriptPath)) {
        resolve({
          success: false,
          message: "Sora2 script not found",
          error: `Script path does not exist: ${scriptPath}\nPlease ensure the Sora2 scripts are properly installed.`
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
        "--duration", duration,
        "--poll_interval", pollInterval.toString(),
        "--timeout", timeout.toString()
      ];

      // 高清模式
      if (hd && model === "sora-2-pro") {
        scriptArgs.push("--hd");
      }

      // 水印
      if (watermark) {
        scriptArgs.push("--watermark");
      }

      // 图生视频：添加图片路径
      if (imagePath) {
        scriptArgs.push("--image_path", imagePath);
      }
      
      // 下载代理
      if (skillConfig.downloadProxy && skillConfig.downloadProxy.trim()) {
        scriptArgs.push("--proxy", skillConfig.downloadProxy.trim());
        console.log("[Sora2] Using download proxy:", skillConfig.downloadProxy);
      }

      const mode = imagePath ? "Image-to-Video" : "Text-to-Video";
      console.log(`[Sora2] Executing ${mode} with prompt:`, prompt.substring(0, 50) + "...");
      console.log("[Sora2] Script path:", scriptPath);
      console.log("[Sora2] Output dir:", baseDir);
      console.log("[Sora2] Model:", model, "Duration:", duration, "Aspect:", aspectRatio);
      if (imagePath) {
        console.log("[Sora2] Image path:", imagePath);
      }

      // 执行 Python 脚本
      const pythonProcess = spawn("python3", scriptArgs, {
        cwd: getSkillScriptCwd("Sora2"),
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: "1"
        }
      });

      let stdout = "";
      let stderr = "";
      let taskId: string | undefined;
      let lastProgress = 0;
      let currentStatus: Sora2ProgressStatus = 'submitting';
      let isDownloading = false;

      // 发送初始进度
      if (toolUseId) {
        sendProgressEvent({
          toolUseId,
          progress: 0,
          status: 'submitting',
          message: '正在提交任务...',
          model,
          hd
        });
      }

      pythonProcess.stdout.on("data", (data) => {
        const output = data.toString();
        stdout += output;
        console.log("[Sora2 stdout]:", output);

        // 解析 task_id
        const taskIdMatch = output.match(/\[SORA2_TASK_ID\]:(.+)/);
        if (taskIdMatch && taskIdMatch[1]) {
          taskId = taskIdMatch[1].trim();
          console.log("[Sora2] Task ID:", taskId);
          
          // 获取到 task_id 后，状态变为 generating
          currentStatus = 'generating';
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: lastProgress,
              status: 'generating',
              message: '任务已提交，正在生成视频...',
              model,
              hd
            });
          }
        }

        // 解析进度
        const progressMatch = output.match(/\[SORA2_PROGRESS\]:(\d+)/);
        if (progressMatch && progressMatch[1]) {
          const newProgress = parseInt(progressMatch[1], 10);
          if (newProgress !== lastProgress) {
            lastProgress = newProgress;
            console.log("[Sora2] Progress:", lastProgress + "%");
            
            // 发送进度更新
            if (toolUseId) {
              let message = '正在生成视频...';
              if (lastProgress < 20) {
                message = '正在初始化生成...';
              } else if (lastProgress < 50) {
                message = '正在渲染视频帧...';
              } else if (lastProgress < 80) {
                message = '正在合成视频...';
              } else if (lastProgress < 100) {
                message = '即将完成...';
              } else {
                message = '视频生成完成，准备下载...';
              }
              
              sendProgressEvent({
                toolUseId,
                taskId,
                progress: lastProgress,
                status: currentStatus,
                message,
                model,
                hd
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
              message: '正在下载视频...',
              model,
              hd
            });
          }
        }
        
        // 解析下载进度
        const downloadMatch = output.match(/Downloading:\s*(\d+)%/);
        if (downloadMatch && toolUseId && isDownloading) {
          const downloadProgress = parseInt(downloadMatch[1], 10);
          sendProgressEvent({
            toolUseId,
            taskId,
            progress: 100,
            status: 'downloading',
            message: `正在下载视频... ${downloadProgress}%`,
            model,
            hd
          });
        }
      });

      pythonProcess.stderr.on("data", (data) => {
        const output = data.toString();
        stderr += output;
        console.error("[Sora2 stderr]:", output);
      });

      pythonProcess.on("close", async (code) => {
        // 等待一小段时间确保文件写入完成
        await new Promise(r => setTimeout(r, 1000));
        
        if (code === 0) {
          // 解析输出视频路径
          let videoPath: string | undefined;
          
          const outputVideoMatch = stdout.match(/\[SORA2_VIDEO\]:(.+)/);
          if (outputVideoMatch && outputVideoMatch[1]) {
            const candidatePath = outputVideoMatch[1].trim();
            console.log("[Sora2] Found video marker:", candidatePath);
            if (existsSync(candidatePath)) {
              videoPath = candidatePath;
              console.log("[Sora2] Verified video exists:", videoPath);
            }
          }
          
          console.log("[Sora2] Final videoPath:", videoPath || "none");
          
          // 发送完成状态
          if (toolUseId) {
            sendProgressEvent({
              toolUseId,
              taskId,
              progress: 100,
              status: 'completed',
              message: '✅ 视频生成完成！',
              videoPath,
              model,
              hd
            });
          }
          
          resolve({
            success: true,
            message: "Video generated successfully",
            outputDir: baseDir,
            videoPath,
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
              message: '❌ 视频生成失败',
              error: stderr || stdout,
              model,
              hd
            });
          }
          
          resolve({
            success: false,
            message: `Sora2 process exited with code ${code}`,
            error: stderr || stdout,
            taskId,
            toolUseId
          });
        }
      });

      pythonProcess.on("error", (error) => {
        resolve({
          success: false,
          message: "Failed to execute Sora2 script",
          error: error.message
        });
      });

      // 设置超时 (默认 15 分钟，比 API timeout 更长以确保完成)
      const processTimeout = (timeout + 60) * 1000;
      setTimeout(() => {
        pythonProcess.kill();
        resolve({
          success: false,
          message: `Sora2 execution timeout (${Math.round(processTimeout / 60000)} minutes)`,
          error: "Process timeout - video generation may take longer than expected",
          taskId
        });
      }, processTimeout);

    } catch (error) {
      resolve({
        success: false,
        message: "Error executing Sora2",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

/**
 * 验证 Sora2 环境是否可用
 */
export async function validateSora2Environment(): Promise<{ valid: boolean; message: string }> {
  const scriptPath = getSkillScriptPath("Sora2");
  
  if (!existsSync(scriptPath)) {
    return {
      valid: false,
      message: `Sora2 script not found at: ${scriptPath}`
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
          message: `Sora2 environment is ready (Python: ${output.trim()})`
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
