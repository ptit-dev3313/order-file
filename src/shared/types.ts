export type AppSettings = {
  sourcePath: string
  outputPath: string
  prefixDate: boolean
  dateSource: 'created' | 'today'
  includeSubfolders: boolean
}

export type FileItem = {
  path: string
  name: string
  ext: string
  size: number
  createdAt: string
  createdPrefix: string
  previewUrl: string
}

export type DestFolder = {
  name: string
  path: string
}

export type MoveResult = {
  ok: boolean
  cancelled?: boolean
  error?: string
  destPath?: string
}

export type UpdateState = {
  phase: 'disabled' | 'idle' | 'checking' | 'downloading' | 'ready' | 'installing' | 'error'
  message: string
}
