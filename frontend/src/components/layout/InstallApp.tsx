import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Download, Share, SquarePlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useInstallApp } from '@/lib/pwa'

const DISMISS_KEY = 'vf-install-dismissed'
const DISMISS_DAYS = 14

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Date.now() - at < DISMISS_DAYS * 86400000
  } catch {
    return false
  }
}

/** Steps for iPhone/iPad, where Safari has no install button. */
export function IosInstallDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Install Chanda Book"
      description="Add it to your home screen to open it like an app."
      footer={<Button onClick={() => onOpenChange(false)}>Got it</Button>}
    >
      <ol className="space-y-3 text-sm">
        <li className="flex items-center gap-3 rounded-xl border p-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary">1</span>
          <span className="flex flex-wrap items-center gap-1">
            {'In Safari, tap '}
            <Share className="inline h-4 w-4 text-sky-600" aria-label="Share" />
            <span className="font-semibold">Share</span>
            {' at the bottom of the screen'}
          </span>
        </li>
        <li className="flex items-center gap-3 rounded-xl border p-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary">2</span>
          <span className="flex flex-wrap items-center gap-1">
            {'Choose '}
            <SquarePlus className="inline h-4 w-4" aria-hidden />
            <span className="font-semibold">Add to Home Screen</span>
            {', then Add'}
          </span>
        </li>
      </ol>
    </Dialog>
  )
}

/** Runs the install: the browser's prompt, or the iPhone steps. */
export function useInstallAction() {
  const { mode, install } = useInstallApp()
  const [iosOpen, setIosOpen] = useState(false)
  const run = async () => {
    if (mode === 'ios') setIosOpen(true)
    else if (mode === 'prompt' && (await install())) toast.success('Chanda Book is installed. Open it from your home screen.')
  }
  const dialog = <IosInstallDialog open={iosOpen} onOpenChange={setIosOpen} />
  return { available: mode !== null, run, dialog }
}

/** A small banner on phones offering to install the app (hidden once installed, or for 14 days after closing). */
export function InstallBanner() {
  const { available, run, dialog } = useInstallAction()
  const [hidden, setHidden] = useState(dismissedRecently)
  const close = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      /* storage unavailable */
    }
    setHidden(true)
  }
  return (
    <>
      <AnimatePresence>
        {available && !hidden && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-4 flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft lg:hidden"
            role="region"
            aria-label="Install app"
          >
            <img src="/icons/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">Install Chanda Book</p>
              <p className="text-xs text-muted-foreground">Open it from your home screen, like an app</p>
            </div>
            <Button size="sm" onClick={run}>
              <Download /> Install
            </Button>
            <button type="button" onClick={close} aria-label="Not now" className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {dialog}
    </>
  )
}
