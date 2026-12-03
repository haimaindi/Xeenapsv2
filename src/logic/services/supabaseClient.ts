/**
 * XEENAPS SUPABASE CLIENT SERVICE RE-EXPORT
 * Bridge ensuring all services importing from './supabaseClient' resolve smoothly
 * to the canonical implementation at src/logic/libs/supabaseClient.ts (AGENTS.md).
 */
export * from '../libs/supabaseClient';
export { getSupabase as default } from '../libs/supabaseClient';
