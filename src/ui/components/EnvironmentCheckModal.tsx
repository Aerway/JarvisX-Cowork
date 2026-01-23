/**
 * 环境检测弹窗组件（简化版）
 * 检测 Python 和 pip 依赖包，引导用户安装
 * 移除了 Conda 依赖
 */

import { useState, useEffect, useCallback } from "react";

// ==================== 类型定义 ====================

interface DependencyStatus {
  name: string;
  installed: boolean;
  version?: string;
  required: boolean;
  description: string;
  installCommand?: string;
  installUrl?: string;
}

interface EnvironmentCheckResult {
  allRequired: boolean;
  dependencies: DependencyStatus[];
  platform: NodeJS.Platform;
}

interface PipPackageStatus {
  name: string;
  installed: boolean;
  version?: string;
  tools: string[];
}

interface PipCheckResult {
  pythonAvailable: boolean;
  pipAvailable: boolean;
  packages: PipPackageStatus[];
  missingPackages: string[];
  error?: string;
}

interface EnvInstallProgress {
  step: string;
  current: number;
  total: number;
  message: string;
  status: 'pending' | 'running' | 'success' | 'error';
  error?: string;
}

interface EnvironmentCheckModalProps {
  onClose: () => void;
  onSkip: () => void;
}

// ==================== 组件 ====================

