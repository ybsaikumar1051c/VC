import { DEMO_MODE } from '@/lib/config'
import { compressImage } from '@/lib/compressImage'
import type { FileAttachment } from '@/types/transaction'
import { api, http } from './api'

/** Size limit for what is stored (after photos are shrunk). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
/** Photos straight from a phone may be bigger: they are shrunk before upload. */
export const MAX_PHOTO_BYTES = 40 * 1024 * 1024
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']

const BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heic', pdf: 'application/pdf',
}

/**
 * Files from Google Photos, Drive or some galleries can arrive with no type
 * (or image/heif): name the type from the file extension.
 */
export function normalizeFile(file: File): File {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const type = file.type === 'image/heif' ? 'image/heic' : file.type || BY_EXTENSION[ext] || ''
  return type && type !== file.type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file
}

/** Returns an error message, or null when the file can be uploaded. */
export function checkFile(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) return `${file.name}: only images (JPG, PNG, WEBP, HEIC) or PDF`
  const limit = file.type === 'application/pdf' || file.type === 'image/heic' ? MAX_UPLOAD_BYTES : MAX_PHOTO_BYTES
  if (file.size > limit) return `${file.name} is larger than ${limit / 1024 / 1024} MB`
  return null
}

/** Cloudinary plan usage (GET /uploads/storage, admins only). */
export interface StorageStatus {
  configured: boolean
  connected?: boolean
  account?: string | null
  plan?: string | null
  storage_bytes?: number
  bandwidth_bytes?: number
  objects?: number
  credits_used?: number | null
  credits_limit?: number | null
  credits_percent?: number | null
  error?: string
}

const urlCache = new Map<string, Promise<string>>()

export const uploadService = {
  async upload(
    file: File,
    entity_type: FileAttachment['entity_type'],
    entity_id: string,
    onProgress?: (percent: number) => void,
  ): Promise<FileAttachment> {
    const problem = checkFile(file)
    if (problem) throw new Error(problem)
    const small = await compressImage(file)
    if (small.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is still larger than 10 MB after shrinking.`)
    const form = new FormData()
    form.append('file', small)
    form.append('entity_type', entity_type)
    form.append('entity_id', entity_id)
    const res = await api.post<FileAttachment>('/uploads', form, {
      timeout: 120_000,
      onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
    })
    onProgress?.(100)
    return res.data
  },

  /**
   * A local URL for showing the file. Files are private in Cloudinary, so the API
   * streams it to signed-in members; results are cached for the session.
   */
  fileUrl(f: FileAttachment): Promise<string> {
    if (DEMO_MODE || f.drive_file_id.startsWith('demo-')) return Promise.resolve(f.web_view_link ?? f.thumbnail_link ?? '')
    let url = urlCache.get(f.id)
    if (!url) {
      url = api.get<Blob>(`/uploads/${f.id}/file`, { responseType: 'blob', timeout: 60_000 }).then((r) => URL.createObjectURL(r.data))
      url.catch(() => urlCache.delete(f.id))
      urlCache.set(f.id, url)
    }
    return url
  },

  /** Delete a file (its uploader or an admin). Also removes it from Cloudinary. */
  async remove(f: FileAttachment): Promise<void> {
    await api.delete(`/uploads/${f.id}`)
    const url = urlCache.get(f.id)
    urlCache.delete(f.id)
    url?.then((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)).catch(() => undefined)
  },

  storage: () => http.get<StorageStatus>('/uploads/storage'),
}
