/**
 * cloudflareStorage.ts
 *
 * File uploads go to Cloudflare (Worker + KV, free plan) instead of Firebase
 * Storage, which is not provisioned on the Firebase Spark plan and would
 * require a Blaze/billing upgrade. The Worker verifies the caller's Firebase
 * ID token, enforces kind/size/type limits, and returns a URL; private files
 * (prescriptions, patient documents) carry an unguessable per-file token in
 * that URL, public partner assets (logo/cover) are editor-only uploads.
 *
 * Worker source: cloudflare-worker/storage-worker.js
 */

import { auth } from './firebase';

export const CLOUDFLARE_STORAGE_URL: string =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_STORAGE_URL) ||
  'https://antibiotic-storage.mo2.workers.dev';

export type CloudflareFileKind = 'prescription' | 'patient_document' | 'passport_photo' | 'logo' | 'cover';

export interface CloudflareUploadResult {
  id: string;
  url: string;
  kind: CloudflareFileKind;
  size: number;
}

export async function uploadFileToCloudflare(
  file: Blob,
  kind: CloudflareFileKind,
  partnerId?: string
): Promise<CloudflareUploadResult> {
  const user = auth?.currentUser;
  if (!user) {
    throw new Error('LOGIN_REQUIRED_FOR_UPLOAD');
  }
  const token = await user.getIdToken();
  const params = new URLSearchParams({ kind });
  if (partnerId) params.set('partnerId', partnerId);

  const response = await fetch(`${CLOUDFLARE_STORAGE_URL}/upload?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<CloudflareUploadResult> & {
    error?: string;
  };
  if (!response.ok || !data.url || !data.id) {
    throw new Error(data.error || `STORAGE_UPLOAD_FAILED_${response.status}`);
  }
  return { id: data.id, url: data.url, kind, size: data.size ?? file.size };
}
