import { app, BrowserView, BrowserWindow, Menu, dialog, ipcMain, net, protocol } from 'electron'
import { autoUpdater } from 'electron-updater'
import { join, basename, dirname, extname } from 'path'
import { pathToFileURL } from 'url'
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, renameSync, copyFileSync, unlinkSync } from 'fs'
import type { AppSettings, DestFolder, FileItem, MoveResult } from '../shared/types'

import type { UpdateState } from '../shared/types'

let updateStatus: UpdateState = { phase: 'disabled', message: 'Disponible dans la version installée.' }

function publishUpdate(phase: UpdateState['phase'], message: string): void {
  updateStatus = { phase, message: 'Order File ' + app.getVersion() + ' · ' + message }
  mainWindow?.webContents.send('update:changed', updateStatus)
}

async function checkUpdates(): Promise<void> {
  if (!app.isPackaged || !['idle', 'error'].includes(updateStatus.phase)) return
  publishUpdate('checking', 'Recherche sur GitHub…')
  try {
    const result = await autoUpdater.checkForUpdates()
    await result?.downloadPromise
  } catch {
    publishUpdate('error', 'Mise à jour impossible. Vérifie ta connexion et réessaie.')
  }
}

function startUpdates(): void {
  if (!app.isPackaged) return
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.on('error', () => publishUpdate('error', 'Mise à jour impossible. Réessaie dans un instant.'))
  autoUpdater.on('update-not-available', () => publishUpdate('idle', 'À jour'))
  autoUpdater.on('update-available', info => publishUpdate('downloading', 'Téléchargement de la version ' + info.version + '…'))
  autoUpdater.on('update-downloaded', info => publishUpdate('ready', 'Version ' + info.version + ' prête à installer'))
  ipcMain.handle('update:install', () => {
    if (updateStatus.phase !== 'ready') return
    publishUpdate('installing', 'Redémarrage…')
    autoUpdater.quitAndInstall(true, true)
  })
  publishUpdate('idle', 'Recherche sur GitHub…')
  setInterval(checkUpdates, 6 * 60 * 60 * 1000)
  void checkUpdates()
}

const defaultSettings: AppSettings = {
  sourcePath: '',
  outputPath: '',
  prefixDate: true,
  dateSource: 'created',
  includeSubfolders: false
}

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function loadSettings(): AppSettings {
  try {
    const path = settingsPath()
    if (!existsSync(path)) {
      return { ...defaultSettings }
    }
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<AppSettings>
    return { ...defaultSettings, ...parsed }
  } catch {
    return { ...defaultSettings }
  }
}

function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const next = { ...loadSettings(), ...partial }
  const path = settingsPath()
  const dir = dirname(path)
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  writeFileSync(path, JSON.stringify(next, null, 2), 'utf8')
  return next
}

function formatPrefix(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}_${m}_${d}`
}

function previewUrlFor(filePath: string): string {
  return `localfile://pdf/${Buffer.from(filePath, 'utf8').toString('base64url')}`
}

function collectFilesFrom(dir: string, recursive: boolean, acc: FileItem[]): void {
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (recursive) {
        collectFilesFrom(full, true, acc)
      }
      continue
    }
    if (!entry.isFile() || extname(entry.name).toLowerCase() !== '.pdf') {
      continue
    }

    const stats = statSync(full)
    const created = stats.birthtime && !Number.isNaN(stats.birthtime.getTime()) ? stats.birthtime : stats.mtime
    const ext = extname(entry.name)
    acc.push({
      path: full,
      name: entry.name,
      ext,
      size: stats.size,
      createdAt: created.toISOString(),
      createdPrefix: formatPrefix(created),
      previewUrl: previewUrlFor(full)
    })
  }
}

function collectFiles(dir: string, recursive: boolean): FileItem[] {
  if (!dir || !existsSync(dir)) {
    return []
  }
  const acc: FileItem[] = []
  collectFilesFrom(dir, recursive, acc)
  acc.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }))
  return acc
}

