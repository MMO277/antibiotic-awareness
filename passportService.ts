/**
 * passportService.ts
 * Smart Patient Passport — خدمة مشاركة ومزامنة البطاقة الصحية الذكية للمريض
 */

import { doc, getDoc, setDoc, collection, addDoc } from 'firebase/firestore';
import { auth, db, configured } from './firebase';
import { uploadFileToCloudflare } from './cloudflareStorage';
import type { UserHealthProfile } from './allergyData';
import type { SavedPrescription, TreatmentSchedule } from './trackerData';

/**
 * ضغط الصورة ورفعها على Cloudflare Workers KV (مجاني، من غير billing).
 * لو الرفع فشل لأي سبب، بنرجع للـ base64 المضغوطة عشان الميزة ما تقعش.
 */
export async function uploadPassportPhoto(_uid: string, file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement('canvas');
      const MAX = 400;
      let w = img.width;
      let h = img.height;
      if (w > h) {
        if (w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        }
      } else {
        if (h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas not supported'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const base64 = canvas.toDataURL('image/jpeg', 0.75);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(base64);
            return;
          }
          uploadFileToCloudflare(blob, 'passport_photo')
            .then((result) => resolve(result.url))
            .catch(() => resolve(base64));
        },
        'image/jpeg',
        0.75
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = objectUrl;
  });
}

/** حفظ URL الصورة في Firestore */
export async function savePassportPhotoUrl(uid: string, url: string): Promise<void> {
  if (!configured || !db || !uid) return;
  await setDoc(doc(db, 'passportShares', uid), { photoUrl: url, updatedAt: Date.now() }, { merge: true });
}

/** جيب URL الصورة */
export async function getPassportPhotoUrl(uid: string): Promise<string> {
  if (!configured || !db || !uid) return '';
  try {
    const snap = await getDoc(doc(db, 'passportShares', uid));
    return snap.exists() ? (snap.data().photoUrl || '') : '';
  } catch {
    return '';
  }
}

export interface PassportShare {
  pin: string;
  pinHash?: string;
  expiresAt: number;
  createdAt: number;
  photoUrl?: string;
  authDisplayName?: string;
  authEmail?: string;
  sharedProfile?: Partial<UserHealthProfile> | null;
  sharedSchedules?: TreatmentSchedule[];
  sharedPrescriptions?: SavedPrescription[];
}


