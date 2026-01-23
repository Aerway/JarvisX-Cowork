import { spawn } from "child_process";
import { mkdirSync, existsSync } from "fs";
import { join } from "path";
import { app } from "electron";
import { getWebSearchConfig } from "./skills-config.js";
import { getSkillScriptPath, getSkillScriptCwd } from "../util.js";

// ==================== 类型定义 ====================

export interface WebSearchOptions {
  query: string;
  searchType?: "general" | "news" | "images";
  maxResults?: number;
  includeImages?: boolean;
  downloadImages?: boolean;
  searchDepth?: "basic" | "advanced";
  includeDomains?: string[];
  excludeDomains?: string[];
  cwd?: string;
  apiKey?: string;
}

export interface SearchResultItem {
  title: string;
  url: string;
  content: string;
  score?: number;
  published_date?: string;
}

export interface ImageResult {
  url: string;
  description?: string;
  local_path?: string;
}

export interface WebSearchResult {
  success: boolean;
  message: string;
  query?: string;
  searchType?: string;
  results?: SearchResultItem[];
  images?: ImageResult[];
  answer?: string;
  outputPath?: string;
  error?: string;
}

// ==================== 主函数 ====================

/**
 * 执行 WebSearch 搜索
 * 使用 Tavily API 进行网络搜索
 */
