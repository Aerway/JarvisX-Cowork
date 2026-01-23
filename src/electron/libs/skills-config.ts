import { app } from "electron";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";

// ==================== 类型定义 ====================

export interface NanobananSkillConfig {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  defaultModel: "nano-banana" | "nano-banana-hd";
  defaultAspectRatio: "1:1" | "4:3" | "3:4" | "16:9" | "9:16" | "2:3" | "3:2" | "4:5" | "5:4" | "21:9";
  // 异步模式配置
  asyncMode: boolean;
  pollInterval: number;
  timeout: number;
}

export interface NanobananEditSkillConfig {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  defaultModel: "nano-banana" | "nano-banana-hd";
  // 异步模式配置
  asyncMode: boolean;
  pollInterval: number;
  timeout: number;
}

export interface JarvisArtSkillConfig {
  enabled: boolean;
  apiEndpoint: string;
  apiPort: number;
  modelName: string;
  apiKey: string;
}

export interface WebSearchSkillConfig {
  enabled: boolean;
  apiKey: string;
  provider: "tavily";
  defaultSearchType: "general" | "news" | "images";
  defaultMaxResults: number;
  searchDepth: "basic" | "advanced";
  downloadImages: boolean;
  timeout: number;
}

export interface Sora2SkillConfig {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  defaultModel: "sora-2" | "sora-2-pro";
  defaultAspectRatio: "16:9" | "9:16";
  defaultDuration: "10" | "15" | "25";
  pollInterval: number;
  timeout: number;
  downloadProxy: string;
}

export interface LightroomSkillConfig {
  enabled: boolean;
  pluginHost: string;
  pluginPort: number;
  apiHost: string;
  apiPort: number;
  reconnect: {
    baseRetryDelay: number;
    maxRetryDelay: number;
    retryMultiplier: number;
    healthCheckInterval: number;
  };
  processing: {
    maxWaitTime: number;
    defaultOutputDir: string;
  };
  logging: {
    level: "DEBUG" | "INFO" | "WARNING" | "ERROR";
    enableDebug: boolean;
  };
}

export interface SkillsConfig {
  nanobanana: NanobananSkillConfig;
  nanobananaEdit: NanobananEditSkillConfig;
  jarvisart: JarvisArtSkillConfig;
  websearch: WebSearchSkillConfig;
  sora2: Sora2SkillConfig;
  lightroom: LightroomSkillConfig;
}

// ==================== 默认配置 ====================

const DEFAULT_NANOBANANA_CONFIG: NanobananSkillConfig = {
  enabled: true,
  apiKey: "",
  baseUrl: "https://api.bltcy.ai",
  defaultModel: "nano-banana",
  defaultAspectRatio: "1:1",
  asyncMode: true,
  pollInterval: 3,
  timeout: 300
};

const DEFAULT_NANOBANANA_EDIT_CONFIG: NanobananEditSkillConfig = {
  enabled: true,
  apiKey: "",
  baseUrl: "https://api.bltcy.ai",
  defaultModel: "nano-banana",
  asyncMode: true,
  pollInterval: 3,
  timeout: 300
};

const DEFAULT_JARVISART_CONFIG: JarvisArtSkillConfig = {
  enabled: true,
  apiEndpoint: "localhost",
  apiPort: 8002,
  modelName: "qwen2_vl",
  apiKey: "0"
};

const DEFAULT_WEBSEARCH_CONFIG: WebSearchSkillConfig = {
  enabled: true,
  apiKey: "",
  provider: "tavily",
  defaultSearchType: "general",
  defaultMaxResults: 5,
  searchDepth: "basic",
  downloadImages: false,
  timeout: 30000
};

const DEFAULT_SORA2_CONFIG: Sora2SkillConfig = {
  enabled: true,
  apiKey: "",
  baseUrl: "https://api.bltcy.ai",
  defaultModel: "sora-2",
  defaultAspectRatio: "16:9",
  defaultDuration: "10",
  pollInterval: 5,
  timeout: 600,
  downloadProxy: ""
};

