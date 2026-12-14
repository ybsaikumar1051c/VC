import type { EventInput, EventStatus, FestivalEvent, SponsorInput, SponsorStatus, Sponsorship } from '@/types/event'
import { http } from './api'

export const eventService = {
  list: (scope: 'upcoming' | 'past' | 'all' = 'all') => http.get<FestivalEvent[]>('/events', { params: { scope } }),
  create: (body: EventInput) => http.post<FestivalEvent>('/events', body),
  update: (id: string, body: Partial<EventInput> & { status?: EventStatus }) => http.patch<FestivalEvent>(`/events/${id}`, body),
}

export const sponsorService = {
  list: (status?: SponsorStatus) => http.get<Sponsorship[]>('/sponsors', { params: { status } }),
  create: (body: SponsorInput) => http.post<Sponsorship>('/sponsors', body),
  update: (id: string, body: Partial<SponsorInput>) => http.patch<Sponsorship>(`/sponsors/${id}`, body),
}
