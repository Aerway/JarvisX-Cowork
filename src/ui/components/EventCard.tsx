import { useEffect, useRef, useState, useCallback } from "react";
import type {
  PermissionResult,
  SDKAssistantMessage,
  SDKMessage,
  SDKResultMessage,
  SDKUserMessage
} from "@anthropic-ai/claude-agent-sdk";
import type { StreamMessage } from "../types";
import type { PermissionRequest } from "../store/useAppStore";
import { useAppStore } from "../store/useAppStore";
import MDContent from "../render/markdown";
import { DecisionPanel } from "./DecisionPanel";
import { useSora2LatestProgress } from "../hooks/useSora2Progress";

// ==================== 图片右键菜单组件 ====================

interface ImageContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number };
  onClose: () => void;
  onAddToChat: () => void;
  onShowInFolder?: () => void;
}

const ImageContextMenu = ({ 
  isOpen, 
  position, 
  onClose, 
  onAddToChat,
  onShowInFolder
}: ImageContextMenuProps) => {
  const menuRef = useRef<HTMLDivElement>(null);
  
  // 点击外部关闭菜单
  useEffect(() => {
    if (!isOpen) return;
    
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    
    // 延迟添加事件监听，避免立即触发
    setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }, 0);
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);
  
  if (!isOpen) return null;
  
  // 计算菜单位置，确保不会超出屏幕
  const adjustedPosition = {
    x: Math.min(position.x, window.innerWidth - 180),
    y: Math.min(position.y, window.innerHeight - 100)
  };
  
  return (
    <div 
      ref={menuRef}
      className="fixed z-[100] min-w-[160px] py-1.5 bg-white rounded-xl shadow-xl border border-ink-900/10 animate-in fade-in zoom-in-95 duration-150"
      style={{ left: adjustedPosition.x, top: adjustedPosition.y }}
    >
      <button 
        onClick={(e) => {
          e.stopPropagation();
          onAddToChat();
        }}
        className="w-full px-4 py-2 text-left text-sm text-ink-700 hover:bg-accent/10 hover:text-accent flex items-center gap-2 transition-colors"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        添加到聊天
      </button>
      {onShowInFolder && (
        <button 
          onClick={(e) => {
            e.stopPropagation();
            onShowInFolder();
            onClose();
          }}
          className="w-full px-4 py-2 text-left text-sm text-ink-700 hover:bg-surface-secondary flex items-center gap-2 transition-colors"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
          </svg>
          在文件夹中显示
        </button>
      )}
    </div>
  );
};

// ==================== Toast 提示组件 ====================

interface ToastProps {
  message: string;
  isVisible: boolean;
  type?: 'success' | 'info';
}

