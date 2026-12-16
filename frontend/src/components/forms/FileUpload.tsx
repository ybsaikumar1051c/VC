import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, CheckCircle2, Download, ExternalLink, FileText, ImageIcon, Images, Loader2, Trash2, UploadCloud, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Dialog } from '@/components/ui/dialog'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged } from '@/hooks/useFetch'
import { errorMessage } from '@/services/api'
import { ACCEPTED_TYPES, checkFile, normalizeFile, uploadService } from '@/services/uploadService'
import type { FileAttachment } from '@/types/transaction'

interface Pending {
  id: string
  file: File
  progress: number
  status: 'uploading' | 'done' | 'error'
  preview?: string
}

function formatSize(bytes: number) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`
}

/**
 * Drag-and-drop bill upload with previews and animated progress.
 * `onUpload` does the actual upload (so the parent decides the record it's attached to).
 */
export function FileUpload({
  onUpload,
  disabled,
  compact,
}: {
  onUpload: (file: File, onProgress: (p: number) => void) => Promise<FileAttachment | void>
  disabled?: boolean
  compact?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [items, setItems] = useState<Pending[]>([])

  async function handleFiles(files: FileList | File[]) {
    for (const raw of Array.from(files)) {
      const file = normalizeFile(raw)
      const problem = checkFile(file)
      if (problem) {
        toast.error(problem)
        continue
      }
      const id = `${file.name}-${Date.now()}`
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
      setItems((prev) => [...prev, { id, file, progress: 0, status: 'uploading', preview }])
      const update = (patch: Partial<Pending>) => setItems((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)))
      try {
        await onUpload(file, (progress) => update({ progress }))
        update({ status: 'done', progress: 100 })
        setTimeout(() => setItems((prev) => prev.filter((p) => p.id !== id)), 1800)
      } catch (e) {
        update({ status: 'error' })
        toast.error((e as Error).message || 'Upload failed')
      }
    }
  }

  return (
    <div className="space-y-3">
      <motion.button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (!disabled) void handleFiles(e.dataTransfer.files)
        }}
        animate={dragging ? { scale: 1.02 } : { scale: 1 }}
        className={cn(
          'group flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center transition-colors disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'px-4 py-5' : 'px-6 py-8',
          dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-accent/40',
        )}
      >
        <motion.div
          animate={dragging ? { y: -6 } : { y: 0 }}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform group-hover:-translate-y-1"
        >
          <UploadCloud className="h-5 w-5" />
        </motion.div>
        <p className="text-sm font-medium">{dragging ? 'Drop to upload' : 'Upload bill or photo'}</p>
        <p className="text-xs text-muted-foreground">Gallery, Google Photos, Files or Drive · several at once · photos are shrunk to save space · PDF up to 10 MB</p>
      </motion.button>
      {/* Phones: camera, or the full chooser (gallery, Google Photos, Files, Drive). */}
      <div className="grid grid-cols-2 gap-2 [@media(pointer:fine)]:hidden">
        <button
          type="button"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent/50 disabled:opacity-50"
        >
          <Camera className="h-4 w-4 text-primary" /> Take photo
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent/50 disabled:opacity-50"
        >
          <Images className="h-4 w-4 text-primary" /> Gallery / files
        </button>
      </div>
      {/* No `capture` here, so Android offers Camera, Gallery, Google Photos, Files and Drive. */}
      <input
        ref={inputRef}
        type="file"
        accept={[...ACCEPTED_TYPES, 'image/heif', '.heic', '.heif', '.jpg', '.jpeg', '.png', '.webp', '.pdf'].join(',')}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files)
          e.target.value = ''
        }}
      />

      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.div
            key={item.id}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-3 rounded-xl border bg-card p-2.5">
              {item.preview ? (
                <img src={item.preview} alt="" className="h-10 w-10 rounded-lg object-cover" />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {item.file.type === 'application/pdf' ? <FileText className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.file.name}</p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <motion.div
                    className={cn('h-full rounded-full', item.status === 'error' ? 'bg-destructive' : item.status === 'done' ? 'bg-success' : 'bg-primary')}
                    animate={{ width: `${item.status === 'uploading' ? Math.max(8, item.progress) : 100}%` }}
                  />
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{formatSize(item.file.size)}</p>
              </div>
              {item.status === 'uploading' && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
              {item.status === 'done' && (
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500 }}>
                  <CheckCircle2 className="h-5 w-5 text-success" />
                </motion.span>
              )}
              {item.status === 'error' && (
                <button onClick={() => setItems((prev) => prev.filter((p) => p.id !== item.id))} className="rounded-full p-1 hover:bg-muted" aria-label="Dismiss">
                  <X className="h-4 w-4 text-destructive" />
                </button>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function AttachmentGrid({ items }: { items: FileAttachment[] }) {
  const [open, setOpen] = useState<FileAttachment | null>(null)
  const [removing, setRemoving] = useState<FileAttachment | null>(null)
  const [hidden, setHidden] = useState<string[]>([])
  const { me, can } = useAuth()
  const canDelete = (f: FileAttachment) => can('settings.manage') || (!!f.uploaded_by && f.uploaded_by === me?.user.id)
  items = items.filter((f) => !hidden.includes(f.id))
  const confirm = (
    <ConfirmDialog
      open={!!removing}
      onOpenChange={(o) => !o && setRemoving(null)}
      title="Delete this file?"
      description="This file will be removed for everyone. This can't be undone."
      confirmLabel="Delete"
      variant="destructive"
      onConfirm={async () => {
        if (!removing) return
        try {
          await uploadService.remove(removing)
          setHidden((h) => [...h, removing.id])
          setOpen(null)
          toast.success('File deleted')
          notifyDataChanged()
        } catch (err) {
          toast.error(errorMessage(err))
          throw err
        }
      }}
    />
  )
  if (!items.length) return <p className="text-sm text-muted-foreground">No files attached yet.</p>
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((f, i) => (
          <motion.button
            key={f.id}
            type="button"
            onClick={() => setOpen(f)}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.05 }}
            whileHover={{ y: -3 }}
            className="group overflow-hidden rounded-xl border bg-card text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
          >
            <AttachmentThumb f={f} />
            <p className="truncate px-2.5 py-2 text-xs font-medium">{f.file_name}</p>
          </motion.button>
        ))}
      </div>
      <AttachmentViewer f={open} onClose={() => setOpen(null)} onDelete={open && canDelete(open) ? () => setRemoving(open) : undefined} />
      {confirm}
    </>
  )
}

/** Loads the file through the API (files are private in Cloudinary). */
function useFileUrl(f: FileAttachment | null, enabled = true) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!f || !enabled) return
    let live = true
    setUrl(null)
    setFailed(false)
    uploadService
      .fileUrl(f)
      .then((u) => live && (u ? setUrl(u) : setFailed(true)))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [f, enabled])
  return { url, failed }
}

function AttachmentThumb({ f }: { f: FileAttachment }) {
  const isImage = f.mime_type?.startsWith('image/') && f.mime_type !== 'image/heic'
  const { url, failed } = useFileUrl(f, !!isImage)
  if (!isImage || failed)
    return (
      <div className="flex aspect-[4/3] flex-col items-center justify-center gap-1 bg-muted text-muted-foreground">
        {f.mime_type === 'application/pdf' ? <FileText className="h-8 w-8" /> : <ImageIcon className="h-8 w-8" />}
        <span className="text-[11px] font-medium uppercase">{f.mime_type === 'application/pdf' ? 'PDF' : failed ? 'Tap to open' : 'Image'}</span>
      </div>
    )
  if (!url) return <div className="aspect-[4/3] animate-pulse bg-muted" />
  return <img src={url} alt={f.file_name} className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
}

function AttachmentViewer({ f, onClose, onDelete }: { f: FileAttachment | null; onClose: () => void; onDelete?: () => void }) {
  const { url, failed } = useFileUrl(f)
  const isImage = f?.mime_type?.startsWith('image/') && f.mime_type !== 'image/heic'
  return (
    <Dialog
      open={!!f}
      onOpenChange={(o) => !o && onClose()}
      title={f?.file_name ?? ''}
      description={f?.size_bytes ? formatSize(f.size_bytes) : undefined}
      className="sm:max-w-3xl"
      footer={
        url || onDelete ? (
          <>
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-destructive/40 px-4 text-sm font-medium text-destructive hover:bg-destructive/10 sm:mr-auto"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            )}
            {url && (
            <>
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium hover:bg-accent">
              <ExternalLink className="h-4 w-4" /> Open in new tab
            </a>
            <a href={url} download={f?.file_name} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
              <Download className="h-4 w-4" /> Download
            </a>
            </>
            )}
          </>
        ) : undefined
      }
    >
      {failed ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Could not load this file. Try again in a moment.</p>
      ) : !url ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : isImage ? (
        <img src={url} alt={f?.file_name} className="mx-auto max-h-[70dvh] rounded-lg object-contain" />
      ) : f?.mime_type === 'application/pdf' ? (
        <iframe src={url} title={f.file_name} className="h-[70dvh] w-full rounded-lg border" />
      ) : (
        <p className="py-10 text-center text-sm text-muted-foreground">Preview isn’t available for this file type. Use Download.</p>
      )}
    </Dialog>
  )
}
