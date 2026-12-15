/**
 * Shrink phone photos before upload so the storage plan lasts longer.
 * A 4000×3000 camera photo (3–5 MB) becomes a 1600 px JPEG of ~200–400 KB,
 * still sharp enough to read a bill. PDFs and files the browser can't decode
 * (e.g. HEIC outside Safari) are sent as they are.
 */
const MAX_SIDE = 1600
const QUALITY = 0.8
const SKIP_BELOW = 350 * 1024 // already small enough

export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic)$/.test(file.type) || file.size < SKIP_BELOW) return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  } catch {
    return file // the browser can't read it (HEIC on most browsers)
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.fillStyle = '#ffffff' // PNG transparency -> white, like paper
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
  if (!blob || blob.size >= file.size) return file
  const name = file.name.replace(/\.(jpe?g|png|webp|heic)$/i, '') + '.jpg'
  return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified })
}
