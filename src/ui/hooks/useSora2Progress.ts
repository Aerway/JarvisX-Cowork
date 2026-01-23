import { useState, useEffect } from 'react';

// Sora2 进度状态类型
export type Sora2ProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

export interface Sora2ProgressData {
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

// 全局进度存储，用于在组件间共享进度状态
const progressStore = new Map<string, Sora2ProgressData>();
const listeners = new Set<(data: Sora2ProgressData) => void>();

// 初始化 IPC 监听（只执行一次）
let isInitialized = false;

function initializeProgressListener() {
  if (isInitialized) {
    return;
  }
  
  if (typeof window === 'undefined') {
    console.warn('[useSora2Progress] Window is undefined');
    return;
  }
  
  if (!window.electron?.onSora2Progress) {
    console.warn('[useSora2Progress] window.electron.onSora2Progress is not available');
    return;
  }
  
  isInitialized = true;
  console.log('[useSora2Progress] Initializing IPC listener');
  
  window.electron.onSora2Progress((data: Sora2ProgressData) => {
    console.log('[useSora2Progress] Received progress event:', data);
    
    // 更新存储
    progressStore.set(data.toolUseId, data);
    
    // 通知所有监听器
    listeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        console.error('[useSora2Progress] Listener error:', error);
      }
    });
  });
}

/**
 * 订阅所有 Sora2 进度更新
 * @returns 最新的进度数据（按 toolUseId 映射）
 */
export function useSora2ProgressAll() {
  const [progressMap, setProgressMap] = useState<Map<string, Sora2ProgressData>>(new Map(progressStore));

  useEffect(() => {
    initializeProgressListener();
    
    const handleProgress = (data: Sora2ProgressData) => {
      setProgressMap(prev => {
        const newMap = new Map(prev);
        newMap.set(data.toolUseId, data);
        return newMap;
      });
    };
    
    listeners.add(handleProgress);
    
    return () => {
      listeners.delete(handleProgress);
    };
  }, []);

  return progressMap;
}

/**
 * 订阅特定 toolUseId 的进度更新
 * @param toolUseId - 工具使用 ID
 * @returns 该工具的进度数据
 */
export function useSora2Progress(toolUseId: string | null) {
  const [progress, setProgress] = useState<Sora2ProgressData | null>(
    toolUseId ? progressStore.get(toolUseId) || null : null
  );

  useEffect(() => {
    if (!toolUseId) {
      setProgress(null);
      return;
    }
    
    initializeProgressListener();
    
    // 初始化时检查是否已有进度
    const existing = progressStore.get(toolUseId);
    if (existing) {
      setProgress(existing);
    }
    
    const handleProgress = (data: Sora2ProgressData) => {
      if (data.toolUseId === toolUseId) {
        setProgress(data);
      }
    };
    
    listeners.add(handleProgress);
    
    return () => {
      listeners.delete(handleProgress);
    };
  }, [toolUseId]);

  return progress;
}

/**
 * 获取最新的 Sora2 进度（不区分 toolUseId）
 * 用于在不知道具体 toolUseId 时显示进度
 */
export function useSora2LatestProgress() {
  const [latestProgress, setLatestProgress] = useState<Sora2ProgressData | null>(null);

  useEffect(() => {
    initializeProgressListener();
    
    const handleProgress = (data: Sora2ProgressData) => {
      setLatestProgress(data);
    };
    
    listeners.add(handleProgress);
    
    return () => {
      listeners.delete(handleProgress);
    };
  }, []);

  return latestProgress;
}

/**
 * 清除特定 toolUseId 的进度缓存
 */
export function clearSora2Progress(toolUseId: string) {
  progressStore.delete(toolUseId);
}

/**
 * 清除所有进度缓存
 */
export function clearAllSora2Progress() {
  progressStore.clear();
}
