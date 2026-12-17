import { motion } from 'framer-motion'
import { officialName } from '@/lib/whatsapp'
import { Download } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { ChandhaAmount, ChandhaStatusSelect, chandhaState } from '@/components/collections/ChandhaControls'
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
import { collectionService } from '@/services/collectionService'
import { uploadService } from '@/services/uploadService'
import { amountInWords, formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime } from '@/utils/date'
import { Timeline } from '@/components/common/Timeline'
import { ContactButtons } from '@/components/messages/ContactButtons'
import { chandhaTemplate, chandhaVars } from '@/lib/messageVars'

export default function CollectionDetails() {
  const { id = '' } = useParams()
  const { can, festival } = useAuth()
  const { data: c, loading, error, reload } = useFetch(() => collectionService.get(id), [id], { cacheKey: 'collection' })

  if (loading && !c) return <Loader />
  if (error || !c) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />
  const canEdit = can('collections.create')
  const state = chandhaState(c.status)

  const steps = [
    { label: 'Recorded', by: c.collector?.full_name, at: c.created_at, done: true },
    c.status === 'rejected'
      ? { label: 'Cancelled', by: c.verifier?.full_name, at: c.verified_at, done: true, tone: 'bad' as const, note: c.rejection_reason }
      : { label: 'Collected & added to the balance', by: c.verifier?.full_name, at: c.verified_at, done: !!c.verified_at },
    ...(c.status === 'reversed' ? [{ label: 'Reversed', at: c.transactions?.find((t) => t.source_type === 'reversal')?.created_at, done: true, tone: 'bad' as const }] : []),
  ]

  return (
    <Page>
      <PageHeader
        backTo="/collections"
        eyebrow={c.reference}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {canEdit && state !== 'cancelled' ? <ChandhaAmount c={c} size="lg" className="-ml-1.5 text-inherit" /> : formatINR(c.amount_paise)}
            {canEdit ? <ChandhaStatusSelect c={c} /> : <StatusBadge status={state} className="text-sm" />}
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
                <DetailRow label="Phone">
                  {c.donor?.phone ? (
                    <span className="inline-flex items-center gap-2">
                      {c.donor.phone}
                      <ContactButtons phone={c.donor.phone} name={officialName(c.donor)} vars={chandhaVars(c)} template={chandhaTemplate(c)} size="sm" />
                    </span>
                  ) : (
                    '—'
                  )}
                </DetailRow>
                <DetailRow label="Area">{c.donor?.area ?? '—'}</DetailRow>
                <DetailRow label="Amount">
                  <span className="tabular">{formatINR(c.amount_paise)}</span>
                  <p className="text-xs font-normal italic text-muted-foreground">{amountInWords(c.amount_paise)}</p>
                </DetailRow>
                <DetailRow label="Payment mode">{PAYMENT_MODE_LABELS[c.payment_mode]}</DetailRow>
                {c.payment_reference && <DetailRow label="Payment reference">{c.payment_reference}</DetailRow>}
                <DetailRow label="Receipt">{c.receipt ? `${c.receipt.receipt_no}${c.receipt.cancelled_at ? ' (cancelled)' : ''}` : 'Issued when collected'}</DetailRow>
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
                <p className="text-sm text-muted-foreground">Nothing posted yet. The credit is added when the Chandha is marked Collected.</p>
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

    </Page>
  )
}