const Toast = ({ message, isVisible, type = 'success' }: ToastProps) => {
  if (!isVisible) return null;
  
  return (
    <div className="fixed bottom-28 left-1/2 z-[200] -translate-x-1/2 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg ${
        type === 'success' 
          ? 'bg-success text-white' 
          : 'bg-accent text-white'
      }`}>
        {type === 'success' && (
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        )}
        <span className="text-sm font-medium">{message}</span>
      </div>
    </div>
  );
};

// ==================== WebSearch 多图预览组件 ====================

interface WebSearchImageItem {
  path: string;
  url: string;
}

const WebSearchImageGallery = ({ images }: { images: WebSearchImageItem[] }) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  
  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: { x: number; y: number };
    imagePath: string;
  }>({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' });
  
  // Toast 状态
  const [showToast, setShowToast] = useState(false);
  
  const setImagePath = useAppStore((state) => state.setImagePath);
  
  // 处理右键菜单
  const handleContextMenu = (e: React.MouseEvent, imagePath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      isOpen: true,
      position: { x: e.clientX, y: e.clientY },
      imagePath
    });
  };
  
  // 处理添加到聊天
  const handleAddToChat = () => {
    if (contextMenu.imagePath) {
      setImagePath(contextMenu.imagePath);
      setContextMenu({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' });
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2000);
    }
  };
  
  // 在文件夹中显示
  const handleShowInFolder = async () => {
    if (contextMenu.imagePath) {
      try {
        await window.electron.showPhotoInFolder(contextMenu.imagePath);
      } catch (error) {
        console.error('Failed to show in folder:', error);
      }
    }
  };

  // 检查滚动状态
  const checkScrollButtons = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    setCanScrollLeft(container.scrollLeft > 0);
    setCanScrollRight(container.scrollLeft < container.scrollWidth - container.clientWidth - 10);
  }, []);

  useEffect(() => {
    checkScrollButtons();
    const container = scrollContainerRef.current;
    if (container) {
      container.addEventListener("scroll", checkScrollButtons);
      window.addEventListener("resize", checkScrollButtons);
    }
    return () => {
      container?.removeEventListener("scroll", checkScrollButtons);
      window.removeEventListener("resize", checkScrollButtons);
    };
  }, [checkScrollButtons, images]);

  // 滚动函数
  const scroll = (direction: "left" | "right") => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const scrollAmount = 280; // 每次滚动的距离
    container.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth"
    });
  };

  // 处理图片加载失败
  const handleImageError = (path: string) => {
    setFailedImages(prev => new Set(prev).add(path));
  };

  if (images.length === 0) return null;

  const validImages = images.filter(img => !failedImages.has(img.path));
  if (validImages.length === 0) return null;

  return (
    <div className="mt-3 pt-3 border-t border-ink-900/10">
      {/* 标题行 */}
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs text-muted flex items-center gap-1.5">
          <span className="text-base">🔍</span>
          <span className="font-medium">搜索下载的图片</span>
          <span className="text-ink-500">({validImages.length} 张)</span>
        </div>
        
        {/* 滚动按钮 - 只在图片多于容器宽度时显示 */}
        {validImages.length > 2 && (
          <div className="flex gap-1">
            <button
              onClick={() => scroll("left")}
              disabled={!canScrollLeft}
              className={`p-1.5 rounded-full transition-all duration-200 ${
                canScrollLeft 
                  ? "bg-surface-secondary hover:bg-surface-tertiary text-ink-700 hover:text-accent" 
                  : "bg-surface-secondary/50 text-ink-400 cursor-not-allowed"
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              onClick={() => scroll("right")}
              disabled={!canScrollRight}
              className={`p-1.5 rounded-full transition-all duration-200 ${
                canScrollRight 
                  ? "bg-surface-secondary hover:bg-surface-tertiary text-ink-700 hover:text-accent" 
                  : "bg-surface-secondary/50 text-ink-400 cursor-not-allowed"
              }`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* 图片滚动容器 */}
      <div 
        ref={scrollContainerRef}
        className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-ink-300 scrollbar-track-transparent"
        style={{ 
          scrollbarWidth: "thin",
          scrollSnapType: "x mandatory"
        }}
      >
        {validImages.map((img, idx) => (
          <div 
            key={img.path} 
            className="flex-shrink-0 group relative cursor-pointer"
            style={{ scrollSnapAlign: "start" }}
            onClick={() => setSelectedImage(img.url)}
            onContextMenu={(e) => handleContextMenu(e, img.path)}
          >
            <div className="relative rounded-xl overflow-hidden border border-ink-900/10 bg-surface-secondary hover:border-accent/50 transition-all duration-200 hover:shadow-lg">
              <img 
                src={img.url}
                alt={`搜索结果 ${idx + 1}`}
                className="h-[160px] w-auto max-w-[260px] object-cover transition-transform duration-300 group-hover:scale-105"
                onError={() => handleImageError(img.path)}
                loading="lazy"
              />
              {/* 悬浮时显示序号 */}
              <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/60 rounded-full text-white text-xs font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                {idx + 1}/{validImages.length}
              </div>
              {/* 悬浮时显示放大图标和添加提示 */}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex flex-col items-center justify-center gap-1">
                <svg className="w-8 h-8 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
                </svg>
                <span className="text-white text-xs opacity-0 group-hover:opacity-70 transition-opacity">右键添加到聊天</span>
              </div>
            </div>
            {/* 图片文件名 */}
            <div className="mt-1.5 text-xs text-ink-500 truncate max-w-[260px] px-1">
              {img.path.split('/').pop()}
            </div>
          </div>
        ))}
      </div>

      {/* 图片预览模态框 */}
      {selectedImage && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-[90vw] max-h-[90vh]">
            <img 
              src={selectedImage}
              alt="预览图片"
              className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
            />
            <button 
              onClick={() => setSelectedImage(null)}
              className="absolute top-4 right-4 p-2 bg-black/50 hover:bg-black/70 rounded-full text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}
      
      {/* 右键菜单 */}
      <ImageContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' })}
        onAddToChat={handleAddToChat}
        onShowInFolder={handleShowInFolder}
      />
      
      {/* Toast 提示 */}
      <Toast message="图片已添加到聊天输入" isVisible={showToast} type="success" />
    </div>
  );
};

type MessageContent = SDKAssistantMessage["message"]["content"][number];
type ToolResultContent = SDKUserMessage["message"]["content"][number];
type ToolStatus = "pending" | "success" | "error";
const toolStatusMap = new Map<string, ToolStatus>();
const toolStatusListeners = new Set<() => void>();
const MAX_VISIBLE_LINES = 3;

type AskUserQuestionInput = {
  questions?: Array<{
    question: string;
    header?: string;
    options?: Array<{ label: string; description?: string }>;
    multiSelect?: boolean;
  }>;
};

const getAskUserQuestionSignature = (input?: AskUserQuestionInput | null) => {
  if (!input?.questions?.length) return "";
  return input.questions.map((question) => {
    const options = (question.options ?? []).map((o) => `${o.label}|${o.description ?? ""}`).join(",");
    return `${question.question}|${question.header ?? ""}|${question.multiSelect ? "1" : "0"}|${options}`;
  }).join("||");
};

const setToolStatus = (toolUseId: string | undefined, status: ToolStatus) => {
  if (!toolUseId) return;
  toolStatusMap.set(toolUseId, status);
  toolStatusListeners.forEach((listener) => listener());
};

const useToolStatus = (toolUseId: string | undefined) => {
  const [status, setStatus] = useState<ToolStatus | undefined>(() =>
    toolUseId ? toolStatusMap.get(toolUseId) : undefined
  );
  useEffect(() => {
    if (!toolUseId) return;
    const handleUpdate = () => setStatus(toolStatusMap.get(toolUseId));
    toolStatusListeners.add(handleUpdate);
    return () => { toolStatusListeners.delete(handleUpdate); };
  }, [toolUseId]);
  return status;
};

const StatusDot = ({ variant = "accent", isActive = false, isVisible = true }: {
  variant?: "accent" | "success" | "error"; isActive?: boolean; isVisible?: boolean;
}) => {
  if (!isVisible) return null;
  const colorClass = variant === "success" ? "bg-success" : variant === "error" ? "bg-error" : "bg-accent";
  return (
    <span className="relative flex h-2 w-2">
      {isActive && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${colorClass} opacity-75`} />}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${colorClass}`} />
    </span>
  );
};

const SessionResult = ({ message }: { message: SDKResultMessage }) => {
  const formatMinutes = (ms: number | undefined) => typeof ms !== "number" ? "-" : `${(ms / 60000).toFixed(1)}min`;
  const formatUsd = (usd: number | undefined) => typeof usd !== "number" ? "-" : `$${usd.toFixed(2)}`;
  const formatTokens = (tokens: number | undefined) => typeof tokens !== "number" ? "-" : `${(tokens / 1000).toFixed(1)}k`;

  return (
    <div className="flex flex-wrap items-center gap-2 mt-4 py-2 px-3 rounded-lg bg-success-light/50 text-xs">
      <span>✅</span>
      <span className="text-success font-medium">完成</span>
      <span className="text-ink-500">•</span>
      <span className="text-ink-600">{formatMinutes(message.duration_ms)}</span>
      <span className="text-ink-500">•</span>
      <span className="text-accent font-medium">{formatUsd(message.total_cost_usd)}</span>
      <span className="text-ink-500">•</span>
      <span className="text-ink-500">↑{formatTokens(message.usage?.input_tokens)} ↓{formatTokens(message.usage?.output_tokens)}</span>
    </div>
  );
};

export function isMarkdown(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  const patterns: RegExp[] = [/^#{1,6}\s+/m, /```[\s\S]*?```/];
  return patterns.some((pattern) => pattern.test(text));
}

function extractTagContent(input: string, tag: string): string | null {
  const match = input.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? match[1] : null;
}

const ToolResult = ({ messageContent }: { messageContent: ToolResultContent }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoLoading, setVideoLoading] = useState(true);
  const [lightroomStatus, setLightroomStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [lightroomMessage, setLightroomMessage] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const isFirstRender = useRef(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  let lines: string[] = [];
  
  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    position: { x: number; y: number };
    imagePath: string;
  }>({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' });
  
  // Toast 状态
  const [showToast, setShowToast] = useState(false);
  
  const setImagePath = useAppStore((state) => state.setImagePath);
  
  // 处理右键菜单
  const handleImageContextMenu = (e: React.MouseEvent, imagePath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      isOpen: true,
      position: { x: e.clientX, y: e.clientY },
      imagePath
    });
  };
  
  // 处理添加到聊天
  const handleAddToChat = () => {
    if (contextMenu.imagePath) {
      setImagePath(contextMenu.imagePath);
      setContextMenu({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' });
      setShowToast(true);
      setTimeout(() => setShowToast(false), 2000);
    }
  };
  
  // 处理点击图片在 Lightroom 中打开
  const handleOpenInLightroom = async (imagePath: string) => {
    if (lightroomStatus === 'loading') return;
    
    setLightroomStatus('loading');
    setLightroomMessage(null);
    
    try {
      const result = await window.electron.focusLightroomPhoto(imagePath);
      
      if (result.success) {
        setLightroomStatus('success');
        setLightroomMessage('已在 Lightroom 中打开');
        // 3秒后重置状态
        setTimeout(() => {
          setLightroomStatus('idle');
          setLightroomMessage(null);
        }, 3000);
      } else {
        setLightroomStatus('error');
        setLightroomMessage(result.message);
        // 5秒后重置状态
        setTimeout(() => {
          setLightroomStatus('idle');
          setLightroomMessage(null);
        }, 5000);
      }
    } catch (error) {
      setLightroomStatus('error');
      setLightroomMessage('操作失败，请重试');
      setTimeout(() => {
        setLightroomStatus('idle');
        setLightroomMessage(null);
      }, 5000);
    }
  };
  
  // 降级方案：在文件夹中显示
  const handleShowInFolder = async (imagePath: string) => {
    try {
      await window.electron.showPhotoInFolder(imagePath);
    } catch (error) {
      console.error('Failed to show in folder:', error);
    }
  };
  
  // 类型守卫：确保 messageContent 是对象且类型正确
  if (typeof messageContent === "string" || messageContent.type !== "tool_result") return null;
  
  const toolUseId = messageContent.tool_use_id;
  const status: ToolStatus = messageContent.is_error ? "error" : "success";
  const isError = messageContent.is_error;

  if (messageContent.is_error) {
    lines = [extractTagContent(String(messageContent.content), "tool_use_error") || String(messageContent.content)];
  } else {
    try {
      if (Array.isArray(messageContent.content)) {
        lines = messageContent.content.map((item: any) => item.text || "").join("\n").split("\n");
      } else {
        lines = String(messageContent.content).split("\n");
      }
    } catch { lines = [JSON.stringify(messageContent, null, 2)]; }
  }

  // 检测 JarvisArt 处理后的图片路径
  const fullContent = lines.join("\n");
  const jarvisArtImageMatch = fullContent.match(/\[JARVISART_PROCESSED_IMAGE:([^\]]+)\]/);
  const processedImagePath = jarvisArtImageMatch ? jarvisArtImageMatch[1] : null;
  
  // 检测 JarvisArt Catalog 图片路径（用于跳转 Lightroom）
  const jarvisArtCatalogMatch = fullContent.match(/\[JARVISART_CATALOG_IMAGE:([^\]]+)\]/);
  const catalogImagePath = jarvisArtCatalogMatch ? jarvisArtCatalogMatch[1] : null;
  
  // 检测 JarvisArt Lightroom 警告（当 Lightroom API 未运行时）
  const jarvisArtLightroomWarningMatch = fullContent.match(/\[JARVISART_LIGHTROOM_WARNING:([^\]]+)\]/);
  const lightroomWarning = jarvisArtLightroomWarningMatch ? jarvisArtLightroomWarningMatch[1] : null;
  
  // 检测 Nanobanana 生成的图片路径
  const nanobananImageMatch = fullContent.match(/\[NANOBANANA_GENERATED_IMAGE:([^\]]+)\]/);
  const generatedImagePath = nanobananImageMatch ? nanobananImageMatch[1] : null;
  
  // 检测 Nanobanana-Edit 编辑后的图片路径
  const nanobananEditImageMatch = fullContent.match(/\[NANOBANANA_EDIT_IMAGE:([^\]]+)\]/);
  const editedImagePath = nanobananEditImageMatch ? nanobananEditImageMatch[1] : null;
  
  // 检测 WebSearch 下载的图片路径（支持多张）
  const webSearchImageMatches = fullContent.matchAll(/\[WEBSEARCH_DOWNLOADED_IMAGE:([^\]]+)\]/g);
  const webSearchImages: WebSearchImageItem[] = [];
  for (const match of webSearchImageMatches) {
    const path = match[1];
    webSearchImages.push({
      path,
      url: `local-file://${encodeURIComponent(path).replace(/%2F/g, '/')}`
    });
  }
  
  // 检测 Sora2 生成的视频路径
  const sora2VideoMatch = fullContent.match(/\[SORA2_VIDEO:([^\]]+)\]/);
  const generatedVideoPath = sora2VideoMatch ? sora2VideoMatch[1] : null;
  
  // 检测 Sora2 进度信息
  const sora2TaskIdMatch = fullContent.match(/\[SORA2_TASK_ID\]:([^\n\]]+)/);
  const sora2TaskId = sora2TaskIdMatch ? sora2TaskIdMatch[1].trim() : null;
  
  // 获取所有进度值，取最新的（支持带 % 符号的格式）
  const sora2ProgressMatches = [...fullContent.matchAll(/\[SORA2_PROGRESS\]:(\d+)%?/g)];
  const sora2Progress = sora2ProgressMatches.length > 0 
    ? parseInt(sora2ProgressMatches[sora2ProgressMatches.length - 1][1], 10) 
    : null;
  
  // 判断是否是 Sora2 正在处理中（有 task_id 但还没有视频，且不是错误状态）
  const isSora2Processing = sora2TaskId && !generatedVideoPath && !isError;
  
  // 移除图片/视频/进度/警告标记后的内容用于显示
  const displayContent = fullContent
    .replace(/\[JARVISART_PROCESSED_IMAGE:[^\]]+\]/g, '')
    .replace(/\[JARVISART_CATALOG_IMAGE:[^\]]+\]/g, '')
    .replace(/\[JARVISART_LIGHTROOM_WARNING:[^\]]+\]/g, '')
    .replace(/\[NANOBANANA_GENERATED_IMAGE:[^\]]+\]/g, '')
    .replace(/\[NANOBANANA_EDIT_IMAGE:[^\]]+\]/g, '')
    .replace(/\[WEBSEARCH_DOWNLOADED_IMAGE:[^\]]+\]/g, '')
    .replace(/\[SORA2_VIDEO:[^\]]+\]/g, '')
    .replace(/\[SORA2_TASK_ID\]:[^\n]+/g, '')
    .replace(/\[SORA2_PROGRESS\]:\d+/g, '')
    .trim();
  const displayLines = displayContent.split("\n");

  const isMarkdownContent = isMarkdown(displayContent);
  const hasMoreLines = displayLines.length > MAX_VISIBLE_LINES;
  const visibleContent = hasMoreLines && !isExpanded ? displayLines.slice(0, MAX_VISIBLE_LINES).join("\n") : displayContent;

  // 生成处理后图片的 URL (JarvisArt)
  const processedImageUrl = processedImagePath 
    ? `local-file://${encodeURIComponent(processedImagePath).replace(/%2F/g, '/')}`
    : null;
  
  // 生成生成图片的 URL (Nanobanana)
  const generatedImageUrl = generatedImagePath 
    ? `local-file://${encodeURIComponent(generatedImagePath).replace(/%2F/g, '/')}`
    : null;
  
  // 生成编辑后图片的 URL (Nanobanana-Edit)
  const editedImageUrl = editedImagePath 
    ? `local-file://${encodeURIComponent(editedImagePath).replace(/%2F/g, '/')}`
    : null;
  
  // 生成视频的 URL (Sora2)
  const generatedVideoUrl = generatedVideoPath 
    ? `local-file://${encodeURIComponent(generatedVideoPath).replace(/%2F/g, '/')}`
    : null;

  // ==================== 内容有效性判断 ====================
  // 判断是否有实质性内容需要显示气泡
  const hasImages = !!(
    processedImageUrl ||      // JarvisArt
    generatedImageUrl ||      // Nanobanana
    editedImageUrl ||         // Nanobanana-Edit
    webSearchImages.length > 0 // WebSearch
  );
  
  const hasVideo = !!generatedVideoUrl;  // Sora2
  const hasSora2Progress = isSora2Processing && sora2Progress !== null;  // Sora2 进度
  
  const hasTextContent = displayContent.trim().length > 0;
  
  // 有实质内容的条件：错误信息 OR 有图片 OR 有视频 OR 有Sora2进度 OR 有文本
  const shouldRenderBubble = isError || hasImages || hasVideo || hasSora2Progress || hasTextContent;

  useEffect(() => { setToolStatus(toolUseId, status); }, [toolUseId, status]);
  useEffect(() => {
    if (!hasMoreLines || isFirstRender.current) { isFirstRender.current = false; return; }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hasMoreLines, isExpanded]);

  // 如果没有实质性内容，不渲染气泡
  if (!shouldRenderBubble) {
    return null;
  }

  return (
    <div className="flex flex-col mt-3">
      <div className="rounded-xl bg-surface-tertiary p-3">
        <pre className={`text-sm whitespace-pre-wrap break-words font-mono ${isError ? "text-red-500" : "text-ink-700"}`}>
          {isMarkdownContent ? <MDContent text={visibleContent} /> : visibleContent}
        </pre>
        {hasMoreLines && (
          <button onClick={() => setIsExpanded(!isExpanded)} className="mt-2 text-sm text-accent hover:text-accent-hover transition-colors flex items-center gap-1">
            <span>{isExpanded ? "▲" : "▼"}</span>
            <span>{isExpanded ? "Collapse" : `Show ${displayLines.length - MAX_VISIBLE_LINES} more lines`}</span>
          </button>
        )}
        
        {/* 显示 JarvisArt Lightroom API 未运行警告 */}
        {lightroomWarning && (
          <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 dark:bg-amber-900/20 dark:border-amber-700/30">
            <div className="flex items-start gap-2">
              <span className="text-amber-500 text-lg flex-shrink-0">⚠️</span>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-amber-800 dark:text-amber-200 text-sm">
                  Lightroom API 未运行
                </div>
                <div className="text-amber-700 dark:text-amber-300 text-xs mt-1">
                  {lightroomWarning}
                </div>
                <div className="text-amber-600 dark:text-amber-400 text-xs mt-2 space-y-0.5">
                  <div>📋 仅生成了 Lua 配置文件，图片未被实际处理。</div>
                  <div className="font-medium mt-1.5">如需应用修图效果，请：</div>
                  <ol className="list-decimal list-inside ml-1 space-y-0.5">
                    <li>启动 Lightroom Classic</li>
                    <li>运行 lrc_api_server.py</li>
                    <li>手动导入 Lua 配置或重新发送请求</li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        )}
        
        {/* 显示 JarvisArt 处理后的图片 - 支持点击在 Lightroom 中打开 */}
        {processedImageUrl && !imageError && processedImagePath && (
          <div className="mt-3 pt-3 border-t border-ink-900/10">
            {/* 可点击的图片 - 使用 catalogImagePath 跳转 Lightroom（Catalog 中的图片），使用 processedImagePath 显示导出后的图片 */}
            <div 
              className={`inline-block rounded-lg overflow-hidden border border-ink-900/10 bg-surface-secondary 
                         ${catalogImagePath ? 'cursor-pointer' : ''} group relative transition-all duration-200
                         hover:border-accent/50 hover:shadow-lg ${lightroomStatus === 'loading' ? 'opacity-70 pointer-events-none' : ''}`}
              style={{ maxWidth: '320px' }}
              onClick={() => catalogImagePath && handleOpenInLightroom(catalogImagePath)}
              onContextMenu={(e) => handleImageContextMenu(e, processedImagePath)}
            >
              <img 
                src={processedImageUrl}
                alt="处理后的图片"
                className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                style={{ maxHeight: '240px' }}
                onError={() => setImageError(true)}
              />
              {/* 悬浮遮罩 - 只在有 catalogImagePath 时显示 */}
              {catalogImagePath && (
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity bg-black/70 px-3 py-2 rounded-lg text-white text-sm flex items-center gap-2">
                    {lightroomStatus === 'loading' ? (
                      <>
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                        </svg>
                        <span>正在打开...</span>
                      </>
                    ) : (
                      <>
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        <span>在 Lightroom 中打开</span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
            
            {/* 图片下方的状态/提示区域 */}
            <div className="mt-2 flex items-center gap-2 text-xs flex-wrap">
              {/* 默认状态：显示点击提示 */}
              {lightroomStatus === 'idle' && catalogImagePath && (
                <span className="text-muted/70 flex items-center gap-1">
                  <svg className="h-3 w-3 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                  点击在 Lightroom 中打开
                </span>
              )}
              {/* 右键添加到聊天提示 */}
              {lightroomStatus === 'idle' && (
                <span className="text-muted/70 flex items-center gap-1">
                  <span className="text-ink-400">•</span>
                  右键添加到聊天
                </span>
              )}
              
              {/* 加载状态 */}
              {lightroomStatus === 'loading' && (
                <span className="text-blue-600 flex items-center gap-1.5">
                  <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  {lightroomMessage}
                </span>
              )}
              
              {/* 成功状态 */}
              {lightroomStatus === 'success' && (
                <span className="text-green-600 flex items-center gap-1">
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  {lightroomMessage}
                </span>
              )}
              
              {/* 错误状态 */}
              {lightroomStatus === 'error' && (
                <span className="text-red-600 flex items-center gap-1">
                  <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  {lightroomMessage}
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleShowInFolder(catalogImagePath || processedImagePath); }}
                    className="ml-1 text-blue-600 hover:text-blue-800 underline hover:no-underline"
                  >
                    在文件夹中显示
                  </button>
                </span>
              )}
            </div>
          </div>
        )}
        
        {/* 显示 Nanobanana 生成的图片 */}
        {generatedImageUrl && !imageError && generatedImagePath && (
          <div className="mt-3 pt-3 border-t border-ink-900/10">
            <div className="text-xs text-muted mb-2 flex items-center gap-1">
              <span>🍌</span>
              生成的图片
            </div>
            <div 
              className="inline-block rounded-lg overflow-hidden border border-ink-900/10 bg-surface-secondary cursor-pointer group relative transition-all duration-200 hover:border-accent/50 hover:shadow-lg" 
              style={{ maxWidth: '320px' }}
              onContextMenu={(e) => handleImageContextMenu(e, generatedImagePath)}
            >
              <img 
                src={generatedImageUrl}
                alt="生成的图片"
                className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                style={{ maxHeight: '240px' }}
                onError={() => setImageError(true)}
              />
              {/* 悬浮提示 */}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                <span className="text-white text-xs opacity-0 group-hover:opacity-80 transition-opacity bg-black/50 px-2 py-1 rounded">右键添加到聊天</span>
              </div>
            </div>
          </div>
        )}
        
        {/* 显示 Nanobanana-Edit 编辑后的图片 */}
        {editedImageUrl && !imageError && editedImagePath && (
          <div className="mt-3 pt-3 border-t border-ink-900/10">
            <div className="text-xs text-muted mb-2 flex items-center gap-1">
              <span>🖌️</span>
              编辑后的图片
            </div>
            <div 
              className="inline-block rounded-lg overflow-hidden border border-ink-900/10 bg-surface-secondary cursor-pointer group relative transition-all duration-200 hover:border-accent/50 hover:shadow-lg" 
              style={{ maxWidth: '320px' }}
              onContextMenu={(e) => handleImageContextMenu(e, editedImagePath)}
            >
              <img 
                src={editedImageUrl}
                alt="编辑后的图片"
                className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                style={{ maxHeight: '240px' }}
                onError={() => setImageError(true)}
              />
              {/* 悬浮提示 */}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                <span className="text-white text-xs opacity-0 group-hover:opacity-80 transition-opacity bg-black/50 px-2 py-1 rounded">右键添加到聊天</span>
              </div>
            </div>
          </div>
        )}
        
        {/* 显示 WebSearch 下载的多张图片 */}
        {webSearchImages.length > 0 && (
          <WebSearchImageGallery images={webSearchImages} />
        )}
        
        {/* 显示 Sora2 处理进度 */}
        {isSora2Processing && sora2TaskId && (
          <div className="mt-3 pt-3 border-t border-ink-900/10">
            <div className="p-4 rounded-xl bg-gradient-to-br from-purple-500/10 via-pink-500/5 to-orange-500/10 border border-purple-500/20">
              {/* 标题行 */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xl">🎬</span>
                  <span className="font-medium text-ink-800">视频生成中</span>
                </div>
                {sora2Progress !== null && (
                  <span className="px-2 py-0.5 text-xs rounded-full bg-purple-500/20 text-purple-700 font-medium">
                    {sora2Progress}%
                  </span>
                )}
              </div>
              
              {/* 进度条 */}
              <div className="relative h-3 bg-ink-900/10 rounded-full overflow-hidden mb-3">
                <div 
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-purple-500 via-pink-500 to-orange-500 rounded-full transition-all duration-500 ease-out"
                  style={{ width: sora2Progress !== null ? `${Math.max(sora2Progress, 5)}%` : '5%' }}
                />
                {/* 动画光效 */}
                <div 
                  className="absolute inset-y-0 left-0 bg-white/30 rounded-full animate-pulse"
                  style={{ 
                    width: sora2Progress !== null ? `${Math.max(sora2Progress, 5)}%` : '5%',
                    animation: 'shimmer 1.5s ease-in-out infinite'
                  }}
                />
              </div>
              
              {/* 状态信息 */}
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <svg className="animate-spin h-4 w-4 text-purple-500" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  <span className="text-ink-700">
                    {sora2Progress === null ? '正在提交任务...' :
                     sora2Progress < 20 ? '正在初始化生成...' :
                     sora2Progress < 50 ? '正在渲染视频帧...' :
                     sora2Progress < 80 ? '正在合成视频...' :
                     sora2Progress < 95 ? '即将完成...' : '正在准备下载...'}
                  </span>
                </div>
              </div>
              
              {/* Task ID */}
              <div className="mt-3 pt-3 border-t border-ink-900/10 text-xs text-muted">
                <span>任务 ID: </span>
                <span className="font-mono text-ink-600">{sora2TaskId.substring(0, 20)}...</span>
              </div>
              
              {/* 提示信息 */}
              <div className="mt-2 p-2 rounded-lg bg-amber-500/10 text-xs text-amber-700">
                💡 视频生成通常需要 1-10 分钟，请勿关闭窗口
              </div>
            </div>
          </div>
        )}
        
        {/* 显示 Sora2 生成的视频 */}
        {generatedVideoUrl && (
          <div className="mt-3 pt-3 border-t border-ink-900/10">
            <div className="text-xs text-muted mb-2 flex items-center gap-1">
              <span>🎬</span>
              生成的视频
            </div>
            
            {/* 视频加载中 */}
            {videoLoading && !videoError && (
              <div className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-surface-secondary border border-ink-900/10 text-sm text-muted">
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                正在加载视频...
              </div>
            )}
            
            {/* 视频加载错误 */}
            {videoError && (
              <div className="inline-block rounded-lg border border-red-200 bg-red-50 p-4" style={{ maxWidth: '480px' }}>
                <div className="flex items-center gap-2 text-red-600 mb-2">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span className="font-medium">视频加载失败</span>
                </div>
                <p className="text-xs text-red-500 mb-3">可能是文件格式问题或文件已被移动</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setVideoError(false);
                      setVideoLoading(true);
                      // 强制重新加载视频
                      if (videoRef.current) {
                        videoRef.current.load();
                      }
                    }}
                    className="px-3 py-1.5 text-xs bg-red-100 hover:bg-red-200 text-red-700 rounded-lg transition-colors"
                  >
                    重试加载
                  </button>
                  {generatedVideoPath && (
                    <button
                      onClick={() => handleShowInFolder(generatedVideoPath)}
                      className="px-3 py-1.5 text-xs bg-surface-secondary hover:bg-surface-tertiary text-ink-700 rounded-lg transition-colors"
                    >
                      在文件夹中打开
                    </button>
                  )}
                </div>
              </div>
            )}
            
            {/* 视频播放器 */}
            <div 
              className={`inline-block rounded-lg overflow-hidden border border-ink-900/10 bg-surface-secondary ${videoError ? 'hidden' : ''}`} 
              style={{ maxWidth: '480px' }}
            >
              <video 
                ref={videoRef}
                src={generatedVideoUrl}
                controls
                playsInline
                preload="metadata"
                className={`w-full h-auto ${videoLoading ? 'hidden' : ''}`}
                style={{ maxHeight: '360px' }}
                onLoadedData={() => {
                  setVideoLoading(false);
                  setVideoError(false);
                }}
                onCanPlay={() => {
                  setVideoLoading(false);
                  setVideoError(false);
                }}
                onError={(e) => {
                  console.error('[Sora2 Video] Error loading video:', e);
                  setVideoLoading(false);
                  setVideoError(true);
                }}
              >
                您的浏览器不支持视频播放
              </video>
            </div>
            
            {generatedVideoPath && !videoError && (
              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={() => handleShowInFolder(generatedVideoPath)}
                  className="text-xs text-muted/70 hover:text-accent flex items-center gap-1 transition-colors"
                >
                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                  </svg>
                  在文件夹中显示
                </button>
              </div>
            )}
          </div>
        )}
        
        <div ref={bottomRef} />
      </div>
      
      {/* 右键菜单 */}
      <ImageContextMenu
        isOpen={contextMenu.isOpen}
        position={contextMenu.position}
        onClose={() => setContextMenu({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' })}
        onAddToChat={handleAddToChat}
        onShowInFolder={() => {
          if (contextMenu.imagePath) {
            handleShowInFolder(contextMenu.imagePath);
            setContextMenu({ isOpen: false, position: { x: 0, y: 0 }, imagePath: '' });
          }
        }}
      />
      
      {/* Toast 提示 */}
      <Toast message="图片已添加到聊天输入" isVisible={showToast} type="success" />
    </div>
  );
};

const AssistantBlockCard = ({ title, text, showIndicator = false }: { title: string; text: string; showIndicator?: boolean }) => (
  <div className="flex flex-col mt-4">
    {/* 仅在加载时显示状态指示器 */}
    {showIndicator && (
      <div className="flex items-center gap-2 mb-2">
        <StatusDot variant="success" isActive={true} isVisible={true} />
        <span className="text-xs text-muted">{title}</span>
      </div>
    )}
    <div className="text-ink-800">
      <MDContent text={text} />
    </div>
  </div>
);

// ==================== Sora2 进度显示组件 ====================

const Sora2ProgressCard = ({ 
  input, 
  isPending 
}: { 
  input: Record<string, any>; 
  isPending: boolean;
}) => {
  const [elapsedTime, setElapsedTime] = useState(0);
  
  // 订阅实时进度
  const realtimeProgress = useSora2LatestProgress();
  
  // 计时器
  useEffect(() => {
    if (!isPending) return;
    
    const timer = setInterval(() => {
      setElapsedTime(prev => prev + 1);
    }, 1000);
    
    return () => clearInterval(timer);
  }, [isPending]);
  
  // 格式化时间
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;
  };
  
  // 获取模式
  const isImageToVideo = !!input?.image_path;
  const mode = isImageToVideo ? "图生视频" : "文生视频";
  const duration = input?.duration || "10";
  // 优先使用进度事件中的模型信息，回退到 input 中的值
  const model = realtimeProgress?.model || input?.model || "sora-2";
  const isHD = realtimeProgress?.hd ?? input?.hd ?? false;
  
  // 预估时间（基于模型和时长）
  const getEstimatedTime = () => {
    const durationNum = parseInt(duration);
    if (model === "sora-2-pro") {
      if (input?.hd) return "5-15 分钟";
      if (durationNum >= 25) return "5-10 分钟";
      return "2-5 分钟";
    }
    if (durationNum >= 15) return "2-4 分钟";
    return "1-3 分钟";
  };
  
  // 使用实时进度或基于时间的估算
  const hasRealtimeProgress = realtimeProgress && 
    (realtimeProgress.status === 'submitting' || 
     realtimeProgress.status === 'generating' || 
     realtimeProgress.status === 'downloading' ||
     realtimeProgress.status === 'completed' ||
     realtimeProgress.status === 'failed');
  
  const currentProgress = hasRealtimeProgress ? realtimeProgress.progress : null;
  const currentStatus = hasRealtimeProgress ? realtimeProgress.status : null;
  const currentMessage = hasRealtimeProgress ? realtimeProgress.message : null;
  const currentTaskId = hasRealtimeProgress ? realtimeProgress.taskId : null;
  const isCompleted = currentStatus === 'completed';
  const isFailed = currentStatus === 'failed';
  
  // 根据实时状态或时间估算状态文字
  const getStatusText = () => {
    // 如果有实时消息，优先使用
    if (currentMessage) {
      return currentMessage;
    }
    
    // 否则根据状态推断
    if (currentStatus === 'completed') {
      return '✅ 视频生成完成！';
    }
    if (currentStatus === 'failed') {
      return '❌ 视频生成失败';
    }
    if (currentStatus === 'downloading') {
      return '正在下载视频...';
    }
    if (currentStatus === 'generating' && currentProgress !== null) {
      if (currentProgress < 20) return '正在初始化生成...';
      if (currentProgress < 50) return '正在渲染视频帧...';
      if (currentProgress < 80) return '正在合成视频...';
      if (currentProgress < 95) return '即将完成...';
      return '正在准备下载...';
    }
    if (currentStatus === 'submitting') {
      return '正在提交任务...';
    }
    
    // 回退到基于时间的估算
    if (elapsedTime < 5) return '正在提交任务...';
    if (elapsedTime < 15) return '任务已提交，等待处理...';
    if (elapsedTime < 60) return '正在生成视频...';
    if (elapsedTime < 180) return '视频生成中，请耐心等待...';
    if (elapsedTime < 300) return '即将完成...';
    return '仍在处理中，较长视频可能需要更多时间...';
  };

  // 如果已完成且不是 pending 状态，不显示进度卡片
  if (!isPending && !isCompleted && !isFailed) return null;

  return (
    <div className={`mt-3 p-4 rounded-xl border ${
      isCompleted 
        ? 'bg-gradient-to-br from-green-500/10 via-emerald-500/5 to-teal-500/10 border-green-500/20' 
        : isFailed 
          ? 'bg-gradient-to-br from-red-500/10 via-orange-500/5 to-amber-500/10 border-red-500/20'
          : 'bg-gradient-to-br from-purple-500/10 via-pink-500/5 to-orange-500/10 border-purple-500/20'
    }`}>
      {/* 标题行 */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">{isCompleted ? '✅' : isFailed ? '❌' : '🎬'}</span>
          <span className="font-medium text-ink-800">Sora2 {mode}</span>
          <span className={`px-2 py-0.5 text-xs rounded-full ${
            isCompleted 
              ? 'bg-green-500/20 text-green-700' 
              : isFailed 
                ? 'bg-red-500/20 text-red-700'
                : 'bg-purple-500/20 text-purple-700'
          }`}>{model}</span>
          {isHD && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-amber-500/20 text-amber-700 font-medium">
              HD
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* 显示实时进度百分比 */}
          {currentProgress !== null && (
            <span className={`px-2 py-0.5 text-xs rounded-full font-medium ${
              isCompleted 
                ? 'bg-green-500/20 text-green-700' 
                : isFailed 
                  ? 'bg-red-500/20 text-red-700'
                  : 'bg-green-500/20 text-green-700'
            }`}>
              {isCompleted ? '100%' : `${currentProgress}%`}
            </span>
          )}
          <span className="text-sm text-muted">
            {formatTime(elapsedTime)}
          </span>
        </div>
      </div>
      
      {/* 进度条 - 使用实时进度或动画效果 */}
      <div className="relative h-3 bg-ink-900/10 rounded-full overflow-hidden mb-3">
        {isCompleted ? (
          // 完成状态：绿色满进度条
          <div 
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-green-500 via-emerald-500 to-teal-500 rounded-full w-full"
          />
        ) : isFailed ? (
          // 失败状态：红色进度条
          <div 
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-500 via-orange-500 to-amber-500 rounded-full"
            style={{ width: `${Math.max(currentProgress || 0, 30)}%` }}
          />
        ) : currentProgress !== null ? (
          // 有实时进度时显示真实进度条
          <>
            <div 
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-purple-500 via-pink-500 to-orange-500 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${Math.max(currentProgress, 3)}%` }}
            />
            {/* 进度条光效 */}
            <div 
              className="absolute inset-y-0 left-0 bg-white/20 rounded-full"
              style={{ 
                width: `${Math.max(currentProgress, 3)}%`,
                animation: 'shimmer 1.5s ease-in-out infinite'
              }}
            />
          </>
        ) : (
          // 无实时进度时显示动画
          <div 
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-purple-500 via-pink-500 to-orange-500 rounded-full"
            style={{ 
              animation: 'sora2ProgressPulse 2s ease-in-out infinite'
            }}
          />
        )}
        <style>{`
          @keyframes sora2ProgressPulse {
            0%, 100% { width: 15%; opacity: 0.6; }
            50% { width: 85%; opacity: 1; }
          }
          @keyframes shimmer {
            0%, 100% { opacity: 0.2; }
            50% { opacity: 0.4; }
          }
        `}</style>
      </div>
      
      {/* 状态信息 */}
      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-2">
          {isCompleted ? (
            <svg className="h-4 w-4 text-green-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ) : isFailed ? (
            <svg className="h-4 w-4 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="animate-spin h-4 w-4 text-purple-500" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
          )}
          <span className={`${isCompleted ? 'text-green-700' : isFailed ? 'text-red-700' : 'text-ink-700'}`}>
            {getStatusText()}
          </span>
        </div>
        {!isCompleted && !isFailed && (
          <span className="text-muted text-xs">预计 {getEstimatedTime()}</span>
        )}
      </div>
      
      {/* 详细信息 */}
      <div className="mt-3 pt-3 border-t border-ink-900/10 grid grid-cols-2 gap-2 text-xs text-muted">
        <div>时长: <span className="text-ink-700">{duration}秒</span></div>
        <div>比例: <span className="text-ink-700">{input?.aspect_ratio || "16:9"}</span></div>
        {isImageToVideo && (
          <div className="col-span-2 truncate">图片: <span className="text-ink-700">{input?.image_path?.split('/').pop()}</span></div>
        )}
        {/* 显示 Task ID */}
        {currentTaskId && (
          <div className="col-span-2 truncate">
            任务 ID: <span className="text-ink-600 font-mono">{currentTaskId.substring(0, 20)}...</span>
          </div>
        )}
      </div>
      
      {/* 提示信息 */}
      {isCompleted ? (
        <div className="mt-3 p-2 rounded-lg bg-green-500/10 text-xs text-green-700">
          🎉 视频已生成完成！查看下方的视频文件
        </div>
      ) : isFailed ? (
        <div className="mt-3 p-2 rounded-lg bg-red-500/10 text-xs text-red-700">
          ⚠️ 视频生成失败，请检查错误信息后重试
        </div>
      ) : (
        <div className="mt-3 p-2 rounded-lg bg-amber-500/10 text-xs text-amber-700">
          💡 视频生成通常需要 1-10 分钟，请勿关闭窗口
        </div>
      )}
    </div>
  );
};

const ToolUseCard = ({ messageContent, showIndicator = false }: { messageContent: MessageContent; showIndicator?: boolean }) => {
  if (messageContent.type !== "tool_use") return null;
  
  const toolStatus = useToolStatus(messageContent.id);
  const statusVariant = toolStatus === "error" ? "error" : "success";
  const isPending = !toolStatus || toolStatus === "pending";
  const shouldShowDot = toolStatus === "success" || toolStatus === "error" || showIndicator;

  useEffect(() => {
    if (messageContent?.id && !toolStatusMap.has(messageContent.id)) setToolStatus(messageContent.id, "pending");
  }, [messageContent?.id]);

  const getToolInfo = (): string | null => {
    const input = messageContent.input as Record<string, any>;
    switch (messageContent.name) {
      case "Bash": return input?.command || null;
      case "Read": case "Write": case "Edit": return input?.file_path || null;
      case "Glob": case "Grep": return input?.pattern || null;
      case "Task": return input?.description || null;
      case "WebFetch": return input?.url || null;
      default: return null;
    }
  };

  // 简化工具名称显示
  const getDisplayName = (): { icon: string; name: string } => {
    if (messageContent.name.includes("jarvisart") || messageContent.name.includes("JarvisArt")) {
      return { icon: "🎨", name: "JarvisArt" };
    }
    if (messageContent.name.includes("NanobananEdit") || 
        (messageContent.name.includes("nanobanana") && messageContent.name.includes("edit")) ||
        messageContent.name.includes("nanobanana-edit")) {
      return { icon: "🖌️", name: "Nanobanana Edit" };
    }
    if (messageContent.name.includes("nanobanana") || messageContent.name.includes("Nanobanana")) {
      return { icon: "🍌", name: "Nanobanana" };
    }
    if (messageContent.name.includes("websearch") || messageContent.name.includes("WebSearch")) {
      return { icon: "🔍", name: "WebSearch" };
    }
    if (messageContent.name.includes("sora2") || messageContent.name.includes("Sora2")) {
      return { icon: "🎬", name: "Sora2" };
    }
    // SDK 内置工具图标
    const toolIcons: Record<string, string> = {
      "Bash": "💻", "Read": "📖", "Write": "✏️", "Edit": "📝",
      "Glob": "🔎", "Grep": "🔍", "Task": "📋", "WebFetch": "🌐"
    };
    return { icon: toolIcons[messageContent.name] || "⚙️", name: messageContent.name };
  };

  const { icon, name } = getDisplayName();
  const toolInfo = getToolInfo();
  
  // 判断是否是 Sora2 工具
  const isSora2Tool = messageContent.name.includes("sora2") || messageContent.name.includes("Sora2");
  const input = messageContent.input as Record<string, any>;

  // Sora2 工具：正在执行时始终显示详细进度卡片
  if (isSora2Tool && isPending) {
    return <Sora2ProgressCard input={input} isPending={isPending} />;
  }

  return (
    <div className="flex items-center gap-2 mt-3 py-1.5 px-3 rounded-lg bg-surface-secondary/60 text-sm">
      <StatusDot variant={statusVariant} isActive={isPending && showIndicator} isVisible={shouldShowDot} />
      <span>{icon}</span>
      <span className="text-ink-600 font-medium">{name}</span>
      {toolInfo && <span className="text-muted truncate max-w-[300px]">{toolInfo}</span>}
    </div>
  );
};

const AskUserQuestionCard = ({
  messageContent,
  permissionRequest,
  onPermissionResult
}: {
  messageContent: MessageContent;
  permissionRequest?: PermissionRequest;
  onPermissionResult?: (toolUseId: string, result: PermissionResult) => void;
}) => {
  if (messageContent.type !== "tool_use") return null;
  
  const input = messageContent.input as AskUserQuestionInput | null;
  const questions = input?.questions ?? [];
  const currentSignature = getAskUserQuestionSignature(input);
  const requestSignature = getAskUserQuestionSignature(permissionRequest?.input as AskUserQuestionInput | undefined);
  const isActiveRequest = permissionRequest && currentSignature === requestSignature;

  if (isActiveRequest && onPermissionResult) {
    return (
      <div className="mt-4">
        <DecisionPanel
          request={permissionRequest}
          onSubmit={(result) => onPermissionResult(permissionRequest.toolUseId, result)}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-[1rem] bg-surface-tertiary px-3 py-2 mt-4">
      <div className="flex flex-row items-center gap-2">
        <StatusDot variant="success" isActive={false} isVisible={true} />
        <span className="inline-flex items-center rounded-md text-accent py-0.5 text-sm font-medium">AskUserQuestion</span>
      </div>
      {questions.map((q, idx) => (
        <div key={idx} className="text-sm text-ink-700 ml-4">{q.question}</div>
      ))}
    </div>
  );
};

const SystemInfoCard = ({ message, showIndicator = false }: { message: SDKMessage; showIndicator?: boolean }) => {
  if (message.type !== "system" || !("subtype" in message) || message.subtype !== "init") return null;
  
  const systemMsg = message as any;
  
  return (
    <div className="flex items-center gap-2 mt-3 py-2 px-3 rounded-lg bg-surface-secondary/60 text-xs text-muted">
      {showIndicator && <StatusDot variant="success" isActive={true} isVisible={true} />}
      <span>🚀</span>
      <span>会话已初始化</span>
      <span className="text-ink-400">•</span>
      <span className="truncate max-w-[200px]" title={systemMsg.model}>{systemMsg.model || "Claude"}</span>
      {systemMsg.cwd && (
        <>
          <span className="text-ink-400">•</span>
          <span className="truncate max-w-[150px]" title={systemMsg.cwd}>{systemMsg.cwd.split('/').pop()}</span>
        </>
      )}
    </div>
  );
};

const UserMessageCard = ({ message }: { message: { type: "user_prompt"; prompt: string; imagePath?: string }; showIndicator?: boolean }) => {
  const [imageError, setImageError] = useState(false);

  // 使用 Electron 自定义协议直接访问本地文件
  const imageUrl = message.imagePath 
    ? `local-file://${encodeURIComponent(message.imagePath).replace(/%2F/g, '/')}`
    : null;

  return (
    <div className="flex justify-end mt-4">
      <div className="max-w-[80%] rounded-2xl bg-user-bubble px-4 py-3 shadow-sm">
        {/* 图片预览 - 在气泡内显示 */}
        {message.imagePath && (
          <div className="mb-2 rounded-lg overflow-hidden">
            {!imageError && imageUrl ? (
              <img 
                src={imageUrl} 
                alt="上传的图片" 
                className="max-w-full max-h-48 object-cover rounded-lg"
                onError={() => {
                  console.error('[UserMessageCard] Image load failed:', message.imagePath);
                  setImageError(true);
                }}
              />
            ) : (
              <div className="px-3 py-2 text-sm text-ink-600 flex items-center gap-2 bg-ink-900/10 rounded-lg">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                <span>{message.imagePath.split('/').pop()}</span>
              </div>
            )}
          </div>
        )}
        {/* 文本内容 */}
        <p className="text-sm text-ink-800 whitespace-pre-wrap break-words">{message.prompt}</p>
      </div>
    </div>
  );
};

export function MessageCard({
  message,
  isLast = false,
  isRunning = false,
  permissionRequest,
  onPermissionResult
}: {
  message: StreamMessage;
  isLast?: boolean;
  isRunning?: boolean;
  permissionRequest?: PermissionRequest;
  onPermissionResult?: (toolUseId: string, result: PermissionResult) => void;
}) {
  const showIndicator = isLast && isRunning;

  if (message.type === "user_prompt") {
    return <UserMessageCard message={message} showIndicator={showIndicator} />;
  }

  const sdkMessage = message as SDKMessage;

  if (sdkMessage.type === "system") {
    return <SystemInfoCard message={sdkMessage} showIndicator={showIndicator} />;
  }

  if (sdkMessage.type === "result") {
    if (sdkMessage.subtype === "success") {
      return <SessionResult message={sdkMessage} />;
    }
    return (
      <div className="flex flex-col gap-2 mt-4">
        <div className="header text-error">Session Error</div>
        <div className="rounded-xl bg-error-light p-3">
          <pre className="text-sm text-error whitespace-pre-wrap">{JSON.stringify(sdkMessage, null, 2)}</pre>
        </div>
      </div>
    );
  }

  if (sdkMessage.type === "assistant") {
    const contents = sdkMessage.message.content;
    return (
      <>
        {contents.map((content: MessageContent, idx: number) => {
          const isLastContent = idx === contents.length - 1;
          if (content.type === "thinking") {
            return <AssistantBlockCard key={idx} title="Thinking" text={content.thinking} showIndicator={isLastContent && showIndicator} />;
          }
          if (content.type === "text") {
            return <AssistantBlockCard key={idx} title="Assistant" text={content.text} showIndicator={isLastContent && showIndicator} />;
          }
          if (content.type === "tool_use") {
            if (content.name === "AskUserQuestion") {
              return <AskUserQuestionCard key={idx} messageContent={content} permissionRequest={permissionRequest} onPermissionResult={onPermissionResult} />;
            }
            return <ToolUseCard key={idx} messageContent={content} showIndicator={isLastContent && showIndicator} />;
          }
          return null;
        })}
      </>
    );
  }

  if (sdkMessage.type === "user") {
    const contents = sdkMessage.message.content;
    
    // 类型守卫：确保 contents 是数组而非字符串
    if (typeof contents === "string") {
      return null;
    }
    
    return (
      <>
        {contents.map((content: ToolResultContent, idx: number) => {
          // 类型守卫：确保 content 是对象且有 type 属性
          if (typeof content === "string" || content.type !== "tool_result") {
            return null;
          }
          return <ToolResult key={idx} messageContent={content} />;
        })}
      </>
    );
  }

  return null;
}

export { MessageCard as EventCard };
