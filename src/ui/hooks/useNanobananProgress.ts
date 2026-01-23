import { useState, useEffect } from 'react';

// Nanobanana 进度状态类型
export type NanobananProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

export interface NanobananProgressData {
  toolUseId: string;
  taskId?: string;
  progress: number;
  status: NanobananProgressStatus;
  message?: string;
  imagePath?: string;
  error?: string;
  model?: string;
}

// 全局进度存储，用于在组件间共享进度状态
const nanobananProgressStore = new Map<string, NanobananProgressData>();
const nanobananEditProgressStore = new Map<string, NanobananProgressData>();
const nanobananListeners = new Set<(data: NanobananProgressData) => void>();
const nanobananEditListeners = new Set<(data: NanobananProgressData) => void>();

// 初始化 IPC 监听（只执行一次）
let isNanobananInitialized = false;
let isNanobananEditInitialized = false;

function initializeNanobananProgressListener() {
  if (isNanobananInitialized) {
    return;
  }
  
  if (typeof window === 'undefined') {
    console.warn('[useNanobananProgress] Window is undefined');
    return;
  }
  
  if (!window.electron?.onNanobananProgress) {
    console.warn('[useNanobananProgress] window.electron.onNanobananProgress is not available');
    return;
  }
  
  isNanobananInitialized = true;
  console.log('[useNanobananProgress] Initializing Nanobanana IPC listener');
  
  window.electron.onNanobananProgress((data: NanobananProgressData) => {
    console.log('[useNanobananProgress] Received Nanobanana progress event:', data);
    
    // 更新存储
    nanobananProgressStore.set(data.toolUseId, data);
    
    // 通知所有监听器
    nanobananListeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error('[useNanobananProgress] Listener error:', error);
      }
    });
  });
}

function initializeNanobananEditProgressListener() {
  if (isNanobananEditInitialized) {
    return;
  }
  
  if (typeof window === 'undefined') {
    console.warn('[useNanobananProgress] Window is undefined');
    return;
  }
  
  if (!window.electron?.onNanobananEditProgress) {
    console.warn('[useNanobananProgress] window.electron.onNanobananEditProgress is not available');
    return;
  }
  
  isNanobananEditInitialized = true;
  console.log('[useNanobananProgress] Initializing Nanobanana-Edit IPC listener');
  
  window.electron.onNanobananEditProgress((data: NanobananProgressData) => {
    console.log('[useNanobananProgress] Received Nanobanana-Edit progress event:', data);
    
    // 更新存储
    nanobananEditProgressStore.set(data.toolUseId, data);
    
    // 通知所有监听器
    nanobananEditListeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error('[useNanobananProgress] Listener error:', error);
      }
    });
  });
}

// ==================== Nanobanana (文生图) Hooks ====================

/**
 * 订阅所有 Nanobanana 进度更新
 * @returns 最新的进度数据（按 toolUseId 映射）
 */
export function useNanobananProgressAll() {
  const [progressMap, setProgressMap] = useState<Map<string, NanobananProgressData>>(new Map(nanobananProgressStore));

  useEffect(() => {
    initializeNanobananProgressListener();
    
    const handleProgress = (data: NanobananProgressData) => {
      setProgressMap(prev => {
        const newMap = new Map(prev);
        newMap.set(data.toolUseId, data);
        return newMap;
      });
    };
    
    nanobananListeners.add(handleProgress);
    
    return () => {
      nanobananListeners.delete(handleProgress);
    };
  }, []);

  return progressMap;
}

/**
 * 订阅特定 toolUseId 的 Nanobanana 进度更新
 * @param toolUseId - 工具使用 ID
 * @returns 该工具的进度数据
 */
export function useNanobananProgress(toolUseId: string | null) {
  const [progress, setProgress] = useState<NanobananProgressData | null>(
    toolUseId ? nanobananProgressStore.get(toolUseId) || null : null
  );

  useEffect(() => {
    if (!toolUseId) {
      setProgress(null);
      return;
    }
    
    initializeNanobananProgressListener();
    
    // 初始化时检查是否已有进度
    const existing = nanobananProgressStore.get(toolUseId);
    if (existing) {
      setProgress(existing);
    }
    
    const handleProgress = (data: NanobananProgressData) => {
      if (data.toolUseId === toolUseId) {
        setProgress(data);
      }
    };
    
    nanobananListeners.add(handleProgress);
    
    return () => {
      nanobananListeners.delete(handleProgress);
    };
  }, [toolUseId]);

  return progress;
}