function listDestFolders(outputPath: string): DestFolder[] {
  if (!outputPath || !existsSync(outputPath)) {
    return []
  }

  return readdirSync(outputPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      path: join(outputPath, entry.name)
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }))
}

function sanitizeBaseName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
}

function uniqueDestPath(folder: string, fileName: string): string {
  const ext = extname(fileName)
  const base = basename(fileName, ext)
  let dest = join(folder, fileName)
  let i = 2
  while (existsSync(dest)) {
    dest = join(folder, `${base}_${i}${ext}`)
    i += 1
  }
  return dest
}

function applyMove(sourcePath: string, destPath: string): MoveResult {
  try {
    renameSync(sourcePath, destPath)
    return { ok: true, destPath }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EXDEV') {
      try {
        copyFileSync(sourcePath, destPath)
        unlinkSync(sourcePath)
        return { ok: true, destPath }
      } catch (copyError) {
        return { ok: false, error: (copyError as Error).message }
      }
    }
    return { ok: false, error: (error as Error).message }
  }
}

async function moveFile(sourcePath: string, destFolder: string, fileName: string): Promise<MoveResult> {
  if (!existsSync(sourcePath)) {
    return { ok: false, error: 'Le fichier source n’existe plus.' }
  }
  if (!existsSync(destFolder)) {
    return { ok: false, error: 'Le dossier de destination n’existe pas.' }
  }

  let destPath = join(destFolder, fileName)
  if (sourcePath.toLowerCase() === destPath.toLowerCase()) {
    return { ok: false, error: 'Ce fichier est déjà à cet emplacement.' }
  }
  if (existsSync(destPath)) {
    const choice = await (mainWindow
      ? dialog.showMessageBox(mainWindow, {
          type: 'question',
          buttons: ['Remplacer', 'Garder les deux', 'Annuler'],
          defaultId: 1,
          cancelId: 2,
          noLink: true,
          title: 'Fichier déjà existant',
          message: `« ${fileName} » existe déjà dans ce dossier.`,
          detail: 'Remplacer écrase l’ancien fichier. Garder les deux ajoute _2, _3… au nom.'
        })
      : dialog.showMessageBox({
          type: 'question',
          buttons: ['Remplacer', 'Garder les deux', 'Annuler'],
          defaultId: 1,
          cancelId: 2,
          noLink: true,
          title: 'Fichier déjà existant',
          message: `« ${fileName} » existe déjà dans ce dossier.`,
          detail: 'Remplacer écrase l’ancien fichier. Garder les deux ajoute _2, _3… au nom.'
        }))

    if (choice.response === 2) {
      return { ok: false, cancelled: true }
    }
    if (choice.response === 1) {
      destPath = uniqueDestPath(destFolder, fileName)
    }
  }

  return applyMove(sourcePath, destPath)
}

let mainWindow: BrowserWindow | null = null
let pdfView: BrowserView | null = null

function layoutPdfView(): void {
  if (!mainWindow || !pdfView || !mainWindow.getBrowserViews().includes(pdfView)) {
    return
  }
  const [width, height] = mainWindow.getContentSize()
  const sidebar = 300
  const nameBar = 68
  pdfView.setBounds({
    x: 0,
    y: 0,
    width: Math.max(0, width - sidebar),
    height: Math.max(0, height - nameBar)
  })
}

function showPdf(url: string): void {
  if (!mainWindow) {
    return
  }
  if (!pdfView) {
    pdfView = new BrowserView({
      webPreferences: {
        plugins: true
      }
    })
    pdfView.setBackgroundColor('#1c1c1c')
    mainWindow.on('resize', layoutPdfView)
  }
  if (!mainWindow.getBrowserViews().includes(pdfView)) {
    mainWindow.addBrowserView(pdfView)
  }
  layoutPdfView()
  const current = pdfView.webContents.getURL().split('#')[0]
  const next = url.split('#')[0]
  if (current !== next) {
    void pdfView.webContents.loadURL(url).then(() => {
      mainWindow?.webContents.focus()
    })
  }
}

