import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { config, DEMO_MODE } from './config'

/** Supabase is used only for authentication; all data goes through the API. */
export const supabase: SupabaseClient | null = DEMO_MODE
  ? null
  : createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