/**
 * 获取最新的 Nanobanana 进度（不区分 toolUseId）
 * 用于在不知道具体 toolUseId 时显示进度
 */
export function useNanobananLatestProgress() {
  const [latestProgress, setLatestProgress] = useState<NanobananProgressData | null>(null);

  useEffect(() => {
    initializeNanobananProgressListener();
    
    const handleProgress = (data: NanobananProgressData) => {
      setLatestProgress(data);
    };
    
    nanobananListeners.add(handleProgress);
    
    return () => {
      nanobananListeners.delete(handleProgress);
    };
  }, []);

  return latestProgress;
}

// ==================== Nanobanana-Edit (图生图) Hooks ====================

/**
 * 订阅所有 Nanobanana-Edit 进度更新
 * @returns 最新的进度数据（按 toolUseId 映射）
 */
export function useNanobananEditProgressAll() {
  const [progressMap, setProgressMap] = useState<Map<string, NanobananProgressData>>(new Map(nanobananEditProgressStore));

  useEffect(() => {
    initializeNanobananEditProgressListener();
    
    const handleProgress = (data: NanobananProgressData) => {
      setProgressMap(prev => {
        const newMap = new Map(prev);
        newMap.set(data.toolUseId, data);
        return newMap;
      });
    };
    
    nanobananEditListeners.add(handleProgress);
    
    return () => {
      nanobananEditListeners.delete(handleProgress);
    };
  }, []);

  return progressMap;
}

/**
 * 订阅特定 toolUseId 的 Nanobanana-Edit 进度更新
 * @param toolUseId - 工具使用 ID
 * @returns 该工具的进度数据
 */
export function useNanobananEditProgress(toolUseId: string | null) {
  const [progress, setProgress] = useState<NanobananProgressData | null>(
    toolUseId ? nanobananEditProgressStore.get(toolUseId) || null : null
  );

  useEffect(() => {
    if (!toolUseId) {
      setProgress(null);
      return;
    }
    
    initializeNanobananEditProgressListener();
    
    // 初始化时检查是否已有进度
    const existing = nanobananEditProgressStore.get(toolUseId);
    if (existing) {
      setProgress(existing);
    }
    
    const handleProgress = (data: NanobananProgressData) => {
      if (data.toolUseId === toolUseId) {
        setProgress(data);
      }
    };
    
    nanobananEditListeners.add(handleProgress);
    
    return () => {
      nanobananEditListeners.delete(handleProgress);
    };
  }, [toolUseId]);

  return progress;
}

/**
 * 获取最新的 Nanobanana-Edit 进度（不区分 toolUseId）
 * 用于在不知道具体 toolUseId 时显示进度
 */
export function useNanobananEditLatestProgress() {
  const [latestProgress, setLatestProgress] = useState<NanobananProgressData | null>(null);

  useEffect(() => {
    initializeNanobananEditProgressListener();
    
    const handleProgress = (data: NanobananProgressData) => {
      setLatestProgress(data);
    };
    
    nanobananEditListeners.add(handleProgress);
    
    return () => {
      nanobananEditListeners.delete(handleProgress);
    };
  }, []);

  return latestProgress;
}

// ==================== 清理函数 ====================

/**
 * 清除特定 toolUseId 的 Nanobanana 进度缓存
 */
export function clearNanobananProgress(toolUseId: string) {
  nanobananProgressStore.delete(toolUseId);
}

/**
 * 清除所有 Nanobanana 进度缓存
 */
export function clearAllNanobananProgress() {
  nanobananProgressStore.clear();
}

/**
 * 清除特定 toolUseId 的 Nanobanana-Edit 进度缓存
 */
export function clearNanobananEditProgress(toolUseId: string) {
  nanobananEditProgressStore.delete(toolUseId);
}

/**
 * 清除所有 Nanobanana-Edit 进度缓存
 */
export function clearAllNanobananEditProgress() {
  nanobananEditProgressStore.clear();
}
