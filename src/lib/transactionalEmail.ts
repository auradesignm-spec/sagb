import { auth } from './firebase';
import type {
  TransactionalEmailDetails,
  TransactionalEmailEventType,
} from './transactionalEmailTemplates';

export interface TransactionalEmailClientPayload {
  to: string;
  eventType: TransactionalEmailEventType;
  memberName: string;
  details: TransactionalEmailDetails;
}

export interface TransactionalEmailClientResult {
  ok: boolean;
  id?: string;
  skipped: boolean;
  skippedReason?: string;
  error?: string;
}

export const TRANSACTIONAL_EMAIL_SENT_TOAST_AR =
  'تم الحفظ وإرسال إشعار للعضو عبر البريد الإلكتروني';

/**
 * Browser-safe helper that sends a transactional email notification request
 * to our authenticated server route POST /api/send-email.
 * Never holds or references any Resend API key and never throws.
 */
export async function dispatchTransactionalEmailNotification(
  payload: TransactionalEmailClientPayload
): Promise<TransactionalEmailClientResult> {
  const cleanTo = payload.to.trim().toLowerCase();
  if (!cleanTo || !cleanTo.includes('@')) {
    console.warn('[SAGB Email] Skipping transactional email: invalid recipient address.', {
      eventType: payload.eventType,
    });
    return {
      ok: false,
      skipped: true,
      skippedReason: 'INVALID_RECIPIENT',
    };
  }

  try {
    const user = auth.currentUser;
    if (!user) {
      console.warn('[SAGB Email] Skipping transactional email: no authenticated Firebase user.');
      return {
        ok: false,
        skipped: true,
        skippedReason: 'UNAUTHENTICATED',
      };
    }

    const token = await user.getIdToken();
    const response = await fetch('/api/send-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: cleanTo,
        eventType: payload.eventType,
        memberName: payload.memberName.trim() || 'عضو ساجب',
        details: payload.details,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      id?: string;
      skipped?: boolean;
      skippedReason?: string;
      error?: string;
    };

    if (!response.ok || data.ok === false) {
      console.error('[SAGB Email] /api/send-email returned error:', {
        status: response.status,
        eventType: payload.eventType,
        error: data.error,
      });
      return {
        ok: false,
        skipped: false,
        error: data.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      id: data.id,
      skipped: Boolean(data.skipped),
      skippedReason: data.skippedReason,
    };
  } catch (err) {
    console.error('[SAGB Email] Failed to call /api/send-email:', err);
    return {
      ok: false,
      skipped: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}
