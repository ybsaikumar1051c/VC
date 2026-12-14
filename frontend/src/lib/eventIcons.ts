import { Flame, Gavel, HandCoins, Music, Sparkles, Users, Waves, type LucideIcon } from 'lucide-react'
import type { EventKind } from '@/types/event'

export const EVENT_ICON: Record<EventKind, LucideIcon> = {
  pooja: Flame,
  procession: Users,
  auction: Gavel,
  meeting: Users,
  immersion: Waves,
  cultural: Music,
  collection: HandCoins,
  other: Sparkles,
}
