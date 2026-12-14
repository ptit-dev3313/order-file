import type { AppSettings, DestFolder, FileItem, UpdateState } from '@shared/types'

const emptyEl = document.querySelector('#empty') as HTMLDivElement
const newNameEl = document.querySelector('#new-name') as HTMLInputElement
const datePrefixEl = document.querySelector('#date-prefix') as HTMLSpanElement
const progressLabelEl = document.querySelector('#progress-label') as HTMLSpanElement
const prevEl = document.querySelector('#prev') as HTMLButtonElement
const nextEl = document.querySelector('#next') as HTMLButtonElement
const foldersEl = document.querySelector('#folders') as HTMLDivElement
const folderFilterEl = document.querySelector('#folder-filter') as HTMLInputElement
const createEl = document.querySelector('#create-folder') as HTMLButtonElement
const messageEl = document.querySelector('#folder-message') as HTMLDivElement
const updateEl = document.querySelector('#update-status') as HTMLParagraphElement
const settingsEl = document.querySelector('#settings') as HTMLDivElement
const sourcePathEl = document.querySelector('#source-path') as HTMLInputElement
const outputPathEl = document.querySelector('#output-path') as HTMLInputElement
const prefixDateEl = document.querySelector('#prefix-date') as HTMLInputElement
const dateCreatedEl = document.querySelector('#date-created') as HTMLInputElement
const dateTodayEl = document.querySelector('#date-today') as HTMLInputElement
const includeSubfoldersEl = document.querySelector('#include-subfolders') as HTMLInputElement

let settings: AppSettings = {
  sourcePath: '',
  outputPath: '',
  prefixDate: true,
  dateSource: 'created',
  includeSubfolders: false
}

let files: FileItem[] = []
let index = 0
let folders: DestFolder[] = []
let moving = false
let shownPath = ''

function todayPrefix(): string {
  const date = new Date()
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}_${m}_${d}`
}

function activeDatePrefix(file: FileItem): string {
  return settings.dateSource === 'today' ? todayPrefix() : file.createdPrefix
}

function currentFile(): FileItem | undefined {
  return files[index]
}

const checkEl = document.querySelector('#check-update') as HTMLButtonElement
const noticeEl = document.querySelector('#update-notice') as HTMLElement
const restartEl = document.querySelector('#restart') as HTMLButtonElement
let phase: UpdateState['phase'] = 'disabled'

function displayUpdate(state: UpdateState): void {
  phase = state.phase
  updateEl.textContent = state.message
  checkEl.disabled = !['ready', 'idle', 'error'].includes(phase)
  checkEl.textContent = phase === 'ready' ? 'Redémarrer et installer' : 'Vérifier les mises à jour'
  noticeEl.classList.toggle('hidden', phase !== 'ready' && phase !== 'downloading')
  noticeEl.querySelector('p')!.textContent = state.message
  restartEl.hidden = phase !== 'ready'
  document.querySelector('#later')!.classList.toggle('hidden', phase !== 'ready')
}

function restart(): void {
  if (phase === 'ready' && !moving) void window.api.installUpdate()
}

window.api.onUpdate(displayUpdate)
void window.api.updateStatus().then(displayUpdate)
checkEl.addEventListener('click', () => {
  if (phase === 'ready') restart()
  else void window.api.checkUpdates()
})
restartEl.addEventListener('click', restart)
document.querySelector('#later')!.addEventListener('click', () => noticeEl.classList.add('hidden'))

function openSettings(): void {
  void window.api.hidePdf()
  settingsEl.classList.remove('hidden')
}

function closeSettings(): void {
  settingsEl.classList.add('hidden')
  const file = currentFile()
  if (file) {
    void window.api.showPdf(`${file.previewUrl}#view=FitH`)
  }
  newNameEl.focus()
}

