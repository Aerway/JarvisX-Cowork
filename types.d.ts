type Statistics = {
    cpuUsage: number;
    ramUsage: number;
    storageData: number;
}

type StaticData = {
    totalStorage: number;
    cpuModel: string;
    totalMemoryGB: number;
}

type UnsubscribeFunction = () => void;

// Skills Config Types
type NanobananSkillConfigFrontend = {
    enabled: boolean;
    hasApiKey: boolean;
    baseUrl: string;
    defaultModel: string;
    defaultAspectRatio: string;
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
};

type NanobananEditSkillConfigFrontend = {
    enabled: boolean;
    hasApiKey: boolean;
    baseUrl: string;
    defaultModel: string;
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
};

type JarvisArtSkillConfigFrontend = {
    enabled: boolean;
    apiEndpoint: string;
    apiPort: number;
    modelName: string;
};

type LightroomSkillConfigFrontend = {
    enabled: boolean;
    pluginHost: string;
    pluginPort: number;
    apiHost: string;
    apiPort: number;
};

type SkillsConfigFrontend = {
    nanobanana: NanobananSkillConfigFrontend;
    nanobananaEdit: NanobananEditSkillConfigFrontend;
    jarvisart: JarvisArtSkillConfigFrontend;
    websearch?: WebSearchSkillConfigFrontend;
    sora2: Sora2SkillConfigFrontend;
    lightroom?: LightroomSkillConfigFrontend;
};

type NanobananSkillConfig = {
    enabled: boolean;
    apiKey: string;
    baseUrl: string;
    defaultModel: "nano-banana" | "nano-banana-hd";
    defaultAspectRatio: string;
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
};

type NanobananEditSkillConfig = {
    enabled: boolean;
    apiKey: string;
    baseUrl: string;
    defaultModel: "nano-banana" | "nano-banana-hd";
    asyncMode: boolean;
    pollInterval: number;
    timeout: number;
};

type JarvisArtSkillConfig = {
    enabled: boolean;
    apiEndpoint: string;
    apiPort: number;
    modelName: string;
    apiKey: string;
};

type LightroomSkillConfig = {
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
};

type WebSearchSkillConfig = {
    enabled: boolean;
    apiKey: string;
    provider: string;
    defaultSearchType: string;
    defaultMaxResults: number;
    searchDepth: string;
    downloadImages: boolean;
    timeout: number;
};

type Sora2SkillConfig = {
    enabled: boolean;
    apiKey: string;
    baseUrl: string;
    defaultModel: "sora-2" | "sora-2-pro";
    defaultAspectRatio: "16:9" | "9:16";
    defaultDuration: "10" | "15" | "25";
    pollInterval: number;
    timeout: number;
    downloadProxy: string;
};