function hidePdf(): void {
  if (mainWindow && pdfView && mainWindow.getBrowserViews().includes(pdfView)) {
    mainWindow.removeBrowserView(pdfView)
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    title: 'Order File',
    autoHideMenuBar: true,
    backgroundColor: '#111111',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true
    }
  })

  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null
      pdfView = null
    }
  })

  window.once('ready-to-show', () => {
    window.show()
    window.focus()
    window.moveTop()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'localfile',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true
    }
  }
])

app.setName('Order File')
Menu.setApplicationMenu(null)

app.whenReady().then(() => {
  protocol.handle('localfile', (request) => {
    try {
      const encoded = new URL(request.url).pathname.replace(/^\/+/, '')
      const filePath = Buffer.from(encoded, 'base64url').toString('utf8')
      if (!existsSync(filePath) || extname(filePath).toLowerCase() !== '.pdf') {
        return new Response('Not found', { status: 404 })
      }
      return net.fetch(pathToFileURL(filePath).toString())
    } catch {
      return new Response('Bad request', { status: 400 })
    }
  })

  ipcMain.handle('settings:get', () => {
    return { settings: loadSettings(), settingsFile: settingsPath() }
  })

  ipcMain.handle('settings:save', (_event, partial: Partial<AppSettings>) => {
    return saveSettings(partial)
  })

  ipcMain.handle('dialog:pickFolder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) {
      return null
    }
    return result.filePaths[0]
  })

  ipcMain.handle('files:list', (_event, sourcePath: string, includeSubfolders: boolean) => {
    return collectFiles(sourcePath, includeSubfolders)
  })

  ipcMain.handle('folders:list', (_event, outputPath: string) => {
    return listDestFolders(outputPath)
  })

  ipcMain.handle('folders:create', (_event, outputPath: string, name: string) => {
    const safe = name.trim()
    if (!outputPath || outputPath !== loadSettings().outputPath) {
      return { ok: false, error: 'Choisis un dossier de sortie dans les paramètres.' }
    }
    if (!safe || safe.length > 255 || safe !== sanitizeBaseName(safe) || safe.endsWith('.') ||
        /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(safe)) {
      return { ok: false, error: 'Nom de dossier invalide.' }
    }
    try {
      mkdirSync(join(outputPath, safe))
      return { ok: true, folders: listDestFolders(outputPath) }
    } catch (error) {
      return { ok: false, error: (error as NodeJS.ErrnoException).code === 'EEXIST'
        ? 'Ce nom existe déjà.' : 'Création impossible. Vérifie le chemin et les droits d’accès.' }
    }
  })

  ipcMain.handle(
    'file:move',
    async (_event, payload: { sourcePath: string; destFolder: string; newName: string; prefixDate: boolean; createdPrefix: string }) => {
      const ext = extname(payload.sourcePath) || '.pdf'
      let raw = payload.newName.trim()
      if (raw.toLowerCase().endsWith(ext.toLowerCase())) {
        raw = raw.slice(0, -ext.length)
      }
      raw = sanitizeBaseName(raw)
      if (!raw) {
        return { ok: false, error: 'Le nom du fichier est vide.' }
      }
      const fileName = payload.prefixDate ? `${payload.createdPrefix}_${raw}${ext}` : `${raw}${ext}`
      return await moveFile(payload.sourcePath, payload.destFolder, fileName)
    }
  )

  ipcMain.handle('pdf:show', (_event, url: string) => {
    showPdf(url)
  })

  ipcMain.handle('pdf:hide', () => {
    hidePdf()
  })

  ipcMain.handle('update:status', () => updateStatus)
  ipcMain.handle('update:check', checkUpdates)
  startUpdates()

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
