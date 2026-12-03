import { getSupabase } from './supabaseClient';
import { PingMonitoringItem } from '@logic/types';
import { getUserTimezone, getCurrentDeviceISO } from '@logic/utils';

/**
 * PING MONITORING SERVICE
 * Implements single-row UPSERT keep-alive mechanism to prevent Supabase auto-pausing.
 * Compliant with ActiveDatabaseRule.md & DatabaseRule.md.
 */

const PING_SINGLETON_ID = 'ping-singleton-01';

/**
 * Executes a heartbeat ping by UPSERT-ing the single row in ping_monitoring.
 */
export const executePingHeartbeat = async (
  source: string = 'CLIENT_HEARTBEAT',
  metadata: Record<string, any> = {}
): Promise<{ success: boolean; responseTimeMs: number; error?: any }> => {
  const client = getSupabase();
  if (!client) {
    return { success: false, responseTimeMs: 0, error: 'Supabase client not initialized' };
  }

  const startTime = Date.now();
  const now = getCurrentDeviceISO();
  const timezone = getUserTimezone();

  try {
    const payload: Partial<PingMonitoringItem> = {
      id: PING_SINGLETON_ID,
      service_name: 'Supabase PostgreSQL Keep-Alive',
      ping_source: source,
      status: 'ACTIVE',
      response_time_ms: 0,
      last_ping_at: now,
      last_ping_timezone: timezone,
      metadata: {
        ...metadata,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Node/Worker',
      },
      updated_at: now,
    };

    const { error } = await client
      .from('ping_monitoring')
      .upsert(payload, { onConflict: 'id' });

    const responseTimeMs = Date.now() - startTime;

    if (error) {
      console.warn('[PingMonitoring] Ping heartbeat error:', error);
      return { success: false, responseTimeMs, error };
    }

    return { success: true, responseTimeMs };
  } catch (err) {
    const responseTimeMs = Date.now() - startTime;
    console.warn('[PingMonitoring] Unexpected ping exception:', err);
    return { success: false, responseTimeMs, error: err };
  }
};

/**
 * Fetches the latest ping status record from the single row.
 */
export const getLatestPingStatus = async (): Promise<PingMonitoringItem | null> => {
  const client = getSupabase();
  if (!client) return null;

  try {
    const { data, error } = await client
      .from('ping_monitoring')
      .select('*')
      .eq('id', PING_SINGLETON_ID)
      .maybeSingle();

    if (error) {
      console.warn('[PingMonitoring] Fetch error:', error);
      return null;
    }

    return data as PingMonitoringItem;
  } catch (err) {
    console.warn('[PingMonitoring] Fetch exception:', err);
    return null;
  }
};
