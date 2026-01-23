/**
 * 配置导入模块
 * 负责从 JSON 文件导入 API 和 Skills 配置
 */

import { dialog } from "electron";
import { readFileSync, statSync } from "fs";
import { loadApiConfig, saveApiConfig, type ApiConfig } from "./config-store.js";
import { loadSkillsConfig, saveSkillsConfig, clearConfigCache, type SkillsConfig } from "./skills-config.js";

// ==================== 常量定义 ====================

const MAX_FILE_SIZE = 100 * 1024; // 100KB

// ==================== 类型定义 ====================

type ImportErrorType = 
  | 'FILE_NOT_FOUND'
  | 'FILE_TOO_LARGE'
  | 'INVALID_JSON'
  | 'VALIDATION_FAILED'
  | 'SAVE_FAILED'
  | 'USER_CANCELLED';

interface ImportConfigResult {
  success: boolean;
  error?: string;
  errorType?: ImportErrorType;
  imported?: {
    api: boolean;
    skills: boolean;
  };
  warnings?: string[];
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  hasApi: boolean;
  hasSkills: boolean;
}

// ==================== 验证函数 ====================

/**
 * 验证导入配置的格式和内容
 */
function validateImportConfig(content: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let hasApi = false;
  let hasSkills = false;

  // 1. 检查是否为对象
  if (typeof content !== 'object' || content === null) {
    return { 
      valid: false, 
      errors: ['配置文件必须是一个 JSON 对象'], 
      warnings: [], 
      hasApi: false, 
      hasSkills: false 
    };
  }

  const config = content as Record<string, unknown>;

  // 2. 检查是否为空对象或缺少必要配置
  if (Object.keys(config).length === 0 || (!config.api && !config.skills)) {
    errors.push('配置文件必须包含 api 或 skills 配置');
    return { valid: false, errors, warnings, hasApi: false, hasSkills: false };
  }

  // 3. 验证 API 配置
  if (config.api) {
    hasApi = true;
    const api = config.api as Record<string, unknown>;
    
    if (!api.apiKey || typeof api.apiKey !== 'string') {
      errors.push('API 配置缺少有效的 apiKey');
    }
    
    if (!api.baseURL || typeof api.baseURL !== 'string') {
      errors.push('API 配置缺少有效的 baseURL');
    } else {
      // URL 格式验证
      try {
        new URL(api.baseURL as string);
      } catch {
        errors.push('API baseURL 格式无效');
      }
    }
    
    if (!api.model || typeof api.model !== 'string') {
      errors.push('API 配置缺少有效的 model');
    }
  }

  // 4. 验证 Skills 配置存在性
  if (config.skills) {
    hasSkills = true;
    const skills = config.skills as Record<string, unknown>;
    
    // 检测未知字段（警告但不阻止导入）
    const knownSkills = ['nanobanana', 'nanobananaEdit', 'jarvisart', 'websearch', 'sora2', 'lightroom'];
    for (const key of Object.keys(skills)) {
      if (!knownSkills.includes(key)) {
        warnings.push(`未知的 skill 配置项将被忽略: ${key}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    hasApi,
    hasSkills
  };
}

// ==================== 主导入函数 ====================

/**
 * 从文件导入配置（主入口函数）
 * 包含文件选择、验证、备份和回滚机制
 */
export async function importConfigFromFile(): Promise<ImportConfigResult> {
  // 1. 打开文件选择对话框
  const result = await dialog.showOpenDialog({
    title: '选择配置文件',
    filters: [{ name: 'JSON 配置文件', extensions: ['json'] }],
    properties: ['openFile']
  });

  if (result.canceled || result.filePaths.length === 0) {
    console.log('[config-import] 用户取消了文件选择');
    return { success: false, errorType: 'USER_CANCELLED' };
  }

  const filePath = result.filePaths[0];
  console.log('[config-import] 开始导入配置:', filePath);

  // 2. 检查文件大小
  try {
    const stats = statSync(filePath);
    if (stats.size > MAX_FILE_SIZE) {
      console.error('[config-import] 文件过大:', stats.size);
      return {
        success: false,
        error: `配置文件过大（${Math.round(stats.size / 1024)}KB），最大允许 100KB`,
        errorType: 'FILE_TOO_LARGE'
      };
    }
  } catch (error) {
    console.error('[config-import] 无法读取文件:', error);
    return {
      success: false,
      error: '无法读取配置文件',
      errorType: 'FILE_NOT_FOUND'
    };
  }

  // 3. 读取并解析 JSON
  let content: unknown;
  try {
    const raw = readFileSync(filePath, 'utf8');
    content = JSON.parse(raw);
  } catch (error) {
    console.error('[config-import] JSON 解析失败:', error);
    return {
      success: false,
      error: '配置文件不是有效的 JSON 格式',
      errorType: 'INVALID_JSON'
    };
  }

  // 4. 验证配置
  const validation = validateImportConfig(content);
  if (!validation.valid) {
    console.error('[config-import] 验证失败:', validation.errors);
    return {
      success: false,
      error: validation.errors.join('; '),
      errorType: 'VALIDATION_FAILED'
    };
  }

  const config = content as { api?: ApiConfig; skills?: Partial<SkillsConfig> };

  // 5. 备份现有配置（用于回滚）
  const apiBackup = loadApiConfig();
  const skillsBackup = loadSkillsConfig();

  // 6. 执行导入
  const imported = { api: false, skills: false };

  try {
    // 导入 API 配置
    if (validation.hasApi && config.api) {
      saveApiConfig({
        apiKey: config.api.apiKey,
        baseURL: config.api.baseURL,
        model: config.api.model,
        apiType: config.api.apiType || 'anthropic'
      });
      imported.api = true;
      console.log('[config-import] API 配置导入成功');
    }

    // 导入 Skills 配置
    if (validation.hasSkills && config.skills) {
      saveSkillsConfig(config.skills);
      imported.skills = true;
      console.log('[config-import] Skills 配置导入成功');
    }

    // 清除缓存，确保下次读取获得最新配置
    clearConfigCache();

    console.log('[config-import] 配置导入完成', { imported, warnings: validation.warnings });
    
    return {
      success: true,
      imported,
      warnings: validation.warnings.length > 0 ? validation.warnings : undefined
    };

  } catch (error) {
    console.error('[config-import] 保存配置失败，正在回滚:', error);

    // 回滚：恢复备份的配置
    try {
      if (imported.api && apiBackup) {
        saveApiConfig(apiBackup);
      }
      if (imported.skills) {
        saveSkillsConfig(skillsBackup);
      }
      clearConfigCache();
      console.log('[config-import] 回滚成功');
    } catch (rollbackError) {
      console.error('[config-import] 回滚失败:', rollbackError);
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : '保存配置失败',
      errorType: 'SAVE_FAILED'
    };
  }
}