const DEFAULT_LIGHTROOM_CONFIG: LightroomSkillConfig = {
  enabled: false,
  pluginHost: "127.0.0.1",
  pluginPort: 7878,
  apiHost: "localhost",
  apiPort: 7777,
  reconnect: {
    baseRetryDelay: 2.0,
    maxRetryDelay: 60.0,
    retryMultiplier: 1.5,
    healthCheckInterval: 30.0
  },
  processing: {
    maxWaitTime: 30,
    defaultOutputDir: "/tmp/lightroom_processed"
  },
  logging: {
    level: "INFO",
    enableDebug: false
  }
};

const DEFAULT_SKILLS_CONFIG: SkillsConfig = {
  nanobanana: DEFAULT_NANOBANANA_CONFIG,
  nanobananaEdit: DEFAULT_NANOBANANA_EDIT_CONFIG,
  jarvisart: DEFAULT_JARVISART_CONFIG,
  websearch: DEFAULT_WEBSEARCH_CONFIG,
  sora2: DEFAULT_SORA2_CONFIG,
  lightroom: DEFAULT_LIGHTROOM_CONFIG
};

// ==================== 配置路径 ====================

const CONFIG_FILE_NAME = "skills.config.json";

/**
 * 获取用户数据目录（用于保存配置）
 * 此目录始终可写，打包后的应用也可以正常使用
 */
function getUserDataConfigDir(): string {
  return app.getPath("userData");
}

/**
 * 获取配置文件路径
 * 读取优先级：
 * 1. userData 目录（用户保存的配置，优先级最高）
 * 2. 项目 configs 目录（预置配置，开发环境）
 * 3. 默认返回 userData 路径
 */
function getConfigPath(): string {
  // 1. 优先检查 userData 目录（用户保存的配置）
  const userDataPath = app.getPath("userData");
  const userConfigPath = join(userDataPath, CONFIG_FILE_NAME);
  
  if (existsSync(userConfigPath)) {
    return userConfigPath;
  }
  
  // 2. 其次检查项目 configs 目录（预置配置，仅在开发环境有效）
  const appPath = app.getAppPath();
  const projectConfigPath = join(appPath, "configs", CONFIG_FILE_NAME);
  
  if (existsSync(projectConfigPath)) {
    return projectConfigPath;
  }
  
  // 3. 默认返回 userData 路径（将在保存时创建）
  return userConfigPath;
}

// ==================== 配置缓存 ====================

let cachedConfig: SkillsConfig | null = null;
let lastLoadTime: number = 0;
const CACHE_TTL = 5000; // 5秒缓存

// ==================== 核心函数 ====================

/**
 * 加载 Skills 配置
 * 优先级: 环境变量 > 配置文件 > 默认值
 */
