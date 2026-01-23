import electron from "electron";

electron.contextBridge.exposeInMainWorld("electron", {
    // 平台信息
    platform: process.platform as NodeJS.Platform,
    subscribeStatistics: (callback) =>
        ipcOn("statistics", stats => {
            callback(stats);
        }),
    getStaticData: () => ipcInvoke("getStaticData"),
    
    // Claude Agent IPC APIs
    sendClientEvent: (event: any) => {
        electron.ipcRenderer.send("client-event", event);
    },
    onServerEvent: (callback: (event: any) => void) => {
        const cb = (_: Electron.IpcRendererEvent, payload: string) => {
            try {
                const event = JSON.parse(payload);
                callback(event);
            } catch (error) {
                console.error("Failed to parse server event:", error);
            }
        };
        electron.ipcRenderer.on("server-event", cb);
        return () => electron.ipcRenderer.off("server-event", cb);
    },
    generateSessionTitle: (userInput: string | null) => 
        ipcInvoke("generate-session-title", userInput),
    getRecentCwds: (limit?: number) => 
        ipcInvoke("get-recent-cwds", limit),
    selectDirectory: () => 
        ipcInvoke("select-directory"),
    selectImage: () => 
        ipcInvoke("select-image"),
    getImageData: (imagePath: string) =>
        ipcInvoke("get-image-data", imagePath),
    getApiConfig: () => 
        ipcInvoke("get-api-config"),
    saveApiConfig: (config: any) => 
        ipcInvoke("save-api-config", config),
    checkApiConfig: () =>
        ipcInvoke("check-api-config"),
    
    // Skills Config APIs
    getSkillsConfig: () =>
        ipcInvoke("get-skills-config"),
    getSkillsConfigFull: () =>
        ipcInvoke("get-skills-config-full"),
    saveSkillsConfig: (config: any) =>
        ipcInvoke("save-skills-config", config),
    refreshSkillsConfig: () =>
        ipcInvoke("refresh-skills-config"),
    
    // Config Import API
    importConfig: () =>
        ipcInvoke("import-config"),
    
    // Lightroom Focus APIs
    focusLightroomPhoto: (photoPath: string) =>
        ipcInvoke("focus-lightroom-photo", photoPath),
    showPhotoInFolder: (photoPath: string) =>
        ipcInvoke("show-photo-in-folder", photoPath),
    
    // Sora2 Progress APIs
    onSora2Progress: (callback: (data: any) => void) => {
        const cb = (_: Electron.IpcRendererEvent, data: any) => callback(data);
        electron.ipcRenderer.on("sora2-progress", cb);
        return () => electron.ipcRenderer.off("sora2-progress", cb);
    },
    
    // Nanobanana Progress APIs
    onNanobananProgress: (callback: (data: any) => void) => {
        const cb = (_: Electron.IpcRendererEvent, data: any) => callback(data);
        electron.ipcRenderer.on("nanobanana-progress", cb);
        return () => electron.ipcRenderer.off("nanobanana-progress", cb);
    },
    
    // Nanobanana-Edit Progress APIs
    onNanobananEditProgress: (callback: (data: any) => void) => {
        const cb = (_: Electron.IpcRendererEvent, data: any) => callback(data);
        electron.ipcRenderer.on("nanobanana-edit-progress", cb);
        return () => electron.ipcRenderer.off("nanobanana-edit-progress", cb);
    },

    // Environment Check APIs
    checkEnvironment: () =>
        ipcInvoke("check-environment" as any),
    installPythonWithHomebrew: () =>
        ipcInvoke("install-python-homebrew" as any),
    openExternal: (url: string) =>
        electron.ipcRenderer.invoke("open-external", url),
    
    // Environment Setup Wizard APIs (简化版，移除 Conda)
    envSetup: {
        checkEnvironment: async () => {
            console.log('[Preload] checkEnvironment called');
            const result = await ipcInvoke("check-environment" as any);
            console.log('[Preload] checkEnvironment result:', result);
            return result;
        },
        installPythonHomebrew: () =>
            ipcInvoke("install-python-homebrew" as any),
        openExternal: (url: string) =>
            electron.ipcRenderer.invoke("open-external", url),
        checkPipPackages: () =>
            ipcInvoke("env-check-pip-packages" as any),
        installPipPackages: (packages: string[]) =>
            ipcInvoke("env-install-pip-packages" as any, packages),
        shouldShowWizard: () =>
            ipcInvoke("env-should-show-wizard" as any),
        saveState: (state: any) =>
            ipcInvoke("env-save-setup-state" as any, state),
        loadState: () =>
            ipcInvoke("env-load-setup-state" as any),
        onProgress: (callback: (progress: any) => void) => {
            const cb = (_: Electron.IpcRendererEvent, progress: any) => callback(progress);
            electron.ipcRenderer.on("env-setup-progress", cb);
            return () => electron.ipcRenderer.off("env-setup-progress", cb);
        }
    },
    
    // App Version
    appVersion: electron.ipcRenderer.sendSync("get-app-version"),

    // Lightroom Server Control APIs
    lightroomServer: {
        start: () => ipcInvoke("lightroom-server:start" as any),
        stop: () => ipcInvoke("lightroom-server:stop" as any),
        getStatus: () => ipcInvoke("lightroom-server:status" as any),
        getLogs: () => ipcInvoke("lightroom-server:get-logs" as any),
        clearLogs: () => ipcInvoke("lightroom-server:clear-logs" as any),
        onLog: (callback: (log: any) => void) => {
            const cb = (_: Electron.IpcRendererEvent, log: any) => callback(log);
            electron.ipcRenderer.on("lightroom-server:log", cb);
            return () => electron.ipcRenderer.off("lightroom-server:log", cb);
        },
        onStatusChange: (callback: (status: any) => void) => {
            const cb = (_: Electron.IpcRendererEvent, status: any) => callback(status);
            electron.ipcRenderer.on("lightroom-server:status-change", cb);
            return () => electron.ipcRenderer.off("lightroom-server:status-change", cb);
        }
    }
} satisfies Window['electron'])

function ipcInvoke<Key extends keyof EventPayloadMapping>(key: Key, ...args: any[]): Promise<EventPayloadMapping[Key]> {
    return electron.ipcRenderer.invoke(key, ...args);
}

function ipcOn<Key extends keyof EventPayloadMapping>(key: Key, callback: (payload: EventPayloadMapping[Key]) => void) {
    const cb = (_: Electron.IpcRendererEvent, payload: any) => callback(payload)
    electron.ipcRenderer.on(key, cb);
    return () => electron.ipcRenderer.off(key, cb)
}
