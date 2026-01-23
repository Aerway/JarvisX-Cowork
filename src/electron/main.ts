import { app, BrowserWindow, ipcMain, dialog, globalShortcut, Menu, protocol, net } from "electron"
import { execSync } from "child_process";
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from "fs";
import { join } from "path";
import { ipcMainHandle, isDev, DEV_PORT } from "./util.js";
import { getPreloadPath, getUIPath, getIconPath } from "./pathResolver.js";
import { getStaticData, pollResources, stopPolling } from "./test.js";
import { handleClientEvent, sessions, cleanupAllSessions, registerLightroomServerHandlers } from "./ipc-handlers.js";
import { generateSessionTitle } from "./libs/util.js";
import { saveApiConfig } from "./libs/config-store.js";
import { getCurrentApiConfig } from "./libs/claude-settings.js";
import { getSkillsConfigForFrontend, saveSkillsConfig, loadSkillsConfig, clearConfigCache, getLightroomConfig } from "./libs/skills-config.js";
import { importConfigFromFile } from "./libs/config-import.js";
import { focusPhotoInLightroom, showPhotoInFolder } from "./libs/lightroom-focus.js";
import { initLightroomServerManager, getLightroomServerManager } from "./libs/lightroom-server-manager.js";
import { 
    checkEnvironment, 
    installPythonWithHomebrew,
    checkPipPackages,
    installPipPackages,
    shouldShowEnvSetupWizard,
    saveEnvSetupState,
    loadEnvSetupState,
    type EnvSetupState
} from "./libs/environment-check.js";
import type { ClientEvent } from "./types.js";
import "./libs/claude-settings.js";

let cleanupComplete = false;
let mainWindow: BrowserWindow | null = null;

function killViteDevServer(): void {
    if (!isDev()) return;
    try {
        if (process.platform === 'win32') {
            execSync(`for /f "tokens=5" %a in ('netstat -ano ^| findstr :${DEV_PORT}') do taskkill /PID %a /F`, { stdio: 'ignore', shell: 'cmd.exe' });
        } else {
            execSync(`lsof -ti:${DEV_PORT} | xargs kill -9 2>/dev/null || true`, { stdio: 'ignore' });
        }
    } catch {
        // Process may already be dead
    }
}

async function cleanup(): Promise<void> {
    if (cleanupComplete) return;
    cleanupComplete = true;

    globalShortcut.unregisterAll();
    stopPolling();
    cleanupAllSessions();

    // 停止 Lightroom 服务器
    const lightroomManager = getLightroomServerManager();
    if (lightroomManager) {
        await lightroomManager.stopServer();
    }

    killViteDevServer();
}

function handleSignal(): void {
    cleanup();
    app.quit();
}

// ==================== 用户数据迁移 ====================
const OLD_APP_NAME = "Agent Cowork";
const MIGRATION_FILES = ["sessions.db", "skills.config.json"];

/**
 * 从旧应用目录迁移用户数据到新目录
 * 迁移文件：sessions.db, skills.config.json
 */
function migrateUserData(): void {
    try {
        const newUserData = app.getPath("userData");
        const oldUserData = join(app.getPath("appData"), OLD_APP_NAME);
        const migratedFlag = join(newUserData, ".migrated");

        // 检查是否已迁移或旧目录不存在
        if (existsSync(migratedFlag)) {
            console.log("[Migration] Already migrated, skipping...");
            return;
        }

        if (!existsSync(oldUserData)) {
            console.log("[Migration] Old user data directory not found, skipping...");
            return;
        }

        console.log(`[Migration] Migrating user data from "${oldUserData}" to "${newUserData}"...`);

        // 确保新目录存在
        if (!existsSync(newUserData)) {
            mkdirSync(newUserData, { recursive: true });
        }

        // 迁移指定文件
        let migratedCount = 0;
        for (const file of MIGRATION_FILES) {
            const oldPath = join(oldUserData, file);
            const newPath = join(newUserData, file);

            if (existsSync(oldPath) && !existsSync(newPath)) {
                try {
                    copyFileSync(oldPath, newPath);
                    console.log(`[Migration] Migrated: ${file}`);
                    migratedCount++;
                } catch (err) {
                    console.error(`[Migration] Failed to migrate ${file}:`, err);
                }
            }
        }

        // 创建迁移标记文件
        writeFileSync(migratedFlag, new Date().toISOString());
        console.log(`[Migration] Migration completed. ${migratedCount} file(s) migrated.`);
    } catch (error) {
        // 迁移失败不阻断启动
        console.error("[Migration] Migration failed:", error);
    }
}

// Register custom protocol for local file access
protocol.registerSchemesAsPrivileged([{
    scheme: 'local-file',
    privileges: {
        secure: true,
        supportFetchAPI: true,
        bypassCSP: true,
        stream: true
    }
}]);

