const env = import.meta.env

export const config = {
  apiUrl: (env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '',
  supabaseUrl: (env.VITE_SUPABASE_URL as string | undefined) ?? '',
  supabaseAnonKey: (env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
}

/**
 * Demo mode runs the whole app in the browser with sample data (stored in
 * localStorage). It is on when explicitly enabled or when no backend is set.
 */
export const DEMO_MODE: boolean =
  env.VITE_DEMO_MODE === 'true' || !config.apiUrl || !config.supabaseUrl || !config.supabaseAnonKey
