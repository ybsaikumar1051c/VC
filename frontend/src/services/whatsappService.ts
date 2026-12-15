/**
 * Automatic WhatsApp sending through the WhatsApp Business Cloud API (the
 * backend holds the access token; the browser never sees it).
 */
import { useEffect, useState } from 'react'
import type { TemplateKey } from '@/lib/whatsapp'
import { http } from './api'

export interface WhatsAppStatus {
  configured: boolean
  connected?: boolean
  error?: string
  phone?: string
  verified_name?: string
  quality_rating?: string
  templates_available: boolean
  webhook_ready: boolean
  api_version?: string
}

export interface MetaTemplate {
  name: string
  language: string
  status: string
  category?: string
  body: string
  param_count: number
  named_params?: boolean
  has_header_value?: boolean
}

/** Which approved template an app message uses, and what goes in {{1}}, {{2}}… */
export interface ApiTemplate {
  name: string
  language: string
  params: string[]
}
export type ApiTemplates = Partial<Record<TemplateKey, ApiTemplate>>

export interface SendRecipient {
  name: string
  phone: string
  vars: Record<string, string>
}

export interface SendResult {
  phone: string
  to?: string
  name: string
  ok: boolean
  wa_message_id?: string | null
  error?: string | null
}

export interface SendResponse {
  sent: number
  failed: number
  logged: boolean
  template: string
  results: SendResult[]
}

export interface WhatsAppMessage {
  id: string
  kind: TemplateKey | 'test'
  recipient_name: string | null
  to_phone: string
  template_name: string
  status: 'sent' | 'delivered' | 'read' | 'failed'
  error: string | null
  created_at: string
}

/** The API takes at most 100 people per call. */
export const SEND_BATCH = 25

export const whatsappService = {
  status: () => http.get<WhatsAppStatus>('/whatsapp/status'),
  templates: () => http.get<MetaTemplate[]>('/whatsapp/templates'),
  send: (kind: TemplateKey, recipients: SendRecipient[]) => http.post<SendResponse>('/whatsapp/send', { kind, recipients }, { timeout: 120_000 }),
  test: (phone: string) => http.post<{ ok: boolean; to: string }>('/whatsapp/test', { phone }),
  messages: (limit = 100) => http.get<WhatsAppMessage[]>('/whatsapp/messages', { params: { limit } }),
}

/** Values for an API template: only filled ones, as plain text. */
export function apiVars(vars: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(vars)) if (v !== undefined && v !== null && String(v).trim()) out[k] = String(v).trim()
  return out
}

// One status check shared by every WhatsApp button (refreshed every 5 minutes).
let cached: { at: number; promise: Promise<WhatsAppStatus | null> } | null = null
export function loadWhatsAppStatus(force = false): Promise<WhatsAppStatus | null> {
  if (force || !cached || Date.now() - cached.at > 5 * 60_000) {
    cached = { at: Date.now(), promise: whatsappService.status().catch(() => null) }
  }
  return cached.promise
}

/** Is automatic sending ready (API set up and reachable)? null while unknown. */
export function useWhatsAppApi(enabled = true) {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    loadWhatsAppStatus().then((s) => live && setStatus(s))
    return () => {
      live = false
    }
  }, [enabled])
  return { status, ready: Boolean(status?.configured && status.connected) }
}