function flash(message: string, isError = false): void {
  document.querySelector('.status-flash')?.remove()
  const el = document.createElement('div')
  el.className = `status-flash${isError ? ' error' : ''}`
  el.textContent = message
  document.querySelector('.viewer')?.append(el)
  setTimeout(() => el.remove(), 1400)
}

function renderFolders(): void {
  const query = folderFilterEl.value.trim().toLowerCase()
  const ready = Boolean(currentFile())
  foldersEl.replaceChildren()

  for (const folder of folders) {
    if (query && !folder.name.toLowerCase().includes(query)) {
      continue
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'folder-btn'
    button.textContent = folder.name
    button.disabled = !ready
    button.addEventListener('click', () => {
      void moveTo(folder.path)
    })
    foldersEl.append(button)
  }

  createEl.disabled = folders.some(folder => folder.name.toLowerCase() === query)
  createEl.textContent = query ? '+ Créer « ' + folderFilterEl.value.trim() + ' »' : '+ Nouveau dossier'
  messageEl.textContent = !settings.outputPath ? 'Choisis un dossier de sortie dans les paramètres.'
    : !foldersEl.childElementCount ? (query ? 'Aucun dossier trouvé.' : 'Saisis un nom pour créer ton premier dossier.') : ''
}

createEl.addEventListener('click', async () => {
  if (!settings.outputPath) return openSettings()
  const name = folderFilterEl.value.trim()
  if (!name) {
    messageEl.textContent = 'Saisis le nom du nouveau dossier ci-dessus.'
    folderFilterEl.focus()
    return
  }
  createEl.disabled = folderFilterEl.disabled = true
  try {
    const result = await window.api.createFolder(settings.outputPath, name)
    if (!result.ok || !result.folders) {
      messageEl.textContent = result.error || 'Création impossible.'
      createEl.disabled = false
      return
    }
    folders = result.folders
    folderFilterEl.value = ''
    renderFolders()
    const created = Array.from(foldersEl.children).find(el => el.textContent === name) as HTMLButtonElement
    created?.scrollIntoView({ block: 'nearest' })
    created?.focus()
    messageEl.textContent = currentFile() ? 'Dossier créé. Clique dessus pour y ranger le PDF.' : 'Dossier créé.'
  } finally {
    folderFilterEl.disabled = false
  }
})

function showPdf(file: FileItem | undefined): void {
  if (!file) {
    shownPath = ''
    void window.api.hidePdf()
    emptyEl.classList.remove('hidden')
    emptyEl.textContent = files.length === 0 ? 'Aucun PDF à ranger.' : 'Terminé.'
    newNameEl.value = ''
    newNameEl.disabled = true
    prevEl.disabled = true
    nextEl.disabled = true
    datePrefixEl.classList.add('hidden')
    progressLabelEl.textContent = `0/${files.length}`
    renderFolders()
    return
  }

  emptyEl.classList.add('hidden')
  newNameEl.disabled = false
  prevEl.disabled = files.length < 2
  nextEl.disabled = files.length < 2
  progressLabelEl.textContent = `${index + 1}/${files.length}`
  newNameEl.value = file.name.replace(/\.pdf$/i, '')
  if (settings.prefixDate) {
    datePrefixEl.textContent = `${activeDatePrefix(file)}_`
    datePrefixEl.classList.remove('hidden')
  } else {
    datePrefixEl.classList.add('hidden')
  }

  if (shownPath !== file.path) {
    shownPath = file.path
    void window.api.showPdf(`${file.previewUrl}#view=FitH`)
  }
  renderFolders()
  newNameEl.focus()
  newNameEl.select()
}

async function persist(partial: Partial<AppSettings>): Promise<void> {
  settings = await window.api.saveSettings(partial)
}

async function loadFiles(): Promise<void> {
  files = settings.sourcePath ? await window.api.listFiles(settings.sourcePath, settings.includeSubfolders) : []
  index = 0
  shownPath = ''
  showPdf(currentFile())
}

async function loadFolders(): Promise<void> {
  folders = settings.outputPath ? await window.api.listFolders(settings.outputPath) : []
  renderFolders()
}

async function moveTo(destFolder: string): Promise<void> {
  const file = currentFile()
  if (!file || moving) {
    return
  }
  moving = true
  const result = await window.api.moveFile({
    sourcePath: file.path,
    destFolder,
    newName: newNameEl.value,
    prefixDate: settings.prefixDate,
    createdPrefix: activeDatePrefix(file)
  })
  moving = false
  if (!result.ok) {
    if (!result.cancelled) {
      flash(result.error || 'Déplacement impossible', true)
    }
    return
  }
  folderFilterEl.value = ''
  files.splice(index, 1)
  if (index >= files.length) {
    index = Math.max(0, files.length - 1)
  }
  shownPath = ''
  flash(result.destPath ? result.destPath.split(/[/\\]/).pop() || 'Déplacé' : 'Déplacé')
  showPdf(currentFile())
}

function goTo(delta: number): void {
  if (moving || !files.length) {
    return
  }
  index = (index + delta + files.length) % files.length
  showPdf(currentFile())
}

document.querySelector('#settings-btn')?.addEventListener('click', openSettings)
document.querySelector('#close-settings')?.addEventListener('click', closeSettings)
settingsEl.addEventListener('click', (event) => {
  if (event.target === settingsEl) {
    closeSettings()
  }
})

document.querySelector('#pick-source')?.addEventListener('click', async () => {
  const path = await window.api.pickFolder()
  if (!path) {
    return
  }
  sourcePathEl.value = path
  await persist({ sourcePath: path })
  await loadFiles()
})

document.querySelector('#pick-output')?.addEventListener('click', async () => {
  const path = await window.api.pickFolder()
  if (!path) {
    return
  }
  outputPathEl.value = path
  await persist({ outputPath: path })
  await loadFolders()
})

prefixDateEl.addEventListener('change', async () => {
  await persist({ prefixDate: prefixDateEl.checked })
  showPdf(currentFile())
})

dateCreatedEl.addEventListener('change', async () => {
  if (dateCreatedEl.checked) {
    await persist({ dateSource: 'created' })
    showPdf(currentFile())
  }
})

dateTodayEl.addEventListener('change', async () => {
  if (dateTodayEl.checked) {
    await persist({ dateSource: 'today' })
    showPdf(currentFile())
  }
})

includeSubfoldersEl.addEventListener('change', async () => {
  await persist({ includeSubfolders: includeSubfoldersEl.checked })
  await loadFiles()
})

folderFilterEl.addEventListener('input', renderFolders)
folderFilterEl.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') {
    return
  }
  const query = folderFilterEl.value.trim().toLowerCase()
  const match = folders.filter((folder) => folder.name.toLowerCase().includes(query))
  if (match.length === 1) {
    void moveTo(match[0].path)
  }
})

prevEl.addEventListener('click', () => goTo(-1))
nextEl.addEventListener('click', () => goTo(1))

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeSettings()
  }
  const typing = document.activeElement === newNameEl || document.activeElement === folderFilterEl
  if (!typing && event.key === 'ArrowRight') {
    goTo(1)
  }
  if (!typing && event.key === 'ArrowLeft') {
    goTo(-1)
  }
})

async function init(): Promise<void> {
  const payload = await window.api.getSettings()
  settings = payload.settings
  sourcePathEl.value = settings.sourcePath
  outputPathEl.value = settings.outputPath
  prefixDateEl.checked = settings.prefixDate
  dateCreatedEl.checked = settings.dateSource !== 'today'
  dateTodayEl.checked = settings.dateSource === 'today'
  includeSubfoldersEl.checked = settings.includeSubfolders
  await Promise.all([loadFiles(), loadFolders()])
  if (!settings.sourcePath || !settings.outputPath) {
    openSettings()
  }
}

void init()