export function EnvironmentCheckModal({ onClose, onSkip }: EnvironmentCheckModalProps) {
  // 基础环境状态
  const [checkResult, setCheckResult] = useState<EnvironmentCheckResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isInstalling, setIsInstalling] = useState<string | null>(null);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  
  // pip 包状态
  const [pipResult, setPipResult] = useState<PipCheckResult | null>(null);
  const [isPipLoading, setIsPipLoading] = useState(false);
  const [isPipInstalling, setIsPipInstalling] = useState(false);
  
  // 安装进度
  const [installProgress, setInstallProgress] = useState<EnvInstallProgress | null>(null);

  // 当前展开的 section
  const [expandedSection, setExpandedSection] = useState<string | null>('base');

  // 监听安装进度
  useEffect(() => {
    const cleanup = window.electron.envSetup.onProgress((progress: EnvInstallProgress) => {
      setInstallProgress(progress);
    });
    return cleanup;
  }, []);

  // 基础环境检测
  const runBaseCheck = useCallback(async () => {
    console.log('[UI] runBaseCheck called');
    setIsLoading(true);
    try {
      console.log('[UI] Calling window.electron.envSetup.checkEnvironment...');
      console.log('[UI] window.electron:', window.electron);
      console.log('[UI] window.electron.envSetup:', window.electron?.envSetup);
      const result = await window.electron.envSetup.checkEnvironment();
      console.log('[UI] checkEnvironment result:', result, 'type:', typeof result);
      
      const dependencies: DependencyStatus[] = [
        {
          name: "Python 3",
          installed: result.pythonAvailable,
          version: result.pythonVersion,
          required: true,
          description: "Python 运行环境",
          installCommand: window.electron.platform === 'darwin' ? "brew install python3" : undefined,
          installUrl: "https://www.python.org/downloads/"
        },
        {
          name: "pip",
          installed: result.pipAvailable,
          version: result.pipVersion,
          required: true,
          description: "Python 包管理器",
        }
      ];
      
      // macOS 额外检测 Homebrew
      if (window.electron.platform === 'darwin') {
        dependencies.push({
          name: "Homebrew",
          installed: result.homebrewAvailable ?? false,
          version: result.homebrewVersion,
          required: false,
          description: "macOS 包管理器（可选）",
          installUrl: "https://brew.sh"
        });
      }
      
      const checkResultData = {
        allRequired: result.pythonAvailable && result.pipAvailable,
        dependencies,
        platform: window.electron.platform
      };
      console.log('[UI] Setting checkResult:', checkResultData);
      setCheckResult(checkResultData);
    } catch (error) {
      console.error("[UI] Failed to check environment:", error);
      console.error("[UI] Error stack:", (error as Error)?.stack);
    } finally {
      setIsLoading(false);
      console.log('[UI] runBaseCheck finished, isLoading set to false');
    }
  }, []);

  // pip 包检测
  const runPipCheck = useCallback(async () => {
    if (!checkResult?.allRequired) return;
    
    setIsPipLoading(true);
    try {
      const result = await window.electron.envSetup.checkPipPackages();
      setPipResult(result);
    } catch (error) {
      console.error("Failed to check pip packages:", error);
    } finally {
      setIsPipLoading(false);
    }
  }, [checkResult?.allRequired]);

  // 运行所有检测
  const runAllChecks = useCallback(async () => {
    await runBaseCheck();
  }, [runBaseCheck]);

  // 基础检测完成后自动检测 pip 包
  useEffect(() => {
    if (checkResult?.allRequired && !pipResult) {
      runPipCheck();
    }
  }, [checkResult?.allRequired, pipResult, runPipCheck]);

  // 初始检测
  useEffect(() => {
    runAllChecks();
  }, []);

  // 安装 pip 包
  const handleInstallPipPackages = async () => {
    if (!pipResult || !pipResult.missingPackages.length) return;
    
    setIsPipInstalling(true);
    setInstallProgress(null);
    setInstallMessage(null);
    
    try {
      const result = await window.electron.envSetup.installPipPackages(
        pipResult.missingPackages
      );
      if (result.success) {
        setInstallMessage('✅ 所有依赖安装完成！');
        // 重新检测
        await runPipCheck();
      } else {
        const failedPackages = result.results?.filter((r: any) => !r.success).map((r: any) => r.package) || [];
        setInstallMessage(`部分包安装失败: ${failedPackages.join(', ')}`);
      }
    } catch (error) {
      setInstallMessage(`安装失败: ${error}`);
    } finally {
      setIsPipInstalling(false);
      setInstallProgress(null);
    }
  };

  // 使用 Homebrew 安装 Python
  const handleInstallPythonHomebrew = async () => {
    setIsInstalling('python');
    setInstallMessage(null);
    
    try {
      const result = await window.electron.envSetup.installPythonHomebrew();
      if (result.success) {
        setInstallMessage('Python 安装成功！');
        await runBaseCheck();
      } else {
        setInstallMessage(`安装失败: ${result.error}`);
      }
    } catch (error) {
      setInstallMessage(`安装失败: ${error}`);
    } finally {
      setIsInstalling(null);
    }
  };

  // 打开外部链接
  const handleOpenExternal = (url: string) => {
    window.electron.envSetup.openExternal(url);
  };

  // 完成设置
  const handleComplete = async (skipped: boolean) => {
    try {
      await window.electron.envSetup.saveState({
        version: window.electron.appVersion || '0.1.0',
        timestamp: Date.now(),
        pythonInstalled: checkResult?.dependencies.find(d => d.name === 'Python 3')?.installed ?? false,
        pipPackagesInstalled: pipResult?.packages
          .filter(p => p.installed)
          .map(p => p.name.toLowerCase()) ?? [],
        skipped,
      });
    } catch (error) {
      console.error('Failed to save env setup state:', error);
    }
    
    if (skipped) {
      onSkip();
    } else {
      onClose();
    }
  };

  // 切换 section 展开
  const toggleSection = (section: string) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  // 所有必需项是否就绪
  const allReady = checkResult?.allRequired && 
    (!pipResult?.missingPackages.length || pipResult.missingPackages.length === 0);

  // ==================== 渲染 ====================

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-lg mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        
        {/* 标题栏 */}
        <div className="p-6 border-b border-ink-100 bg-gradient-to-r from-amber-50 to-orange-50">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-100">
              <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div>
              <h2 className="text-xl font-semibold text-ink-900">环境设置向导</h2>
              <p className="text-sm text-muted">检测并安装运行 AI 工具所需的依赖</p>
            </div>
          </div>
        </div>

        {/* 内容区域 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          
          {/* 基础环境 Section */}
          <div className="border border-ink-200 rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('base')}
              className="w-full flex items-center justify-between p-4 bg-white hover:bg-ink-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <StatusIcon 
                  installed={checkResult?.allRequired ?? false} 
                  required={true}
                  loading={isLoading}
                />
                <div className="text-left">
                  <span className="font-medium text-ink-900">基础环境</span>
                  <p className="text-sm text-muted">Python、pip</p>
                </div>
              </div>
              <ChevronIcon expanded={expandedSection === 'base'} />
            </button>
            
            {expandedSection === 'base' && (
              <div className="p-4 pt-0 space-y-3">
                {isLoading ? (
                  <div className="flex items-center justify-center py-4">
                    <svg className="h-5 w-5 animate-spin text-accent" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span className="ml-2 text-sm text-muted">正在检测...</span>
                  </div>
                ) : (
                  <>
                    {checkResult?.dependencies.map((dep) => (
                      <DependencyItem
                        key={dep.name}
                        dependency={dep}
                        onInstall={dep.name === 'Python 3' && window.electron.platform === 'darwin' && !dep.installed
                          ? handleInstallPythonHomebrew
                          : undefined}
                        onOpenUrl={dep.installUrl ? () => handleOpenExternal(dep.installUrl!) : undefined}
                        isInstalling={isInstalling === 'python' && dep.name === 'Python 3'}
                      />
                    ))}
                    
                    {installMessage && (
                      <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                        {installMessage}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Python 依赖包 Section */}
          <div className="border border-ink-200 rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('pip')}
              className="w-full flex items-center justify-between p-4 bg-white hover:bg-ink-50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <StatusIcon 
                  installed={pipResult?.missingPackages?.length === 0} 
                  required={true}
                  loading={isPipLoading}
                />
                <div className="text-left">
                  <span className="font-medium text-ink-900">Python 依赖包</span>
                  <p className="text-sm text-muted">
                    {pipResult 
                      ? `${pipResult.packages.filter(p => p.installed).length}/${pipResult.packages.length} 已安装`
                      : '等待检测'}
                  </p>
                </div>
              </div>
              <ChevronIcon expanded={expandedSection === 'pip'} />
            </button>
            
            {expandedSection === 'pip' && (
              <div className="p-4 pt-0 space-y-3">
                {!checkResult?.allRequired ? (
                  <div className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">
                    请先安装 Python 3
                  </div>
                ) : isPipLoading ? (
                  <div className="flex items-center justify-center py-4">
                    <svg className="h-5 w-5 animate-spin text-accent" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span className="ml-2 text-sm text-muted">正在检测依赖包...</span>
                  </div>
                ) : pipResult ? (
                  <>
                    {/* 包列表 */}
                    <div className="grid grid-cols-2 gap-2">
                      {pipResult.packages.map((pkg) => (
                        <div
                          key={pkg.name}
                          className={`rounded-lg border p-2 ${
                            pkg.installed 
                              ? 'border-green-200 bg-green-50' 
                              : 'border-orange-200 bg-orange-50'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <PipStatusIcon installed={pkg.installed} />
                            <div className="flex-1 min-w-0">
                              <span className="text-sm font-medium text-ink-900 truncate block">{pkg.name}</span>
                              {pkg.installed && pkg.version && (
                                <span className="text-xs text-muted">v{pkg.version}</span>
                              )}
                              {!pkg.installed && (
                                <span className="text-xs text-orange-600">缺失</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    
                    {/* 安装进度 */}
                    {installProgress && installProgress.step === 'pip-install' && (
                      <div className="rounded-lg bg-blue-50 p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-medium text-blue-800">{installProgress.message}</span>
                          <span className="text-xs text-blue-600">{installProgress.current}/{installProgress.total}</span>
                        </div>
                        <div className="w-full bg-blue-200 rounded-full h-2">
                          <div 
                            className="bg-blue-600 h-2 rounded-full transition-all"
                            style={{ width: `${(installProgress.current / installProgress.total) * 100}%` }}
                          />
                        </div>
                      </div>
                    )}
                    
                    {/* 安装按钮 */}
                    {pipResult.missingPackages && pipResult.missingPackages.length > 0 && (
                      <button
                        onClick={handleInstallPipPackages}
                        disabled={isPipInstalling}
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-accent py-2.5 font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                      >
                        {isPipInstalling ? (
                          <>
                            <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            正在安装...
                          </>
                        ) : (
                          <>
                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M12 5v14M5 12h14" />
                            </svg>
                            一键安装缺失的依赖 ({pipResult.missingPackages.length})
                          </>
                        )}
                      </button>
                    )}
                    
                    {/* 安装消息 */}
                    {installMessage && (
                      <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                        {installMessage}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-4 text-sm text-muted">
                    点击刷新开始检测
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 底部按钮 */}
        <div className="p-6 border-t border-ink-100 bg-white">
          <div className="flex gap-3">
            <button
              onClick={runAllChecks}
              disabled={isLoading || isPipLoading}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white py-3 font-medium text-ink-700 transition-colors hover:bg-ink-50 disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" className={`h-5 w-5 ${isLoading || isPipLoading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M23 4v6h-6M1 20v-6h6M20.49 9A9 9 0 005.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 013.51 15" />
              </svg>
              重新检测
            </button>
            
            {allReady ? (
              <button
                onClick={() => handleComplete(false)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-3 font-medium text-white transition-colors hover:bg-accent-hover"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                开始使用
              </button>
            ) : (
              <button
                onClick={() => handleComplete(true)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-ink-100 py-3 font-medium text-ink-700 transition-colors hover:bg-ink-200"
              >
                暂时跳过
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== 子组件 ====================

function StatusIcon({ installed, required, loading }: { installed: boolean; required: boolean; loading?: boolean }) {
  if (loading) {
    return (
      <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center">
        <svg className="h-4 w-4 animate-spin text-blue-600" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }
  
  if (installed) {
    return (
      <div className="w-6 h-6 rounded-full bg-green-100 flex items-center justify-center">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-green-600" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </div>
    );
  }
  
  return (
    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${required ? 'bg-red-100' : 'bg-yellow-100'}`}>
      <svg viewBox="0 0 24 24" className={`h-4 w-4 ${required ? 'text-red-600' : 'text-yellow-600'}`} fill="none" stroke="currentColor" strokeWidth="2">
        {required ? <path d="M18 6L6 18M6 6l12 12" /> : <path d="M12 9v2m0 4h.01" />}
      </svg>
    </div>
  );
}

function PipStatusIcon({ installed }: { installed: boolean }) {
  if (installed) {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M20 6L9 17l-5-5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 text-orange-600 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg 
      viewBox="0 0 24 24" 
      className={`h-5 w-5 text-muted transition-transform ${expanded ? 'rotate-180' : ''}`} 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function DependencyItem({ 
  dependency, 
  onInstall, 
  onOpenUrl,
  isInstalling 
}: { 
  dependency: DependencyStatus;
  onInstall?: () => void;
  onOpenUrl?: () => void;
  isInstalling?: boolean;
}) {
  return (
    <div className={`rounded-lg border p-3 ${
      dependency.installed 
        ? 'border-green-200 bg-green-50' 
        : dependency.required 
          ? 'border-red-200 bg-red-50'
          : 'border-yellow-200 bg-yellow-50'
    }`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <StatusIcon installed={dependency.installed} required={dependency.required} />
          <div>
            <span className="font-medium text-ink-900">{dependency.name}</span>
            {dependency.version && (
              <span className="ml-2 rounded bg-green-200 px-1.5 py-0.5 text-xs text-green-800">
                v{dependency.version}
              </span>
            )}
            {!dependency.installed && !dependency.required && (
              <span className="ml-2 rounded bg-yellow-200 px-1.5 py-0.5 text-xs text-yellow-800">
                可选
              </span>
            )}
            <p className="text-sm text-muted">{dependency.description}</p>
          </div>
        </div>
        
        {!dependency.installed && (
          <div className="flex items-center gap-2">
            {onInstall && (
              <button
                onClick={onInstall}
                disabled={isInstalling}
                className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {isInstalling ? '安装中...' : '安装'}
              </button>
            )}
            {onOpenUrl && (
              <button
                onClick={onOpenUrl}
                className="rounded-lg border border-ink-200 px-3 py-1.5 text-sm font-medium text-ink-700 hover:bg-ink-50"
              >
                下载
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
