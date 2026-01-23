import { spawn } from "child_process";
import { writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "fs";
import { join, extname, delimiter, basename } from "path";
import { app } from "electron";
import { getJarvisArtConfig } from "./skills-config.js";
import { getSkillScriptPath, getScriptsBasePath } from "../util.js";
import { detectPythonCommand } from "./environment-check.js";

// ==================== 图片格式常量 ====================
// JarvisArt 工作流涉及两个系统，各有不同的格式要求：
// 1. VLM 远程服务器（图片分析）：只支持 jpg/png
// 2. Lightroom（图片处理）：支持 jpg/jpeg/raw 等，不支持 png
// 最佳策略：统一使用 JPG，因为 JPG 同时被两个系统支持

// VLM 远程服务器支持的图片格式
const VLM_SUPPORTED_FORMATS = new Set([
  '.jpg', '.jpeg',  // JPEG
  '.png',           // PNG
]);

// Lightroom Classic 支持的图片格式
const LIGHTROOM_SUPPORTED_FORMATS = new Set([
  '.jpg', '.jpeg',  // JPEG
  '.png',           // PNG
  '.dng',           // Adobe Digital Negative
  '.cr2', '.cr3',   // Canon RAW
  '.nef',           // Nikon RAW
  '.arw',           // Sony RAW
  '.orf',           // Olympus RAW
  '.rw2',           // Panasonic RAW
  '.tiff', '.tif',  // TIFF
  '.psd',           // Photoshop
  '.raw'            // Generic RAW
]);

// 可自动转换的格式（Python PIL 支持）
const CONVERTIBLE_FORMATS = new Set([
  '.webp',  // WebP
  '.gif',   // GIF
  '.bmp',   // BMP
  '.heic',  // Apple HEIF
  '.heif',  // Apple HEIF
  '.dng',   // RAW 格式 (Lightroom 支持但 VLM 不支持)
  '.cr2', '.cr3',
  '.nef', '.arw', '.orf', '.rw2',
  '.tiff', '.tif',
  '.raw'
]);

interface ImageFormatInfo {
  extension: string;
  isVlmSupported: boolean;
  isLightroomSupported: boolean;
  isConvertible: boolean;
  needsConversion: boolean;
}

/**
 * 获取图片格式信息
 */
function getImageFormatInfo(imagePath: string): ImageFormatInfo {
  const ext = extname(imagePath).toLowerCase();
  const isVlmSupported = VLM_SUPPORTED_FORMATS.has(ext);
  const isLightroomSupported = LIGHTROOM_SUPPORTED_FORMATS.has(ext);
  const isConvertible = CONVERTIBLE_FORMATS.has(ext);
  
  // 需要转换的条件：VLM 或 Lightroom 任一不支持
  const needsConversion = !isVlmSupported || !isLightroomSupported;
  
  return {
    extension: ext,
    isVlmSupported,
    isLightroomSupported,
    isConvertible,
    needsConversion
  };
}

/**
 * 获取支持格式的说明文本
 */
function getSupportedFormatsMessage(): string {
  return `🎯 推荐格式（VLM + Lightroom 都支持）: .jpg, .jpeg, .png
🤖 VLM 服务器支持: .jpg, .jpeg, .png
📷 Lightroom 支持: .jpg, .jpeg, .png, .dng, .cr2, .nef, .tiff, .raw, .arw
🔄 可自动转换: .webp, .gif, .bmp, .dng, .cr2, .raw 等`;
}

export interface JarvisArtOptions {
  prompt: string;
  imagePath: string;
  cwd?: string;  // 工作目录，用于保存输出结果
  apiEndpoint?: string;
  apiPort?: number;
  modelName?: string;
  apiKey?: string;
}

export interface JarvisArtResult {
  success: boolean;
  message: string;
  outputPath?: string;
  luaConfigPath?: string;
  processedImagePath?: string;  // 处理后的图片路径（导出的 JPG，用于 UI 显示）
  catalogImagePath?: string;    // Lightroom Catalog 中的图片路径（用于跳转 Lightroom）
  error?: string;
  lightroomFailed?: boolean;    // Lightroom API 是否处理失败
  lightroomWarning?: string;    // Lightroom 处理失败的警告信息
}

/**
 * 调用 JarvisArt 修图调色脚本
 * 使用系统 Python 执行（简化版，不再依赖 Conda）
 */
export async function executeJarvisArt(options: JarvisArtOptions): Promise<JarvisArtResult> {
  // 从 skills-config 获取配置
  const skillConfig = getJarvisArtConfig();

  // 获取 Lightroom API 配置
  const { loadSkillsConfig } = await import('./skills-config.js');
  const fullConfig = loadSkillsConfig();
  const lightroomApiHost = fullConfig?.lightroom?.apiHost || 'localhost';
  const lightroomApiPort = fullConfig?.lightroom?.apiPort || 7777;

  const {
    prompt,
    imagePath,
    apiEndpoint = skillConfig.apiEndpoint,
    apiPort = skillConfig.apiPort,
    modelName = skillConfig.modelName,
    apiKey = skillConfig.apiKey
  } = options;

  return new Promise(async (resolve) => {
    try {
      // ==================== 1. 检测 Python ====================
      const pythonCmd = await detectPythonCommand();
      if (!pythonCmd) {
        resolve({
          success: false,
          message: "Python 3 not found",
          error: "请安装 Python 3.8 或更高版本。\n\n下载地址: https://www.python.org/downloads/\n\nmacOS 用户也可以运行: brew install python3"
        });
        return;
      }
      console.log("[JarvisArt] Using Python:", pythonCmd);

      // ==================== 2. 验证图片路径 ====================
      if (!existsSync(imagePath)) {
        resolve({
          success: false,
          message: "Image file not found",
          error: `Image path does not exist: ${imagePath}`
        });
        return;
      }

      // ==================== 3. 图片格式预检 ====================
      const formatInfo = getImageFormatInfo(imagePath);
      
      if (formatInfo.needsConversion && !formatInfo.isConvertible) {
        resolve({
          success: false,
          message: "Unsupported image format",
          error: `Image format '${formatInfo.extension}' cannot be automatically converted.\n\n${getSupportedFormatsMessage()}\n\n💡 Please convert your image to JPG format (recommended).`
        });
        return;
      }
      
      if (formatInfo.needsConversion) {
        const reasons: string[] = [];
        if (!formatInfo.isVlmSupported) reasons.push("VLM server");
        if (!formatInfo.isLightroomSupported) reasons.push("Lightroom");
        console.log(`[JarvisArt] Image format ${formatInfo.extension} not supported by: ${reasons.join(', ')}`);
        console.log(`[JarvisArt] Will be auto-converted to JPG by Python script`);
      } else {
        console.log(`[JarvisArt] Image format ${formatInfo.extension} is directly supported (VLM ✓, Lightroom ✓)`);
      }

      // ==================== 4. 创建输出目录 ====================
      const timestamp = Date.now().toString();
      let baseDir: string;
      
      if (options.cwd) {
        baseDir = join(options.cwd, "jarvisart", "edited", timestamp);
      } else {
        baseDir = join(app.getPath("temp"), "jarvisart", timestamp);
      }
      
      mkdirSync(baseDir, { recursive: true });

      // 将用户提示词写入文件
      const userPromptPath = join(baseDir, "user_want.txt");
      writeFileSync(userPromptPath, prompt, "utf-8");

      // 准备输出目录
      const outputDir = join(baseDir, "output");
      const configDir = join(outputDir, "config");
      const txtOutDir = join(outputDir, "txt_out");
      mkdirSync(configDir, { recursive: true });
      mkdirSync(txtOutDir, { recursive: true });

      // ==================== 5. 准备脚本路径和参数 ====================
      const scriptPath = getSkillScriptPath("JarvisArt", "inference.py", "clients");
      
      if (!existsSync(scriptPath)) {
        resolve({
          success: false,
          message: "JarvisArt script not found",
          error: `Script path does not exist: ${scriptPath}`
        });
        return;
      }

      const scriptArgs = [
        scriptPath,
        "--api_endpoint", apiEndpoint,
        "--api_port", apiPort.toString(),
        "--model_name", modelName,
        "--api_key", apiKey,
        "--image_path", imagePath,
        "--user_prompt", prompt,
        "--output_dir", outputDir,
        "--lightroom_api_host", lightroomApiHost,
        "--lightroom_api_port", lightroomApiPort.toString()
      ];

      // ==================== 6. 设置 PYTHONPATH ====================
      const basePath = getScriptsBasePath();
      const scriptDir = join(basePath, "scripts", "JarvisArt", "clients");
      const toolsPath = join(scriptDir, "lrc_scripts", "clients", "agent_to_lightroom", "utils");
      
      // 使用 delimiter 实现跨平台兼容 (Unix: ":", Windows: ";")
      const pathParts = [toolsPath, scriptDir];
      if (process.env.PYTHONPATH) {
        pathParts.push(process.env.PYTHONPATH);
      }
      const pythonPath = pathParts.join(delimiter);

      console.log("[JarvisArt] Script path:", scriptPath);
      console.log("[JarvisArt] PYTHONPATH:", pythonPath);
      console.log("[JarvisArt] Full command:", `${pythonCmd} ${scriptArgs.join(" ")}`);

      // ==================== 7. 执行 Python 脚本 ====================
      const pythonProcess = spawn(pythonCmd, scriptArgs, {
        cwd: scriptDir,
        env: {
          ...process.env,
          PYTHONPATH: pythonPath,
          PYTHONDONTWRITEBYTECODE: "1",
          PYTHONIOENCODING: "utf-8"
        }
      });

      let stdout = "";
      let stderr = "";

      pythonProcess.stdout.on("data", (data) => {
        const output = data.toString();
        stdout += output;
        console.log("[JarvisArt stdout]:", output);
      });

      pythonProcess.stderr.on("data", (data) => {
        const output = data.toString();
        stderr += output;
        console.error("[JarvisArt stderr]:", output);
        
        // 检测模块缺失错误，提供友好提示
        if (output.includes("ModuleNotFoundError") || output.includes("No module named")) {
          const match = output.match(/No module named '([^']+)'/);
          if (match) {
            console.error(`[JarvisArt] 缺少 Python 模块: ${match[1]}`);
            console.error(`[JarvisArt] 请运行: pip install --user ${match[1]}`);
          }
        }
      });

      pythonProcess.on("close", async (code) => {
        // 等待一小段时间确保文件写入完成
        await new Promise(r => setTimeout(r, 1000));
        
        if (code === 0) {
          // 解析输出
          const result = parseJarvisArtOutput(stdout, imagePath, outputDir, configDir);
          resolve(result);
        } else {
          // 检查是否是模块缺失错误
          let errorMessage = stderr || stdout;
          if (stderr.includes("ModuleNotFoundError") || stderr.includes("No module named")) {
            const match = stderr.match(/No module named '([^']+)'/);
            const moduleName = match ? match[1] : "unknown";
            errorMessage = `缺少 Python 模块: ${moduleName}\n\n请在终端运行以下命令安装:\npip install --user ${moduleName}\n\n或一次性安装所有依赖:\npip install --user -r scripts/requirements.txt`;
          }
          
          resolve({
            success: false,
            message: `JarvisArt process exited with code ${code}`,
            error: errorMessage
          });
        }
      });

      pythonProcess.on("error", (error) => {
        resolve({
          success: false,
          message: "Failed to execute JarvisArt script",
          error: error.message
        });
      });

      // 设置超时(5分钟)
      setTimeout(() => {
        pythonProcess.kill();
        resolve({
          success: false,
          message: "JarvisArt execution timeout (5 minutes)",
          error: "Process timeout"
        });
      }, 5 * 60 * 1000);

    } catch (error) {
      resolve({
        success: false,
        message: "Error executing JarvisArt",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

/**
 * 解析 JarvisArt 脚本输出
 */
function parseJarvisArtOutput(
  stdout: string,
  imagePath: string,
  outputDir: string,
  configDir: string
): JarvisArtResult {
  let processedImagePath: string | undefined;
  let catalogImagePath: string | undefined;
  let lightroomFailed = false;
  let lightroomWarning: string | undefined;
  
  console.log("[JarvisArt] Parsing stdout for processed image...");
  
  // 检测 Lightroom API 是否处理失败
  const lightroomFailedMatch = stdout.match(/⚠️ Lightroom processing failed: (.+)/);
  if (lightroomFailedMatch) {
    lightroomFailed = true;
    lightroomWarning = lightroomFailedMatch[1].trim();
    console.log("[JarvisArt] Lightroom processing failed:", lightroomWarning);
  }
  
  // 解析 [JARVISART_OUTPUT_IMAGE]:path - 导出后的 JPG 图片（用于 UI 显示）
  const outputImageMatch = stdout.match(/\[JARVISART_OUTPUT_IMAGE\]:(.+)/);
  if (outputImageMatch && outputImageMatch[1]) {
    const candidatePath = outputImageMatch[1].trim();
    console.log("[JarvisArt] Found output image marker:", candidatePath);
    if (existsSync(candidatePath)) {
      processedImagePath = candidatePath;
      console.log("[JarvisArt] Verified output image exists:", processedImagePath);
    }
  }
  
  // 解析 [JARVISART_CATALOG_IMAGE]:path - Lightroom Catalog 中的图片（用于跳转 Lightroom）
  const catalogImageMatch = stdout.match(/\[JARVISART_CATALOG_IMAGE\]:(.+)/);
  if (catalogImageMatch && catalogImageMatch[1]) {
    const candidatePath = catalogImageMatch[1].trim();
    console.log("[JarvisArt] Found catalog image marker:", candidatePath);
    if (existsSync(candidatePath)) {
      catalogImagePath = candidatePath;
      console.log("[JarvisArt] Verified catalog image exists:", catalogImagePath);
    }
  }
  
  // 如果新标记未找到，回退到旧的解析方式
  if (!processedImagePath) {
    const lightroomMatch = stdout.match(/✅ Lightroom processing completed: (.+)/);
    console.log("[JarvisArt] Lightroom match:", lightroomMatch ? lightroomMatch[1] : "no match");
  
    if (lightroomMatch && lightroomMatch[1]) {
      const candidatePath = lightroomMatch[1].trim();
      if (existsSync(candidatePath)) {
        processedImagePath = candidatePath;
        console.log("[JarvisArt] Found processed image:", processedImagePath);
      } else {
        // 尝试查找原图目录下的 processed 子目录
        processedImagePath = findProcessedImage(imagePath);
      }
    }
  }
  
  console.log("[JarvisArt] Final processedImagePath:", processedImagePath || "none");
  console.log("[JarvisArt] Final catalogImagePath:", catalogImagePath || "none");
  console.log("[JarvisArt] Lightroom failed:", lightroomFailed);
  
  return {
    success: true,
    message: lightroomFailed 
      ? "JarvisArt config generated, but Lightroom API not running"
      : "Image processing completed successfully",
    outputPath: outputDir,
    luaConfigPath: join(configDir, "output_image.lua"),
    processedImagePath,
    catalogImagePath,
    lightroomFailed,
    lightroomWarning
  };
}

/**
 * 在原图目录下查找处理后的图片
 */
function findProcessedImage(imagePath: string): string | undefined {
  const originalDir = join(imagePath, '..');
  const processedDir = join(originalDir, "processed");
  console.log("[JarvisArt] Checking processed dir:", processedDir);
  
  if (!existsSync(processedDir)) {
    return undefined;
  }

  const originalFilename = basename(imagePath);
  const altPath = join(processedDir, originalFilename);
  console.log("[JarvisArt] Checking alternate path:", altPath);
  
  if (existsSync(altPath)) {
    console.log("[JarvisArt] Found processed image in alternate location:", altPath);
    return altPath;
  }
  
  // 列出 processed 目录下的所有文件，查找最新的图片
  try {
    const files = readdirSync(processedDir);
    console.log("[JarvisArt] Files in processed dir:", files);
    
    const imageFiles = files
      .filter((f: string) => /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(f))
      .map((f: string) => ({
        name: f,
        path: join(processedDir, f),
        mtime: statSync(join(processedDir, f)).mtime.getTime()
      }))
      .sort((a: {mtime: number}, b: {mtime: number}) => b.mtime - a.mtime);
    
    if (imageFiles.length > 0) {
      console.log("[JarvisArt] Using most recent image:", imageFiles[0].path);
      return imageFiles[0].path;
    }
  } catch (e) {
    console.error("[JarvisArt] Error listing processed dir:", e);
  }
  
  return undefined;
}

/**
 * 验证 JarvisArt 环境是否可用
 * 简化版：只检查 Python 和脚本是否存在
 */
export async function validateJarvisArtEnvironment(): Promise<{ valid: boolean; message: string }> {
  // 检查 Python
  const pythonCmd = await detectPythonCommand();
  if (!pythonCmd) {
    return {
      valid: false,
      message: "Python 3 not found. Please install Python 3.8 or higher."
    };
  }
  
  // 检查脚本
  const scriptPath = getSkillScriptPath("JarvisArt", "inference.py", "clients");
  if (!existsSync(scriptPath)) {
    return {
      valid: false,
      message: `JarvisArt script not found at: ${scriptPath}`
    };
  }

  return {
    valid: true,
    message: `JarvisArt environment is ready (Python: ${pythonCmd})`
  };
}
