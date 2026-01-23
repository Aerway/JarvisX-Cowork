import { useEffect, useState, useRef } from "react";
import { SkillAccordion } from "./settings/SkillAccordion";

interface SettingsModalProps {
  onClose: () => void;
}

// Skills 配置类型 - 使用全局定义的 SkillsConfig 类型

// 常量定义
const ASPECT_RATIOS = ["1:1", "4:3", "3:4", "16:9", "9:16", "2:3", "3:2", "4:5", "5:4", "21:9"];
const NANOBANANA_MODELS = [
  { value: "nano-banana", label: "nano-banana (标准)" },
  { value: "nano-banana-hd", label: "nano-banana-hd (高清 4K)" }
];
const SEARCH_TYPES = [
  { value: "general", label: "通用搜索" },
  { value: "news", label: "新闻搜索" },
  { value: "images", label: "图片搜索" }
];
const SEARCH_DEPTHS = [
  { value: "basic", label: "基础 (快速)" },
  { value: "advanced", label: "深度 (详细)" }
];
const SORA2_MODELS = [
  { value: "sora-2", label: "sora-2 (标准)" },
  { value: "sora-2-pro", label: "sora-2-pro (专业 HD)" }
];
const SORA2_DURATIONS = [
  { value: "10", label: "10秒" },
  { value: "15", label: "15秒" },
  { value: "25", label: "25秒 (仅 sora-2-pro)" }
];
const VIDEO_ASPECT_RATIOS = [
  { value: "16:9", label: "16:9 横屏" },
  { value: "9:16", label: "9:16 竖屏" }
];

