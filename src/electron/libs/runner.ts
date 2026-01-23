import { query, type SDKMessage, type PermissionResult, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import type { ServerEvent } from "../types.js";
import type { Session } from "./session-store.js";
import { z } from "zod";

import { getCurrentApiConfig, buildEnvForConfig, getClaudeCodePath} from "./claude-settings.js";
import { getEnhancedEnv } from "./util.js";
import { executeJarvisArt } from "./jarvisart-skill.js";
import { executeNanobanana } from "./nanobanana-skill.js";
import { executeNanobananEdit } from "./nanobanana-edit-skill.js";
import { executeWebSearch, formatSearchResult } from "./websearch-skill.js";
import { executeSora2 } from "./sora2-skill.js";
import { getNanobananApiKey, getNanobananEditApiKey, getWebSearchApiKey, getSora2ApiKey, getSora2Config } from "./skills-config.js";


export type RunnerOptions = {
  prompt: string;
  session: Session;
  resumeSessionId?: string;
  onEvent: (event: ServerEvent) => void;
  onSessionUpdate?: (updates: Partial<Session>) => void;
  imagePath?: string; // 用于 JarvisArt 的图片路径
};

export type RunnerHandle = {
  abort: () => void;
};

const DEFAULT_CWD = process.cwd();

// 创建 JarvisArt MCP Server 的工厂函数，支持传入工作目录
function createJarvisArtServer(cwd?: string) {
  return createSdkMcpServer({
    name: "jarvisart",
    version: "1.0.0",
    tools: [
      tool(
        "JarvisArt",
        `Professional image editing and color grading tool powered by Lightroom. Use this when the user wants to edit photos, adjust colors, apply filters, or enhance images.

Supported formats: .jpg, .jpeg, .dng, .cr2, .nef, .tiff, .tif, .raw, .arw
Auto-convertible formats: .webp, .png, .gif, .bmp (will be converted to JPG automatically)

Note: WebP, PNG, GIF, BMP images will be automatically converted to JPG format before processing.`,
        {
          prompt: z.string().describe("User's description of the desired image edits or color adjustments"),
          image_path: z.string().describe("Absolute path to the image file to be edited. Supports JPG, RAW formats directly, and WebP/PNG/GIF/BMP via auto-conversion.")
        },
        async (args) => {
          try {
            console.log("[JarvisArt Tool] Executing with args:", args);
            console.log("[JarvisArt Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            const result = await executeJarvisArt({
              prompt: args.prompt,
              imagePath: args.image_path,
              cwd: cwd || DEFAULT_CWD  // 传递工作目录
            });
            
            if (result.success) {
              // 使用 JarvisArt 返回的处理后图片路径
              // processedImagePath: 导出后的 JPG（用于 UI 显示）
              // catalogImagePath: Lightroom Catalog 中的图片（用于跳转 Lightroom）
              const imageTag = result.processedImagePath 
                ? `\n\n[JARVISART_PROCESSED_IMAGE:${result.processedImagePath}]` 
                : "";
              const catalogTag = result.catalogImagePath
                ? `[JARVISART_CATALOG_IMAGE:${result.catalogImagePath}]`
                : "";
              // Lightroom API 失败警告标记
              const lightroomWarningTag = result.lightroomFailed
                ? `[JARVISART_LIGHTROOM_WARNING:${result.lightroomWarning || "Lightroom API not running"}]`
                : "";
              
              console.log("[JarvisArt Tool] Processed image path:", result.processedImagePath || "not found");
              console.log("[JarvisArt Tool] Catalog image path:", result.catalogImagePath || "not found");
              console.log("[JarvisArt Tool] Lightroom failed:", result.lightroomFailed || false);
              
              // 根据 Lightroom 是否失败，构建不同的消息
              const statusIcon = result.lightroomFailed ? "⚠️" : "✅";
              const statusMessage = result.lightroomFailed
                ? "JarvisArt config generated, but Lightroom API is not running!"
                : "Image processing completed successfully!";
              const warningMessage = result.lightroomFailed
                ? `\n\n⚠️ **Lightroom API Warning**: ${result.lightroomWarning || "Cannot connect to Lightroom API"}\n` +
                  `📋 Only Lua configuration file was generated. To apply the edits, please:\n` +
                  `   1. Start Lightroom Classic\n` +
                  `   2. Run lrc_api_server.py\n` +
                  `   3. Manually import the Lua config or retry the request`
                : "";
              
              return {
                content: [
                  {
                    type: "text",
                    text: `${statusIcon} ${statusMessage}\n\n` +
                          `📁 Output directory: ${result.outputPath}\n` +
                          `📝 Lua config: ${result.luaConfigPath}` +
                          warningMessage +
                          `\n\nThe image has been processed according to your requirements. ` +
                          `You can find the processed image and configuration files in the output directory.` +
                          imageTag + catalogTag + lightroomWarningTag
                  }
                ]
              };
            } else {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Image processing failed: ${result.message}\n\nError: ${result.error || "Unknown error"}`
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[JarvisArt Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute JarvisArt: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      )
    ]
  });
}

// 创建 Nanobanana MCP Server 的工厂函数，用于文生图
function createNanobananServer(cwd?: string, apiKey?: string) {
  return createSdkMcpServer({
    name: "nanobanana",
    version: "1.0.0",
    tools: [
      tool(
        "Nanobanana",
        "Text-to-Image generation tool. Use this when the user wants to CREATE or GENERATE a new image from scratch based on a text description. This is for generating NEW images WITHOUT any reference image. Examples: 'generate an image of a cat', 'create a picture of sunset', 'draw me a landscape'. Do NOT use this when the user provides an image.",
        {
          prompt: z.string().describe("Detailed description of the image to generate. Be descriptive about style, colors, composition, and mood."),
          aspect_ratio: z.enum(["1:1", "4:3", "3:4", "16:9", "9:16", "2:3", "3:2", "4:5", "5:4", "21:9"])
            .optional()
            .default("1:1")
            .describe("Aspect ratio of the generated image. Use 16:9 for landscapes, 9:16 for portraits, 1:1 for square images."),
          model: z.enum(["nano-banana", "nano-banana-hd"])
            .optional()
            .default("nano-banana")
            .describe("Model to use: nano-banana (standard quality, faster) or nano-banana-hd (4K high quality, slower)")
        },
        async (args) => {
          try {
            console.log("[Nanobanana Tool] Executing with args:", args);
            console.log("[Nanobanana Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            // 从配置存储获取 API Key (已在创建 Server 时传入，或从环境变量获取)
            const effectiveApiKey = apiKey || getNanobananApiKey();
            
            if (!effectiveApiKey) {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Nanobanana API key is not configured.\n\nPlease set the NANOBANANA_API_KEY environment variable or configure it in settings.`
                  }
                ],
                isError: true
              };
            }
            
            const result = await executeNanobanana({
              prompt: args.prompt,
              cwd: cwd || DEFAULT_CWD,
              apiKey: effectiveApiKey,
              aspectRatio: args.aspect_ratio,
              model: args.model
            });
            
            if (result.success) {
              const imageTag = result.generatedImagePath 
                ? `\n\n[NANOBANANA_GENERATED_IMAGE:${result.generatedImagePath}]` 
                : "";
              
              console.log("[Nanobanana Tool] Generated image path:", result.generatedImagePath || "not found");
              
              return {
                content: [
                  {
                    type: "text",
                    text: `✅ Image generated successfully!\n\n` +
                          `📁 Output directory: ${result.outputPath}\n` +
                          `🖼️ Generated image: ${result.generatedImagePath || "See output directory"}\n\n` +
                          `The image has been created based on your description.` +
                          imageTag
                  }
                ]
              };
            } else {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Image generation failed: ${result.message}\n\nError: ${result.error || "Unknown error"}`
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[Nanobanana Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute Nanobanana: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      )
    ]
  });
}

// 创建 Nanobanana-Edit MCP Server 的工厂函数，用于图生图生成式编辑
function createNanobananEditServer(cwd?: string, apiKey?: string) {
  return createSdkMcpServer({
    name: "nanobanana-edit",
    version: "1.0.0",
    tools: [
      tool(
        "NanobananEdit",
        `Image-to-Image generative editing tool. Use this when the user provides an image AND wants to make GENERATIVE modifications that go beyond simple color grading or professional photo editing.

Examples of when to use this tool:
- "把背景换成森林" (change background to forest)
- "给图中的猫戴上帽子" (add a hat to the cat in the image)
- "把照片转换成动漫风格" (convert photo to anime style)
- "移除图片中的路人" (remove bystanders from image)
- "把白天变成夜晚" (change day scene to night)
- "把这个人变成机器人" (turn this person into a robot)

Do NOT use this for:
- Simple color grading or color correction (use JarvisArt instead)
- Brightness/contrast/saturation adjustments (use JarvisArt instead)
- Professional photo retouching without generative changes (use JarvisArt instead)
- Creating images from scratch without a reference image (use Nanobanana instead)`,
        {
          prompt: z.string().describe("Description of the generative edit to apply to the image. Be specific about what changes you want."),
          image_path: z.string().describe("Absolute path to the source image file to be edited"),
          model: z.enum(["nano-banana", "nano-banana-hd"])
            .optional()
            .default("nano-banana")
            .describe("Model to use: nano-banana (faster) or nano-banana-hd (higher quality)")
        },
        async (args) => {
          try {
            console.log("[Nanobanana-Edit Tool] Executing with args:", args);
            console.log("[Nanobanana-Edit Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            const effectiveApiKey = apiKey || getNanobananApiKey();
            
            if (!effectiveApiKey) {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Nanobanana API key is not configured.\n\nPlease configure it in configs/skills.config.json`
                  }
                ],
                isError: true
              };
            }
            
            const result = await executeNanobananEdit({
              prompt: args.prompt,
              imagePath: args.image_path,
              cwd: cwd || DEFAULT_CWD,
              apiKey: effectiveApiKey,
              model: args.model
            });
            
            if (result.success) {
              const imageTag = result.editedImagePath 
                ? `\n\n[NANOBANANA_EDIT_IMAGE:${result.editedImagePath}]` 
                : "";
              
              console.log("[Nanobanana-Edit Tool] Edited image path:", result.editedImagePath || "not found");
              
              return {
                content: [
                  {
                    type: "text",
                    text: `✅ Image edited successfully!\n\n` +
                          `📁 Output directory: ${result.outputPath}\n` +
                          `🖼️ Edited image: ${result.editedImagePath || "See output directory"}\n\n` +
                          `The image has been modified based on your instructions.` +
                          imageTag
                  }
                ]
              };
            } else {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Image editing failed: ${result.message}\n\nError: ${result.error || "Unknown error"}`
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[Nanobanana-Edit Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute Nanobanana-Edit: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      )
    ]
  });
}

// 创建 WebSearch MCP Server 的工厂函数，用于网络搜索
function createWebSearchServer(cwd?: string, apiKey?: string) {
  return createSdkMcpServer({
    name: "websearch",
    version: "1.0.0",
    tools: [
      tool(
        "WebSearch",
        `Search the web for real-time information using Tavily API.
   
Use this tool when:
- User asks about current events, news, or recent information
- User needs up-to-date data (weather, stock prices, sports scores, etc.)
- User wants to find specific websites, articles, or resources
- User asks questions with "搜索", "查一下", "最新", "今天", "现在" etc.
- User needs information that may have changed after your knowledge cutoff

Search types:
- "general": General web search with AI-generated summary (default)
- "news": Search for recent news articles
- "images": Search for images (can download to local storage)

Examples:
- "今天纽约天气怎么样" → general search
- "搜索最近的AI新闻" → news search  
- "找一些风景图片" → images search with download
- "查一下 React 19 的新特性" → general search
- "最新的 iPhone 价格" → general search`,
        {
          query: z.string().describe("Search query in any language. Be specific for better results."),
          search_type: z.enum(["general", "news", "images"])
            .optional()
            .default("general")
            .describe("Type of search: general (default), news, or images"),
          max_results: z.number()
            .optional()
            .default(5)
            .describe("Maximum number of results to return (1-10)"),
          download_images: z.boolean()
            .optional()
            .default(false)
            .describe("Whether to download images to local storage (only for image search)")
        },
        async (args) => {
          try {
            console.log("[WebSearch Tool] Executing with args:", args);
            console.log("[WebSearch Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            const effectiveApiKey = apiKey || getWebSearchApiKey();
            
            if (!effectiveApiKey) {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ WebSearch API key is not configured.\n\n` +
                          `Please set WEBSEARCH_API_KEY environment variable or configure it in configs/skills.config.json\n\n` +
                          `To get an API key:\n` +
                          `1. Visit https://tavily.com/\n` +
                          `2. Sign up for free (1000 searches/month)\n` +
                          `3. Copy your API key and add it to the configuration`
                  }
                ],
                isError: true
              };
            }
            
            const result = await executeWebSearch({
              query: args.query,
              searchType: args.search_type,
              maxResults: args.max_results,
              downloadImages: args.download_images,
              cwd: cwd || DEFAULT_CWD,
              apiKey: effectiveApiKey
            });
            
            if (result.success) {
              const formattedResult = formatSearchResult(result);
              console.log("[WebSearch Tool] Search completed successfully");
              
              return {
                content: [
                  {
                    type: "text",
                    text: formattedResult
                  }
                ]
              };
            } else {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Search failed: ${result.message}\n\nError: ${result.error || "Unknown error"}`
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[WebSearch Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute WebSearch: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      )
    ]
  });
}

// 创建 Sora2 MCP Server 的工厂函数，用于视频生成
function createSora2Server(cwd?: string, apiKey?: string) {
  // 获取用户配置
  const config = getSora2Config();
  
  // 构建用户偏好提示（告诉 Claude 用户配置的默认值）
  const userPreferencesPrompt = `
⚠️ USER CONFIGURED DEFAULTS (IMPORTANT - Follow these unless user explicitly specifies otherwise):
- Model: ${config.defaultModel}
- Duration: ${config.defaultDuration}s
- Aspect Ratio: ${config.defaultAspectRatio}
${config.defaultModel === 'sora-2-pro' ? '- HD Mode: enabled' : ''}

RULE: DO NOT pass model/duration/aspect_ratio/hd parameters UNLESS the user EXPLICITLY requests a specific value in their message.
Examples:
- User says "生成视频" → DO NOT pass model parameter, system will use ${config.defaultModel}
- User says "用标准模型" or "use sora-2" → pass model: "sora-2"
- User says "用专业模型" or "use sora-2-pro" → pass model: "sora-2-pro"
- User says "生成15秒视频" → pass duration: "15"`;

  return createSdkMcpServer({
    name: "sora2",
    version: "1.0.0",
    tools: [
      tool(
        "Sora2Text2Video",
        `Text-to-Video generation tool powered by Sora2.

Use this when the user wants to CREATE or GENERATE a video from a text description WITHOUT any reference image.

Examples:
- "生成一段日落海滩的视频"
- "帮我做一个猫咪玩耍的短视频"
- "create a video of a city skyline at night"

Do NOT use this when the user provides an image (use Sora2Image2Video instead).

Parameters:
- prompt: Detailed description of the video (be specific about motion, style, mood)
- aspect_ratio: 16:9 (landscape) or 9:16 (portrait)
- duration: 10, 15, or 25 seconds
- model: sora-2 (standard) or sora-2-pro (higher quality, HD support)
- hd: Enable HD mode (only for sora-2-pro)

${userPreferencesPrompt}`,
        {
          prompt: z.string().describe("Detailed description of the video to generate. Include motion, style, mood, and visual elements."),
          aspect_ratio: z.enum(["16:9", "9:16"])
            .optional()
            .describe("Video aspect ratio. Only specify if user explicitly requests a specific ratio."),
          duration: z.enum(["10", "15", "25"])
            .optional()
            .describe("Video duration in seconds. Only specify if user explicitly requests a specific duration."),
          model: z.enum(["sora-2", "sora-2-pro"])
            .optional()
            .describe("Model selection. Only specify if user explicitly requests a specific model."),
          hd: z.boolean()
            .optional()
            .describe("Enable HD mode. Only specify if user explicitly requests or declines HD.")
        },
        async (args) => {
          try {
            console.log("[Sora2 Text2Video Tool] Executing with args:", args);
            console.log("[Sora2 Text2Video Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            const effectiveApiKey = apiKey || getSora2ApiKey();
            
            if (!effectiveApiKey) {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Sora2 API key is not configured.\n\n` +
                          `Please configure it in Settings > Skills Configuration > Sora2 视频生成`
                  }
                ],
                isError: true
              };
            }
            
            const result = await executeSora2({
              prompt: args.prompt,
              cwd: cwd || DEFAULT_CWD,
              apiKey: effectiveApiKey,
              aspectRatio: args.aspect_ratio,
              duration: args.duration,
              model: args.model,
              hd: args.hd
            });
            
            if (result.success) {
              const videoTag = result.videoPath 
                ? `\n\n[SORA2_VIDEO:${result.videoPath}]` 
                : "";
              const toolIdTag = result.toolUseId
                ? `\n[SORA2_TOOL_ID:${result.toolUseId}]`
                : "";
              
              console.log("[Sora2 Text2Video Tool] Video path:", result.videoPath || "not found");
              
              return {
                content: [
                  {
                    type: "text",
                    text: `✅ Video generated successfully!\n\n` +
                          `📁 Output directory: ${result.outputDir}\n` +
                          `🎬 Video file: ${result.videoPath || "See output directory"}\n` +
                          `📋 Task ID: ${result.taskId || "N/A"}\n\n` +
                          `The video has been created based on your description.` +
                          videoTag +
                          toolIdTag
                  }
                ]
              };
            } else {
              const toolIdTag = result.toolUseId
                ? `\n[SORA2_TOOL_ID:${result.toolUseId}]`
                : "";
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Video generation failed: ${result.message}\n\nError: ${result.error || "Unknown error"}` +
                          toolIdTag
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[Sora2 Text2Video Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute Sora2 Text2Video: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      ),
      
      tool(
        "Sora2Image2Video",
        `Image-to-Video generation tool powered by Sora2.

Use this when the user provides an image AND wants to animate it or create a video based on it.

Examples:
- "让这张图片动起来"
- "把这张照片变成视频，添加下雨效果"
- "animate this image with a zoom out effect"

IMPORTANT: The reference image CANNOT contain real human faces (or faces that look very realistic).

Do NOT use this when no image is provided (use Sora2Text2Video instead).

Parameters:
- prompt: Description of how to animate the image
- image_path: Path to the reference image
- aspect_ratio: 16:9 (landscape) or 9:16 (portrait)
- duration: 10, 15, or 25 seconds
- model: sora-2 (standard) or sora-2-pro (higher quality, HD support)

${userPreferencesPrompt}`,
        {
          prompt: z.string().describe("Description of how to animate the image. Include motion direction, effects, style changes."),
          image_path: z.string().describe("Absolute path to the reference image file"),
          aspect_ratio: z.enum(["16:9", "9:16"])
            .optional()
            .describe("Video aspect ratio. Only specify if user explicitly requests a specific ratio."),
          duration: z.enum(["10", "15", "25"])
            .optional()
            .describe("Video duration in seconds. Only specify if user explicitly requests a specific duration."),
          model: z.enum(["sora-2", "sora-2-pro"])
            .optional()
            .describe("Model selection. Only specify if user explicitly requests a specific model.")
        },
        async (args) => {
          try {
            console.log("[Sora2 Image2Video Tool] Executing with args:", args);
            console.log("[Sora2 Image2Video Tool] Using cwd:", cwd || DEFAULT_CWD);
            
            const effectiveApiKey = apiKey || getSora2ApiKey();
            
            if (!effectiveApiKey) {
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Sora2 API key is not configured.\n\n` +
                          `Please configure it in Settings > Skills Configuration > Sora2 视频生成`
                  }
                ],
                isError: true
              };
            }
            
            const result = await executeSora2({
              prompt: args.prompt,
              imagePath: args.image_path,
              cwd: cwd || DEFAULT_CWD,
              apiKey: effectiveApiKey,
              aspectRatio: args.aspect_ratio,
              duration: args.duration,
              model: args.model
            });
            
            if (result.success) {
              const videoTag = result.videoPath 
                ? `\n\n[SORA2_VIDEO:${result.videoPath}]` 
                : "";
              const toolIdTag = result.toolUseId
                ? `\n[SORA2_TOOL_ID:${result.toolUseId}]`
                : "";
              
              console.log("[Sora2 Image2Video Tool] Video path:", result.videoPath || "not found");
              
              return {
                content: [
                  {
                    type: "text",
                    text: `✅ Video generated from image successfully!\n\n` +
                          `📁 Output directory: ${result.outputDir}\n` +
                          `🎬 Video file: ${result.videoPath || "See output directory"}\n` +
                          `📋 Task ID: ${result.taskId || "N/A"}\n\n` +
                          `The video has been created based on your image and description.` +
                          videoTag +
                          toolIdTag
                  }
                ]
              };
            } else {
              // 检查是否是内容审核错误
              const errorMsg = result.error || "";
              if (errorMsg.includes("content_moderation") || errorMsg.includes("moderation")) {
                return {
                  content: [
                    {
                      type: "text",
                      text: `⚠️ 内容审核未通过\n\n` +
                            `您的请求可能触发了以下审核规则：\n` +
                            `- 图片中包含真人面孔（Sora2 不支持）\n` +
                            `- 提示词包含敏感内容（暴力、色情、版权等）\n` +
                            `- 生成结果不符合内容政策\n\n` +
                            `请修改您的请求后重试。`
                    }
                  ],
                  isError: true
                };
              }
              
              const toolIdTag = result.toolUseId
                ? `\n[SORA2_TOOL_ID:${result.toolUseId}]`
                : "";
              return {
                content: [
                  {
                    type: "text",
                    text: `❌ Video generation failed: ${result.message}\n\nError: ${result.error || "Unknown error"}` +
                          toolIdTag
                  }
                ],
                isError: true
              };
            }
          } catch (error) {
            console.error("[Sora2 Image2Video Tool] Error:", error);
            return {
              content: [
                {
                  type: "text",
                  text: `❌ Failed to execute Sora2 Image2Video: ${error instanceof Error ? error.message : String(error)}`
                }
              ],
              isError: true
            };
          }
        }
      )
    ]
  });
}


