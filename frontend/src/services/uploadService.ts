import type { FileAttachment } from '@/types/transaction'
import { api } from './api'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']

export const uploadService = {
  async upload(
    file: File,
    entity_type: FileAttachment['entity_type'],
    entity_id: string,
    onProgress?: (percent: number) => void,
  ): Promise<FileAttachment> {
    if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Only JPG, PNG, WEBP, HEIC images or PDF files are allowed.')
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('File is too large (max 10 MB).')
    const form = new FormData()
    form.append('file', file)
    form.append('entity_type', entity_type)
    form.append('entity_id', entity_id)
    const res = await api.post<FileAttachment>('/uploads', form, {
      onUploadProgress: (e) => e.total && onProgress?.(Math.round((e.loaded / e.total) * 100)),
    })
    onProgress?.(100)
    return res.data
  },
}