async function hashPin(uid: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`${uid}:${pin.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function publicSummaryPayload(uid: string, pinHash: string, expiresAt: number, createdAt: number, profileSnapshot?: UserHealthProfile | null, photoUrl?: string) {
  return stripUndefinedDeep({
    pinHash,
    expiresAt,
    createdAt,
    updatedAt: Date.now(),
    ...(photoUrl ? { photoUrl } : {}),
    authDisplayName: profileSnapshot?.displayName?.trim() || auth?.currentUser?.displayName?.trim() || '',
    sharedProfile: profileSnapshot ? buildSharedProfilePayload(profileSnapshot) : null,
  });
}

export interface PassportAccessLog {
  accessedAt: number;
  note: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function buildSharedProfilePayload(profileSnapshot?: UserHealthProfile | null): Record<string, unknown> | null {
  if (!profileSnapshot) return null;
  const fallbackName =
    profileSnapshot.displayName?.trim() ||
    auth?.currentUser?.displayName?.trim() ||
    auth?.currentUser?.email?.split('@')[0] ||
    '';
  return stripUndefinedDeep({
    displayName: fallbackName,
    age: profileSnapshot.age || '',
    weightKg: profileSnapshot.weightKg || '',
    gender: profileSnapshot.gender || '',
    bloodType: profileSnapshot.bloodType || '',
    emergencyContact: profileSnapshot.emergencyContact || '',
    pregnancyStatus: profileSnapshot.pregnancyStatus || 'unknown',
    renalStatus: profileSnapshot.renalStatus || 'unknown',
    hepaticStatus: profileSnapshot.hepaticStatus || 'unknown',
    allergies: Array.isArray(profileSnapshot.allergies) ? profileSnapshot.allergies : [],
    medications: Array.isArray(profileSnapshot.medications) ? profileSnapshot.medications : [],
    chronicConditions: Array.isArray(profileSnapshot.chronicConditions)
      ? profileSnapshot.chronicConditions
      : [],
  });
}

/**
 * مزامنة تلقائية لبيانات المريض الصحية مع مستند البطاقة الذكية `passportShares/{uid}`
 * بحيث يرى الطبيب أو الممرض أحدث البيانات فور مسح الـ QR حتى لو عدّل المريض بياناته بعد تفعيل البطاقة.
 */
export async function syncProfileToPassportShare(
  uid: string,
  profileSnapshot: UserHealthProfile,
  _extras?: {
    schedules?: TreatmentSchedule[];
    prescriptions?: SavedPrescription[];
    authDisplayName?: string;
    authEmail?: string;
  }
): Promise<void> {
  if (!configured || !db || !uid) return;
  try {
    // Only refresh the public summary while a share is actually active.
    // Schedules, prescriptions and email are never copied to the public doc.
    const priv = await getDoc(doc(db, 'passportShares', uid));
    if (!priv.exists()) return;
    const d = priv.data();
    const expiresAt = typeof d.expiresAt === 'number' ? d.expiresAt : 0;
    if (expiresAt <= Date.now() || typeof d.pin !== 'string' || !d.pin) return;
    const pinHash = await hashPin(uid, d.pin);
    await setDoc(
      doc(db, 'passportPublic', uid),
      publicSummaryPayload(uid, pinHash, expiresAt, typeof d.createdAt === 'number' ? d.createdAt : Date.now(), profileSnapshot, typeof d.photoUrl === 'string' ? d.photoUrl : ''),
      { merge: true }
    );
  } catch {
    /* ignore offline or permission errors */
  }
}

export async function getPassportShare(uid: string): Promise<PassportShare | null> {
  if (!configured || !db || !uid) return null;
  const toShare = (d: Record<string, unknown>): PassportShare | null => {
    const cleanPin = typeof d.pin === 'string' ? d.pin.trim() : '';
    const pinHash = typeof d.pinHash === 'string' ? d.pinHash : '';
    const expiresAt = typeof d.expiresAt === 'number' ? d.expiresAt : 0;
    if (!cleanPin && !pinHash && expiresAt <= 0 && !d.sharedProfile && !d.photoUrl) return null;
    return {
      pin: cleanPin,
      pinHash,
      expiresAt,
      createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
      photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : '',
      authDisplayName: typeof d.authDisplayName === 'string' ? d.authDisplayName : '',
      authEmail: '',
      sharedProfile: (d.sharedProfile as Partial<UserHealthProfile> | null) || null,
      sharedSchedules: [],
      sharedPrescriptions: [],
    };
  };
  try {
    const snap = await getDoc(doc(db, 'passportShares', uid));
    if (snap.exists()) return toShare(snap.data());
  } catch {
    /* visitor: private doc is owner-only, fall through to the public summary */
  }
  try {
    const pub = await getDoc(doc(db, 'passportPublic', uid));
    return pub.exists() ? toShare(pub.data()) : null;
  } catch {
    return null;
  }
}

export async function sharePassport(
  uid: string,
  pin: string,
  hours: number,
  profileSnapshot?: UserHealthProfile,
  _extras?: {
    schedules?: TreatmentSchedule[];
    prescriptions?: SavedPrescription[];
    authDisplayName?: string;
    authEmail?: string;
  }
): Promise<void> {
  if (!configured || !db || !uid) return;
  const now = Date.now();
  const effectiveHours = Math.min(hours > 0 ? hours : 24, 24 * 7);
  const expiresAt = now + effectiveHours * 60 * 60 * 1000;
  const existing = await getDoc(doc(db, 'passportShares', uid)).catch(() => null);
  const photoUrl = existing?.exists() && typeof existing.data().photoUrl === 'string' ? existing.data().photoUrl : '';
  await setDoc(
    doc(db, 'passportShares', uid),
    { pin: pin.trim(), expiresAt, createdAt: now, updatedAt: now, ...(photoUrl ? { photoUrl } : {}) },
    { merge: true }
  );
  const pinHash = await hashPin(uid, pin);
  await setDoc(
    doc(db, 'passportPublic', uid),
    publicSummaryPayload(uid, pinHash, expiresAt, now, profileSnapshot || null, photoUrl)
  );
}

export async function revokePassport(uid: string): Promise<void> {
  if (!configured || !db || !uid) return;
  await setDoc(doc(db, 'passportShares', uid), { expiresAt: 0, updatedAt: Date.now() }, { merge: true });
  const { deleteDoc } = await import('firebase/firestore');
  await deleteDoc(doc(db, 'passportPublic', uid)).catch(() => {});
}

export async function isPassportValid(share: PassportShare | null, enteredPin: string, uid = ''): Promise<boolean> {
  if (!share || share.expiresAt <= 0 || Date.now() > share.expiresAt) return false;
  if (share.pinHash && uid) return (await hashPin(uid, enteredPin)) === share.pinHash;
  return Boolean(share.pin) && share.pin === enteredPin.trim();
}

export async function logPassportAccess(uid: string): Promise<void> {
  if (!configured || !db || !uid) return;
  try {
    await addDoc(collection(db, 'passportShares', uid, 'accessLogs'), {
      accessedAt: Date.now(),
      note: 'passport_viewed',
    });
  } catch {
    /* اختياري */
  }
}

export async function getPassportAccessLogs(uid: string): Promise<PassportAccessLog[]> {
  if (!configured || !db || !uid) return [];
  try {
    const { getDocs } = await import('firebase/firestore');
    const snap = await getDocs(collection(db, 'passportShares', uid, 'accessLogs'));
    return snap.docs
      .map((d) => d.data() as PassportAccessLog)
      .sort((a, b) => b.accessedAt - a.accessedAt)
      .slice(0, 10);
  } catch {
    return [];
  }
}
