import * as webpush from 'web-push';
import {
  decryptSecret,
  encryptSecret,
  supabaseRestRequest,
} from './serverSecurity';

export interface VapidCredentials {
  publicKey: string;
  privateKey: string;
  subject: string;
  source: 'env' | 'database';
}

export async function getOrCreateVapidCredentials(): Promise<{
  creds: VapidCredentials | null;
  needsSchemaSync?: boolean;
  error?: string;
}> {
  const envPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = String(process.env.VAPID_SUBJECT || 'mailto:admin@xeenaps.local').trim();

  if (envPublic && envPrivate) {
    return {
      creds: {
        publicKey: envPublic,
        privateKey: envPrivate,
        subject: envSubject,
        source: 'env',
      },
    };
  }

  const existingRes = await supabaseRestRequest(
    'push_vapid_config?id=eq.default&select=public_key,private_key_encrypted,private_key_iv,private_key_auth_tag,subject&limit=1'
  );

  if (!existingRes.ok) {
    const missingTable =
      existingRes.status === 404 ||
      existingRes.errorText?.includes('push_vapid_config') ||
      existingRes.errorText?.includes('schema cache');
    return {
      creds: null,
      needsSchemaSync: missingTable,
      error: missingTable
        ? 'Push notification tables are not synced yet. Run Primary DB Schema Sync first.'
        : existingRes.errorText,
    };
  }

  const row = Array.isArray(existingRes.data) ? existingRes.data[0] : null;
  if (row?.public_key && row?.private_key_encrypted) {
    const decryptedPrivate = decryptSecret(
      String(row.private_key_encrypted || ''),
      String(row.private_key_iv || ''),
      String(row.private_key_auth_tag || '')
    );
    if (decryptedPrivate) {
      return {
        creds: {
          publicKey: String(row.public_key),
          privateKey: decryptedPrivate,
          subject: String(row.subject || envSubject),
          source: 'database',
        },
      };
    }
  }

  // Generate new VAPID keypair and store encrypted private key in Supabase DB #1
  const generated = webpush.generateVAPIDKeys();
  const enc = encryptSecret(generated.privateKey);
  const nowIso = new Date().toISOString();

  const saveRes = await supabaseRestRequest('push_vapid_config?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates' },
    body: {
      id: 'default',
      public_key: generated.publicKey,
      private_key_encrypted: enc.encrypted,
      private_key_iv: enc.iv,
      private_key_auth_tag: enc.authTag,
      subject: envSubject,
      updated_at: nowIso,
      updated_datetime: nowIso,
    },
  });

  if (!saveRes.ok) {
    return {
      creds: null,
      error: saveRes.errorText || 'Failed to persist generated VAPID keys.',
    };
  }

  return {
    creds: {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
      source: 'database',
    },
  };
}
