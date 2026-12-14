import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Download, X } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { Page } from '@/components/common/Motion'
import { DetailRow, PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { TransactionRow } from '@/components/dashboard/RecentTransactions'
import { AttachmentGrid, FileUpload } from '@/components/forms/FileUpload'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { downloadReceipt } from '@/lib/pdf'
import { errorMessage } from '@/services/api'
import { collectionService } from '@/services/collectionService'
import { uploadService } from '@/services/uploadService'
import { amountInWords, formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime } from '@/utils/date'
import { Timeline } from '@/components/common/Timeline'

export default function CollectionDetails() {
  const { id = '' } = useParams()
  const { can, festival } = useAuth()
  const { data: c, loading, error, reload } = useFetch(() => collectionService.get(id), [id])
  const [rejectOpen, setRejectOpen] = useState(false)
  const [verifying, setVerifying] = useState(false)

  if (loading && !c) return <Loader />
  if (error || !c) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />

  async function verify() {
    setVerifying(true)
    try {
      await collectionService.verify(c!.id)
      toast.success('Verified — credit posted and receipt issued')
      celebrate()
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setVerifying(false)
    }
  }

  const steps = [
    { label: 'Recorded', by: c.collector?.full_name, at: c.created_at, done: true },
    c.status === 'rejected'
      ? { label: 'Rejected', by: c.verifier?.full_name, at: c.verified_at, done: true, tone: 'bad' as const, note: c.rejection_reason }
      : { label: 'Verified & posted to ledger', by: c.verifier?.full_name, at: c.verified_at, done: !!c.verified_at },
    ...(c.status === 'reversed' ? [{ label: 'Reversed', at: c.transactions?.find((t) => t.source_type === 'reversal')?.created_at, done: true, tone: 'bad' as const }] : []),
  ]

  return (
    <Page>
      <PageHeader
        backTo="/collections"
        eyebrow={c.reference}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {formatINR(c.amount_paise)} <StatusBadge status={c.status} className="text-sm" />
          </span>
        }
        description={`From ${c.donor?.full_name} · ${formatDate(c.collected_on)}`}
        actions={
          <>
            {c.receipt && festival && (
              <Button variant="outline" onClick={() => downloadReceipt({ ...c.receipt!, reference: c.reference }, festival)}>
                <Download /> Receipt
              </Button>
            )}
            {c.status === 'pending' && can('collections.verify') && (
              <>
                <Button variant="outline" onClick={() => setRejectOpen(true)}>
                  <X /> Reject
                </Button>
                <Button variant="success" onClick={verify} loading={verifying}>
                  <Check /> Verify received
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <DetailRow label="Donor">{c.donor?.full_name}</DetailRow>
                <DetailRow label="Phone">{c.donor?.phone ?? '—'}</DetailRow>
                <DetailRow label="Area">{c.donor?.area ?? '—'}</DetailRow>
                <DetailRow label="Amount">
                  <span className="tabular">{formatINR(c.amount_paise)}</span>
                  <p className="text-xs font-normal italic text-muted-foreground">{amountInWords(c.amount_paise)}</p>
                </DetailRow>
                <DetailRow label="Payment mode">{PAYMENT_MODE_LABELS[c.payment_mode]}</DetailRow>
                {c.payment_reference && <DetailRow label="Payment reference">{c.payment_reference}</DetailRow>}
                <DetailRow label="Receipt">{c.receipt ? `${c.receipt.receipt_no}${c.receipt.cancelled_at ? ' (cancelled)' : ''}` : 'Issued when verified'}</DetailRow>
                {c.notes && <DetailRow label="Notes">{c.notes}</DetailRow>}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Ledger entries</CardTitle>
            </CardHeader>
            <CardContent>
              {c.transactions?.length ? (
                <div className="-mx-2">
                  {c.transactions.map((t) => (
                    <TransactionRow key={t.id} tx={t} />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Nothing posted yet — the credit is created when the collection is verified.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Proof & photos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <AttachmentGrid items={c.attachments ?? []} />
              <FileUpload
                compact
                onUpload={async (file, onProgress) => {
                  const att = await uploadService.upload(file, 'collection', c.id, onProgress)
                  notifyDataChanged()
                  return att
                }}
              />
            </CardContent>
          </Card>
        </div>

        <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 }}>
          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <Timeline steps={steps.map((s) => ({ ...s, at: s.at ? formatDateTime(s.at) : undefined }))} />
            </CardContent>
          </Card>
        </motion.div>
      </div>

      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this collection?"
        description="Nothing is posted to the ledger. The reason is kept in the audit log."
        confirmLabel="Reject"
        variant="destructive"
        reasonLabel="Reason"
        onConfirm={async (reason) => {
          try {
            await collectionService.reject(c.id, reason)
            toast.success('Collection rejected')
            notifyDataChanged()
          } catch (e) {
            toast.error(errorMessage(e))
            throw e
          }
        }}
      />
    </Page>
  )
}
