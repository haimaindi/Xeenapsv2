import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * XEENAPS SUPABASE CLIENT CONFIG
 * Modular Lib bridge for Supabase operations
 */

const getSupabaseConfig = () => {
  try {
    // @ts-ignore
    const url = import.meta.env.VITE_SUPABASE_URL || '';
    // @ts-ignore
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
    return { url, key };
  } catch (e) {
    return { url: '', key: '' };
  }
};

let supabaseInstance: SupabaseClient | null = null;

export const getSupabase = (): SupabaseClient | null => {
  if (supabaseInstance) return supabaseInstance;

  const { url, key } = getSupabaseConfig();

  if (!url || !key) {
    console.warn("Supabase credentials missing. Database registry features will be disabled.");
    return null;
  }

  try {
    supabaseInstance = createClient(url, key);
    return supabaseInstance;
  } catch (err) {
    console.error("Failed to initialize Supabase:", err);
    return null;
  }
};
