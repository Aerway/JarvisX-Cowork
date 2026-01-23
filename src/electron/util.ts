import { app, ipcMain, WebContents, WebFrameMain } from "electron";
import { getUIPath } from "./pathResolver.js";
import { pathToFileURL } from "url";
import { join } from "path";
export const DEV_PORT = 5173;

// Checks if you are in development mode
export function isDev(): boolean {
    return process.env.NODE_ENV == "development";
}

// Making IPC Typesafe
export function ipcMainHandle<Key extends keyof EventPayloadMapping>(key: Key, handler: (...args: any[]) => EventPayloadMapping[Key] | Promise<EventPayloadMapping[Key]>) {
    ipcMain.handle(key, (event, ...args) => {
        if (event.senderFrame) validateEventFrame(event.senderFrame);

        return handler(event, ...args)
    });
}

export function ipcWebContentsSend<Key extends keyof EventPayloadMapping>(key: Key, webContents: WebContents, payload: EventPayloadMapping[Key]) {
    webContents.send(key, payload);
}

export function validateEventFrame(frame: WebFrameMain) {
    if (isDev() && new URL(frame.url).host === `localhost:${DEV_PORT}`) return;

    if (frame.url !== pathToFileURL(getUIPath()).toString()) throw new Error("Malicious event");
}

// ==================== 脚本路径工具函数 ====================

/**
 * 获取脚本基础路径
 * 处理 asar 打包后的路径差异：
 * - 开发环境: 返回项目根目录
 * - 打包后: 返回 app.asar.unpacked 路径（因为 Python 无法读取 asar 归档）
 */
export function getScriptsBasePath(): string {
    const appPath = app.getAppPath();
    
    // 如果是 asar 打包的应用，使用 asar.unpacked 路径
    if (appPath.includes("app.asar")) {
        return appPath.replace("app.asar", "app.asar.unpacked");
    }
    
    // 开发环境直接返回
    return appPath;
}

/**
 * 获取指定技能脚本的完整路径
 * @param skillName 技能名称（目录名），如 "WebSearch", "Nanobanana"
 * @param scriptFile 脚本文件名，默认为 "inference.py"
 * @param subPath 可选的子路径，如 "clients"
 */
export function getSkillScriptPath(
    skillName: string, 
    scriptFile: string = "inference.py",
    subPath?: string
): string {
    const basePath = getScriptsBasePath();
    if (subPath) {
        return join(basePath, "scripts", skillName, subPath, scriptFile);
    }
    return join(basePath, "scripts", skillName, scriptFile);
}

/**
 * 获取技能脚本的工作目录
 * @param skillName 技能名称
 * @param subPath 可选的子路径
 */
export function getSkillScriptCwd(skillName: string, subPath?: string): string {
    const basePath = getScriptsBasePath();
    if (subPath) {
        return join(basePath, "scripts", skillName, subPath);
    }
    return join(basePath, "scripts", skillName);
}
