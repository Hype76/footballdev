import { createSupabaseAdminClient } from './lib/_supabase.js'
import { createWelcomeGuideHandler } from './lib/_welcome-guide.js'

export const handler = createWelcomeGuideHandler(createSupabaseAdminClient)
