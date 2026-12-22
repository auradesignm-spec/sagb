import { generateSafeId } from './rbac';
import type { AppRoute, NotificationItem, NotificationType } from '../types/sagb';

export interface NotificationEventPayload {
  type: NotificationType;
  recipientIds: string[];
  title: string;
  message: string;
  link: AppRoute;
  metadata?: Record<string, string | number | boolean>;
}

export interface EmailProviderAdapter {
  readonly name: string;
  isConfigured(): boolean;
  dispatchEmail(payload: {
    toUserId: string;
    subject: string;
    body: string;
    eventType: NotificationType;
  }): Promise<{ delivered: boolean; skippedReason?: string }>;
}

/**
 * Phase-2 Email Adapter Stub (Resend / Nodemailer ready).
 * Wire RESEND_API_KEY or SMTP credentials on the server-side API route later
 * without changing any call site across the application.
 */
export const emailProviderAdapter: EmailProviderAdapter = {
  name: 'resend-webhook-stub',
  isConfigured(): boolean {
    return false;
  },
  async dispatchEmail() {
    return {
      delivered: false,
      skippedReason: 'email_provider_not_configured',
    };
  },
};

export function buildNotificationItems(payload: NotificationEventPayload): NotificationItem[] {
  const uniqueRecipients = Array.from(new Set(payload.recipientIds.filter(Boolean)));
  const now = new Date().toISOString();

  return uniqueRecipients.map((recipientId) => ({
    id: generateSafeId('notif'),
    recipientId,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    read: false,
    link: payload.link,
    createdAt: now,
  }));
}

export function notificationTypeLabel(type: NotificationType, lang: 'ar' | 'en' = 'ar'): string {
  if (lang === 'en') {
    switch (type) {
      case 'ON_ROLE_CHANGED':
        return 'Role Change';
      case 'ON_DEPARTMENT_ACCESS_GRANTED':
        return 'Department Access';
      case 'ON_POINTS_AWARDED':
        return 'Points Update';
      case 'ON_IDEA_SUBMITTED':
        return 'New Idea';
      case 'ON_IDEA_STATUS_UPDATED':
        return 'Idea Update';
      case 'ON_JOIN_REQUEST':
        return 'Join Request';
      case 'ON_JOIN_APPROVED':
        return 'Account Approved';
      case 'ON_USER_ONBOARDED':
        return 'New Pending Signup';
      case 'ON_CHAT_MENTION':
        return 'Chat Mention';
      case 'ON_CHAT_ANNOUNCEMENT':
        return 'Announcement';
      case 'ON_LEAVE_REQUEST_SUBMITTED':
        return 'Leave Request';
      case 'ON_LEAVE_REQUEST_DECIDED':
        return 'Leave Decision';
      case 'ON_ADMIN_INCIDENT':
        return 'Admin Alert';
      case 'ON_MEMBER_REPORT':
        return 'Executive Report';
      case 'ON_DM_MESSAGE':
        return 'Direct Message';
      case 'ON_EVENT_CREATED':
        return 'New Event';
      case 'ON_PERMISSIONS_UPDATED':
        return 'Permissions Updated';
    }
  }
  switch (type) {
    case 'ON_ROLE_CHANGED':
      return 'تغيير صلاحية';
    case 'ON_DEPARTMENT_ACCESS_GRANTED':
      return 'دخول قسم';
    case 'ON_POINTS_AWARDED':
      return 'تحديث نقاط';
    case 'ON_IDEA_SUBMITTED':
      return 'فكرة جديدة';
    case 'ON_IDEA_STATUS_UPDATED':
      return 'تحديث فكرة';
    case 'ON_JOIN_REQUEST':
      return 'طلب انضمام';
    case 'ON_JOIN_APPROVED':
      return 'اعتماد الحساب';
    case 'ON_USER_ONBOARDED':
      return 'تسجيل جديد بانتظار الاعتماد';
    case 'ON_CHAT_MENTION':
      return 'إشارة في المحادثة';
    case 'ON_CHAT_ANNOUNCEMENT':
      return 'إعلان عام';
    case 'ON_LEAVE_REQUEST_SUBMITTED':
      return 'طلب إجازة';
    case 'ON_LEAVE_REQUEST_DECIDED':
      return 'قرار إجازة';
    case 'ON_ADMIN_INCIDENT':
      return 'تنبيه إداري';
    case 'ON_MEMBER_REPORT':
      return 'بلاغ للإدارة العليا';
    case 'ON_DM_MESSAGE':
      return 'رسالة خاصة';
    case 'ON_EVENT_CREATED':
      return 'فعالية جديدة';
    case 'ON_PERMISSIONS_UPDATED':
      return 'تحديث الصلاحيات';
  }
}

export async function dispatchNotificationEvent(
  payload: NotificationEventPayload,
  onInAppCreate: (items: NotificationItem[]) => Promise<void> | void
): Promise<NotificationItem[]> {
  const items = buildNotificationItems(payload);
  await onInAppCreate(items);

  if (emailProviderAdapter.isConfigured()) {
    await Promise.allSettled(
      payload.recipientIds.map((toUserId) =>
        emailProviderAdapter.dispatchEmail({
          toUserId,
          subject: payload.title,
          body: payload.message,
          eventType: payload.type,
        })
      )
    );
  }

  return items;
}
