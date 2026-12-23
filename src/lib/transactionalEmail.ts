import { auth } from './firebase';
import type {
  BroadcastScope,
  TelegramNotifyEventType,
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

export interface TransactionalBroadcastClientPayload {
  eventType: TransactionalEmailEventType;
  scope: BroadcastScope;
  recipientUids?: string[];
  excludeSender?: boolean;
  details: TransactionalEmailDetails;
}

export interface TransactionalBroadcastClientResult {
  ok: boolean;
  sent: number;
  failed: number;
  recipientCount: number;
  skipped: boolean;
  skippedReason?: string;
  error?: string;
}

export const TRANSACTIONAL_EMAIL_SENT_TOAST_AR =
  'تم الحفظ وإرسال إشعار للعضو عبر البريد الإلكتروني';

/**
 * Browser-safe helper that sends a transactional email notification request
 * to our authenticated server route POST /api/send-email.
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

/**
 * Browser-safe helper that requests a privacy-safe BCC broadcast email from
 * POST /api/send-email-broadcast. Recipients are resolved strictly server-side.
 */
export async function dispatchTransactionalEmailBroadcast(
  payload: TransactionalBroadcastClientPayload
): Promise<TransactionalBroadcastClientResult> {
  try {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: true,
        skippedReason: 'UNAUTHENTICATED',
      };
    }

    const token = await user.getIdToken();
    const response = await fetch('/api/send-email-broadcast', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        eventType: payload.eventType,
        scope: payload.scope,
        recipientUids: payload.recipientUids || [],
        excludeSender: payload.excludeSender ?? true,
        details: payload.details,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<TransactionalBroadcastClientResult>;
    if (!response.ok || data.ok === false) {
      console.error('[SAGB Email] /api/send-email-broadcast returned error:', {
        status: response.status,
        eventType: payload.eventType,
        scope: payload.scope,
        error: data.error,
      });
      return {
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: data.error || `HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      sent: Number(data.sent || 0),
      failed: Number(data.failed || 0),
      recipientCount: Number(data.recipientCount || 0),
      skipped: Boolean(data.skipped),
      skippedReason: data.skippedReason,
    };
  } catch (err) {
    console.error('[SAGB Email] Failed to call /api/send-email-broadcast:', err);
    return {
      ok: false,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}

export interface GeneralAnnouncementDiagnostics {
  totalMembers: number;
  withEmail: number;
  excludedByStatus: number;
  excludedByOptOut: number;
  excludedSelf: number;
  eligibleCount: number;
}

export interface GeneralAnnouncementEligibilitySummary {
  totalRead: number;
  eligibleCount: number;
  excludedCounts: {
    self_excluded: number;
    inactive: number;
    pending_approval: number;
    opted_out: number;
    missing_email: number;
    duplicate_email: number;
  };
  diagnostics?: GeneralAnnouncementDiagnostics;
}

export interface GeneralAnnouncementDiagnostic {
  isBootstrapAdmin: boolean;
  hasAdminMarker: boolean;
  callerApproval: string;
  callerRole: string;
  firestoreStatus: string;
}

export interface GeneralAnnouncementRestDiagnostics {
  projectId: string;
  callerUidMasked: string;
  adminDocStatus: number;
  memberDocStatus: number;
  bannedDocStatus: number;
  listStatus: number;
  runQueryStatus: number;
  hint: string;
}

export interface GeneralAnnouncementNotifyResult {
  ok: boolean;
  channel?: 'telegram' | 'email';
  telegramMessageId?: number;
  telegramStatus?: number;
  telegramErrorCode?: number;
  telegramDescription?: string;
  migrateToChatId?: number;
  url: string;
  method: 'POST';
  status: number;
  responseText?: string;
  sent: number;
  failed: number;
  recipientCount: number;
  eligibleCount: number;
  totalMembersRead?: number;
  eligibilitySummary?: GeneralAnnouncementEligibilitySummary;
  diagnostics?: GeneralAnnouncementDiagnostics;
  diagnostic?: GeneralAnnouncementDiagnostic;
  restDiagnostics?: GeneralAnnouncementRestDiagnostics;
  skipped: boolean;
  skippedReason?: string;
  errorCode?: string;
  readMode?: string;
  serverStatus?: number;
  retryAfterSec?: number;
  error?: string;
}

const GENERAL_ANNOUNCEMENT_API_URL = '/api/announcements/notify';
const GENERAL_ANNOUNCEMENT_API_METHOD = 'POST' as const;

/**
 * Triggers server-side bulk BCC email notification (50/batch) for a message
 * published in the General (#عام) chat channel. Never holds API keys or sends
 * any client-supplied email list, and never throws.
 */
export async function notifyGeneralAnnouncement(input: {
  messageId?: string;
  messageText: string;
}): Promise<GeneralAnnouncementNotifyResult> {
  const url = GENERAL_ANNOUNCEMENT_API_URL;
  const method = GENERAL_ANNOUNCEMENT_API_METHOD;
  const cleanText = input.messageText.trim().slice(0, 2000);
  if (!cleanText) {
    return {
      ok: false,
      url,
      method,
      status: 400,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      eligibleCount: 0,
      skipped: true,
      skippedReason: 'EMPTY_MESSAGE',
    };
  }

  return sendNotifyEndpointRequest({
    eventType: 'general_announcement',
    messageId: input.messageId,
    messageText: cleanText,
  });
}

/**
 * Sends a concise Telegram group summary for one of the approved high-signal
 * portal events. Never throws and never blocks Firestore writes.
 */
export async function notifyTelegramEvent(input: {
  eventType: Exclude<TelegramNotifyEventType, 'general_announcement'>;
  entityId?: string;
  title?: string;
  messageText: string;
}): Promise<GeneralAnnouncementNotifyResult> {
  const cleanTitle = input.title ? input.title.trim().slice(0, 140) : undefined;
  const cleanText = input.messageText.trim().slice(0, 600) || cleanTitle || '';
  return sendNotifyEndpointRequest({
    eventType: input.eventType,
    messageId: input.entityId,
    title: cleanTitle || undefined,
    messageText: cleanText,
  });
}

/**
 * Sends a concise Telegram group summary when an idea is officially approved.
 * Silently skips on errors so idea approval in Firestore is never blocked.
 */
export async function notifyIdeaApprovedTelegram(input: {
  ideaId?: string;
  ideaTitle: string;
  summary?: string;
}): Promise<GeneralAnnouncementNotifyResult> {
  return notifyTelegramEvent({
    eventType: 'idea_approved',
    entityId: input.ideaId,
    title: input.ideaTitle,
    messageText: (input.summary || '').trim().slice(0, 400) || input.ideaTitle,
  });
}

async function sendNotifyEndpointRequest(input: {
  eventType: TelegramNotifyEventType;
  messageId?: string;
  title?: string;
  messageText: string;
}): Promise<GeneralAnnouncementNotifyResult> {
  const url = GENERAL_ANNOUNCEMENT_API_URL;
  const method = GENERAL_ANNOUNCEMENT_API_METHOD;
  const cleanText = input.messageText.trim().slice(0, 2000);
  if (!cleanText) {
    return {
      ok: false,
      url,
      method,
      status: 400,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      eligibleCount: 0,
      skipped: true,
      skippedReason: 'EMPTY_MESSAGE',
    };
  }

  try {
    const user = auth.currentUser;
    if (!user) {
      return {
        ok: false,
        url,
        method,
        status: 401,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        eligibleCount: 0,
        skipped: true,
        skippedReason: 'UNAUTHENTICATED',
      };
    }

    const token = await user.getIdToken();
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        eventType: input.eventType,
        channelId: 'general',
        ...(input.messageId ? { messageId: input.messageId } : {}),
        ...(input.title ? { title: input.title } : {}),
        messageText: cleanText,
      }),
    });

    const retryHeader = response.headers.get('Retry-After');
    const retryAfterSec = retryHeader ? Number(retryHeader) || undefined : undefined;
    const rawResponseText = await response.text().catch(() => '');
    const truncatedResponseText = rawResponseText.slice(0, 600);
    let data: Partial<GeneralAnnouncementNotifyResult> = {};
    if (rawResponseText) {
      try {
        const parsed = JSON.parse(rawResponseText) as unknown;
        if (parsed && typeof parsed === 'object') {
          data = parsed as Partial<GeneralAnnouncementNotifyResult>;
        }
      } catch {
        // Preserve raw non-JSON response text (e.g., HTML 404/502 page) for diagnostics
      }
    }

    const resolvedRecipientCount = Number(data.recipientCount || 0);
    const resolvedEligibleCount =
      typeof data.eligibleCount === 'number' && Number.isFinite(data.eligibleCount)
        ? data.eligibleCount
        : resolvedRecipientCount;

    if (!response.ok || data.ok === false) {
      const normalizedReadMode = data.readMode || 'bearer_rest_api';
      const normalizedServerStatus =
        typeof data.serverStatus === 'number' ? data.serverStatus : response.status;
      console.error('[SAGB Announcements Notify] Server returned error:', {
        url,
        method,
        channel: data.channel,
        status: response.status,
        serverStatus: normalizedServerStatus,
        readMode: normalizedReadMode,
        errorCode: data.errorCode,
        telegramStatus: data.telegramStatus,
        telegramErrorCode: data.telegramErrorCode,
        telegramDescription: data.telegramDescription,
        migrateToChatId: data.migrateToChatId,
        responseText: truncatedResponseText,
        messageId: input.messageId,
        sent: data.sent,
        failed: data.failed,
        eligibleCount: resolvedEligibleCount,
        eligibilitySummary: data.eligibilitySummary,
        diagnostics: data.diagnostics,
        diagnostic: data.diagnostic,
        restDiagnostics: data.restDiagnostics,
        error: data.error,
      });
      return {
        ok: false,
        channel: data.channel,
        telegramMessageId: data.telegramMessageId,
        telegramStatus: data.telegramStatus,
        telegramErrorCode: data.telegramErrorCode,
        telegramDescription: data.telegramDescription,
        migrateToChatId: data.migrateToChatId,
        url,
        method,
        status: response.status,
        responseText: truncatedResponseText,
        sent: Number(data.sent || 0),
        failed: Number(data.failed || 0),
        recipientCount: resolvedRecipientCount,
        eligibleCount: resolvedEligibleCount,
        totalMembersRead: data.totalMembersRead,
        eligibilitySummary: data.eligibilitySummary,
        diagnostics: data.diagnostics,
        diagnostic: data.diagnostic,
        restDiagnostics: data.restDiagnostics,
        skipped: Boolean(data.skipped),
        skippedReason: data.skippedReason,
        errorCode: data.errorCode,
        readMode: normalizedReadMode,
        serverStatus: normalizedServerStatus,
        retryAfterSec,
        error: data.error || `HTTP ${response.status}`,
      };
    }

    const normalizedReadMode = data.readMode || 'bearer_rest_api';
    const normalizedServerStatus =
      typeof data.serverStatus === 'number' ? data.serverStatus : response.status;

    if (
      import.meta.env.DEV &&
      (data.eligibilitySummary || data.diagnostics || data.diagnostic || data.restDiagnostics)
    ) {
      console.info('[SAGB Announcements Notify] Eligibility summary:', {
        channel: data.channel,
        readMode: normalizedReadMode,
        errorCode: data.errorCode,
        serverStatus: normalizedServerStatus,
        diagnostic: data.diagnostic,
        restDiagnostics: data.restDiagnostics,
        eligibilitySummary: data.eligibilitySummary,
        diagnostics: data.diagnostics,
      });
    }

    return {
      ok: true,
      channel: data.channel,
      telegramMessageId: data.telegramMessageId,
      url,
      method,
      status: response.status,
      sent: Number(data.sent || 0),
      failed: Number(data.failed || 0),
      recipientCount: resolvedRecipientCount,
      eligibleCount: resolvedEligibleCount,
      totalMembersRead: data.totalMembersRead,
      eligibilitySummary: data.eligibilitySummary,
      diagnostics: data.diagnostics,
      diagnostic: data.diagnostic,
      restDiagnostics: data.restDiagnostics,
      skipped: Boolean(data.skipped),
      skippedReason: data.skippedReason,
      errorCode: data.errorCode,
      readMode: normalizedReadMode,
      serverStatus: normalizedServerStatus,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'network_error';
    console.error('[SAGB Announcements Notify] Network failure:', {
      url,
      method,
      status: 0,
      readMode: 'bearer_rest_api',
      errorCode: 'MEMBERS_READ_FAILED',
      responseText: errorMessage,
      messageId: input.messageId,
      err,
    });
    return {
      ok: false,
      url,
      method,
      status: 0,
      responseText: errorMessage,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      eligibleCount: 0,
      readMode: 'bearer_rest_api',
      errorCode: 'MEMBERS_READ_FAILED',
      serverStatus: 0,
      skipped: false,
      error: errorMessage,
    };
  }
}