export function loadSkillsConfig(): SkillsConfig {
  // 检查缓存
  const now = Date.now();
  if (cachedConfig && (now - lastLoadTime) < CACHE_TTL) {
    return cachedConfig;
  }

  let config: SkillsConfig = { ...DEFAULT_SKILLS_CONFIG };

  try {
    const configPath = getConfigPath();
    console.log("[skills-config] Loading config from:", configPath);

    if (existsSync(configPath)) {
      const raw = readFileSync(configPath, "utf8");
      const fileConfig = JSON.parse(raw) as Partial<SkillsConfig>;

      // 合并配置
      if (fileConfig.nanobanana) {
        config.nanobanana = { ...DEFAULT_NANOBANANA_CONFIG, ...fileConfig.nanobanana };
      }
      if (fileConfig.nanobananaEdit) {
        config.nanobananaEdit = { ...DEFAULT_NANOBANANA_EDIT_CONFIG, ...fileConfig.nanobananaEdit };
      }
      if (fileConfig.jarvisart) {
        config.jarvisart = { ...DEFAULT_JARVISART_CONFIG, ...fileConfig.jarvisart };
      }
      if (fileConfig.websearch) {
        config.websearch = { ...DEFAULT_WEBSEARCH_CONFIG, ...fileConfig.websearch };
      }
      if (fileConfig.sora2) {
        config.sora2 = { ...DEFAULT_SORA2_CONFIG, ...fileConfig.sora2 };
      }
      if (fileConfig.lightroom) {
        config.lightroom = {
          ...DEFAULT_LIGHTROOM_CONFIG,
          ...fileConfig.lightroom,
          reconnect: {
            ...DEFAULT_LIGHTROOM_CONFIG.reconnect,
            ...(fileConfig.lightroom.reconnect || {})
          },
          processing: {
            ...DEFAULT_LIGHTROOM_CONFIG.processing,
            ...(fileConfig.lightroom.processing || {})
          },
          logging: {
            ...DEFAULT_LIGHTROOM_CONFIG.logging,
            ...(fileConfig.lightroom.logging || {})
          }
        };
      }

      console.log("[skills-config] Config loaded successfully");
    } else {
      console.log("[skills-config] Config file not found, using defaults");
    }
  } catch (error) {
    console.error("[skills-config] Failed to load config:", error);
  }

  // 环境变量覆盖
  config = applyEnvironmentOverrides(config);

  // 更新缓存
  cachedConfig = config;
  lastLoadTime = now;

  return config;
}

/**
 * 应用环境变量覆盖
 */
function applyEnvironmentOverrides(config: SkillsConfig): SkillsConfig {
  // Nanobanana 环境变量
  if (process.env.NANOBANANA_API_KEY) {
    config.nanobanana.apiKey = process.env.NANOBANANA_API_KEY;
  }
  if (process.env.NANOBANANA_BASE_URL) {
    config.nanobanana.baseUrl = process.env.NANOBANANA_BASE_URL;
  }
  if (process.env.NANOBANANA_ENABLED === "false") {
    config.nanobanana.enabled = false;
  }

  // Nanobanana-Edit 环境变量 (可复用 NANOBANANA_* 或使用独立的 NANOBANANA_EDIT_*)
  if (process.env.NANOBANANA_EDIT_API_KEY) {
    config.nanobananaEdit.apiKey = process.env.NANOBANANA_EDIT_API_KEY;
  } else if (process.env.NANOBANANA_API_KEY) {
    // 如果没有独立配置，复用 Nanobanana 的 API Key
    config.nanobananaEdit.apiKey = process.env.NANOBANANA_API_KEY;
  }
  if (process.env.NANOBANANA_EDIT_BASE_URL) {
    config.nanobananaEdit.baseUrl = process.env.NANOBANANA_EDIT_BASE_URL;
  } else if (process.env.NANOBANANA_BASE_URL) {
    config.nanobananaEdit.baseUrl = process.env.NANOBANANA_BASE_URL;
  }
  if (process.env.NANOBANANA_EDIT_ENABLED === "false") {
    config.nanobananaEdit.enabled = false;
  }

  // JarvisArt 环境变量
  if (process.env.JARVISART_API_ENDPOINT) {
    config.jarvisart.apiEndpoint = process.env.JARVISART_API_ENDPOINT;
  }
  if (process.env.JARVISART_API_PORT) {
    config.jarvisart.apiPort = parseInt(process.env.JARVISART_API_PORT, 10);
  }
  if (process.env.JARVISART_MODEL_NAME) {
    config.jarvisart.modelName = process.env.JARVISART_MODEL_NAME;
  }
  if (process.env.JARVISART_API_KEY) {
    config.jarvisart.apiKey = process.env.JARVISART_API_KEY;
  }
  if (process.env.JARVISART_ENABLED === "false") {
    config.jarvisart.enabled = false;
  }

  // WebSearch 环境变量
  if (process.env.WEBSEARCH_API_KEY) {
    config.websearch.apiKey = process.env.WEBSEARCH_API_KEY;
  }
  if (process.env.WEBSEARCH_ENABLED === "false") {
    config.websearch.enabled = false;
  }
  if (process.env.WEBSEARCH_DEFAULT_MAX_RESULTS) {
    config.websearch.defaultMaxResults = parseInt(process.env.WEBSEARCH_DEFAULT_MAX_RESULTS, 10);
  }
  if (process.env.WEBSEARCH_DOWNLOAD_IMAGES === "true") {
    config.websearch.downloadImages = true;
  }
  if (process.env.WEBSEARCH_TIMEOUT) {
    config.websearch.timeout = parseInt(process.env.WEBSEARCH_TIMEOUT, 10);
  }

  // Sora2 环境变量
  if (process.env.SORA2_API_KEY) {
    config.sora2.apiKey = process.env.SORA2_API_KEY;
  }
  if (process.env.SORA2_BASE_URL) {
    config.sora2.baseUrl = process.env.SORA2_BASE_URL;
  }
  if (process.env.SORA2_ENABLED === "false") {
    config.sora2.enabled = false;
  }
  if (process.env.SORA2_DEFAULT_MODEL) {
    const model = process.env.SORA2_DEFAULT_MODEL;
    if (model === "sora-2" || model === "sora-2-pro") {
      config.sora2.defaultModel = model;
    }
  }
  if (process.env.SORA2_DEFAULT_ASPECT_RATIO) {
    const ratio = process.env.SORA2_DEFAULT_ASPECT_RATIO;
    if (ratio === "16:9" || ratio === "9:16") {
      config.sora2.defaultAspectRatio = ratio;
    }
  }
  if (process.env.SORA2_DEFAULT_DURATION) {
    const duration = process.env.SORA2_DEFAULT_DURATION;
    if (duration === "10" || duration === "15" || duration === "25") {
      config.sora2.defaultDuration = duration;
    }
  }
  if (process.env.SORA2_POLL_INTERVAL) {
    config.sora2.pollInterval = parseInt(process.env.SORA2_POLL_INTERVAL, 10);
  }
  if (process.env.SORA2_TIMEOUT) {
    config.sora2.timeout = parseInt(process.env.SORA2_TIMEOUT, 10);
  }

  return config;
}

