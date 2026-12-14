import { isTauri } from '@/db'

export const DRIVE_HOME = 'https://drive.google.com/drive/my-drive'
export const PHOTOS_HOME = 'https://photos.google.com/albums'

export function driveFolderUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Masukkan tautan folder Google Drive yang lengkap.')
  }
  if (url.origin !== 'https://drive.google.com' || url.username || url.password ||
      !/^\/drive\/(?:u\/\d+\/)?folders\/[\w-]+\/?$/.test(url.pathname)) {
    throw new Error('Gunakan tautan folder Google Drive dari menu Salin link.')
  }
  url.hash = ''
  return url.href
}

export async function openDocumentationDrive(location: string): Promise<void> {
  const url = location === DRIVE_HOME ? location : driveFolderUrl(location)
  await openDocumentationLink('open_documentation_drive', url)
}

export function googlePhotosUrl(value: string): string {
  const error = 'Masukkan tautan album atau foto dari Google Photos.'
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(error)
  }
  const shortLink = url.origin === 'https://photos.app.goo.gl' && /^\/[\w-]+\/?$/.test(url.pathname)
  const photoLink = url.origin === 'https://photos.google.com' &&
    /^\/(?:u\/\d+\/)?(?:photo\/[\w-]+|(?:album|share)\/[\w-]+(?:\/photo\/[\w-]+)?)\/?$/.test(url.pathname)
  if (url.protocol !== 'https:' || url.username || url.password || !(shortLink || photoLink)) {
    throw new Error(error)
  }
  url.hash = ''
  return url.href
}

export async function openDocumentationPhotos(location: string): Promise<void> {
  const url = location === PHOTOS_HOME ? location : googlePhotosUrl(location)
  await openDocumentationLink('open_documentation_photos', url)
}

async function openDocumentationLink(command: 'open_documentation_drive' | 'open_documentation_photos', url: string): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke(command, { url })
  } else {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

export interface DocumentationEntry {
  name: string
  kind: 'folder' | 'photo' | 'file'
}

export async function pickDocumentationFolder(folderName: string | null, drive: boolean): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('pick_documentation_folder', { folderName, drive })
}

export async function readDocumentationFolder(root: string, parts: string[]): Promise<DocumentationEntry[]> {
  const { invoke } = await import('@tauri-apps/api/core')
  const entries = await invoke<DocumentationEntry[]>('read_documentation_folder', { root, parts })
  return entries.sort((a, b) =>
    Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
    a.name.localeCompare(b.name, 'id', { numeric: true }),
  )
}

export async function openDocumentationFolder(root: string, parts: string[]): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('open_documentation_folder', { root, parts })
}

export async function readDocumentationPhoto(root: string, parts: string[], name: string): Promise<Blob> {
  const { invoke } = await import('@tauri-apps/api/core')
  const bytes = await invoke<ArrayBuffer>('read_documentation_photo', { root, parts: [...parts, name] })
  return new Blob([bytes])
}
