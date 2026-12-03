/**
 * AUDIT TRAIL UTILITIES
 * Helper functions to generate timezone-aware timestamps and IANA timezone identifiers
 * compliant with DatabaseRule.md and TimeRule.md.
 */

import { getUserTimezone, getCurrentDeviceISO } from './timeUtils';

/**
 * Creates standard audit trail fields for insert payload
 */
export const createAuditPayload = (createdBy: string = 'admin-01') => {
  const now = getCurrentDeviceISO();
  const timezone = getUserTimezone();
  return {
    created_datetime: now,
    updated_datetime: now,
    created_at: now,
    created_by: createdBy,
    created_timezone: timezone,
    updated_at: now,
    updated_by: createdBy,
    updated_timezone: timezone,
  };
};

/**
 * Creates standard audit trail fields for update payload
 */
export const updateAuditPayload = (updatedBy: string = 'admin-01') => {
  const now = getCurrentDeviceISO();
  const timezone = getUserTimezone();
  return {
    updated_datetime: now,
    updated_at: now,
    updated_by: updatedBy,
    updated_timezone: timezone,
  };
};