/**
 * 保存 Skills 配置到 userData 目录
 * 注意：不能保存到 app.asar 内，因为打包后 app.asar 是只读的
 */
export function saveSkillsConfig(config: Partial<SkillsConfig>): void {
  try {
    const configDir = getUserDataConfigDir();
    const configPath = join(configDir, CONFIG_FILE_NAME);

    // 确保目录存在
    if (!existsSync(configDir)) {
      mkdirSync(configDir, { recursive: true });
    }

    // 加载现有配置并合并
    const existingConfig = loadSkillsConfig();
    const newConfig: SkillsConfig = {
      nanobanana: { ...existingConfig.nanobanana, ...config.nanobanana },
      nanobananaEdit: { ...existingConfig.nanobananaEdit, ...config.nanobananaEdit },
      jarvisart: { ...existingConfig.jarvisart, ...config.jarvisart },
      websearch: { ...existingConfig.websearch, ...config.websearch },
      sora2: { ...existingConfig.sora2, ...config.sora2 },
      lightroom: { ...existingConfig.lightroom, ...config.lightroom }
    };

    // 保存配置
    writeFileSync(configPath, JSON.stringify(newConfig, null, 2), "utf8");
    console.log("[skills-config] Config saved to:", configPath);

    // 清除缓存
    cachedConfig = null;
  } catch (error) {
    console.error("[skills-config] Failed to save config:", error);
    throw error;
  }
}

/**
 * 清除配置缓存
 */
export function clearConfigCache(): void {
  cachedConfig = null;
  lastLoadTime = 0;
}

// ==================== 便捷访问函数 ====================

/**
 * 获取 Nanobanana 配置
 */