// Initialize everything when app is ready
app.on("ready", () => {
    // 执行用户数据迁移（从旧版 Agent Cowork 迁移到 JarvisX-Cowork）
    migrateUserData();

    Menu.setApplicationMenu(null);
    
    // Register local-file protocol handler
    protocol.handle('local-file', (request) => {
        const filePath = decodeURIComponent(request.url.replace('local-file://', ''));
        return net.fetch(`file://${filePath}`);
    });
    
    // Setup event handlers
    app.on("before-quit", cleanup);
    app.on("will-quit", cleanup);
    app.on("window-all-closed", () => {
        cleanup();
        app.quit();
    });

    process.on("SIGTERM", handleSignal);
    process.on("SIGINT", handleSignal);
    // SIGHUP is not supported on Windows
    if (process.platform !== 'win32') {
        process.on("SIGHUP", handleSignal);
    }

    // Create main window with platform-specific options
    const windowOptions: Electron.BrowserWindowConstructorOptions = {
        width: 1200,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        webPreferences: {
            preload: getPreloadPath(),
        },
        icon: getIconPath(),
        backgroundColor: "#FAF9F6",
        // macOS-specific options
        ...(process.platform === 'darwin' && {
            titleBarStyle: "hiddenInset" as const,
            trafficLightPosition: { x: 15, y: 18 }
        })
    };

    mainWindow = new BrowserWindow(windowOptions);

    if (isDev()) {
        mainWindow.loadURL(`http://localhost:${DEV_PORT}`);
        // DevTools 可通过 Cmd+Option+I 手动打开
    } else {
        mainWindow.loadFile(getUIPath());
    }

    globalShortcut.register('CommandOrControl+Q', () => {
        cleanup();
        app.quit();
    });

    pollResources(mainWindow);

    // 初始化 Lightroom 服务器管理器
    const lightroomConfig = getLightroomConfig();
    initLightroomServerManager(lightroomConfig, mainWindow);

    // 注册 Lightroom 服务器控制 IPC handlers
    registerLightroomServerHandlers();

    // 同步返回应用版本（用于 preload 中的 sendSync）
    ipcMain.on("get-app-version", (event) => {
        event.returnValue = app.getVersion();
    });

    ipcMainHandle("getStaticData", () => {
        return getStaticData();
    });

    // Handle client events
    ipcMain.on("client-event", (_: any, event: ClientEvent) => {
        handleClientEvent(event);
    });

    // Handle session title generation
    ipcMainHandle("generate-session-title", async (_: any, userInput: string | null) => {
        return await generateSessionTitle(userInput);
    });

    // Handle recent cwds request
    ipcMainHandle("get-recent-cwds", (_: any, limit?: number) => {
        const boundedLimit = limit ? Math.min(Math.max(limit, 1), 20) : 8;
        return sessions.listRecentCwds(boundedLimit);
    });

    // Handle directory selection
    ipcMainHandle("select-directory", async () => {
        const result = await dialog.showOpenDialog(mainWindow!, {
            properties: ['openDirectory']
        });

        if (result.canceled) {
            return null;
        }

        return result.filePaths[0];
    });

    // Handle image file selection for JarvisArt
    ipcMainHandle("select-image", async () => {
        const result = await dialog.showOpenDialog(mainWindow!, {
            properties: ['openFile'],
            filters: [
                { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'] }
            ]
        });

        if (result.canceled) {
            return null;
        }

        return result.filePaths[0];
    });

    // Handle image data request (convert to base64)
    ipcMainHandle("get-image-data", async (_: any, imagePath: string) => {
        console.log('[get-image-data] Received imagePath:', imagePath);
        
        if (!imagePath || typeof imagePath !== 'string') {
            console.error('[get-image-data] Invalid imagePath:', imagePath);
            return null;
        }
        
        try {
            const fs = await import('fs/promises');
            const path = await import('path');
            
            // Check if file exists
            try {
                await fs.access(imagePath);
            } catch {
                console.error('[get-image-data] File does not exist:', imagePath);
                return null;
            }
            
            const imageBuffer = await fs.readFile(imagePath);
            console.log('[get-image-data] Read file, size:', imageBuffer.length);
            
            const base64 = imageBuffer.toString('base64');
            const ext = path.extname(imagePath).slice(1).toLowerCase() || 'jpg';
            const mimeType = ext === 'png' ? 'image/png' : 
                           ext === 'gif' ? 'image/gif' :
                           ext === 'webp' ? 'image/webp' :
                           ext === 'bmp' ? 'image/bmp' : 'image/jpeg';
            
            const dataUrl = `data:${mimeType};base64,${base64}`;
            console.log('[get-image-data] Generated data URL, length:', dataUrl.length, 'mimeType:', mimeType);
            
            return dataUrl;
        } catch (error) {
            console.error('[get-image-data] Failed to read image:', error);
            return null;
        }
    });

    // Handle API config
    ipcMainHandle("get-api-config", () => {
        return getCurrentApiConfig();
    });

    ipcMainHandle("check-api-config", () => {
        const config = getCurrentApiConfig();
        return { hasConfig: config !== null, config };
    });

    ipcMainHandle("save-api-config", (_: any, config: any) => {
        try {
            saveApiConfig(config);
            return { success: true };
        } catch (error) {
            return { 
                success: false, 
                error: error instanceof Error ? error.message : String(error) 
            };
        }
    });

    // ==================== Skills Config IPC Handlers ====================

    // 获取 Skills 配置（用于前端显示，隐藏敏感信息）
    ipcMainHandle("get-skills-config", () => {
        return getSkillsConfigForFrontend();
    });

    // 获取完整 Skills 配置（包含敏感信息，用于设置界面）
    ipcMainHandle("get-skills-config-full", () => {
        return loadSkillsConfig();
    });

    // 保存 Skills 配置
    ipcMainHandle("save-skills-config", (_: any, config: any) => {
        try {
            saveSkillsConfig(config);
            clearConfigCache();

            // 如果 Lightroom 配置发生变化，更新配置而不是重新创建实例
            if (config.lightroom) {
                const manager = getLightroomServerManager();
                if (manager) {
                    const newLightroomConfig = getLightroomConfig();
                    manager.updateConfig(newLightroomConfig);
                    console.log('[main] Lightroom 配置已更新');
                } else if (mainWindow) {
                    // 如果管理器不存在，才创建新实例
                    const newLightroomConfig = getLightroomConfig();
                    initLightroomServerManager(newLightroomConfig, mainWindow);
                    console.log('[main] Lightroom 服务器管理器已初始化');
                }
            }

            return { success: true };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    });

    // 刷新 Skills 配置缓存
    ipcMainHandle("refresh-skills-config", () => {
        clearConfigCache();
        return { success: true };
    });

    // ==================== Config Import IPC Handler ====================

    // 从 JSON 文件导入配置
    ipcMainHandle("import-config", async () => {
        return await importConfigFromFile();
    });

    // ==================== Lightroom Server Logs IPC Handlers ====================

    // 获取 Lightroom 服务器日志
    ipcMainHandle("lightroom-server:get-logs", () => {
        const manager = getLightroomServerManager();
        return manager ? manager.getLogs() : [];
    });

    // 清空 Lightroom 服务器日志
    ipcMainHandle("lightroom-server:clear-logs", () => {
        const manager = getLightroomServerManager();
        if (manager) {
            manager.clearLogs();
        }
        return { success: true };
    });

    // ==================== Lightroom Focus IPC Handlers ====================

    // 在 Lightroom 中定位图片
    ipcMainHandle("focus-lightroom-photo", async (_: any, photoPath: string) => {
        return await focusPhotoInLightroom(photoPath);
    });

    // 在文件夹中显示图片（降级方案）
    ipcMainHandle("show-photo-in-folder", async (_: any, photoPath: string) => {
        return await showPhotoInFolder(photoPath);
    });

    // ==================== Environment Check IPC Handlers ====================

    // 检测环境依赖
    ipcMainHandle("check-environment", async () => {
        return await checkEnvironment();
    });

    // 使用 Homebrew 安装 Python
    ipcMainHandle("install-python-homebrew", async () => {
        return await installPythonWithHomebrew();
    });

    // 打开外部链接
    ipcMainHandle("open-external", async (_: any, url: string) => {
        const { shell } = await import("electron");
        await shell.openExternal(url);
        return { success: true };
    });

    // ==================== Environment Setup Wizard IPC Handlers ====================

    // 检测 pip 包安装状态
    ipcMainHandle("env-check-pip-packages", async () => {
        return await checkPipPackages((progress) => {
            // 向渲染进程发送进度
            if (mainWindow) {
                mainWindow.webContents.send("env-setup-progress", progress);
            }
        });
    });

    // 安装 pip 包
    ipcMainHandle("env-install-pip-packages", async (event: any, packages: string[]) => {
        return await installPipPackages(packages, (progress) => {
            if (mainWindow) {
                mainWindow.webContents.send("env-setup-progress", progress);
            }
        });
    });

    // 检查是否应该显示环境设置向导
    ipcMainHandle("env-should-show-wizard", async () => {
        return await shouldShowEnvSetupWizard();
    });

    // 保存环境设置状态
    ipcMainHandle("env-save-setup-state", async (_: any, state: EnvSetupState) => {
        saveEnvSetupState(state);
        return { success: true };
    });

    // 加载环境设置状态
    ipcMainHandle("env-load-setup-state", async () => {
        return loadEnvSetupState();
    });

    // 获取应用版本
    ipcMainHandle("get-app-version", () => {
        return app.getVersion();
    });
})
