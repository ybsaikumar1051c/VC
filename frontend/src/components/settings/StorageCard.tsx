import { AlertTriangle, CheckCircle2, CloudOff, HardDrive, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/misc'
import { useFetch } from '@/hooks/useFetch'
import { DEMO_MODE } from '@/lib/config'
import { uploadService } from '@/services/uploadService'

function size(bytes = 0) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${Math.ceil(bytes / 1024)} KB`
}

/** Where bills and photos go (Cloudinary) and how much of the plan is used. */
export function StorageCard() {
  const { data, loading, error, reload } = useFetch(() => (DEMO_MODE ? Promise.resolve(null) : uploadService.storage()), [])
  const pct = data?.credits_percent ?? (data?.credits_limit ? ((data.credits_used ?? 0) / data.credits_limit) * 100 : null)
  const nearlyFull = pct !== null && pct >= 85

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-primary" /> Bill & photo storage
        </CardTitle>
        <CardDescription>
          Uploads are stored privately in Cloudinary, one folder per festival. Photos are shrunk to about 300 KB before upload, and only signed-in members can open them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {DEMO_MODE ? (
          <p className="text-sm text-muted-foreground">Demo mode: files stay in this browser. Add CLOUDINARY_URL on the real server (see docs/DEPLOYMENT.md).</p>
        ) : loading && !data ? (
          <div className="flex h-16 animate-pulse items-center gap-2 rounded-xl bg-muted px-4 text-sm text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin" /> Checking Cloudinary…
          </div>
        ) : error ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" /> {error}
          </p>
        ) : !data?.configured ? (
          <div className="flex items-start gap-3 rounded-xl bg-muted/60 p-3 text-sm">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <p>
              <span className="font-medium">Not connected yet.</span> Uploads are off until <code className="rounded bg-background px-1 py-0.5 text-xs">CLOUDINARY_URL</code> is added to
              the server settings (steps in docs/DEPLOYMENT.md).
            </p>
          </div>
        ) : !data.connected ? (
          <div className="flex items-start gap-3 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <span className="font-medium">Cloudinary isn’t answering.</span> {data.error} Check that CLOUDINARY_URL was copied in full.
            </p>
          </div>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />
              Connected to <span className="font-medium">{data.account}</span>
              {data.plan && <span className="text-muted-foreground">· {data.plan} plan</span>}
            </p>
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-xl bg-muted/50 p-3">
                <dt className="text-xs text-muted-foreground">Stored</dt>
                <dd className="text-base font-semibold tabular">{size(data.storage_bytes)}</dd>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <dt className="text-xs text-muted-foreground">Files</dt>
                <dd className="text-base font-semibold tabular">{(data.objects ?? 0).toLocaleString('en-IN')}</dd>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <dt className="text-xs text-muted-foreground">Viewed this month</dt>
                <dd className="text-base font-semibold tabular">{size(data.bandwidth_bytes)}</dd>
              </div>
            </dl>
            {pct !== null && (
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted-foreground">
                    Monthly plan credits{data.credits_limit ? ` (${data.credits_used ?? 0} of ${data.credits_limit})` : ''}
                  </span>
                  <span className="font-semibold tabular">{pct.toFixed(0)}%</span>
                </div>
                <Progress value={pct} barClassName={nearlyFull ? 'bg-destructive' : undefined} />
                <p className="text-xs text-muted-foreground">On the free plan, storage and viewing share these credits; they reset every month.</p>
                {nearlyFull && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" /> Nearly at the plan limit: delete old files in Cloudinary or upgrade the plan.
                  </p>
                )}
              </div>
            )}
          </>
        )}
        {!DEMO_MODE && (
          <Button variant="ghost" size="sm" onClick={reload} className="-ml-2">
            <RefreshCw /> Check again
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