export function getNanobananConfig(): NanobananSkillConfig {
  return loadSkillsConfig().nanobanana;
}

/**
 * 获取 JarvisArt 配置
 */
export function getJarvisArtConfig(): JarvisArtSkillConfig {
  return loadSkillsConfig().jarvisart;
}

/**
 * 获取 Nanobanana-Edit 配置
 */
export function getNanobananEditConfig(): NanobananEditSkillConfig {
  return loadSkillsConfig().nanobananaEdit;
}

/**
 * 获取 Nanobanana API Key
 * 返回 null 表示未配置
 */
export function getNanobananApiKey(): string | null {
  const config = getNanobananConfig();
  return config.apiKey || null;
}

/**
 * 获取 Nanobanana-Edit API Key
 * 返回 null 表示未配置
 */
export function getNanobananEditApiKey(): string | null {
  const config = getNanobananEditConfig();
  return config.apiKey || null;
}

/**
 * 获取 Nanobanana Base URL
 */
export function getNanobananBaseUrl(): string {
  return getNanobananConfig().baseUrl;
}

/**
 * 获取 Nanobanana-Edit Base URL
 */
export function getNanobananEditBaseUrl(): string {
  return getNanobananEditConfig().baseUrl;
}

/**
 * 检查 Nanobanana 是否已启用且配置完整
 */
export function isNanobananReady(): boolean {
  const config = getNanobananConfig();
  return config.enabled && !!config.apiKey;
}

/**
 * 检查 Nanobanana-Edit 是否已启用且配置完整
 */
export function isNanobananEditReady(): boolean {
  const config = getNanobananEditConfig();
  return config.enabled && !!config.apiKey;
}

/**
 * 检查 JarvisArt 是否已启用
 */
export function isJarvisArtReady(): boolean {
  const config = getJarvisArtConfig();
  return config.enabled;
}

// ==================== WebSearch 便捷函数 ====================

/**
 * 获取 WebSearch 配置
 */
export function getWebSearchConfig(): WebSearchSkillConfig {
  return loadSkillsConfig().websearch;
}

/**
 * 获取 WebSearch API Key
 * 返回 null 表示未配置
 */
export function getWebSearchApiKey(): string | null {
  const config = getWebSearchConfig();
  return config.apiKey || null;
}

/**
 * 检查 WebSearch 是否已启用且配置完整
 */
export function isWebSearchReady(): boolean {
  const config = getWebSearchConfig();
  return config.enabled && !!config.apiKey;
}

// ==================== Sora2 便捷函数 ====================

/**
 * 获取 Sora2 配置
 */
export function getSora2Config(): Sora2SkillConfig {
  return loadSkillsConfig().sora2;
}

/**
 * 获取 Sora2 API Key
 * 返回 null 表示未配置
 */
export function getSora2ApiKey(): string | null {
  const config = getSora2Config();
  return config.apiKey || null;
}

/**
 * 检查 Sora2 是否已启用且配置完整
 */
export function isSora2Ready(): boolean {
  const config = getSora2Config();
  return config.enabled && !!config.apiKey;
}

// ==================== Lightroom 便捷函数 ====================

/**
 * 获取 Lightroom 配置
 */
export function getLightroomConfig(): LightroomSkillConfig {
  return loadSkillsConfig().lightroom;
}

/**
 * 检查 Lightroom 是否已启用
 */
export function isLightroomReady(): boolean {
  const config = getLightroomConfig();
  return config.enabled;
}

// ==================== 前端 API ====================

/**
 * 获取可以暴露给前端的配置（隐藏敏感信息）
 */
