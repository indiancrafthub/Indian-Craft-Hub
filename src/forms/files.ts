import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { FileKind } from './types'

/**
 * Private storage for form attachments: outside /media and /public, with random names and no
 * extension, so nothing here is ever served directly. Staff download through /form-api/file,
 * which checks permissions on every request.
 */
export const UPLOAD_DIR = path.resolve(process.env.FORMS_UPLOAD_DIR || path.join(process.cwd(), 'private-uploads', 'forms'))

const MIME: Record<FileKind, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
}

const startsWith = (b: Buffer, bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x)

/** The real type from the file's first bytes (never the browser's claim). */
export function sniff(buf: Buffer, name: string): FileKind | null {
  const ext = name.toLowerCase().split('.').pop() || ''
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return 'pdf'
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'jpg'
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp'
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) && ext === 'docx' && buf.includes('word/')) return 'docx'
  if (ext === 'txt' && !buf.subarray(0, 8192).includes(0)) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, 8192))
      return 'txt'
    } catch {
      return null
    }
  }
  return null
}

export const mimeOf = (kind: FileKind) => MIME[kind]

/** Visitor file name, reduced to something safe to show and to put in a download header. */
export const safeName = (name: string) =>
  (name.split(/[\\/]/).pop() || 'file')
    .normalize('NFKC')
    .replace(/[^\w.\- ()]+/g, '_')
    .slice(-120) || 'file'

export async function storeFile(buf: Buffer): Promise<string> {
  await mkdir(UPLOAD_DIR, { recursive: true })
  const storage = randomUUID()
  await writeFile(path.join(UPLOAD_DIR, storage), buf, { flag: 'wx' })
  return storage
}

const storagePath = (storage: string) => {
  if (!/^[0-9a-f-]{36}$/.test(storage)) throw new Error('bad storage name')
  return path.join(UPLOAD_DIR, storage)
}

export const readStoredFile = (storage: string) => readFile(storagePath(storage))
export const removeStoredFile = (storage: string) => rm(storagePath(storage), { force: true })