export async function executeWebSearch(options: WebSearchOptions): Promise<WebSearchResult> {
  // 从 skills-config 获取配置
  const skillConfig = getWebSearchConfig();
  
  const {
    query,
    searchType = skillConfig.defaultSearchType,
    maxResults = skillConfig.defaultMaxResults,
    searchDepth = skillConfig.searchDepth,
    downloadImages = skillConfig.downloadImages,
    includeDomains = [],
    excludeDomains = [],
    apiKey = skillConfig.apiKey
  } = options;

  return new Promise((resolve) => {
    try {
      // 验证 API Key
      if (!apiKey) {
        resolve({
          success: false,
          message: "API key is required",
          error: "No API key provided for WebSearch. Please set WEBSEARCH_API_KEY environment variable or configure it in configs/skills.config.json"
        });
        return;
      }

      // 验证查询
      if (!query || query.trim().length === 0) {
        resolve({
          success: false,
          message: "Invalid query",
          error: "Search query cannot be empty"
        });
        return;
      }

      // 创建输出目录（用于存储下载的图片）
      const timestamp = Date.now().toString();
      let outputDir: string;
      
      if (options.cwd) {
        outputDir = join(options.cwd, "websearch", "output", timestamp);
      } else {
        outputDir = join(app.getPath("temp"), "websearch", timestamp);
      }
      
      mkdirSync(outputDir, { recursive: true });

      // WebSearch 脚本路径（处理 asar 打包后的路径）
      const scriptPath = getSkillScriptPath("WebSearch");

      // 检查脚本是否存在
      if (!existsSync(scriptPath)) {
        resolve({
          success: false,
          message: "WebSearch script not found",
          error: `Script path does not exist: ${scriptPath}. Please ensure the WebSearch scripts are installed.`
        });
        return;
      }

      // 构建命令参数
      const scriptArgs = [
        scriptPath,
        "--api_key", apiKey,
        "--query", query,
        "--search_type", searchType,
        "--max_results", String(maxResults),
        "--search_depth", searchDepth,
        "--output_dir", outputDir
      ];

      // 添加域名过滤参数
      if (includeDomains.length > 0) {
        scriptArgs.push("--include_domains", ...includeDomains);
      }
      if (excludeDomains.length > 0) {
        scriptArgs.push("--exclude_domains", ...excludeDomains);
      }

      // 是否下载图片
      if (downloadImages) {
        scriptArgs.push("--download_images");
      }

      console.log("[WebSearch] Executing search:", query.substring(0, 50) + (query.length > 50 ? "..." : ""));
      console.log("[WebSearch] Search type:", searchType);
      console.log("[WebSearch] Script path:", scriptPath);
      console.log("[WebSearch] Output dir:", outputDir);

      // 执行 Python 脚本
      const pythonProcess = spawn("python3", scriptArgs, {
        cwd: getSkillScriptCwd("WebSearch"),
        env: {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: "1",
          PYTHONIOENCODING: "utf-8"
        }
      });

      let stdout = "";
      let stderr = "";

      pythonProcess.stdout.on("data", (data) => {
        const output = data.toString();
        stdout += output;
        console.log("[WebSearch stdout]:", output);
      });

      pythonProcess.stderr.on("data", (data) => {
        const output = data.toString();
        stderr += output;
        // 只在非警告时打印错误
        if (!output.includes("[WEBSEARCH_WARNING]")) {
          console.error("[WebSearch stderr]:", output);
        }
      });

      pythonProcess.on("close", async (code) => {
        // 等待文件写入完成
        await new Promise(r => setTimeout(r, 300));
        
        if (code === 0) {
          // 解析搜索结果
          const resultMatch = stdout.match(/\[WEBSEARCH_RESULT\]:(.+)/);
          if (resultMatch && resultMatch[1]) {
            try {
              const parsedResult = JSON.parse(resultMatch[1]);
              console.log("[WebSearch] Search completed successfully");
              
              resolve({
                success: true,
                message: "Search completed successfully",
                query: parsedResult.query,
                searchType: parsedResult.search_type,
                results: parsedResult.results,
                images: parsedResult.images,
                answer: parsedResult.answer,
                outputPath: outputDir
              });
            } catch (parseError) {
              console.error("[WebSearch] Failed to parse result:", parseError);
              resolve({
                success: false,
                message: "Failed to parse search result",
                error: `Parse error: ${parseError}`
              });
            }
          } else {
            // 检查是否有错误输出
            const errorMatch = stdout.match(/\[WEBSEARCH_ERROR\]:(.+)/);
            if (errorMatch && errorMatch[1]) {
              const parsedError = JSON.parse(errorMatch[1]);
              resolve({
                success: false,
                message: "Search failed",
                error: parsedError.error || "Unknown error"
              });
            } else {
              resolve({
                success: false,
                message: "No result marker found in output",
                error: stderr || stdout
              });
            }
          }
        } else {
          resolve({
            success: false,
            message: `WebSearch process exited with code ${code}`,
            error: stderr || stdout
          });
        }
      });

      pythonProcess.on("error", (error) => {
        resolve({
          success: false,
          message: "Failed to execute WebSearch script",
          error: error.message
        });
      });

      // 设置超时 (30秒)
      const timeout = skillConfig.timeout || 30000;
      setTimeout(() => {
        pythonProcess.kill();
        resolve({
          success: false,
          message: `WebSearch execution timeout (${timeout / 1000} seconds)`,
          error: "Search request timed out. Please try again with a simpler query."
        });
      }, timeout);

    } catch (error) {
      resolve({
        success: false,
        message: "Error executing WebSearch",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });
}

// ==================== 辅助函数 ====================

/**
 * 格式化搜索结果为友好的文本格式
 */
export function formatSearchResult(result: WebSearchResult): string {
  if (!result.success) {
    return `❌ Search failed: ${result.error}`;
  }

  let text = "";
  
  // AI 生成的摘要
  if (result.answer) {
    text += `📝 **AI 摘要**\n${result.answer}\n\n`;
  }
  
  // 搜索结果
  if (result.results && result.results.length > 0) {
    text += `🔍 **搜索结果** (${result.results.length} 条)\n\n`;
    result.results.forEach((item, idx) => {
      text += `**${idx + 1}. ${item.title}**\n`;
      text += `   📎 ${item.url}\n`;
      const contentPreview = item.content.length > 200 
        ? item.content.substring(0, 200) + "..." 
        : item.content;
      text += `   ${contentPreview}\n`;
      if (item.published_date) {
        text += `   📅 ${item.published_date}\n`;
      }
      text += "\n";
    });
  }
  
  // 图片结果
  if (result.images && result.images.length > 0) {
    text += `🖼️ **图片结果** (${result.images.length} 张)\n\n`;
    result.images.forEach((img, idx) => {
      text += `${idx + 1}. ${img.description || "Image"}\n`;
      text += `   🔗 ${img.url}\n`;
      if (img.local_path) {
        text += `   📁 已下载: ${img.local_path}\n`;
        // 添加特殊标记供前端解析
        text += `\n[WEBSEARCH_DOWNLOADED_IMAGE:${img.local_path}]\n`;
      }
      text += "\n";
    });
  }
  
  // 如果没有任何结果
  if ((!result.results || result.results.length === 0) && 
      (!result.images || result.images.length === 0) &&
      !result.answer) {
    text = "🔍 未找到相关结果，请尝试其他搜索词。";
  }
  
  return text;
}

/**
 * 验证 WebSearch 环境是否可用
 */
export async function validateWebSearchEnvironment(): Promise<{ valid: boolean; message: string }> {
  const scriptPath = getSkillScriptPath("WebSearch");
  
  // 检查脚本是否存在
  if (!existsSync(scriptPath)) {
    return {
      valid: false,
      message: `WebSearch script not found at: ${scriptPath}`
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
        // 进一步检查 tavily 包是否安装
        const pipCheck = spawn("python3", ["-c", "import tavily; print('tavily OK')"]);
        
        let pipOutput = "";
        pipCheck.stdout.on("data", (data) => {
          pipOutput += data.toString();
        });
        pipCheck.stderr.on("data", (data) => {
          pipOutput += data.toString();
        });
        
        pipCheck.on("close", (pipCode) => {
          if (pipCode === 0) {
            resolve({
              valid: true,
              message: `WebSearch environment is ready (Python: ${output.trim()}, tavily: installed)`
            });
          } else {
            resolve({
              valid: false,
              message: `Python tavily package is not installed. Run: pip3 install tavily-python`
            });
          }
        });
        
        pipCheck.on("error", () => {
          resolve({
            valid: false,
            message: `Failed to check tavily package installation`
          });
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
