import { contextBridge, ipcRenderer } from 'electron'
import type { AppSettings, DestFolder, FileItem, MoveResult } from '../shared/types'

export type SettingsPayload = {
  settings: AppSettings
  settingsFile: string
}

const api = {
  getSettings: (): Promise<SettingsPayload> => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:save', partial),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder'),
  listFiles: (sourcePath: string, includeSubfolders: boolean): Promise<FileItem[]> =>
    ipcRenderer.invoke('files:list', sourcePath, includeSubfolders),
  listFolders: (outputPath: string): Promise<DestFolder[]> => ipcRenderer.invoke('folders:list', outputPath),
  createFolder: (
    outputPath: string,
    name: string
  ): Promise<{ ok: boolean; error?: string; folders?: DestFolder[] }> =>
    ipcRenderer.invoke('folders:create', outputPath, name),
  moveFile: (payload: {
    sourcePath: string
    destFolder: string
    newName: string
    prefixDate: boolean
    createdPrefix: string
  }): Promise<MoveResult> => ipcRenderer.invoke('file:move', payload),
  showPdf: (url: string): Promise<void> => ipcRenderer.invoke('pdf:show', url),
  hidePdf: (): Promise<void> => ipcRenderer.invoke('pdf:hide'),
  updateStatus: (): Promise<string> => ipcRenderer.invoke('update:status')
}

contextBridge.exposeInMainWorld('api', api)

declare global {
  interface Window {
    api: typeof api
  }
}
