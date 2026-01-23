import { app } from "electron";
import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from "fs";
import { join } from "path";

export type ApiType = "anthropic";

export type ApiConfig = {
  apiKey: string;
  baseURL: string;
  model: string;
  apiType?: ApiType; // "anthropic" 
};

// Nanobanana 配置类型
export type NanobananConfig = {
  apiKey: string;
  baseURL?: string;  // 默认 https://api.gpt.ge
};

const CONFIG_FILE_NAME = "api-config.json";
const NANOBANANA_CONFIG_FILE_NAME = "nanobanana-config.json";

function getConfigPath(): string {
  const userDataPath = app.getPath("userData");
  return join(userDataPath, CONFIG_FILE_NAME);
}

export function loadApiConfig(): ApiConfig | null {
  try {
    const configPath = getConfigPath();
    if (!existsSync(configPath)) {
      return null;
    }
    const raw = readFileSync(configPath, "utf8");
    const config = JSON.parse(raw) as ApiConfig;
    // 验证配置格式
    if (config.apiKey && config.baseURL && config.model) {
      // 设置默认 apiType
      if (!config.apiType) {
        config.apiType = "anthropic";
      }
      return config;
    }
    return null;
  } catch (error) {
    console.error("[config-store] Failed to load API config:", error);
    return null;
  }
}

export function saveApiConfig(config: ApiConfig): void {
  try {
    const configPath = getConfigPath();
    const userDataPath = app.getPath("userData");
    
    // 确保目录存在 make sure directory exists
    if (!existsSync(userDataPath)) {
      mkdirSync(userDataPath, { recursive: true });
    }
    
    // 验证配置 validate config
    if (!config.apiKey || !config.baseURL || !config.model) {
      throw new Error("Invalid config: apiKey, baseURL, and model are required");
    }
    
    // 设置默认 apiType set default apiType
    if (!config.apiType) {
      config.apiType = "anthropic";
    }
    
    // 保存配置 save config
    writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    console.info("[config-store] API config saved successfully");
  } catch (error) {
    console.error("[config-store] Failed to save API config:", error);
    throw error;
  }
}

export function deleteApiConfig(): void {
  try {
    const configPath = getConfigPath();
    if (existsSync(configPath)) {
      unlinkSync(configPath);
      console.info("[config-store] API config deleted");
    }
  } catch (error) {
    console.error("[config-store] Failed to delete API config:", error);
  }
}

// ==================== Nanobanana 配置管理 ====================

function getNanobananConfigPath(): string {
  const userDataPath = app.getPath("userData");
  return join(userDataPath, NANOBANANA_CONFIG_FILE_NAME);
}

export function loadNanobananConfig(): NanobananConfig | null {
  try {
    const configPath = getNanobananConfigPath();
    if (!existsSync(configPath)) {
      return null;
    }
    const raw = readFileSync(configPath, "utf8");
    const config = JSON.parse(raw) as NanobananConfig;
    // 验证配置格式
    if (config.apiKey) {
      // 设置默认 baseURL
      if (!config.baseURL) {
        config.baseURL = "https://api.gpt.ge";
      }
      return config;
    }
    return null;
  } catch (error) {
    console.error("[config-store] Failed to load Nanobanana config:", error);
    return null;
  }
}

export function saveNanobananConfig(config: NanobananConfig): void {
  try {
    const configPath = getNanobananConfigPath();
    const userDataPath = app.getPath("userData");
    
    // 确保目录存在
    if (!existsSync(userDataPath)) {
      mkdirSync(userDataPath, { recursive: true });
    }
    
    // 验证配置
    if (!config.apiKey) {
      throw new Error("Invalid config: apiKey is required");
    }
    
    // 设置默认 baseURL
    if (!config.baseURL) {
      config.baseURL = "https://api.gpt.ge";
    }
    
    // 保存配置
    writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    console.info("[config-store] Nanobanana config saved successfully");
  } catch (error) {
    console.error("[config-store] Failed to save Nanobanana config:", error);
    throw error;
  }
}

export function deleteNanobananConfig(): void {
  try {
    const configPath = getNanobananConfigPath();
    if (existsSync(configPath)) {
      unlinkSync(configPath);
      console.info("[config-store] Nanobanana config deleted");
    }
  } catch (error) {
    console.error("[config-store] Failed to delete Nanobanana config:", error);
  }
}

export function getNanobananApiKey(): string | null {
  // 优先从环境变量获取
  if (process.env.NANOBANANA_API_KEY) {
    return process.env.NANOBANANA_API_KEY;
  }
  // 从配置文件获取
  const config = loadNanobananConfig();
  return config?.apiKey || null;
}

export function getNanobananBaseUrl(): string {
  const config = loadNanobananConfig();
  return config?.baseURL || "https://api.gpt.ge";
}