export function SettingsModal({ onClose }: SettingsModalProps) {
  // API 配置状态
  const [apiKey, setApiKey] = useState("");
  const [baseURL, setBaseURL] = useState("");
  const [model, setModel] = useState("");
  
  // Skills 配置状态
  const [skillsConfig, setSkillsConfig] = useState<SkillsConfig | null>(null);
  
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  
  // 导入配置状态
  const [importing, setImporting] = useState(false);
  const [importSuccess, setImportSuccess] = useState(false);
  const [importWarnings, setImportWarnings] = useState<string[] | null>(null);

  // Lightroom 服务器控制状态
  const [serverStatus, setServerStatus] = useState<'stopped' | 'starting' | 'running' | 'error'>('stopped');
  const [logs, setLogs] = useState<Array<{timestamp: string, message: string, type: 'info' | 'error' | 'warn'}>>([]);
  const [autoScroll, setAutoScroll] = useState(true);
  const logContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 加载配置
    setLoading(true);
    Promise.all([
      window.electron.getApiConfig(),
      window.electron.getSkillsConfigFull()
    ])
      .then(([apiConfig, skills]) => {
        if (apiConfig) {
          setApiKey(apiConfig.apiKey);
          setBaseURL(apiConfig.baseURL);
          setModel(apiConfig.model);
        }
        if (skills) {
          setSkillsConfig(skills as SkillsConfig);
        }
      })
      .catch((err) => {
        console.error("Failed to load config:", err);
        setError("Failed to load configuration");
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  // 监听 Lightroom 服务器日志和状态
  useEffect(() => {
    // 检查服务器状态并恢复日志
    const initServerState = async () => {
      if (window.electron.lightroomServer) {
        // 获取当前状态
        const status = await window.electron.lightroomServer.getStatus();
        setServerStatus(status);

        // 恢复历史日志
        const historicalLogs = await window.electron.lightroomServer.getLogs();
        setLogs(historicalLogs.map(log => ({
          timestamp: new Date(log.timestamp).toLocaleTimeString(),
          message: log.message,
          type: log.type
        })));
      }
    };
    initServerState();

    // 监听服务器日志
    let unsubscribeLogs: (() => void) | undefined;
    let unsubscribeStatus: (() => void) | undefined;

    if (window.electron.lightroomServer) {
      unsubscribeLogs = window.electron.lightroomServer.onLog((log) => {
        setLogs(prev => [...prev, {
          timestamp: new Date().toLocaleTimeString(),
          message: log.message,
          type: log.type
        }]);
      });

      unsubscribeStatus = window.electron.lightroomServer.onStatusChange((status) => {
        setServerStatus(status);
      });
    }

    return () => {
      if (unsubscribeLogs) unsubscribeLogs();
      if (unsubscribeStatus) unsubscribeStatus();
    };
  }, []);

  // 自动滚动到日志底部
  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleSave = async () => {
    // 验证输入
    if (!apiKey.trim()) {
      setError("API Key is required");
      return;
    }
    if (!baseURL.trim()) {
      setError("Base URL is required");
      return;
    }
    if (!model.trim()) {
      setError("Model is required");
      return;
    }

    // 验证 URL 格式
    try {
      new URL(baseURL);
    } catch {
      setError("Invalid Base URL format");
      return;
    }

    setError(null);
    setSaving(true);

    try {
      // 保存 API 配置
      const apiResult = await window.electron.saveApiConfig({
        apiKey: apiKey.trim(),
        baseURL: baseURL.trim(),
        model: model.trim(),
        apiType: "anthropic"
      });

      if (!apiResult.success) {
        setError(apiResult.error || "Failed to save API configuration");
        setSaving(false);
        return;
      }

      // 保存 Skills 配置
      if (skillsConfig) {
        const skillsResult = await window.electron.saveSkillsConfig(skillsConfig);
        if (!skillsResult.success) {
          setError(skillsResult.error || "Failed to save Skills configuration");
          setSaving(false);
          return;
        }
      }

      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1000);
    } catch (err) {
      console.error("Failed to save config:", err);
      setError("Failed to save configuration");
    } finally {
      setSaving(false);
    }
  };

  // 更新单个 Skill 配置
  const updateSkillConfig = <K extends keyof SkillsConfig>(
    skillName: K,
    updates: Partial<SkillsConfig[K]>
  ) => {
    if (!skillsConfig) return;
    setSkillsConfig({
      ...skillsConfig,
      [skillName]: { ...skillsConfig[skillName], ...updates }
    });
  };

  // Lightroom 服务器控制事件处理函数
  const handleStartServer = async () => {
    if (!window.electron.lightroomServer) {
      setLogs(prev => [...prev, {
        timestamp: new Date().toLocaleTimeString(),
        message: 'Lightroom 服务器 API 不可用',
        type: 'error'
      }]);
      return;
    }

    setServerStatus('starting');
    try {
      const result = await window.electron.lightroomServer.start();
      if (result.success) {
        setServerStatus('running');
        setLogs(prev => [...prev, {
          timestamp: new Date().toLocaleTimeString(),
          message: '服务器启动成功',
          type: 'info'
        }]);
      } else {
        setServerStatus('error');
        setLogs(prev => [...prev, {
          timestamp: new Date().toLocaleTimeString(),
          message: `启动失败: ${result.error}`,
          type: 'error'
        }]);
      }
    } catch (error) {
      setServerStatus('error');
      setLogs(prev => [...prev, {
        timestamp: new Date().toLocaleTimeString(),
        message: `启动异常: ${error}`,
        type: 'error'
      }]);
    }
  };

  const handleStopServer = async () => {
    if (!window.electron.lightroomServer) {
      return;
    }

    try {
      await window.electron.lightroomServer.stop();
      setServerStatus('stopped');
      setLogs(prev => [...prev, {
        timestamp: new Date().toLocaleTimeString(),
        message: '服务器已停止',
        type: 'info'
      }]);
    } catch (error) {
      setLogs(prev => [...prev, {
        timestamp: new Date().toLocaleTimeString(),
        message: `停止失败: ${error}`,
        type: 'error'
      }]);
    }
  };

  const handleRefreshStatus = async () => {
    if (!window.electron.lightroomServer) {
      return;
    }

    const status = await window.electron.lightroomServer.getStatus();
    setServerStatus(status);
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  // 处理配置导入
  const handleImportConfig = async () => {
    setImporting(true);
    setError(null);
    setImportSuccess(false);
    setImportWarnings(null);

    try {
      const result = await window.electron.importConfig();
      
      // 用户取消了文件选择
      if (result.errorType === 'USER_CANCELLED') {
        setImporting(false);
        return;
      }

      if (result.success) {
        // 重新加载配置到表单
        const [apiConfig, skills] = await Promise.all([
          window.electron.getApiConfig(),
          window.electron.getSkillsConfigFull()
        ]);

        if (apiConfig) {
          setApiKey(apiConfig.apiKey);
          setBaseURL(apiConfig.baseURL);
          setModel(apiConfig.model);
        }
        if (skills) {
          setSkillsConfig(skills as SkillsConfig);
        }

        setImportSuccess(true);
        if (result.warnings && result.warnings.length > 0) {
          setImportWarnings(result.warnings);
        }

        // 3秒后清除成功提示
        setTimeout(() => {
          setImportSuccess(false);
          setImportWarnings(null);
        }, 3000);
      } else {
        setError(result.error || '导入配置失败');
      }
    } catch (err) {
      console.error('Import config failed:', err);
      setError('导入配置时发生错误');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/20 px-4 py-8 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-ink-900/5 bg-surface p-6 shadow-elevated">
        {/* 标题栏 */}
        <div className="flex items-center justify-between">
          <div className="text-base font-semibold text-ink-800">API Configuration</div>
          <button
            className="rounded-full p-1.5 text-muted hover:bg-surface-tertiary hover:text-ink-700 transition-colors"
            onClick={onClose}
            aria-label="Close"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        <p className="mt-2 text-sm text-muted">
          Supports Anthropic's official API as well as third-party APIs compatible with the Anthropic format.
        </p>

        {loading ? (
          <div className="mt-5 flex items-center justify-center py-8">
            <svg aria-hidden="true" className="w-6 h-6 animate-spin text-accent" viewBox="0 0 100 101" fill="none">
              <path d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z" fill="currentColor" opacity="0.3" />
              <path d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z" fill="currentColor" />
            </svg>
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            {/* Claude API 配置 */}
            <div className="space-y-4">
              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted">Base URL</span>
                <input
                  type="url"
                  className="rounded-xl border border-ink-900/10 bg-surface-secondary px-4 py-2.5 text-sm text-ink-800 placeholder:text-muted-light focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/20 transition-colors"
                  placeholder="https://..."
                  value={baseURL}
                  onChange={(e) => setBaseURL(e.target.value)}
                />
              </label>

              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted">API Key</span>
                <input
                  type="text"
                  className="rounded-xl border border-ink-900/10 bg-surface-secondary px-4 py-2.5 text-sm text-ink-800 placeholder:text-muted-light focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/20 transition-colors"
                  placeholder="sk-..."
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
              </label>

              <label className="grid gap-1.5">
                <span className="text-xs font-medium text-muted">Model Name</span>
                <input
                  type="text"
                  className="rounded-xl border border-ink-900/10 bg-surface-secondary px-4 py-2.5 text-sm text-ink-800 placeholder:text-muted-light focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/20 transition-colors"
                  placeholder="claude-3-5-sonnet-20241022"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </label>
            </div>

            {/* 分隔线 */}
            <div className="border-t border-ink-900/10" />

            {/* Skills 配置 */}
            {skillsConfig && (
              <div className="space-y-3">
                <div className="text-sm font-medium text-ink-700">Skills Configuration</div>
                
                {/* Nanobanana */}
                <SkillAccordion
                  title="🎨 Nanobanana 文生图"
                  enabled={skillsConfig.nanobanana.enabled}
                  onToggle={(enabled) => updateSkillConfig("nanobanana", { enabled })}
                >
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">API Key</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="sk-..."
                      value={skillsConfig.nanobanana.apiKey}
                      onChange={(e) => updateSkillConfig("nanobanana", { apiKey: e.target.value })}
                    />
                  </label>
                  
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Base URL</span>
                    <input
                      type="url"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="https://api.bltcy.ai"
                      value={skillsConfig.nanobanana.baseUrl}
                      onChange={(e) => updateSkillConfig("nanobanana", { baseUrl: e.target.value })}
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">默认模型</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobanana.defaultModel}
                        onChange={(e) => updateSkillConfig("nanobanana", { defaultModel: e.target.value as "nano-banana" | "nano-banana-hd" })}
                      >
                        {NANOBANANA_MODELS.map((m) => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">默认比例</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobanana.defaultAspectRatio}
                        onChange={(e) => updateSkillConfig("nanobanana", { defaultAspectRatio: e.target.value })}
                      >
                        {ASPECT_RATIOS.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* 异步模式配置 */}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-muted">异步模式</span>
                    <button
                      role="switch"
                      aria-checked={skillsConfig.nanobanana.asyncMode}
                      onClick={() => updateSkillConfig("nanobanana", { asyncMode: !skillsConfig.nanobanana.asyncMode })}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        skillsConfig.nanobanana.asyncMode ? "bg-accent" : "bg-ink-900/20"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                          skillsConfig.nanobanana.asyncMode ? "translate-x-5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">轮询间隔 (秒)</span>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobanana.pollInterval}
                        onChange={(e) => updateSkillConfig("nanobanana", { pollInterval: parseInt(e.target.value) || 3 })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">超时时间 (秒)</span>
                      <input
                        type="number"
                        min="60"
                        max="600"
                        step="30"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobanana.timeout}
                        onChange={(e) => updateSkillConfig("nanobanana", { timeout: parseInt(e.target.value) || 300 })}
                      />
                    </label>
                  </div>
                  <span className="text-xs text-muted/70">异步模式可避免并发请求失败，建议保持开启</span>
                </SkillAccordion>

                {/* Nanobanana-Edit */}
                <SkillAccordion
                  title="✏️ Nanobanana-Edit 图片编辑"
                  enabled={skillsConfig.nanobananaEdit.enabled}
                  onToggle={(enabled) => updateSkillConfig("nanobananaEdit", { enabled })}
                >
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">API Key</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="sk-..."
                      value={skillsConfig.nanobananaEdit.apiKey}
                      onChange={(e) => updateSkillConfig("nanobananaEdit", { apiKey: e.target.value })}
                    />
                  </label>
                  
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Base URL</span>
                    <input
                      type="url"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="https://api.bltcy.ai"
                      value={skillsConfig.nanobananaEdit.baseUrl}
                      onChange={(e) => updateSkillConfig("nanobananaEdit", { baseUrl: e.target.value })}
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">默认模型</span>
                    <select
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      value={skillsConfig.nanobananaEdit.defaultModel}
                      onChange={(e) => updateSkillConfig("nanobananaEdit", { defaultModel: e.target.value as "nano-banana" | "nano-banana-hd" })}
                    >
                      {NANOBANANA_MODELS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </select>
                  </label>

                  {/* 异步模式配置 */}
                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-muted">异步模式</span>
                    <button
                      role="switch"
                      aria-checked={skillsConfig.nanobananaEdit.asyncMode}
                      onClick={() => updateSkillConfig("nanobananaEdit", { asyncMode: !skillsConfig.nanobananaEdit.asyncMode })}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        skillsConfig.nanobananaEdit.asyncMode ? "bg-accent" : "bg-ink-900/20"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                          skillsConfig.nanobananaEdit.asyncMode ? "translate-x-5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">轮询间隔 (秒)</span>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobananaEdit.pollInterval}
                        onChange={(e) => updateSkillConfig("nanobananaEdit", { pollInterval: parseInt(e.target.value) || 3 })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">超时时间 (秒)</span>
                      <input
                        type="number"
                        min="60"
                        max="600"
                        step="30"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.nanobananaEdit.timeout}
                        onChange={(e) => updateSkillConfig("nanobananaEdit", { timeout: parseInt(e.target.value) || 300 })}
                      />
                    </label>
                  </div>
                  <span className="text-xs text-muted/70">异步模式可避免并发请求失败，建议保持开启</span>
                </SkillAccordion>

                {/* JarvisArt */}
                <SkillAccordion
                  title="🖼️ JarvisArt 智能修图"
                  enabled={skillsConfig.jarvisart.enabled}
                  onToggle={(enabled) => updateSkillConfig("jarvisart", { enabled })}
                >
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">API Endpoint</span>
                      <input
                        type="text"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="localhost"
                        value={skillsConfig.jarvisart.apiEndpoint}
                        onChange={(e) => updateSkillConfig("jarvisart", { apiEndpoint: e.target.value })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">API Port</span>
                      <input
                        type="number"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="8002"
                        value={skillsConfig.jarvisart.apiPort}
                        onChange={(e) => updateSkillConfig("jarvisart", { apiPort: parseInt(e.target.value) || 8002 })}
                      />
                    </label>
                  </div>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Model Name</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="qwen2_vl"
                      value={skillsConfig.jarvisart.modelName}
                      onChange={(e) => updateSkillConfig("jarvisart", { modelName: e.target.value })}
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">API Key</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="0"
                      value={skillsConfig.jarvisart.apiKey}
                      onChange={(e) => updateSkillConfig("jarvisart", { apiKey: e.target.value })}
                    />
                  </label>

                  {/* Lightroom 配置分割线 */}
                  <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-ink-900/10" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className="bg-surface px-2 text-xs text-muted">
                        Lightroom 配置
                      </span>
                    </div>
                  </div>

                  {/* Lightroom 说明文字 */}
                  <div className="mb-4 rounded-lg bg-accent/5 border border-accent/20 px-3 py-2">
                    <p className="text-xs text-ink-700">
                      <span className="font-medium">💡 说明：</span>
                      以下配置用于连接本地 Mac/Windows 上运行的 Adobe Lightroom Classic。
                      请确保 Lightroom 已安装 XMPlayer 插件并正在运行。
                    </p>
                  </div>

                  {/* Lightroom 连接配置 */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Plugin Host</span>
                      <input
                        type="text"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="127.0.0.1"
                        value={skillsConfig.lightroom?.pluginHost || "127.0.0.1"}
                        onChange={(e) => updateSkillConfig("lightroom", { pluginHost: e.target.value })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Plugin Port</span>
                      <input
                        type="number"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="7878"
                        value={skillsConfig.lightroom?.pluginPort || 7878}
                        onChange={(e) => updateSkillConfig("lightroom", { pluginPort: parseInt(e.target.value) || 7878 })}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">API Host</span>
                      <input
                        type="text"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="localhost"
                        value={skillsConfig.lightroom?.apiHost || "localhost"}
                        onChange={(e) => updateSkillConfig("lightroom", { apiHost: e.target.value })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">API Port</span>
                      <input
                        type="number"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="7777"
                        value={skillsConfig.lightroom?.apiPort || 7777}
                        onChange={(e) => updateSkillConfig("lightroom", { apiPort: parseInt(e.target.value) || 7777 })}
                      />
                    </label>
                  </div>

                  {/* Lightroom 重连配置 */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Base Retry Delay (秒)</span>
                      <input
                        type="number"
                        step="0.1"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="2.0"
                        value={skillsConfig.lightroom?.reconnect?.baseRetryDelay || 2.0}
                        onChange={(e) => updateSkillConfig("lightroom", {
                          reconnect: {
                            ...(skillsConfig.lightroom?.reconnect || {
                              baseRetryDelay: 2.0,
                              maxRetryDelay: 60.0,
                              retryMultiplier: 1.5,
                              healthCheckInterval: 30.0
                            }),
                            baseRetryDelay: parseFloat(e.target.value) || 2.0
                          }
                        })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Max Retry Delay (秒)</span>
                      <input
                        type="number"
                        step="1"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="60.0"
                        value={skillsConfig.lightroom?.reconnect?.maxRetryDelay || 60.0}
                        onChange={(e) => updateSkillConfig("lightroom", {
                          reconnect: {
                            ...(skillsConfig.lightroom?.reconnect || {
                              baseRetryDelay: 2.0,
                              maxRetryDelay: 60.0,
                              retryMultiplier: 1.5,
                              healthCheckInterval: 30.0
                            }),
                            maxRetryDelay: parseFloat(e.target.value) || 60.0
                          }
                        })}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Retry Multiplier</span>
                      <input
                        type="number"
                        step="0.1"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="1.5"
                        value={skillsConfig.lightroom?.reconnect?.retryMultiplier || 1.5}
                        onChange={(e) => updateSkillConfig("lightroom", {
                          reconnect: {
                            ...(skillsConfig.lightroom?.reconnect || {
                              baseRetryDelay: 2.0,
                              maxRetryDelay: 60.0,
                              retryMultiplier: 1.5,
                              healthCheckInterval: 30.0
                            }),
                            retryMultiplier: parseFloat(e.target.value) || 1.5
                          }
                        })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">Health Check Interval (秒)</span>
                      <input
                        type="number"
                        step="1"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        placeholder="30.0"
                        value={skillsConfig.lightroom?.reconnect?.healthCheckInterval || 30.0}
                        onChange={(e) => updateSkillConfig("lightroom", {
                          reconnect: {
                            ...(skillsConfig.lightroom?.reconnect || {
                              baseRetryDelay: 2.0,
                              maxRetryDelay: 60.0,
                              retryMultiplier: 1.5,
                              healthCheckInterval: 30.0
                            }),
                            healthCheckInterval: parseFloat(e.target.value) || 30.0
                          }
                        })}
                      />
                    </label>
                  </div>

                  {/* Lightroom 处理配置 */}
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Max Wait Time (秒)</span>
                    <input
                      type="number"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="30"
                      value={skillsConfig.lightroom?.processing?.maxWaitTime || 30}
                      onChange={(e) => updateSkillConfig("lightroom", {
                        processing: {
                          ...(skillsConfig.lightroom?.processing || {
                            maxWaitTime: 30,
                            defaultOutputDir: "/tmp/lightroom_processed"
                          }),
                          maxWaitTime: parseInt(e.target.value) || 30
                        }
                      })}
                    />
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Default Output Directory</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="/tmp/lightroom_processed"
                      value={skillsConfig.lightroom?.processing?.defaultOutputDir || "/tmp/lightroom_processed"}
                      onChange={(e) => updateSkillConfig("lightroom", {
                        processing: {
                          ...(skillsConfig.lightroom?.processing || {
                            maxWaitTime: 30,
                            defaultOutputDir: "/tmp/lightroom_processed"
                          }),
                          defaultOutputDir: e.target.value
                        }
                      })}
                    />
                  </label>

                  {/* Lightroom 日志配置 */}
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Log Level</span>
                    <select
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      value={skillsConfig.lightroom?.logging?.level || "INFO"}
                      onChange={(e) => updateSkillConfig("lightroom", {
                        logging: {
                          ...(skillsConfig.lightroom?.logging || {
                            level: "INFO",
                            enableDebug: false
                          }),
                          level: e.target.value as "DEBUG" | "INFO" | "WARNING" | "ERROR"
                        }
                      })}
                    >
                      <option value="DEBUG">DEBUG</option>
                      <option value="INFO">INFO</option>
                      <option value="WARNING">WARNING</option>
                      <option value="ERROR">ERROR</option>
                    </select>
                  </label>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-muted">Enable Debug Mode</span>
                    <button
                      role="switch"
                      aria-checked={skillsConfig.lightroom?.logging?.enableDebug || false}
                      onClick={() => updateSkillConfig("lightroom", {
                        logging: {
                          ...(skillsConfig.lightroom?.logging || {
                            level: "INFO",
                            enableDebug: false
                          }),
                          enableDebug: !(skillsConfig.lightroom?.logging?.enableDebug || false)
                        }
                      })}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        skillsConfig.lightroom?.logging?.enableDebug ? "bg-accent" : "bg-ink-900/20"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                          skillsConfig.lightroom?.logging?.enableDebug ? "translate-x-5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Lightroom 服务器控制 */}
                  <div className="mt-6 rounded-lg border border-ink-900/10 bg-surface-secondary p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-ink-800">服务器控制</span>
                        {/* 状态指示器 */}
                        <div className="flex items-center gap-1.5">
                          <div className={`h-2 w-2 rounded-full ${
                            serverStatus === 'running' ? 'bg-green-500' :
                            serverStatus === 'starting' ? 'bg-yellow-500 animate-pulse' :
                            serverStatus === 'error' ? 'bg-red-500' :
                            'bg-gray-400'
                          }`} />
                          <span className="text-xs text-muted">
                            {serverStatus === 'running' ? '运行中' :
                             serverStatus === 'starting' ? '启动中...' :
                             serverStatus === 'error' ? '错误' :
                             '已停止'}
                          </span>
                        </div>
                      </div>

                      {/* 控制按钮 */}
                      <div className="flex gap-2">
                        <button
                          className="rounded-lg border border-ink-900/10 bg-surface px-3 py-1.5 text-xs font-medium text-ink-700 hover:bg-surface-tertiary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          onClick={handleRefreshStatus}
                          disabled={serverStatus === 'starting'}
                        >
                          刷新状态
                        </button>

                        {serverStatus === 'running' ? (
                          <button
                            className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 transition-colors"
                            onClick={handleStopServer}
                          >
                            停止服务器
                          </button>
                        ) : (
                          <button
                            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            onClick={handleStartServer}
                            disabled={serverStatus === 'starting'}
                          >
                            {serverStatus === 'starting' ? '启动中...' : '启动服务器'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 日志查看器 */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-muted">服务器日志</span>
                        <div className="flex gap-2">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              className="h-3 w-3 rounded border-ink-900/10 text-accent focus:ring-accent"
                              checked={autoScroll}
                              onChange={(e) => setAutoScroll(e.target.checked)}
                            />
                            <span className="text-xs text-muted">自动滚动</span>
                          </label>
                          <button
                            className="text-xs text-muted hover:text-ink-700 transition-colors"
                            onClick={handleClearLogs}
                          >
                            清空日志
                          </button>
                        </div>
                      </div>

                      <div
                        ref={logContainerRef}
                        className="h-48 overflow-y-auto rounded-lg border border-ink-900/10 bg-ink-900/5 p-3 font-mono text-xs"
                      >
                        {logs.length === 0 ? (
                          <div className="text-muted text-center py-8">暂无日志</div>
                        ) : (
                          logs.map((log, index) => (
                            <div
                              key={index}
                              className={`mb-1 ${
                                log.type === 'error' ? 'text-red-600' :
                                log.type === 'warn' ? 'text-yellow-600' :
                                'text-ink-700'
                              }`}
                            >
                              <span className="text-muted">[{log.timestamp}]</span> {log.message}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </SkillAccordion>

                {/* WebSearch */}
                <SkillAccordion
                  title="🔍 WebSearch 网页搜索"
                  enabled={skillsConfig.websearch.enabled}
                  onToggle={(enabled) => updateSkillConfig("websearch", { enabled })}
                >
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Tavily API Key</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="tvly-..."
                      value={skillsConfig.websearch.apiKey}
                      onChange={(e) => updateSkillConfig("websearch", { apiKey: e.target.value })}
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">搜索类型</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.websearch.defaultSearchType}
                        onChange={(e) => updateSkillConfig("websearch", { defaultSearchType: e.target.value })}
                      >
                        {SEARCH_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">搜索深度</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.websearch.searchDepth}
                        onChange={(e) => updateSkillConfig("websearch", { searchDepth: e.target.value })}
                      >
                        {SEARCH_DEPTHS.map((d) => (
                          <option key={d.value} value={d.value}>{d.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">结果数量</span>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.websearch.defaultMaxResults}
                        onChange={(e) => updateSkillConfig("websearch", { defaultMaxResults: parseInt(e.target.value) || 5 })}
                      />
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">超时 (ms)</span>
                      <input
                        type="number"
                        min="5000"
                        max="120000"
                        step="1000"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.websearch.timeout}
                        onChange={(e) => updateSkillConfig("websearch", { timeout: parseInt(e.target.value) || 30000 })}
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <span className="text-xs text-muted">下载搜索图片</span>
                    <button
                      role="switch"
                      aria-checked={skillsConfig.websearch.downloadImages}
                      onClick={() => updateSkillConfig("websearch", { downloadImages: !skillsConfig.websearch.downloadImages })}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        skillsConfig.websearch.downloadImages ? "bg-accent" : "bg-ink-900/20"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
                          skillsConfig.websearch.downloadImages ? "translate-x-5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </SkillAccordion>

                {/* Sora2 视频生成 */}
                <SkillAccordion
                  title="🎬 Sora2 视频生成"
                  enabled={skillsConfig.sora2.enabled}
                  onToggle={(enabled) => updateSkillConfig("sora2", { enabled })}
                >
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">API Key</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="sk-..."
                      value={skillsConfig.sora2.apiKey}
                      onChange={(e) => updateSkillConfig("sora2", { apiKey: e.target.value })}
                    />
                  </label>
                  
                  <label className="grid gap-1">
                    <span className="text-xs text-muted">Base URL</span>
                    <input
                      type="url"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      placeholder="https://api.bltcy.ai"
                      value={skillsConfig.sora2.baseUrl}
                      onChange={(e) => updateSkillConfig("sora2", { baseUrl: e.target.value })}
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">默认模型</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.sora2.defaultModel}
                        onChange={(e) => updateSkillConfig("sora2", { defaultModel: e.target.value as "sora-2" | "sora-2-pro" })}
                      >
                        {SORA2_MODELS.map((m) => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">默认时长</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.sora2.defaultDuration}
                        onChange={(e) => updateSkillConfig("sora2", { defaultDuration: e.target.value as "10" | "15" | "25" })}
                      >
                        {SORA2_DURATIONS.map((d) => (
                          <option key={d.value} value={d.value}>{d.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1">
                      <span className="text-xs text-muted">默认比例</span>
                      <select
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.sora2.defaultAspectRatio}
                        onChange={(e) => updateSkillConfig("sora2", { defaultAspectRatio: e.target.value as "16:9" | "9:16" })}
                      >
                        {VIDEO_ASPECT_RATIOS.map((r) => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </select>
                    </label>

                    <label className="grid gap-1">
                      <span className="text-xs text-muted">轮询间隔 (秒)</span>
                      <input
                        type="number"
                        min="1"
                        max="30"
                        className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                        value={skillsConfig.sora2.pollInterval}
                        onChange={(e) => updateSkillConfig("sora2", { pollInterval: parseInt(e.target.value) || 5 })}
                      />
                    </label>
                  </div>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">超时时间 (秒)</span>
                    <input
                      type="number"
                      min="60"
                      max="1800"
                      step="60"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none"
                      value={skillsConfig.sora2.timeout}
                      onChange={(e) => updateSkillConfig("sora2", { timeout: parseInt(e.target.value) || 600 })}
                    />
                    <span className="text-xs text-muted/70">sora-2: 600秒 | sora-2-pro: 1200-1800秒（长视频需更长时间）</span>
                  </label>

                  <label className="grid gap-1">
                    <span className="text-xs text-muted">下载代理 (可选)</span>
                    <input
                      type="text"
                      className="rounded-lg border border-ink-900/10 bg-surface-secondary px-3 py-2 text-sm text-ink-800 focus:border-accent focus:outline-none font-mono"
                      placeholder="http://127.0.0.1:7890"
                      value={skillsConfig.sora2.downloadProxy || ""}
                      onChange={(e) => updateSkillConfig("sora2", { downloadProxy: e.target.value })}
                    />
                    <span className="text-xs text-muted/70">视频托管在海外，配置代理可大幅加速下载</span>
                  </label>
                </SkillAccordion>
              </div>
            )}

            {/* 错误/成功提示 */}
            {error && (
              <div className="rounded-xl border border-error/20 bg-error-light px-4 py-2.5 text-sm text-error">
                {error}
              </div>
            )}

            {success && (
              <div className="rounded-xl border border-success/20 bg-success-light px-4 py-2.5 text-sm text-success">
                Configuration saved successfully!
              </div>
            )}

            {/* 导入成功提示 */}
            {importSuccess && (
              <div className={`rounded-xl border px-4 py-2.5 text-sm ${
                importWarnings 
                  ? 'border-yellow-500/20 bg-yellow-50 text-yellow-700' 
                  : 'border-success/20 bg-success-light text-success'
              }`}>
                {importWarnings ? (
                  <div>
                    <div className="font-medium">配置已导入，但存在警告：</div>
                    <ul className="mt-1 list-disc list-inside text-xs">
                      {importWarnings.map((warning, i) => (
                        <li key={i}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  '配置导入成功！'
                )}
              </div>
            )}

            {/* 按钮 */}
            <div className="flex gap-3">
              {/* 导入配置按钮 */}
              <button
                className="flex items-center gap-1.5 rounded-xl border border-ink-900/10 bg-surface px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-surface-tertiary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleImportConfig}
                disabled={saving || importing}
                title="从 JSON 文件导入配置"
              >
                {importing ? (
                  <svg aria-hidden="true" className="w-4 h-4 animate-spin" viewBox="0 0 100 101" fill="none">
                    <path d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z" fill="currentColor" opacity="0.3" />
                    <path d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z" fill="currentColor" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
                  </svg>
                )}
                {importing ? '导入中...' : '导入配置'}
              </button>
              
              {/* 弹性空间 */}
              <div className="flex-1" />
              
              <button
                className="rounded-xl border border-ink-900/10 bg-surface px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-surface-tertiary transition-colors"
                onClick={onClose}
                disabled={saving || importing}
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-soft hover:bg-accent-hover transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                onClick={handleSave}
                disabled={saving || importing || !apiKey.trim() || !baseURL.trim() || !model.trim()}
              >
                {saving ? (
                  <svg aria-hidden="true" className="mx-auto w-5 h-5 animate-spin" viewBox="0 0 100 101" fill="none">
                    <path d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z" fill="currentColor" opacity="0.3" />
                    <path d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z" fill="white" />
                  </svg>
                ) : "Save"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