type Sora2SkillConfigFrontend = {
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

type WebSearchSkillConfigFrontend = {
    enabled: boolean;
    hasApiKey: boolean;
    provider: string;
    defaultSearchType: string;
    defaultMaxResults: number;
};

// Sora2 Progress Types
type Sora2ProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

type Sora2ProgressData = {
    toolUseId: string;
    taskId?: string;
    progress: number;
    status: Sora2ProgressStatus;
    message?: string;
    videoPath?: string;
    error?: string;
};

// Nanobanana Progress Types
type NanobananProgressStatus = 'submitting' | 'generating' | 'downloading' | 'completed' | 'failed';

type NanobananProgressData = {
    toolUseId: string;
    taskId?: string;
    progress: number;
    status: NanobananProgressStatus;
    message?: string;
    imagePath?: string;
    error?: string;
    model?: string;
};

// Lightroom Focus Types
type LightroomFocusResult = {
    success: boolean;
    message: string;
    photoPath?: string;
};

// Lightroom Server Control Types
type LightroomServerStatus = 'stopped' | 'starting' | 'running' | 'error';

type LightroomServerLog = {
    message: string;
    type: 'info' | 'error' | 'warn';
};

type LightroomServerStartResult = {
    success: boolean;
    error?: string;
};

type SkillsConfig = {
    nanobanana: NanobananSkillConfig;
    nanobananaEdit: NanobananEditSkillConfig;
    jarvisart: JarvisArtSkillConfig;
    websearch: WebSearchSkillConfig;
    sora2: Sora2SkillConfig;
    lightroom?: LightroomSkillConfig;
};

// Config Import Types
type ImportErrorType = 
    | 'FILE_NOT_FOUND'
    | 'FILE_TOO_LARGE'
    | 'INVALID_JSON'
    | 'VALIDATION_FAILED'
    | 'SAVE_FAILED'
    | 'USER_CANCELLED';

type ImportConfigResult = {
    success: boolean;
    error?: string;
    errorType?: ImportErrorType;
    imported?: {
        api: boolean;
        skills: boolean;
    };
    warnings?: string[];
};

type EventPayloadMapping = {
    statistics: Statistics;
    getStaticData: StaticData;
    "generate-session-title": string;
    "get-recent-cwds": string[];
    "select-directory": string | null;
    "select-image": string | null;
    "get-image-data": string | null;
    "get-api-config": { apiKey: string; baseURL: string; model: string; apiType?: "anthropic" } | null;
    "save-api-config": { success: boolean; error?: string };
    "check-api-config": { hasConfig: boolean; config: { apiKey: string; baseURL: string; model: string; apiType?: "anthropic" } | null };
    "get-skills-config": SkillsConfigFrontend;
    "get-skills-config-full": SkillsConfig;
    "save-skills-config": { success: boolean; error?: string };
    "refresh-skills-config": { success: boolean };
    "focus-lightroom-photo": LightroomFocusResult;
    "show-photo-in-folder": LightroomFocusResult;
    "lightroom-server:get-logs": Array<{timestamp: string; message: string; type: 'info' | 'error' | 'warn'}>;
    "lightroom-server:clear-logs": { success: boolean };
    // Environment Check
    "check-environment": PythonCheckResult;
    "install-python-homebrew": { success: boolean; error?: string };
    "open-external": { success: boolean };
    // Environment Setup Wizard (简化版)
    "env-check-pip-packages": PipCheckResult;
    "env-install-pip-packages": PipInstallResult;
    "env-should-show-wizard": boolean;
    "env-save-setup-state": { success: boolean };
    "env-load-setup-state": EnvSetupState | null;
    "get-app-version": string;
    // Config Import
    "import-config": ImportConfigResult;
}

// Python Check Result
interface PythonCheckResult {
    pythonAvailable: boolean;
    pythonVersion?: string;
    pipAvailable: boolean;
    pipVersion?: string;
    homebrewAvailable?: boolean;
    homebrewVersion?: string;
}

// Pip Package Check Types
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

// Pip Install Types
interface PipInstallResult {
    success: boolean;
    error?: string;
    results?: Array<{
        package: string;
        success: boolean;
        error?: string;
    }>;
}

// Install Progress Types
interface EnvInstallProgress {
    step: string;
    current: number;
    total: number;
    message: string;
    status: 'pending' | 'running' | 'success' | 'error';
    error?: string;
}

// Environment Setup State Types (简化版)
interface EnvSetupState {
    version: string;
    timestamp: number;
    pythonInstalled: boolean;
    pipPackagesInstalled: string[];
    skipped: boolean;
}

interface Window {
    electron: {
        // 平台信息
        platform: NodeJS.Platform;
        subscribeStatistics: (callback: (statistics: Statistics) => void) => UnsubscribeFunction;
        getStaticData: () => Promise<StaticData>;
        // Claude Agent IPC APIs
        sendClientEvent: (event: any) => void;
        onServerEvent: (callback: (event: any) => void) => UnsubscribeFunction;
        generateSessionTitle: (userInput: string | null) => Promise<string>;
        getRecentCwds: (limit?: number) => Promise<string[]>;
        selectDirectory: () => Promise<string | null>;
        selectImage: () => Promise<string | null>;
        getImageData: (imagePath: string) => Promise<string | null>;
        getApiConfig: () => Promise<{ apiKey: string; baseURL: string; model: string; apiType?: "anthropic" } | null>;
        saveApiConfig: (config: { apiKey: string; baseURL: string; model: string; apiType?: "anthropic" }) => Promise<{ success: boolean; error?: string }>;
        checkApiConfig: () => Promise<{ hasConfig: boolean; config: { apiKey: string; baseURL: string; model: string; apiType?: "anthropic" } | null }>;
        // Skills Config APIs
        getSkillsConfig: () => Promise<SkillsConfigFrontend>;
        getSkillsConfigFull: () => Promise<SkillsConfig>;
        saveSkillsConfig: (config: Partial<SkillsConfig>) => Promise<{ success: boolean; error?: string }>;
        refreshSkillsConfig: () => Promise<{ success: boolean }>;
        // Config Import API
        importConfig: () => Promise<ImportConfigResult>;
        // Lightroom Focus APIs
        focusLightroomPhoto: (photoPath: string) => Promise<LightroomFocusResult>;
        showPhotoInFolder: (photoPath: string) => Promise<LightroomFocusResult>;
        // Sora2 Progress APIs
        onSora2Progress: (callback: (data: Sora2ProgressData) => void) => UnsubscribeFunction;
        // Nanobanana Progress APIs
        onNanobananProgress: (callback: (data: NanobananProgressData) => void) => UnsubscribeFunction;
        // Nanobanana-Edit Progress APIs
        onNanobananEditProgress: (callback: (data: NanobananProgressData) => void) => UnsubscribeFunction;
        // Lightroom Server Control APIs
        lightroomServer?: {
            start: () => Promise<LightroomServerStartResult>;
            stop: () => Promise<void>;
            getStatus: () => Promise<LightroomServerStatus>;
            getLogs: () => Promise<Array<{timestamp: string; message: string; type: 'info' | 'error' | 'warn'}>>;
            clearLogs: () => Promise<{ success: boolean }>;
            onLog: (callback: (log: LightroomServerLog) => void) => UnsubscribeFunction;
            onStatusChange: (callback: (status: LightroomServerStatus) => void) => UnsubscribeFunction;
        };
        // Environment Check APIs
        checkEnvironment: () => Promise<PythonCheckResult>;
        installPythonWithHomebrew: () => Promise<{ success: boolean; error?: string }>;
        openExternal: (url: string) => Promise<{ success: boolean }>;
        // Environment Setup Wizard APIs (简化版)
        envSetup: {
            checkEnvironment: () => Promise<PythonCheckResult>;
            installPythonHomebrew: () => Promise<{ success: boolean; error?: string }>;
            openExternal: (url: string) => Promise<{ success: boolean }>;
            checkPipPackages: () => Promise<PipCheckResult>;
            installPipPackages: (packages: string[]) => Promise<PipInstallResult>;
            shouldShowWizard: () => Promise<boolean>;
            saveState: (state: EnvSetupState) => Promise<{ success: boolean }>;
            loadState: () => Promise<EnvSetupState | null>;
            onProgress: (callback: (progress: EnvInstallProgress) => void) => () => void;
        };
        // App Version
        appVersion: string;
    }
}