export function getSkillsConfigForFrontend(): {
  nanobanana: {
    enabled: boolean;
    hasApiKey: boolean;
    baseUrl: string;
    defaultModel: string;
    defaultAspectRatio: string;
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
  };
  nanobananaEdit: {
    enabled: boolean;
    hasApiKey: boolean;
    baseUrl: string;
    defaultModel: string;
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
  };
  jarvisart: {
    enabled: boolean;
    apiEndpoint: string;
    apiPort: number;
    modelName: string;
  };
  websearch: {
    enabled: boolean;
    hasApiKey: boolean;
    provider: string;
    defaultSearchType: string;
    defaultMaxResults: number;
  };
  sora2: {
    enabled: boolean;
    hasApiKey: boolean;
    baseUrl: string;
    defaultModel: string;
    defaultAspectRatio: string;
    defaultDuration: string;
    pollInterval: number;
    timeout: number;
    downloadProxy: string;
  };
  lightroom: {
    enabled: boolean;
    pluginHost: string;
    pluginPort: number;
    apiHost: string;
    apiPort: number;
    reconnect: {
      baseRetryDelay: number;
      maxRetryDelay: number;
      retryMultiplier: number;
      healthCheckInterval: number;
    };
    processing: {
      maxWaitTime: number;
      defaultOutputDir: string;
    };
    logging: {
      level: string;
      enableDebug: boolean;
    };
  };
} {
  const config = loadSkillsConfig();
  
  return {
    nanobanana: {
      enabled: config.nanobanana.enabled,
      hasApiKey: !!config.nanobanana.apiKey,
      baseUrl: config.nanobanana.baseUrl,
      defaultModel: config.nanobanana.defaultModel,
      defaultAspectRatio: config.nanobanana.defaultAspectRatio,
      asyncMode: config.nanobanana.asyncMode,
      pollInterval: config.nanobanana.pollInterval,
      timeout: config.nanobanana.timeout
    },
    nanobananaEdit: {
      enabled: config.nanobananaEdit.enabled,
      hasApiKey: !!config.nanobananaEdit.apiKey,
      baseUrl: config.nanobananaEdit.baseUrl,
      defaultModel: config.nanobananaEdit.defaultModel,
      asyncMode: config.nanobananaEdit.asyncMode,
      pollInterval: config.nanobananaEdit.pollInterval,
      timeout: config.nanobananaEdit.timeout
    },
    jarvisart: {
      enabled: config.jarvisart.enabled,
      apiEndpoint: config.jarvisart.apiEndpoint,
      apiPort: config.jarvisart.apiPort,
      modelName: config.jarvisart.modelName
    },
    websearch: {
      enabled: config.websearch.enabled,
      hasApiKey: !!config.websearch.apiKey,
      provider: config.websearch.provider,
      defaultSearchType: config.websearch.defaultSearchType,
      defaultMaxResults: config.websearch.defaultMaxResults
    },
    sora2: {
      enabled: config.sora2.enabled,
      hasApiKey: !!config.sora2.apiKey,
      baseUrl: config.sora2.baseUrl,
      defaultModel: config.sora2.defaultModel,
      defaultAspectRatio: config.sora2.defaultAspectRatio,
      defaultDuration: config.sora2.defaultDuration,
      pollInterval: config.sora2.pollInterval,
      timeout: config.sora2.timeout,
      downloadProxy: config.sora2.downloadProxy || ""
    },
    lightroom: {
      enabled: config.lightroom.enabled,
      pluginHost: config.lightroom.pluginHost,
      pluginPort: config.lightroom.pluginPort,
      apiHost: config.lightroom.apiHost,
      apiPort: config.lightroom.apiPort,
      reconnect: {
        baseRetryDelay: config.lightroom.reconnect.baseRetryDelay,
        maxRetryDelay: config.lightroom.reconnect.maxRetryDelay,
        retryMultiplier: config.lightroom.reconnect.retryMultiplier,
        healthCheckInterval: config.lightroom.reconnect.healthCheckInterval
      },
      processing: {
        maxWaitTime: config.lightroom.processing.maxWaitTime,
        defaultOutputDir: config.lightroom.processing.defaultOutputDir
      },
      logging: {
        level: config.lightroom.logging.level,
        enableDebug: config.lightroom.logging.enableDebug
      }
    }
  };
}
