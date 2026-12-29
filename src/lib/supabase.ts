import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { parseEnv } from './env'

const env = parseEnv(import.meta.env)

/**
 * Supabase client duy nhất của frontend (dùng anon/publishable key).
 * An toàn dữ liệu phụ thuộc hoàn toàn vào RLS trong database.
 */
export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