export async function runClaude(options: RunnerOptions): Promise<RunnerHandle> {
  const { prompt, session, resumeSessionId, onEvent, onSessionUpdate, imagePath } = options;
  const abortController = new AbortController();

  const sendMessage = (message: SDKMessage) => {
    onEvent({
      type: "stream.message",
      payload: { sessionId: session.id, message }
    });
  };

  const sendPermissionRequest = (toolUseId: string, toolName: string, input: unknown) => {
    onEvent({
      type: "permission.request",
      payload: { sessionId: session.id, toolUseId, toolName, input }
    });
  };

  // Start the query in the background
  (async () => {
    try {
      // 获取当前配置
      const config = getCurrentApiConfig();
      
      if (!config) {
        onEvent({
          type: "session.status",
          payload: { sessionId: session.id, status: "error", title: session.title, cwd: session.cwd, error: "API configuration not found. Please configure API settings." }
        });
        return;
      }
      
      // 使用 Anthropic SDK
      const env = buildEnvForConfig(config);
      const mergedEnv = {
        ...getEnhancedEnv(),
        ...env
      };
      
      // 如果有图片路径,添加系统提示帮助 Claude 区分不同的图像处理工具
      let enhancedPrompt = prompt;
      if (imagePath) {
        enhancedPrompt = `${prompt}\n\n[System Note: An image has been provided at: ${imagePath}. 
Please choose the appropriate tool based on the user's intent:
- JarvisArt: For professional color grading, color correction, brightness/contrast adjustments, photo retouching
- NanobananEdit: For generative edits like changing backgrounds, adding/removing objects, style transformation, or any creative modifications that go beyond color adjustments]`;
      }
      
      // 创建带有工作目录的 MCP Servers
      const sessionCwd = session.cwd ?? DEFAULT_CWD;
      const jarvisArtServer = createJarvisArtServer(sessionCwd);
      // 从配置存储获取 Nanobanana API Key (优先环境变量，其次配置文件)
      const nanobananApiKey = getNanobananApiKey();
      const nanobananServer = createNanobananServer(sessionCwd, nanobananApiKey || undefined);
      // Nanobanana-Edit 使用独立的配置
      const nanobananEditApiKey = getNanobananEditApiKey();
      const nanobananEditServer = createNanobananEditServer(sessionCwd, nanobananEditApiKey || undefined);
      // WebSearch 使用 Tavily API
      const webSearchApiKey = getWebSearchApiKey();
      const webSearchServer = createWebSearchServer(sessionCwd, webSearchApiKey || undefined);
      // Sora2 视频生成
      const sora2ApiKey = getSora2ApiKey();
      const sora2Server = createSora2Server(sessionCwd, sora2ApiKey || undefined);
      
      const q = query({
        prompt: enhancedPrompt,
        options: {
          cwd: sessionCwd,
          resume: resumeSessionId,
          abortController,
          env: mergedEnv,
          pathToClaudeCodeExecutable: getClaudeCodePath(),
          permissionMode: "bypassPermissions",
          includePartialMessages: true,
          allowDangerouslySkipPermissions: true,
          mcpServers: {
            jarvisart: jarvisArtServer,
            nanobanana: nanobananServer,
            "nanobanana-edit": nanobananEditServer,
            websearch: webSearchServer,
            sora2: sora2Server
          },
          canUseTool: async (toolName, input, { signal }) => {
            // For AskUserQuestion, we need to wait for user response
            if (toolName === "AskUserQuestion") {
              const toolUseId = crypto.randomUUID();

              // Send permission request to frontend
              sendPermissionRequest(toolUseId, toolName, input);

              // Create a promise that will be resolved when user responds
              return new Promise<PermissionResult>((resolve) => {
                session.pendingPermissions.set(toolUseId, {
                  toolUseId,
                  toolName,
                  input,
                  resolve: (result) => {
                    session.pendingPermissions.delete(toolUseId);
                    resolve(result as PermissionResult);
                  }
                });

                // Handle abort
                signal.addEventListener("abort", () => {
                  session.pendingPermissions.delete(toolUseId);
                  resolve({ behavior: "deny", message: "Session aborted" });
                });
              });
            }

            // Auto-approve other tools
            return { behavior: "allow", updatedInput: input };
          }
        }
      });

      // Capture session_id from init message
      for await (const message of q) {
        // Extract session_id from system init message
        if (message.type === "system" && "subtype" in message && message.subtype === "init") {
          const sdkSessionId = message.session_id;
          if (sdkSessionId) {
            session.claudeSessionId = sdkSessionId;
            onSessionUpdate?.({ claudeSessionId: sdkSessionId });
          }
        }

        // Send message to frontend
        sendMessage(message);

        // Check for result to update session status
        if (message.type === "result") {
          const status = message.subtype === "success" ? "completed" : "error";
          onEvent({
            type: "session.status",
            payload: { sessionId: session.id, status, title: session.title }
          });
        }
      }

      // Query completed normally
      if (session.status === "running") {
        onEvent({
          type: "session.status",
          payload: { sessionId: session.id, status: "completed", title: session.title }
        });
      }
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        // Session was aborted, don't treat as error
        return;
      }
      onEvent({
        type: "session.status",
        payload: { sessionId: session.id, status: "error", title: session.title, error: String(error) }
      });
    }
  })();

  return {
    abort: () => abortController.abort()
  };
}
