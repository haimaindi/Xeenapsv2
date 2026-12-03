import { getSupabase } from './supabaseClient';
import { UserProfile, EducationEntry, CareerEntry } from '@logic/types';

/**
 * XEENAPS PROFILE SUPABASE SERVICE
 * High-performance registry for User Identity, Education History, and Career Journey.
 */
const MAIN_USER_ID = 'MAIN_USER';

let cachedProfileDefaults: {
  loaded: boolean;
  fullName: string;
  affiliation: string;
  jobTitle: string;
} = {
  loaded: false,
  fullName: '',
  affiliation: '',
  jobTitle: '',
};

const extractMissingColumn = (msg: string): string | null => {
  const m =
    msg.match(/column\s+["']?([A-Za-z0-9_]+)["']?\s+(?:of relation|does not exist)/i) ||
    msg.match(/Could not find the ['"]([A-Za-z0-9_]+)['"] column/i);
  return m ? m[1] : null;
};

export const invalidateProfileDefaultsCache = (): void => {
  cachedProfileDefaults.loaded = false;
};

export const fetchProfileDefaultsCached = async (): Promise<{
  fullName: string;
  affiliation: string;
  jobTitle: string;
}> => {
  if (cachedProfileDefaults.loaded) {
    return {
      fullName: cachedProfileDefaults.fullName,
      affiliation: cachedProfileDefaults.affiliation,
      jobTitle: cachedProfileDefaults.jobTitle,
    };
  }
  const profile = await fetchProfileFromSupabase();
  cachedProfileDefaults = {
    loaded: true,
    fullName: (profile?.fullName || '').trim(),
    affiliation: (profile?.affiliation || '').trim(),
    jobTitle: (profile?.jobTitle || '').trim(),
  };
  return {
    fullName: cachedProfileDefaults.fullName,
    affiliation: cachedProfileDefaults.affiliation,
    jobTitle: cachedProfileDefaults.jobTitle,
  };
};

export const fetchProfileFromSupabase = async (): Promise<UserProfile | null> => {
  const client = getSupabase();
  if (!client) return null;
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', MAIN_USER_ID)
    .maybeSingle();

  if (error) {
    if (error.code !== 'PGRST116' && error.code !== 'PGRST205') {
      console.warn('Supabase Profile Fetch Warning:', error.message);
    }
    return null;
  }

  if (data) {
    cachedProfileDefaults = {
      loaded: true,
      fullName: (data.fullName || '').trim(),
      affiliation: (data.affiliation || '').trim(),
      jobTitle: (data.jobTitle || '').trim(),
    };
  }
  return data || null;
};

export const upsertProfileToSupabase = async (
  profile: UserProfile
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = {
    ...profile,
    id: MAIN_USER_ID,
    updated_at: nowIso,
    updated_datetime: nowIso,
  };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { error } = await client.from('profiles').upsert(payload);
    if (!error) {
      cachedProfileDefaults = {
        loaded: true,
        fullName: (profile.fullName || '').trim(),
        affiliation: (profile.affiliation || '').trim(),
        jobTitle: (profile.jobTitle || '').trim(),
      };
      return true;
    }
    const missingCol = extractMissingColumn(error.message || '');
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    console.error('Supabase Profile Upsert Error:', error);
    return false;
  }
  return false;
};

export const fetchEducationFromSupabase = async (): Promise<EducationEntry[]> => {
  const client = getSupabase();
  if (!client) return [];
  const { data, error } = await client
    .from('education_history')
    .select('*')
    .eq('profile_id', MAIN_USER_ID)
    .order('startYear', { ascending: false });

  if (error) {
    if (error.code !== 'PGRST205') {
      console.warn('Supabase Education Fetch Warning:', error.message);
    }
    return [];
  }
  return data || [];
};

export const upsertEducationToSupabase = async (
  entry: EducationEntry
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  const payload: Record<string, any> = {
    ...entry,
    profile_id: MAIN_USER_ID,
    updated_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { error } = await client.from('education_history').upsert(payload);
    if (!error) return true;
    const missingCol = extractMissingColumn(error.message || '');
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    console.error('Supabase Education Upsert Error:', error);
    return false;
  }
  return false;
};

export const deleteEducationFromSupabase = async (
  id: string
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;
  const { error } = await client
    .from('education_history')
    .delete()
    .eq('id', id);
  return !error;
};

export const fetchCareerFromSupabase = async (): Promise<CareerEntry[]> => {
  const client = getSupabase();
  if (!client) return [];
  const { data, error } = await client
    .from('career_history')
    .select('*')
    .eq('profile_id', MAIN_USER_ID)
    .order('startDate', { ascending: false });

  if (error) {
    if (error.code !== 'PGRST205') {
      console.warn('Supabase Career Fetch Warning:', error.message);
    }
    return [];
  }
  return data || [];
};

export const upsertCareerToSupabase = async (
  entry: CareerEntry
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  const payload: Record<string, any> = {
    ...entry,
    profile_id: MAIN_USER_ID,
    updated_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { error } = await client.from('career_history').upsert(payload);
    if (!error) return true;
    const missingCol = extractMissingColumn(error.message || '');
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    console.error('Supabase Career Upsert Error:', error);
    return false;
  }
  return false;
};

export const deleteCareerFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;
  const { error } = await client
    .from('career_history')
    .delete()
    .eq('id', id);
  return !error;
};