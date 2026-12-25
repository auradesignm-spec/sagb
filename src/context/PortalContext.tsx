import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  deleteObject,
  ref as storageRef,
} from 'firebase/storage';
import { INITIAL_DEPARTMENTS } from '../data/seedData';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
  storage,
  testConnection,
} from '../lib/firebase';
import { usePageVisible } from '../hooks/useQuotaGuards';
import { clearAllQueryCache } from '../lib/queryCache';
import {
  registerListener,
  setQuotaRoute,
  trackCacheHit,
  trackDeduped,
  trackRead,
  trackSkippedNoOp,
  trackWrite,
} from '../lib/quotaTelemetry';
import { dispatchNotificationEvent } from '../lib/notifications';
import {
  TRANSACTIONAL_EMAIL_SENT_TOAST_AR,
  dispatchTransactionalEmailBroadcast,
  dispatchTransactionalEmailNotification,
  notifyIdeaApprovedTelegram,
  notifyTelegramEvent,
} from '../lib/transactionalEmail';
import { postPublicEventMessage, sendPrivateEventMessage } from '../lib/eventDispatch';
import type {
  TransactionalEmailDetails,
  TransactionalEmailEventType,
} from '../lib/transactionalEmailTemplates';
import { triggerCelebration } from '../lib/celebration';
import {
  canAccessDepartment,
  canCreateIdea,
  canCreatePlan,
  canEditIdea,
  canEditPlan,
  canManageDepartment,
  filterDepartmentMembers,
  isAdmin as isAdminPermission,
  sanitizePermissionsOverride,
  splitLeaderboardMembers,
} from '../lib/permissions';
import {
  extractFirestoreErrorDetails,
  formatFirestoreOperationError,
} from '../lib/governance';
import {
  canPromoteToHead,
  computeEffectiveRole,
  generateSafeId,
} from '../lib/rbac';
import {
  adminEditMemberSchema,
  formatFullPhone,
  onboardingSubmissionSchema,
  profileEditSchema,
} from '../lib/onboarding';
import {
  DEFAULT_BRANDING,
  deriveLogoMark,
  loadCachedBranding,
  normalizeLegacyBranding,
  OFFICIAL_SAGB_LOGO_URL,
  saveCachedBranding,
  siteBrandingSchema,
  type SiteBranding,
} from '../lib/branding';
import {
  clearLocalBrandingLogo,
  loadLocalBrandingLogo,
  saveLocalBrandingLogo,
} from '../lib/localLogoStore';
import {
  clampAccessoryConfig,
  clearLocalAvatar,
  compactAccessoryDataUrlForFirestore,
  CUSTOM_ACCESSORY_MAX_DIM,
  CUSTOM_ACCESSORY_MIN_DIM,
  extractOwnStorageAvatarPath,
  isSafeAccessoryUrl,
  isValidAccessoryConfig,
  isValidAvatarAccessory,
  isValidCustomAccessoryId,
  isValidFirestoreAvatarDataUrl,
  resolveSafePreservedPhotoUrl,
  sanitizeStoredPhotoUrl,
  saveAvatarAccessory,
  syncCustomAvatarAccessories,
  toCompactExternalPhotoUrl,
  type AvatarAccessoryId,
  type PreparedAvatarUpload,
} from '../lib/avatarAccessories';
import {
  getIdeaCategoryMeta,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_CATEGORIES,
  normalizeIdeaCategory,
} from '../config/ideaFormFields';
import { isTransientFirestoreError } from '../lib/ideaDrafts';
import {
  EVAL_MARKER,
  packAdminEvaluationFeedback,
  parseAdminEvaluationFromFeedback,
  parseQuickIdeaDetails,
} from '../lib/ideaForms';
import {
  canOfficiallyEvaluateIdea,
  getCommitteeSlotMeta,
  getCommitteeUids,
  getReviewerRoleMeta,
  IDEA_COMMITTEE_ROLE_KEYS,
  ideaReviewCommitteeSchema,
  loadCachedIdeaCommittee,
  normalizeIdeaReviewCommittee,
  resolveEffectiveReviewerRole,
  saveCachedIdeaCommittee,
} from '../lib/ideaCommittee';
import {
  buildArchiveAuditSummary,
  buildPermanentDeleteAuditSummary,
  buildRestoreAuditSummary,
  canAccessIdeaTrash,
  canArchiveIdea,
  canPermanentlyDeleteIdea,
  filterActiveIdeas,
  normalizeArchiveActorName,
  sortArchivedIdeasDesc,
} from '../lib/ideaArchive';
import {
  dedupeTargetUserIds,
  formatBatchAuditSummary,
  formatBatchFirestoreError,
  formatBatchPointsReason,
  type BatchPointsMemberResult,
  type BatchPointsResult,
} from '../lib/pointsBatch';
import {
  batchAwardPointsSchema,
  ideaRatingSchema,
  sanitizePlainText,
  suggestIdeaSchema,
} from '../lib/validation';
import {
  canModerateMember,
  computeSuspendedUntilIso,
  moderationReasonSchema,
  type SuspendDurationKey,
} from '../lib/memberModeration';
import {
  computeNextStreak,
  engagementConfigSchema,
  getMuscatDateKey,
  getMuscatMonthKey,
  loadCachedEngagementConfig,
  markDailyVisitRecorded,
  normalizeEngagementConfig,
  normalizeMemberStats,
  saveCachedEngagementConfig,
  shouldRecordDailyVisit,
} from '../lib/gamification';
import type {
  AgencyAnnouncement,
  AppRoute,
  ApprovalStatus,
  AuditLogEntry,
  AvatarAccessoryConfig,
  CustomAvatarAccessory,
  Department,
  DepartmentSlug,
  DepartmentTask,
  EngagementConfig,
  IdeaAdminEvaluation,
  IdeaCategoryId,
  IdeaReviewCommittee,
  IdeaStatus,
  IdeaSubmission,
  JoinRequest,
  MemberProfile,
  NotificationItem,
  OnboardingStatus,
  TaskPriority,
  TaskStatus,
  UserRole,
} from '../types/sagb';
import type { PointsLedgerEntry } from '../types/sagb';

export type SessionMode = 'unauthenticated' | 'firebase';

export interface ApproveJoinRequestInput {
  uid: string;
  title: string;
  role: UserRole;
  departmentIds: DepartmentSlug[];
  headDepartmentIds: DepartmentSlug[];
  initialPoints: number;
  adminNote: string;
}

export interface CompleteOnboardingInput {
  fullName: string;
  email: string;
  phoneCountryCode: string;
  phoneLocal: string;
  requestedDepartmentId: DepartmentSlug;
  secondaryDepartmentId?: DepartmentSlug | '';
}

export interface UpdateMyProfileInput {
  fullName: string;
  title?: string;
  phoneCountryCode: string;
  phoneLocal: string;
  emergencyPhoneCountryCode?: string;
  emergencyPhoneLocal?: string;
  photoURL?: string;
  explicitRemovePhoto?: boolean;
}

export interface MemberPrivateInfo {
  uid: string;
  email: string;
  phone: string;
  phoneCountryCode: string;
  emergencyPhone: string;
  emergencyPhoneCountryCode: string;
}

export interface AdminUpdateMemberInput {
  uid: string;
  displayName: string;
  title: string;
  email: string;
  phoneCountryCode?: string;
  phoneLocal?: string;
  emergencyPhoneCountryCode?: string;
  emergencyPhoneLocal?: string;
  photoURL?: string;
  explicitRemovePhoto?: boolean;
  role: UserRole;
  approvalStatus: ApprovalStatus;
}

export interface RegisterPhoneInput {
  phoneCountryCode: string;
  phoneLocal: string;
  emergencyPhoneCountryCode?: string;
  emergencyPhoneLocal?: string;
}

interface PortalContextValue {
  authReady: boolean;
  workspaceLoading: boolean;
  sessionMode: SessionMode;
  authEmail: string;
  authEmailReadOnly: boolean;
  currentUser: MemberProfile | null;
  myJoinRequest: JoinRequest | null;
  joinRequests: JoinRequest[];
  pendingRequestsCount: number;
  activeRoute: AppRoute;
  setActiveRoute: (route: AppRoute) => void;
  members: MemberProfile[];
  departments: Department[];
  ideas: IdeaSubmission[];
  ideasHasMore: boolean;
  ideasLoadingMore: boolean;
  featuredIdeas: IdeaSubmission[];
  featuredLoaded: boolean;
  featuredLoading: boolean;
  archivedIdeas: IdeaSubmission[];
  archivedLoaded: boolean;
  archivedLoading: boolean;
  myIdeaVotes: Record<string, number>;
  tasks: DepartmentTask[];
  announcements: AgencyAnnouncement[];
  pointsLedger: PointsLedgerEntry[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  unreadCount: number;
  toast: { id: string; text: string; tone: 'success' | 'error' | 'info' } | null;
  clearToast: () => void;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    displayName: string,
    title: string,
    email: string,
    password: string,
    phones?: RegisterPhoneInput
  ) => Promise<void>;
  resetPasswordWithEmail: (email: string) => Promise<{ cooldownSec: number }>;
  logout: () => Promise<void>;
  completeOnboarding: (input: CompleteOnboardingInput) => Promise<{ ok: boolean; error?: string }>;
  updateMyProfile: (input: UpdateMyProfileInput) => Promise<{ ok: boolean; error?: string }>;
  uploadMyAvatar: (
    input: string | PreparedAvatarUpload
  ) => Promise<{
    ok: boolean;
    url?: string;
    storageProvider?: 'firebase' | 'server';
    localFallback?: boolean;
    error?: string;
  }>;
  customAccessories: CustomAvatarAccessory[];
  saveMyAvatarProfile: (input: {
    photoURL?: string;
    avatarAccessory?: AvatarAccessoryId;
    avatarAccessoryId?: string | null;
    avatarAccessoryConfig?: AvatarAccessoryConfig | null;
    explicitRemove?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  uploadCustomAvatarAccessory: (input: {
    name: string;
    dataUrl: string;
    defaultConfig: AvatarAccessoryConfig;
  }) => Promise<{ ok: boolean; accessory?: CustomAvatarAccessory; error?: string }>;
  updateCustomAvatarAccessory: (
    id: string,
    input: { name?: string; defaultConfig: AvatarAccessoryConfig }
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteCustomAvatarAccessory: (id: string) => Promise<{ ok: boolean; error?: string }>;
  updateMyAvatarUrl: (
    photoURL: string,
    options?: { explicitRemove?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  loadMemberPrivateInfo: (uid: string) => Promise<MemberPrivateInfo | null>;
  resolveMemberEmail: (uid: string) => Promise<string | undefined>;
  adminUpdateMemberProfile: (input: AdminUpdateMemberInput) => Promise<{ ok: boolean; error?: string }>;
  suspendMember: (
    uid: string,
    reason: string,
    duration: SuspendDurationKey
  ) => Promise<{ ok: boolean; error?: string }>;
  banMember: (uid: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  restoreMember: (uid: string) => Promise<{ ok: boolean; error?: string }>;
  deleteMemberAccount: (
    uid: string,
    options?: { alsoBan?: boolean; reason?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  branding: SiteBranding;
  resolvedLogoUrl: string;
  hasLocalLogo: boolean;
  saveLocalLogo: (bytes: Uint8Array, mimeType: string) => Promise<boolean>;
  clearLocalLogo: () => Promise<void>;
  uploadBrandLogo: (
    dataBase64: string
  ) => Promise<{ ok: boolean; url?: string; error?: string; status?: number }>;
  updateSiteBranding: (input: {
    siteName: string;
    logoMark: string;
    logoUrl: string;
    authTitle?: string;
    authSubtitle?: string;
    heroTitle?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateMyJoinRequest: (title: string, note: string) => Promise<boolean>;
  approveJoinRequest: (input: ApproveJoinRequestInput) => Promise<boolean>;
  rejectJoinRequest: (uid: string, adminNote: string) => Promise<boolean>;
  grantMemberToDepartment: (uid: string, deptId: DepartmentSlug) => Promise<void>;
  removeMemberFromDepartment: (uid: string, deptId: DepartmentSlug) => Promise<void>;
  toggleDepartmentHead: (uid: string, deptId: DepartmentSlug) => Promise<void>;
  toggleDepartmentWrite: (uid: string, deptId: DepartmentSlug) => Promise<void>;
  awardPoints: (input: {
    targetUserId: string;
    delta: number;
    category: string;
    reason: string;
  }) => Promise<boolean>;
  awardPointsBatch: (input: {
    targetUserIds: string[];
    delta: number;
    category: string;
    reason: string;
  }) => Promise<BatchPointsResult>;
  submitIdea: (
    payload: Record<string, string>,
    options?: {
      onError?: (details: { code: string; message: string; status: number | null }) => void;
    }
  ) => Promise<boolean>;
  loadMoreIdeas: () => Promise<void>;
  loadFeaturedIdeas: (force?: boolean) => Promise<void>;
  loadArchivedIdeas: (force?: boolean) => Promise<void>;
  rateIdea: (ideaId: string, score: number) => Promise<boolean>;
  toggleFeatureIdea: (ideaId: string, nextFeatured: boolean) => Promise<boolean>;
  reviewIdea: (
    ideaId: string,
    status: IdeaStatus,
    feedback: string
  ) => Promise<boolean>;
  updateIdea: (
    ideaId: string,
    input: {
      title: string;
      category: IdeaCategoryId;
      description: string;
      goal: string;
      status?: IdeaStatus;
      feedback?: string;
    }
  ) => Promise<boolean>;
  archiveIdea: (ideaId: string) => Promise<boolean>;
  restoreIdea: (ideaId: string) => Promise<boolean>;
  deleteIdea: (ideaId: string) => Promise<boolean>;
  createTask: (input: {
    title: string;
    description: string;
    priority: TaskPriority;
    assigneeId?: string;
    assigneeIds?: string[];
    dueDate: string;
    departmentId: DepartmentSlug;
  }) => Promise<boolean>;
  updateTaskStatus: (taskId: string, status: TaskStatus) => Promise<void>;
  createAnnouncement: (title: string, body: string) => Promise<boolean>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  engagementConfig: EngagementConfig;
  saveEngagementConfig: (
    next: Omit<EngagementConfig, 'updatedAt' | 'updatedBy'>
  ) => Promise<{ ok: boolean; error?: string }>;
  ideaReviewCommittee: IdeaReviewCommittee;
  saveIdeaReviewCommittee: (
    next: Pick<IdeaReviewCommittee, 'lead_reviewer' | 'deputy_1' | 'deputy_2'>
  ) => Promise<{ ok: boolean; error?: string }>;
  assignMemberBadges: (uid: string, badgeIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  trackIdeaHandoffRollup: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

const IDEAS_PAGE_SIZE = 20;
const FEATURED_IDEAS_LIMIT = 50;
const ARCHIVED_IDEAS_LIMIT = 50;

function mapIdeaDoc(id: string, data: DocumentData): IdeaSubmission {
  const rawSum =
    typeof data.ratingSum === 'number' && Number.isFinite(data.ratingSum) ? data.ratingSum : 0;
  const rawCount =
    typeof data.ratingCount === 'number' && Number.isFinite(data.ratingCount)
      ? data.ratingCount
      : 0;
  const rawAvg =
    typeof data.ratingAvg === 'number' && Number.isFinite(data.ratingAvg)
      ? data.ratingAvg
      : rawCount > 0
      ? Math.round((rawSum / rawCount) * 10) / 10
      : 0;
  const createdAt = normalizeTimestamp(data.createdAt);
  const updatedAt = normalizeTimestamp(data.updatedAt);
  const rawDescription = typeof data.description === 'string' ? data.description : '';
  const rawGoal = typeof data.goal === 'string' ? data.goal : '';
  const rawFeedback = typeof data.feedback === 'string' ? data.feedback : '';
  const rawAuthorName = typeof data.authorName === 'string' ? data.authorName : '';
  const parsedQuick = parseQuickIdeaDetails({
    description: rawDescription,
    goal: rawGoal,
    authorName: rawAuthorName,
    createdAt,
  });
  const parsedEval = parseAdminEvaluationFromFeedback(rawFeedback, id);
  return {
    ...(data as IdeaSubmission),
    id,
    authorPhotoURL: typeof data.authorPhotoURL === 'string' ? data.authorPhotoURL : '',
    ratingSum: rawSum,
    ratingCount: rawCount,
    ratingAvg: rawAvg,
    isFeatured: Boolean(data.isFeatured),
    featuredAt: data.featuredAt ? normalizeTimestamp(data.featuredAt) : null,
    featuredBy: typeof data.featuredBy === 'string' ? data.featuredBy : null,
    isArchived: Boolean(data.isArchived),
    archivedAt: data.archivedAt ? normalizeTimestamp(data.archivedAt) : null,
    archivedBy: typeof data.archivedBy === 'string' ? data.archivedBy : null,
    archivedByName: typeof data.archivedByName === 'string' ? data.archivedByName : null,
    quickMeta: parsedQuick.meta || undefined,
    adminEvaluation: parsedEval || undefined,
    createdAt,
    updatedAt,
  };
}

function getMyVotesStorageKey(uid: string): string {
  return `sagb_my_idea_votes_v1:${uid}`;
}

function readMyVotesFromStorage(uid: string): Record<string, number> {
  if (typeof window === 'undefined' || !uid) return {};
  try {
    const raw = window.localStorage.getItem(getMyVotesStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 10) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeMyVotesToStorage(uid: string, votes: Record<string, number>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(getMyVotesStorageKey(uid), JSON.stringify(votes));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeTimestamp(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapMemberDoc(data: Record<string, unknown>): MemberProfile {
  const deptIds = Array.isArray(data.departmentIds) ? (data.departmentIds as DepartmentSlug[]) : [];
  const assignedDepts = Array.isArray(data.assignedDepartments)
    ? (data.assignedDepartments as DepartmentSlug[])
    : undefined;
  const headIds = Array.isArray(data.headDepartmentIds)
    ? (data.headDepartmentIds as DepartmentSlug[])
    : [];
  const writeIds = Array.isArray(data.writeDepartmentIds)
    ? (data.writeDepartmentIds as DepartmentSlug[])
    : deptIds;
  const pts = typeof data.points === 'number' ? data.points : 0;
  const role = (data.role as UserRole) || 'member';
  const approvalStatus = (data.approvalStatus as ApprovalStatus) || 'pending';
  const hasExplicitOnboarding = typeof data.onboardingCompleted === 'boolean';
  const onboardingCompleted = hasExplicitOnboarding
    ? (data.onboardingCompleted as boolean)
    : role === 'admin' || approvalStatus === 'approved';
  const onboardingStatus: OnboardingStatus =
    (data.onboardingStatus as OnboardingStatus) ||
    (role === 'admin' || approvalStatus === 'approved'
      ? 'approved'
      : onboardingCompleted
      ? approvalStatus === 'rejected'
        ? 'rejected'
        : 'pending_approval'
      : 'incomplete');

  return {
    uid: String(data.uid || ''),
    displayName: String(data.displayName || 'عضو ساجب'),
    title: String(data.title || 'عضو الفريق'),
    photoURL:
      typeof data.photoURL === 'string' && data.photoURL.trim()
        ? sanitizeStoredPhotoUrl(data.photoURL) || undefined
        : undefined,
    ...(data.photoUpdatedAt ? { photoUpdatedAt: normalizeTimestamp(data.photoUpdatedAt) } : {}),
    ...(isValidAvatarAccessory(data.avatarAccessory)
      ? { avatarAccessory: data.avatarAccessory }
      : {}),
    ...(data.avatarAccessoryId === null || data.avatarAccessoryId === ''
      ? { avatarAccessoryId: null }
      : isValidCustomAccessoryId(data.avatarAccessoryId)
      ? { avatarAccessoryId: data.avatarAccessoryId }
      : {}),
    ...(data.avatarAccessoryConfig === null
      ? { avatarAccessoryConfig: null }
      : isValidAccessoryConfig(data.avatarAccessoryConfig)
      ? { avatarAccessoryConfig: clampAccessoryConfig(data.avatarAccessoryConfig) }
      : {}),
    role,
    approvalStatus,
    onboardingCompleted,
    onboardingStatus,
    requestedDepartmentId:
      typeof data.requestedDepartmentId === 'string'
        ? (data.requestedDepartmentId as DepartmentSlug)
        : null,
    secondaryDepartmentId:
      typeof data.secondaryDepartmentId === 'string'
        ? (data.secondaryDepartmentId as DepartmentSlug)
        : null,
    points: pts,
    departmentIds: deptIds,
    ...(assignedDepts ? { assignedDepartments: assignedDepts } : {}),
    headDepartmentIds: headIds,
    writeDepartmentIds: writeIds,
    ...(data.permissions && typeof data.permissions === 'object'
      ? { permissions: sanitizePermissionsOverride(data.permissions) }
      : {}),
    achievements:
      role === 'admin' || role === 'executive'
        ? ['قيادة ساجب', 'صلاحيات الإدارة الكاملة']
        : pts >= 500
        ? ['مساهم مميز', 'عضو معتمد']
        : approvalStatus === 'approved'
        ? ['عضو معتمد']
        : [],
    ...(Array.isArray(data.badgeIds)
      ? { badgeIds: data.badgeIds.filter((id): id is string => typeof id === 'string').slice(0, 20) }
      : {}),
    stats: normalizeMemberStats(data.stats),
    ...(typeof data.lastActiveDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.lastActiveDay)
      ? { lastActiveDay: data.lastActiveDay }
      : {}),
    ...(data.lastActiveAt ? { lastActiveAt: normalizeTimestamp(data.lastActiveAt) } : {}),
    ...(typeof data.moderationReason === 'string' && data.moderationReason.trim()
      ? { moderationReason: data.moderationReason.trim() }
      : {}),
    ...(data.suspendedUntil !== undefined
      ? {
          suspendedUntil: data.suspendedUntil ? normalizeTimestamp(data.suspendedUntil) : null,
        }
      : {}),
    ...(data.moderatedAt ? { moderatedAt: normalizeTimestamp(data.moderatedAt) } : {}),
    ...(typeof data.moderatedBy === 'string' && data.moderatedBy
      ? { moderatedBy: data.moderatedBy }
      : {}),
    ...(typeof data.moderatedByName === 'string' && data.moderatedByName
      ? { moderatedByName: data.moderatedByName }
      : {}),
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

function mapJoinRequestDoc(data: Record<string, unknown>): JoinRequest {
  return {
    uid: String(data.uid || ''),
    displayName: String(data.displayName || 'مستخدم جديد'),
    email: String(data.email || ''),
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    phoneCountryCode: typeof data.phoneCountryCode === 'string' ? data.phoneCountryCode : undefined,
    emergencyPhone: typeof data.emergencyPhone === 'string' ? data.emergencyPhone : undefined,
    emergencyPhoneCountryCode:
      typeof data.emergencyPhoneCountryCode === 'string'
        ? data.emergencyPhoneCountryCode
        : undefined,
    photoURL: typeof data.photoURL === 'string' && data.photoURL ? data.photoURL : undefined,
    title: String(data.title || 'عضو جديد'),
    note: String(data.note || ''),
    requestedDepartmentId:
      typeof data.requestedDepartmentId === 'string'
        ? (data.requestedDepartmentId as DepartmentSlug)
        : null,
    secondaryDepartmentId:
      typeof data.secondaryDepartmentId === 'string'
        ? (data.secondaryDepartmentId as DepartmentSlug)
        : null,
    onboardingCompleted:
      typeof data.onboardingCompleted === 'boolean' ? data.onboardingCompleted : undefined,
    status: (data.status as ApprovalStatus) || 'pending',
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : undefined,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export const PortalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [sessionMode, setSessionMode] = useState<SessionMode>('unauthenticated');
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<MemberProfile | null>(null);
  const [myJoinRequest, setMyJoinRequest] = useState<JoinRequest | null>(null);
  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');

  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [departments, setDepartments] = useState<Department[]>(INITIAL_DEPARTMENTS);
  const [ideas, setIdeas] = useState<IdeaSubmission[]>([]);
  const [ideasHasMore, setIdeasHasMore] = useState(false);
  const [ideasLoadingMore, setIdeasLoadingMore] = useState(false);
  const [featuredIdeas, setFeaturedIdeas] = useState<IdeaSubmission[]>([]);
  const [featuredLoaded, setFeaturedLoaded] = useState(false);
  const [featuredLoading, setFeaturedLoading] = useState(false);
  const [archivedIdeas, setArchivedIdeas] = useState<IdeaSubmission[]>([]);
  const [archivedLoaded, setArchivedLoaded] = useState(false);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [myIdeaVotes, setMyIdeaVotes] = useState<Record<string, number>>({});
  const [tasks, setTasks] = useState<DepartmentTask[]>([]);
  const [announcements, setAnnouncements] = useState<AgencyAnnouncement[]>([]);
  const [pointsLedger, setPointsLedger] = useState<PointsLedgerEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [engagementConfig, setEngagementConfig] = useState<EngagementConfig>(() =>
    loadCachedEngagementConfig()
  );
  const [ideaReviewCommittee, setIdeaReviewCommittee] = useState<IdeaReviewCommittee>(() =>
    loadCachedIdeaCommittee()
  );
  const [customAccessories, setCustomAccessories] = useState<CustomAvatarAccessory[]>([]);
  const dailyVisitAttemptedUidRef = useRef<string>('');

  const pageVisible = usePageVisible();
  const pendingDisplayNameRef = useRef<string | null>(null);
  const pendingTitleRef = useRef<string | null>(null);
  const pendingPhoneRef = useRef<{
    phone?: string;
    phoneCountryCode?: string;
    emergencyPhone?: string;
    emergencyPhoneCountryCode?: string;
  } | null>(null);
  const registeringRef = useRef<boolean>(false);
  const resetInFlightRef = useRef<boolean>(false);
  const resetCooldownByEmailRef = useRef<Map<string, number>>(new Map());
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);
  const lastRefreshAtRef = useRef<number>(0);
  const inFlightMutationsRef = useRef<Set<string>>(new Set());
  const sectionFetchedAtRef = useRef<Record<string, number>>({});
  const sectionInFlightRef = useRef<Set<string>>(new Set());
  const ideasLastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const featuredFetchedAtRef = useRef<number>(0);
  const featuredInFlightRef = useRef<boolean>(false);
  const archivedFetchedAtRef = useRef<number>(0);
  const archivedInFlightRef = useRef<boolean>(false);
  const lastCelebratedPointsRef = useRef<{ uid: string; points: number } | null>(null);
  const selfAwardedPointsRef = useRef<number>(0);
  const onboardNotifiedRef = useRef<Set<string>>(
    (() => {
      const set = new Set<string>();
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem('sagb_onboard_notified_v1');
          const arr = raw ? JSON.parse(raw) : [];
          if (Array.isArray(arr)) arr.forEach((id) => typeof id === 'string' && set.add(id));
        } catch {
          // Ignore storage read errors
        }
      }
      return set;
    })()
  );
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [toast, setToast] = useState<PortalContextValue['toast']>(null);
  const [branding, setBranding] = useState<SiteBranding>(() => loadCachedBranding());
  const [localLogoBlobUrl, setLocalLogoBlobUrl] = useState('');
  const localLogoBlobUrlRef = useRef('');

  useEffect(() => {
    let active = true;
    const hydrateLocalLogo = async () => {
      const stored = await loadLocalBrandingLogo();
      if (!active || !stored) return;
      const nextUrl = URL.createObjectURL(stored.blob);
      if (localLogoBlobUrlRef.current) {
        URL.revokeObjectURL(localLogoBlobUrlRef.current);
      }
      localLogoBlobUrlRef.current = nextUrl;
      setLocalLogoBlobUrl(nextUrl);
    };
    void hydrateLocalLogo();
    return () => {
      active = false;
      if (localLogoBlobUrlRef.current) {
        URL.revokeObjectURL(localLogoBlobUrlRef.current);
        localLogoBlobUrlRef.current = '';
      }
    };
  }, []);

  const saveLocalLogo = useCallback(
    async (bytes: Uint8Array, mimeType: string): Promise<boolean> => {
      const ok = await saveLocalBrandingLogo(bytes, mimeType);
      if (!ok) return false;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const nextUrl = URL.createObjectURL(new Blob([copy], { type: mimeType }));
      if (localLogoBlobUrlRef.current) {
        URL.revokeObjectURL(localLogoBlobUrlRef.current);
      }
      localLogoBlobUrlRef.current = nextUrl;
      setLocalLogoBlobUrl(nextUrl);
      return true;
    },
    []
  );

  const clearLocalLogo = useCallback(async (): Promise<void> => {
    await clearLocalBrandingLogo();
    if (localLogoBlobUrlRef.current) {
      URL.revokeObjectURL(localLogoBlobUrlRef.current);
      localLogoBlobUrlRef.current = '';
    }
    setLocalLogoBlobUrl('');
  }, []);

  const resolvedLogoUrl = localLogoBlobUrl || branding.logoUrl;

  useEffect(() => {
    setQuotaRoute(activeRoute);
  }, [activeRoute]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const name = (branding.siteName || DEFAULT_BRANDING.siteName).trim();
    document.title = `${name} — بوابة القيادة الداخلية`;
  }, [branding.siteName]);

  useEffect(() => {
    if (!currentUser) {
      lastCelebratedPointsRef.current = null;
      return;
    }
    const prev = lastCelebratedPointsRef.current;
    if (!prev || prev.uid !== currentUser.uid) {
      lastCelebratedPointsRef.current = { uid: currentUser.uid, points: currentUser.points };
      return;
    }
    if (currentUser.points > prev.points) {
      const gained = currentUser.points - prev.points;
      if (selfAwardedPointsRef.current === currentUser.points) {
        selfAwardedPointsRef.current = 0;
      } else {
        triggerCelebration({
          kind: 'points',
          points: gained,
          dedupeKey: `points-sync:${currentUser.uid}:${currentUser.points}`,
          persistDedupe: 'session',
          title: 'مبروك! حصلت على نقاط جديدة',
          subtitle: `رصيدك الحالي: ${currentUser.points} نقطة`,
          badge: `+${gained}`,
          tone: 'points',
        });
      }
    }
    lastCelebratedPointsRef.current = { uid: currentUser.uid, points: currentUser.points };
  }, [currentUser]);

  useEffect(() => {
    if (sessionMode !== 'firebase' || !currentUser) return;
    const isApprovedEntry =
      currentUser.role === 'admin' ||
      (currentUser.onboardingCompleted && currentUser.approvalStatus === 'approved');
    if (!isApprovedEntry) return;
    triggerCelebration({
      kind: 'onboarding',
      dedupeKey: `first-login:${currentUser.uid}`,
      persistDedupe: 'session',
      title: `أهلاً بك في ساجب، ${currentUser.displayName}`,
      subtitle: 'تم تسجيل دخولك بنجاح إلى بوابة القيادة الداخلية.',
      badge: 'مرحباً',
      tone: 'success',
    });
  }, [currentUser, sessionMode]);

  useEffect(() => {
    let active = true;
    const fetchBranding = async () => {
      try {
        const snap = await getDoc(doc(db, 'site_settings', 'branding'));
        trackRead(1, 'site_settings/branding');
        if (!active || !snap.exists()) return;
        const d = snap.data() as Record<string, unknown>;
        const normalized = normalizeLegacyBranding({
          siteName: typeof d.siteName === 'string' ? d.siteName : undefined,
          logoMark: typeof d.logoMark === 'string' ? d.logoMark : undefined,
          logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : undefined,
        });
        const parsed = siteBrandingSchema.safeParse({
          siteName: normalized.siteName,
          logoMark: normalized.logoMark,
          logoUrl: normalized.logoUrl,
        });
        if (!parsed.success) return;
        const localCached = loadCachedBranding();
        const next: SiteBranding = {
          ...parsed.data,
          authTitle: localCached.authTitle || DEFAULT_BRANDING.authTitle,
          authSubtitle: localCached.authSubtitle || DEFAULT_BRANDING.authSubtitle,
          heroTitle: localCached.heroTitle || DEFAULT_BRANDING.heroTitle,
          updatedAt: normalizeTimestamp(d.updatedAt),
        };
        setBranding(next);
        saveCachedBranding(next);
      } catch {
        // Keep local cache/default cleanly if offline or before site_settings rules are deployed
      }
    };
    void fetchBranding();
    return () => {
      active = false;
    };
  }, []);

  const currentUid = currentUser?.uid || '';
  useEffect(() => {
    if (!currentUid) {
      setMyIdeaVotes({});
      return;
    }
    setMyIdeaVotes(readMyVotesFromStorage(currentUid));
  }, [currentUid]);

  const showToast = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'success') => {
      const id = generateSafeId('toast');
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3800);
    },
    []
  );

  const clearToast = useCallback(() => setToast(null), []);

  const userNotifications = useMemo(() => {
    if (!currentUser?.uid) return [];
    return notifications
      .filter((n) => n.recipientId === currentUser.uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [notifications, currentUser?.uid]);

  const unreadCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const pendingRequestsCount = useMemo(
    () => joinRequests.filter((r) => r.status === 'pending').length,
    [joinRequests]
  );

  const clearWorkspaceState = useCallback(() => {
    setCurrentUser(null);
    setMyJoinRequest(null);
    setMembers([]);
    setJoinRequests([]);
    setDepartments(INITIAL_DEPARTMENTS);
    setIdeas([]);
    setIdeasHasMore(false);
    setIdeasLoadingMore(false);
    setFeaturedIdeas([]);
    setFeaturedLoaded(false);
    setFeaturedLoading(false);
    setArchivedIdeas([]);
    setArchivedLoaded(false);
    setArchivedLoading(false);
    setMyIdeaVotes({});
    ideasLastDocRef.current = null;
    featuredFetchedAtRef.current = 0;
    featuredInFlightRef.current = false;
    archivedFetchedAtRef.current = 0;
    archivedInFlightRef.current = false;
    setTasks([]);
    setAnnouncements([]);
    setPointsLedger([]);
    setAuditLogs([]);
    setNotifications([]);
    setNotificationsLoaded(false);
    setCustomAccessories([]);
    syncCustomAvatarAccessories([]);
    sectionFetchedAtRef.current = {};
    sectionInFlightRef.current.clear();
    inFlightMutationsRef.current.clear();
    clearAllQueryCache();
    setSessionMode('unauthenticated');
    setActiveRoute('dashboard');
  }, []);

  const SECTION_TTL_MS = 5 * 60 * 1000;

  const loadSection = useCallback(
    async (
      section: 'ideas' | 'tasks' | 'ledger' | 'audit',
      user: FirebaseUser,
      meProfile: MemberProfile,
      force = false
    ) => {
      const now = Date.now();
      const last = sectionFetchedAtRef.current[section] || 0;
      if (!force && now - last < SECTION_TTL_MS) {
        trackCacheHit(1);
        return;
      }
      if (sectionInFlightRef.current.has(section)) {
        trackDeduped();
        return;
      }
      sectionInFlightRef.current.add(section);
      const isAdminRole = isAdminPermission(meProfile);
      const isIdeasHead = canManageDepartment(meProfile, 'ideas');

      try {
        if (section === 'ideas') {
          if (!canAccessDepartment(meProfile, 'ideas')) {
            setIdeas([]);
            setIdeasHasMore(false);
            ideasLastDocRef.current = null;
            sectionFetchedAtRef.current.ideas = Date.now();
            return;
          }
          const ideasQuery = query(
            collection(db, 'ideas'),
            orderBy('createdAt', 'desc'),
            limit(IDEAS_PAGE_SIZE)
          );
          const ideasSnap = await getDocs(ideasQuery);
          trackRead(ideasSnap.size || 1, 'ideas');
          ideasLastDocRef.current =
            ideasSnap.docs.length > 0 ? ideasSnap.docs[ideasSnap.docs.length - 1] : null;
          setIdeasHasMore(ideasSnap.size === IDEAS_PAGE_SIZE);
          setIdeas(
            filterActiveIdeas(
              ideasSnap.docs.map((d) => mapIdeaDoc(d.id, d.data()))
            ).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          );
          sectionFetchedAtRef.current.ideas = Date.now();
        } else if (section === 'tasks') {
          const tasksQuery = canAccessDepartment(meProfile, 'planning')
              ? query(collection(db, 'tasks'), limit(40))
              : query(
                  collection(db, 'tasks'),
                  where('assigneeId', '==', user.uid),
                  orderBy('createdAt', 'desc'),
                  limit(30)
                );
          const tasksSnap = await getDocs(tasksQuery);
          trackRead(tasksSnap.size || 1, 'tasks');
          setTasks(
            tasksSnap.docs.map((d) => {
              const data = d.data();
              return {
                ...(data as DepartmentTask),
                createdAt: normalizeTimestamp(data.createdAt),
                updatedAt: normalizeTimestamp(data.updatedAt),
              };
            })
          );
          sectionFetchedAtRef.current.tasks = Date.now();
        } else if (section === 'ledger') {
          const ledgerQuery = isAdminRole
            ? query(collection(db, 'points_ledger'), orderBy('createdAt', 'desc'), limit(35))
            : query(
                collection(db, 'points_ledger'),
                where('targetUserId', '==', user.uid),
                orderBy('createdAt', 'desc'),
                limit(30)
              );
          const ledgerSnap = await getDocs(ledgerQuery);
          trackRead(ledgerSnap.size || 1, 'points_ledger');
          setPointsLedger(
            ledgerSnap.docs
              .map((d) => {
                const data = d.data();
                return {
                  ...(data as PointsLedgerEntry),
                  createdAt: normalizeTimestamp(data.createdAt),
                };
              })
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          );
          sectionFetchedAtRef.current.ledger = Date.now();
        } else if (section === 'audit') {
          if (!isAdminRole) {
            setAuditLogs([]);
            sectionFetchedAtRef.current.audit = Date.now();
            return;
          }
          const auditSnap = await getDocs(
            query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(35))
          );
          trackRead(auditSnap.size || 1, 'audit_logs');
          setAuditLogs(
            auditSnap.docs
              .map((d) => {
                const data = d.data();
                return {
                  ...(data as AuditLogEntry),
                  createdAt: normalizeTimestamp(data.createdAt),
                };
              })
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          );
          sectionFetchedAtRef.current.audit = Date.now();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, section);
      } finally {
        sectionInFlightRef.current.delete(section);
      }
    },
    []
  );

  const loadApprovedAgencyData = useCallback(
    async (user: FirebaseUser, meProfile: MemberProfile) => {
      const isAdminRole = meProfile.role === 'admin';

      try {
        // Single departments read (reused for bootstrap check if missing!)
        const deptsSnap = await getDocs(query(collection(db, 'departments'), limit(10)));
        trackRead(deptsSnap.size || 1, 'departments');
        if (deptsSnap.empty && isAdminRole) {
          const batch = writeBatch(db);
          for (const d of INITIAL_DEPARTMENTS) {
            batch.set(doc(db, 'departments', d.id), {
              id: d.id,
              slug: d.slug,
              name: d.name,
              description: d.description,
              headIds: [],
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          trackWrite(INITIAL_DEPARTMENTS.length);
          setDepartments(INITIAL_DEPARTMENTS);
        } else if (!deptsSnap.empty) {
          setDepartments(
            deptsSnap.docs.map((d) => {
              const data = d.data();
              const fallback = INITIAL_DEPARTMENTS.find((x) => x.id === data.id);
              return {
                id: data.id,
                slug: data.slug,
                name: data.name,
                shortName: fallback?.shortName || data.name,
                description: data.description || '',
                headIds: Array.isArray(data.headIds) ? data.headIds : [],
                updatedAt: normalizeTimestamp(data.updatedAt),
              };
            })
          );
        }

        // Core members + recent announcements (bounded)
        const [membersSnap, annSnap] = await Promise.all([
          getDocs(query(collection(db, 'members'), limit(50))),
          getDocs(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(20))),
        ]);
        trackRead((membersSnap.size || 1) + (annSnap.size || 1), 'core_workspace');

        const loadedMembers = membersSnap.docs
          .map((d) => mapMemberDoc(d.data() as Record<string, unknown>))
          .filter((m) => m.approvalStatus === 'approved' || isAdminRole);
        setMembers(loadedMembers);

        let freshMe = loadedMembers.find((m) => m.uid === user.uid) || meProfile;
        freshMe = {
          ...freshMe,
          email: meProfile.email ?? freshMe.email ?? user.email ?? undefined,
          phone: meProfile.phone ?? freshMe.phone,
          phoneCountryCode: meProfile.phoneCountryCode ?? freshMe.phoneCountryCode,
          emergencyPhone: meProfile.emergencyPhone ?? freshMe.emergencyPhone,
          emergencyPhoneCountryCode:
            meProfile.emergencyPhoneCountryCode ?? freshMe.emergencyPhoneCountryCode,
        };
        setCurrentUser(freshMe);

        setAnnouncements(
          annSnap.docs
            .map((d) => {
              const data = d.data();
              return {
                ...(data as AgencyAnnouncement),
                createdAt: normalizeTimestamp(data.createdAt),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );

        // Single cached read for global gamification config (portal_config/engagement)
        try {
          const engSnap = await getDoc(doc(db, 'portal_config', 'engagement'));
          trackRead(1, 'portal_config/engagement');
          if (engSnap.exists()) {
            const normalizedEng = normalizeEngagementConfig(engSnap.data());
            setEngagementConfig(normalizedEng);
            saveCachedEngagementConfig(normalizedEng);
          }
        } catch {
          // Keep cached/default engagement config silently if not yet initialized
        }

        // Single cached read for 3-seat idea review committee (portal_config/idea_committee)
        try {
          const committeeSnap = await getDoc(doc(db, 'portal_config', 'idea_committee'));
          trackRead(1, 'portal_config/idea_committee');
          if (committeeSnap.exists()) {
            const normalizedCommittee = normalizeIdeaReviewCommittee(committeeSnap.data());
            setIdeaReviewCommittee(normalizedCommittee);
            saveCachedIdeaCommittee(normalizedCommittee);
          }
        } catch {
          // Keep cached/empty committee silently if not yet initialized
        }

        // Single bounded read for shared custom avatar accessories (zero live listeners)
        try {
          const accSnap = await getDocs(
            query(collection(db, 'avatar_accessories'), orderBy('createdAt', 'desc'), limit(60))
          );
          trackRead(accSnap.size || 1, 'avatar_accessories');
          const loadedAccessories: CustomAvatarAccessory[] = [];
          for (const d of accSnap.docs) {
            const data = d.data() as Record<string, unknown>;
            const id = isValidCustomAccessoryId(data.id) ? data.id : d.id;
            const url = isSafeAccessoryUrl(data.url) ? data.url : '';
            const mimeType =
              data.mimeType === 'image/png' || data.mimeType === 'image/webp'
                ? data.mimeType
                : null;
            if (!id || !url || !mimeType) continue;
            loadedAccessories.push({
              id,
              name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'إكسسوار',
              url,
              mimeType,
              width: typeof data.width === 'number' ? data.width : 128,
              height: typeof data.height === 'number' ? data.height : 128,
              sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
              defaultConfig: clampAccessoryConfig(
                isValidAccessoryConfig(data.defaultConfig) ? data.defaultConfig : undefined
              ),
              createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
              createdByName:
                typeof data.createdByName === 'string' ? data.createdByName : 'عضو ساجب',
              createdAt: normalizeTimestamp(data.createdAt),
              updatedAt: normalizeTimestamp(data.updatedAt),
            });
          }
          setCustomAccessories(loadedAccessories);
          syncCustomAvatarAccessories(loadedAccessories);
        } catch {
          // Non-blocking: older rules or empty collection keep registry empty
        }

        // Reset lazy section TTLs on explicit workspace bootstrap
        sectionFetchedAtRef.current = {};
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'workspace');
      }
    },
    []
  );

  const bootstrapSignedInUser = useCallback(
    async (user: FirebaseUser) => {
      if (bootstrapInFlightRef.current) {
        trackDeduped();
        return bootstrapInFlightRef.current;
      }
      const task = (async () => {
      setWorkspaceLoading(true);
      try {
        const isBootstrapAdmin =
          user.emailVerified && isBootstrapAdminEmail(user.email);

        const memberRef = doc(db, 'members', user.uid);
        let profileSnap;
        try {
          profileSnap = await getDoc(memberRef);
          trackRead(1, `members/${user.uid}`);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `members/${user.uid}`);
        }

        let profile: MemberProfile;
        if (!profileSnap.exists()) {
          // Enforce banned_users registry even if an admin deleted the member's profile doc
          if (!isBootstrapAdmin) {
            try {
              const banSnap = await getDoc(doc(db, 'banned_users', user.uid));
              if (banSnap.exists()) {
                const banData = banSnap.data() as Record<string, unknown>;
                const bannedProfile: MemberProfile = {
                  uid: user.uid,
                  displayName: String(banData.displayName || user.displayName || user.email?.split('@')[0] || 'مستخدم محظور'),
                  title: 'حساب محظور',
                  email: user.email || undefined,
                  role: 'member',
                  approvalStatus: 'banned',
                  onboardingCompleted: true,
                  onboardingStatus: 'rejected',
                  points: 0,
                  departmentIds: [],
                  headDepartmentIds: [],
                  writeDepartmentIds: [],
                  achievements: [],
                  moderationReason:
                    typeof banData.reason === 'string' ? banData.reason : undefined,
                  moderatedByName:
                    typeof banData.bannedByName === 'string' ? banData.bannedByName : undefined,
                  moderatedAt: banData.createdAt ? normalizeTimestamp(banData.createdAt) : undefined,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                setCurrentUser(bannedProfile);
                setSessionMode('firebase');
                setMyJoinRequest(null);
                return;
              }
            } catch {
              // Ignore if banned_users lookup fails transiently
            }
          }

          const chosenName = pendingDisplayNameRef.current;
          pendingDisplayNameRef.current = null;
          const chosenTitle = sanitizePlainText(
            pendingTitleRef.current || (isBootstrapAdmin ? 'المدير العام' : 'عضو جديد')
          ).slice(0, 80);
          pendingTitleRef.current = null;
          const regPhones = pendingPhoneRef.current;
          pendingPhoneRef.current = null;

          const safeName = sanitizePlainText(
            chosenName || user.displayName || user.email?.split('@')[0] || 'عضو ساجب'
          ).slice(0, 80);

          const initialData = {
            uid: user.uid,
            displayName: safeName.length >= 2 ? safeName : 'عضو ساجب',
            title: chosenTitle.length >= 2 ? chosenTitle : 'عضو جديد',
            photoURL: (user.photoURL || '').slice(0, 500),
            role: (isBootstrapAdmin ? 'admin' : 'member') as UserRole,
            approvalStatus: (isBootstrapAdmin ? 'approved' : 'pending') as ApprovalStatus,
            onboardingCompleted: isBootstrapAdmin,
            onboardingStatus: (isBootstrapAdmin ? 'approved' : 'incomplete') as OnboardingStatus,
            requestedDepartmentId: null as DepartmentSlug | null,
            secondaryDepartmentId: null as DepartmentSlug | null,
            points: 0,
            departmentIds: isBootstrapAdmin
              ? (['management', 'planning', 'ideas'] as DepartmentSlug[])
              : ([] as DepartmentSlug[]),
            headDepartmentIds: isBootstrapAdmin
              ? (['management', 'planning', 'ideas'] as DepartmentSlug[])
              : ([] as DepartmentSlug[]),
            writeDepartmentIds: isBootstrapAdmin
              ? (['management', 'planning', 'ideas'] as DepartmentSlug[])
              : ([] as DepartmentSlug[]),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          const batch = writeBatch(db);
          batch.set(memberRef, initialData);
          if (user.email) {
            const privatePayload: Record<string, unknown> = {
              uid: user.uid,
              email: user.email,
              updatedAt: serverTimestamp(),
            };
            if (regPhones?.phone) privatePayload.phone = regPhones.phone;
            if (regPhones?.phoneCountryCode) {
              privatePayload.phoneCountryCode = regPhones.phoneCountryCode;
            }
            if (regPhones?.emergencyPhone) {
              privatePayload.emergencyPhone = regPhones.emergencyPhone;
            }
            if (regPhones?.emergencyPhoneCountryCode) {
              privatePayload.emergencyPhoneCountryCode = regPhones.emergencyPhoneCountryCode;
            }
            batch.set(doc(db, 'users', user.uid, 'private', 'info'), privatePayload);
          }
          if (isBootstrapAdmin) {
            batch.set(doc(db, 'admins', user.uid), {
              uid: user.uid,
              grantedBy: user.uid,
              createdAt: serverTimestamp(),
            });
          } else {
            // Create initial join request for Admin tracking (onboardingCompleted stays false until wizard completes)
            const jrPayload: Record<string, unknown> = {
              uid: user.uid,
              displayName: initialData.displayName,
              email: user.email || 'no-email@pending.local',
              photoURL: (user.photoURL || '').slice(0, 500),
              title: initialData.title,
              note: '',
              requestedDepartmentId: null,
              secondaryDepartmentId: null,
              onboardingCompleted: false,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (regPhones?.phone) jrPayload.phone = regPhones.phone;
            if (regPhones?.phoneCountryCode) jrPayload.phoneCountryCode = regPhones.phoneCountryCode;
            if (regPhones?.emergencyPhone) jrPayload.emergencyPhone = regPhones.emergencyPhone;
            if (regPhones?.emergencyPhoneCountryCode) {
              jrPayload.emergencyPhoneCountryCode = regPhones.emergencyPhoneCountryCode;
            }
            batch.set(doc(db, 'join_requests', user.uid), jrPayload);
          }
          try {
            await batch.commit();
          } catch (err) {
            if (isBootstrapAdmin) {
              handleFirestoreError(err, OperationType.WRITE, `members/${user.uid}`);
            }
            console.warn('[SAGB Auth] Deferred member profile write to onboarding:', err);
          }

          profile = {
            ...initialData,
            email: user.email || undefined,
            phone: regPhones?.phone,
            phoneCountryCode: regPhones?.phoneCountryCode,
            emergencyPhone: regPhones?.emergencyPhone,
            emergencyPhoneCountryCode: regPhones?.emergencyPhoneCountryCode,
            achievements: isBootstrapAdmin ? ['قيادة ساجب', 'صلاحيات الإدارة الكاملة'] : [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
        } else {
          profile = mapMemberDoc(profileSnap.data() as Record<string, unknown>);
          // Critical Sync Guard: never overwrite a non-empty persisted photoURL with null/empty/placeholder.
          // Only fall back to Auth photoURL if Firestore has no photoURL yet, and clear stale local cache.
          if (profile.photoURL) {
            clearLocalAvatar(user.uid);
          } else if (!profile.photoUpdatedAt && user.photoURL && user.photoURL.trim()) {
            const safeAuthPhoto = sanitizeStoredPhotoUrl(user.photoURL);
            if (safeAuthPhoto) {
              profile = { ...profile, photoURL: safeAuthPhoto };
            }
          }
          if (profile.avatarAccessory) {
            saveAvatarAccessory(user.uid, profile.avatarAccessory);
          }

          // Ensure bootstrap admin always has approved admin privileges across all departments
          const allAdminDepts: DepartmentSlug[] = ['management', 'planning', 'ideas'];
          const missingAdminDept =
            isBootstrapAdmin &&
            (allAdminDepts.some((d) => !profile.departmentIds.includes(d)) ||
              allAdminDepts.some((d) => !profile.headDepartmentIds.includes(d)) ||
              allAdminDepts.some((d) => !profile.writeDepartmentIds.includes(d)));

          if (
            isBootstrapAdmin &&
            (profile.role !== 'admin' ||
              profile.approvalStatus !== 'approved' ||
              !profile.onboardingCompleted ||
              missingAdminDept)
          ) {
            try {
              const batch = writeBatch(db);
              batch.update(memberRef, {
                role: 'admin',
                approvalStatus: 'approved',
                onboardingCompleted: true,
                onboardingStatus: 'approved',
                departmentIds: allAdminDepts,
                headDepartmentIds: allAdminDepts,
                writeDepartmentIds: allAdminDepts,
                updatedAt: serverTimestamp(),
              });
              batch.set(doc(db, 'admins', user.uid), {
                uid: user.uid,
                grantedBy: user.uid,
                createdAt: serverTimestamp(),
              });
              await batch.commit();
            } catch (syncErr) {
              console.warn('[bootstrap-admin] Could not sync admin member profile:', syncErr);
            }
            profile = {
              ...profile,
              role: 'admin',
              approvalStatus: 'approved',
              onboardingCompleted: true,
              onboardingStatus: 'approved',
              departmentIds: allAdminDepts,
              headDepartmentIds: allAdminDepts,
              writeDepartmentIds: allAdminDepts,
            };
          } else if (isBootstrapAdmin) {
            try {
              const adminSnap = await getDoc(doc(db, 'admins', user.uid));
              if (!adminSnap.exists()) {
                await setDoc(doc(db, 'admins', user.uid), {
                  uid: user.uid,
                  grantedBy: user.uid,
                  createdAt: serverTimestamp(),
                });
              }
            } catch (adminErr) {
              console.warn('[bootstrap-admin] Could not sync /admins marker:', adminErr);
            }
          }
        }

        // Load own isolated private PII (email & phone) strictly scoped to owner
        try {
          const privateSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'info'));
          if (privateSnap.exists()) {
            const pData = privateSnap.data() as Record<string, unknown>;
            profile = {
              ...profile,
              email:
                (typeof pData.email === 'string' && pData.email) ||
                user.email ||
                profile.email,
              phone: typeof pData.phone === 'string' ? pData.phone : profile.phone,
              phoneCountryCode:
                typeof pData.phoneCountryCode === 'string'
                  ? pData.phoneCountryCode
                  : profile.phoneCountryCode,
              emergencyPhone:
                typeof pData.emergencyPhone === 'string'
                  ? pData.emergencyPhone
                  : profile.emergencyPhone,
              emergencyPhoneCountryCode:
                typeof pData.emergencyPhoneCountryCode === 'string'
                  ? pData.emergencyPhoneCountryCode
                  : profile.emergencyPhoneCountryCode,
            };
          } else if (user.email) {
            profile = { ...profile, email: user.email };
          }
        } catch {
          if (user.email) profile = { ...profile, email: user.email };
        }

        setCurrentUser(profile);
        setSessionMode('firebase');

        // Load own join request if pending/rejected
        if (profile.approvalStatus !== 'approved' && !isBootstrapAdmin) {
          try {
            const jrSnap = await getDoc(doc(db, 'join_requests', user.uid));
            if (jrSnap.exists()) {
              setMyJoinRequest(mapJoinRequestDoc(jrSnap.data() as Record<string, unknown>));
            }
          } catch {
            // Non-blocking fallback
          }
        } else {
          setMyJoinRequest(null);
          await loadApprovedAgencyData(user, profile);
        }
      } finally {
        setWorkspaceLoading(false);
        bootstrapInFlightRef.current = null;
      }
      })();
      bootstrapInFlightRef.current = task;
      return task;
    },
    [loadApprovedAgencyData]
  );

  // Auth listener
  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        // Avoid racing registerWithEmail before updateProfile finishes setting displayName
        if (registeringRef.current) {
          return;
        }
        try {
          await bootstrapSignedInUser(user);
        } catch {
          showToast('تعذّر تحميل بيانات الحساب السحابي. يرجى المحاولة مجدداً.', 'error');
        }
      } else {
        clearWorkspaceState();
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [bootstrapSignedInUser, clearWorkspaceState, showToast]);

  // Helper: non-blocking atomic increment on analytics_rollups/{YYYY-MM}
  const incrementMonthlyRollup = useCallback(async (patch: Record<string, unknown>) => {
    try {
      const monthKey = getMuscatMonthKey();
      await setDoc(
        doc(db, 'analytics_rollups', monthKey),
        {
          month: monthKey,
          ...patch,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      trackWrite(1);
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('[SAGB Analytics] Skipped rollup increment:', err);
      }
    }
  }, []);

  const trackIdeaHandoffRollup = useCallback(async () => {
    if (sessionMode !== 'firebase' || !currentUser) return;
    await incrementMonthlyRollup({ handoffsTotal: increment(1) });
  }, [currentUser, incrementMonthlyRollup, sessionMode]);

  // Daily Visit Tracking Guard (strict max 1 write per user per Muscat day, multi-tab safe)
  useEffect(() => {
    if (sessionMode !== 'firebase' || !currentUser || !fbUser) return;
    const isApprovedEntry =
      currentUser.role === 'admin' ||
      (currentUser.onboardingCompleted && currentUser.approvalStatus === 'approved');
    if (!isApprovedEntry) return;

    const todayKey = getMuscatDateKey();
    const guardKey = `${currentUser.uid}:${todayKey}`;
    if (dailyVisitAttemptedUidRef.current === guardKey) return;

    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    if (
      !shouldRecordDailyVisit({
        uid: currentUser.uid,
        lastActiveDay: currentUser.lastActiveDay,
        todayKey,
        storage,
      })
    ) {
      dailyVisitAttemptedUidRef.current = guardKey;
      return;
    }

    dailyVisitAttemptedUidRef.current = guardKey;
    markDailyVisitRecorded(currentUser.uid, todayKey, storage);

    const prevStats = normalizeMemberStats(currentUser.stats);
    const nextStreak = computeNextStreak(currentUser.lastActiveDay, todayKey, prevStats.streakDays);
    const nextVisits = prevStats.visitDaysCount + 1;
    const nowIso = new Date().toISOString();

    const recordVisit = async () => {
      try {
        await updateDoc(doc(db, 'members', currentUser.uid), {
          lastActiveDay: todayKey,
          lastActiveAt: serverTimestamp(),
          stats: {
            ...prevStats,
            visitDaysCount: nextVisits,
            streakDays: nextStreak,
          },
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        setCurrentUser((prev) =>
          prev && prev.uid === currentUser.uid
            ? {
                ...prev,
                lastActiveDay: todayKey,
                lastActiveAt: nowIso,
                stats: { ...prevStats, visitDaysCount: nextVisits, streakDays: nextStreak },
              }
            : prev
        );
        setMembers((prev) =>
          prev.map((m) =>
            m.uid === currentUser.uid
              ? {
                  ...m,
                  lastActiveDay: todayKey,
                  lastActiveAt: nowIso,
                  stats: { ...prevStats, visitDaysCount: nextVisits, streakDays: nextStreak },
                }
              : m
          )
        );
        void incrementMonthlyRollup({ activeVisitsTotal: increment(1) });
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn('[SAGB Analytics] Daily visit touch skipped:', err);
        }
      }
    };
    void recordVisit();
  }, [currentUser, fbUser, incrementMonthlyRollup, sessionMode]);

  const saveEngagementConfig = useCallback(
    async (
      next: Omit<EngagementConfig, 'updatedAt' | 'updatedBy'>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || !isAdminPermission(currentUser)) {
        return { ok: false, error: 'هذه الإعدادات مخصصة للإدارة العليا فقط.' };
      }
      const parsed = engagementConfigSchema.safeParse(next);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'يرجى التحقق من صحة قيم التحفيز والتحدي.',
        };
      }
      const clean: EngagementConfig = {
        ...parsed.data,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser.uid,
      };
      try {
        await setDoc(doc(db, 'portal_config', 'engagement'), {
          challenge: parsed.data.challenge,
          hallOfFame: parsed.data.hallOfFame,
          badges: parsed.data.badges,
          seasonRewardLabel: parsed.data.seasonRewardLabel,
          updatedBy: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        setEngagementConfig(clean);
        saveCachedEngagementConfig(clean);
        return { ok: true };
      } catch (err) {
        if (import.meta.env.DEV) {
          console.error('[saveEngagementConfig] failed:', err);
        }
        return {
          ok: false,
          error: 'تعذّر حفظ إعدادات التحفيز في قاعدة البيانات.',
        };
      }
    },
    [currentUser]
  );

  const assignMemberBadges = useCallback(
    async (targetUid: string, badgeIds: string[]): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || !isAdminPermission(currentUser)) {
        return { ok: false, error: 'إسناد الأوسمة مخصص للأدمن فقط.' };
      }
      const cleanIds = Array.from(new Set(badgeIds.filter((b) => typeof b === 'string' && b.trim()))).slice(0, 20);
      try {
        await updateDoc(doc(db, 'members', targetUid), {
          badgeIds: cleanIds,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        setMembers((prev) =>
          prev.map((m) => (m.uid === targetUid ? { ...m, badgeIds: cleanIds } : m))
        );
        if (currentUser.uid === targetUid) {
          setCurrentUser((prev) => (prev ? { ...prev, badgeIds: cleanIds } : prev));
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'تعذّر تحديث أوسمة العضو.' };
      }
    },
    [currentUser]
  );

  // Live listener on current user's member document (so Pending -> Approved unlocks instantly!)
  const uid = fbUser?.uid || '';
  const approvalStatus = currentUser?.approvalStatus;
  useEffect(() => {
    if (!authReady || !uid || !fbUser || !pageVisible) return;
    if (approvalStatus === 'approved') return;

    const stopTrack = registerListener(`my_member:${uid}`, 'pending');
    const unsub = onSnapshot(
      doc(db, 'members', uid),
      (snap) => {
        trackRead(1, `members/${uid}`);
        if (!snap.exists()) return;
        const updated = mapMemberDoc(snap.data() as Record<string, unknown>);
        setCurrentUser(updated);
        if (updated.approvalStatus === 'approved') {
          showToast('تم اعتماد حسابك! مرحباً بك في بوابة ساجب.');
          void loadApprovedAgencyData(fbUser, updated);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `members/${uid}`);
      }
    );
    return () => {
      unsub();
      stopTrack();
    };
  }, [authReady, uid, fbUser, approvalStatus, pageVisible, loadApprovedAgencyData, showToast]);

  // Lazy route-scoped data loading (fetches ideas/tasks/ledger/audit only when visiting those views)
  const currentRole = currentUser?.role;
  useEffect(() => {
    if (!authReady || !fbUser || !currentUser || currentUser.approvalStatus !== 'approved') return;
    if (activeRoute === 'dashboard') {
      void loadSection('ideas', fbUser, currentUser);
      void loadSection('tasks', fbUser, currentUser);
    } else if (activeRoute === 'dept-ideas') {
      void loadSection('ideas', fbUser, currentUser);
    } else if (activeRoute === 'dept-planning') {
      void loadSection('tasks', fbUser, currentUser);
    } else if (activeRoute === 'admin-points' || activeRoute === 'profile') {
      void loadSection('ledger', fbUser, currentUser);
    } else if (
      currentRole === 'admin' &&
      (activeRoute === 'dept-management' || activeRoute === 'admin-requests' || activeRoute === 'admin-roles')
    ) {
      void loadSection('audit', fbUser, currentUser);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoute, authReady, uid, approvalStatus, currentRole]);

  // Live listener on PENDING join_requests only for Admin (historical reviewed requests excluded)
  const isAdmin = currentUser?.role === 'admin' && currentUser?.approvalStatus === 'approved';
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || !pageVisible) return;

    const stopTrack = registerListener('admin_join_requests_pending', 'admin-requests');
    const q = query(
      collection(db, 'join_requests'),
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackRead(snap.docChanges().length || snap.size, 'join_requests_pending');
        const list = snap.docs
          .map((d) => mapJoinRequestDoc(d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setJoinRequests(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'join_requests');
      }
    );
    return () => {
      unsub();
      stopTrack();
    };
  }, [authReady, uid, isAdmin, pageVisible]);

  // Live listener on recent notifications for current user (paused when tab hidden)
  useEffect(() => {
    if (!authReady || !uid || approvalStatus !== 'approved' || !pageVisible) return;
    const stopTrack = registerListener(`notifications:${uid}`, activeRoute);
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        trackRead(snap.docChanges().length || snap.size, 'notifications');
        setNotifications(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              ...(data as NotificationItem),
              createdAt: normalizeTimestamp(data.createdAt),
            };
          })
        );
        setNotificationsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      }
    );
    return () => {
      unsub();
      stopTrack();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, uid, approvalStatus, pageVisible]);

  // Single-shot ON_USER_ONBOARDED notification trigger for Admins (persisted dedupe in localStorage)
  const pendingOnboardKey = useMemo(
    () =>
      joinRequests
        .filter((r) => r.status === 'pending' && r.onboardingCompleted === true)
        .map((r) => r.uid)
        .sort()
        .join(','),
    [joinRequests]
  );

  useEffect(() => {
    if (!isAdmin || !uid || !notificationsLoaded || !pendingOnboardKey) return;
    const existingIds = new Set(notifications.map((n) => n.id));
    const newlyOnboarded = joinRequests.filter(
      (r) => r.status === 'pending' && r.onboardingCompleted === true
    );
    let persistedDirty = false;
    for (const req of newlyOnboarded) {
      const dedupeId = `onboard_${req.uid}_${uid}`;
      if (onboardNotifiedRef.current.has(dedupeId)) continue;
      if (existingIds.has(dedupeId)) {
        onboardNotifiedRef.current.add(dedupeId);
        persistedDirty = true;
        continue;
      }
      onboardNotifiedRef.current.add(dedupeId);
      persistedDirty = true;
      const deptName =
        departments.find((d) => d.id === req.requestedDepartmentId)?.name || 'غير محدد';
      void dispatchNotificationEvent(
        {
          type: 'ON_USER_ONBOARDED',
          recipientIds: [uid],
          title: 'عضو جديد أكمل التسجيل الأولي',
          message: `${req.displayName} يطلب الانضمام إلى ${deptName}${req.phone ? ` · ${req.phone}` : ''}.`,
          link: 'admin-roles',
          metadata: { uid: req.uid, requestedDepartmentId: req.requestedDepartmentId || '' },
        },
        async () => {
          await setDoc(doc(db, 'notifications', dedupeId), {
            id: dedupeId,
            recipientId: uid,
            type: 'ON_USER_ONBOARDED',
            title: 'عضو جديد أكمل التسجيل الأولي',
            message: `${req.displayName} يطلب الانضمام إلى ${deptName}${req.phone ? ` · ${req.phone}` : ''}.`,
            read: false,
            link: 'admin-roles',
            createdAt: serverTimestamp(),
          });
          trackWrite(1);
        }
      ).catch(() => {
        onboardNotifiedRef.current.delete(dedupeId);
      });
    }
    if (persistedDirty && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          'sagb_onboard_notified_v1',
          JSON.stringify(Array.from(onboardNotifiedRef.current).slice(-100))
        );
      } catch {
        // Ignore storage errors
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, uid, notificationsLoaded, pendingOnboardKey]);

  const refreshWorkspace = useCallback(async () => {
    if (!fbUser || !currentUser) return;
    const now = Date.now();
    if (now - lastRefreshAtRef.current < 10_000) {
      showToast('تم التحديث للتو، انتظر بضع ثوانٍ قبل إعادة المحاولة.', 'info');
      trackDeduped();
      return;
    }
    lastRefreshAtRef.current = now;
    await bootstrapSignedInUser(fbUser);
  }, [bootstrapSignedInUser, currentUser, fbUser, showToast]);

  const loginWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    await signInWithEmailAndPassword(auth, normalizedEmail, password);
  }, []);

  const resetPasswordWithEmail = useCallback(
    async (email: string): Promise<{ cooldownSec: number }> => {
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail) {
        const err = Object.assign(new Error('Missing email'), { code: 'auth/missing-email' });
        throw err;
      }

      const now = Date.now();
      const cooldownUntil = resetCooldownByEmailRef.current.get(normalizedEmail) || 0;
      if (cooldownUntil > now) {
        return { cooldownSec: Math.ceil((cooldownUntil - now) / 1000) };
      }

      if (resetInFlightRef.current) {
        return { cooldownSec: 60 };
      }

      resetInFlightRef.current = true;
      try {
        await sendPasswordResetEmail(auth, normalizedEmail);
        const nextCooldownSec = 60;
        resetCooldownByEmailRef.current.set(normalizedEmail, Date.now() + nextCooldownSec * 1000);
        return { cooldownSec: nextCooldownSec };
      } finally {
        resetInFlightRef.current = false;
      }
    },
    []
  );

  const registerWithEmail = useCallback(
    async (
      displayName: string,
      title: string,
      email: string,
      password: string,
      phones?: RegisterPhoneInput
    ) => {
      const normalizedEmail = email.trim().toLowerCase();
      const cleanDisplayName = sanitizePlainText(displayName).slice(0, 80);
      const cleanTitle = sanitizePlainText(title).slice(0, 80);
      registeringRef.current = true;
      try {
        pendingDisplayNameRef.current = cleanDisplayName;
        pendingTitleRef.current = cleanTitle;
        if (phones?.phoneCountryCode && phones?.phoneLocal) {
          const fullPhone = formatFullPhone(phones.phoneCountryCode, phones.phoneLocal).slice(0, 24);
          const hasEmergency = Boolean(
            phones.emergencyPhoneCountryCode && phones.emergencyPhoneLocal?.trim()
          );
          const fullEmergency = hasEmergency
            ? formatFullPhone(
                phones.emergencyPhoneCountryCode!,
                phones.emergencyPhoneLocal!
              ).slice(0, 24)
            : undefined;
          pendingPhoneRef.current = {
            phone: fullPhone,
            phoneCountryCode: phones.phoneCountryCode.slice(0, 8),
            emergencyPhone: fullEmergency,
            emergencyPhoneCountryCode: hasEmergency
              ? phones.emergencyPhoneCountryCode!.slice(0, 8)
              : undefined,
          };
        } else {
          pendingPhoneRef.current = null;
        }
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        try {
          if (cleanDisplayName) {
            await updateProfile(cred.user, { displayName: cleanDisplayName });
          }
        } catch (profileErr) {
          console.warn('[SAGB Auth] updateProfile skipped after register:', profileErr);
        }
        try {
          await bootstrapSignedInUser(cred.user);
        } catch (bootstrapErr) {
          console.warn('[SAGB Auth] Falling back to onboarding state after register:', bootstrapErr);
          const nowIso = new Date().toISOString();
          const fallbackProfile: MemberProfile = {
            uid: cred.user.uid,
            displayName: cleanDisplayName.length >= 2 ? cleanDisplayName : 'عضو ساجب',
            title: cleanTitle.length >= 2 ? cleanTitle : 'عضو جديد',
            email: normalizedEmail,
            phone: pendingPhoneRef.current?.phone,
            phoneCountryCode: pendingPhoneRef.current?.phoneCountryCode,
            emergencyPhone: pendingPhoneRef.current?.emergencyPhone,
            emergencyPhoneCountryCode: pendingPhoneRef.current?.emergencyPhoneCountryCode,
            photoURL: (cred.user.photoURL || '').slice(0, 500) || undefined,
            role: 'member',
            approvalStatus: 'pending',
            onboardingCompleted: false,
            onboardingStatus: 'incomplete',
            requestedDepartmentId: null,
            secondaryDepartmentId: null,
            points: 0,
            departmentIds: [],
            headDepartmentIds: [],
            writeDepartmentIds: [],
            achievements: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          pendingDisplayNameRef.current = null;
          pendingTitleRef.current = null;
          pendingPhoneRef.current = null;
          setCurrentUser(fallbackProfile);
          setSessionMode('firebase');
        }
      } finally {
        registeringRef.current = false;
        setAuthReady(true);
      }
    },
    [bootstrapSignedInUser]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    clearWorkspaceState();
  }, [clearWorkspaceState]);

  const appendAuditLog = useCallback(
    async (entry: Omit<AuditLogEntry, 'id' | 'createdAt'>) => {
      const newLog: AuditLogEntry = {
        ...entry,
        id: generateSafeId('log'),
        createdAt: new Date().toISOString(),
      };
      setAuditLogs((prev) => [newLog, ...prev]);

      try {
        await setDoc(doc(db, 'audit_logs', newLog.id), {
          ...newLog,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `audit_logs/${newLog.id}`);
      }
    },
    []
  );

  const pushNotificationEvent = useCallback(
    async (
      type: NotificationItem['type'],
      recipientIds: string[],
      title: string,
      message: string,
      link: AppRoute
    ) => {
      await dispatchNotificationEvent(
        { type, recipientIds, title, message, link },
        async (items) => {
          const batch = writeBatch(db);
          for (const item of items) {
            batch.set(doc(db, 'notifications', item.id), {
              ...item,
              createdAt: serverTimestamp(),
            });
          }
          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, 'notifications');
          }
        }
      );
    },
    []
  );

  const completeOnboarding = useCallback(
    async (input: CompleteOnboardingInput): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
      }

      const authSyncedEmail = fbUser.email?.trim() || input.email.trim();
      const parsed = onboardingSubmissionSchema.safeParse({
        ...input,
        email: authSyncedEmail,
      });
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'يرجى التحقق من جميع الحقول المطلوبة.',
        };
      }

      const cleanFullName = sanitizePlainText(parsed.data.fullName).slice(0, 80);
      const cleanEmail = parsed.data.email.toLowerCase().slice(0, 160);
      const fullPhone = formatFullPhone(parsed.data.phoneCountryCode, parsed.data.phoneLocal).slice(0, 24);
      const secondaryDept: DepartmentSlug | null = parsed.data.secondaryDepartmentId
        ? (parsed.data.secondaryDepartmentId as DepartmentSlug)
        : null;

      try {
        const memberRef = doc(db, 'members', fbUser.uid);
        const memberSnap = await getDoc(memberRef);
        if (!memberSnap.exists()) {
          // Create compliant initial member doc before transitioning to pending_approval
          await setDoc(memberRef, {
            uid: fbUser.uid,
            displayName: cleanFullName.length >= 2 ? cleanFullName : 'عضو ساجب',
            title:
              currentUser.title && currentUser.title.trim().length >= 2
                ? currentUser.title.trim().slice(0, 80)
                : 'عضو جديد',
            photoURL: (fbUser.photoURL || '').slice(0, 500),
            role: 'member',
            approvalStatus: 'pending',
            onboardingCompleted: false,
            onboardingStatus: 'incomplete',
            requestedDepartmentId: null,
            secondaryDepartmentId: null,
            points: 0,
            departmentIds: [],
            headDepartmentIds: [],
            writeDepartmentIds: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const batch = writeBatch(db);

        // Zero privilege escalation: NEVER touch role, approvalStatus, points, or assigned departments
        batch.update(memberRef, {
          displayName: cleanFullName,
          onboardingCompleted: true,
          onboardingStatus: 'pending_approval',
          requestedDepartmentId: parsed.data.requestedDepartmentId,
          secondaryDepartmentId: secondaryDept,
          updatedAt: serverTimestamp(),
        });

        batch.set(
          doc(db, 'users', fbUser.uid, 'private', 'info'),
          {
            uid: fbUser.uid,
            email: cleanEmail,
            phone: fullPhone,
            phoneCountryCode: parsed.data.phoneCountryCode,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const jrRef = doc(db, 'join_requests', fbUser.uid);
        const jrExists = Boolean(myJoinRequest) || (await getDoc(jrRef)).exists();
        if (jrExists) {
          batch.update(jrRef, {
            displayName: cleanFullName,
            email: cleanEmail,
            phone: fullPhone,
            phoneCountryCode: parsed.data.phoneCountryCode,
            requestedDepartmentId: parsed.data.requestedDepartmentId,
            secondaryDepartmentId: secondaryDept,
            onboardingCompleted: true,
            status: 'pending',
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(jrRef, {
            uid: fbUser.uid,
            displayName: cleanFullName,
            email: cleanEmail,
            phone: fullPhone,
            phoneCountryCode: parsed.data.phoneCountryCode,
            photoURL: (fbUser.photoURL || '').slice(0, 500),
            title: currentUser.title || 'عضو جديد',
            note: '',
            requestedDepartmentId: parsed.data.requestedDepartmentId,
            secondaryDepartmentId: secondaryDept,
            onboardingCompleted: true,
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();

        const nowIso = new Date().toISOString();
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                displayName: cleanFullName,
                email: cleanEmail,
                phone: fullPhone,
                phoneCountryCode: parsed.data.phoneCountryCode,
                onboardingCompleted: true,
                onboardingStatus: 'pending_approval',
                requestedDepartmentId: parsed.data.requestedDepartmentId,
                secondaryDepartmentId: secondaryDept,
                updatedAt: nowIso,
              }
            : prev
        );
        setMyJoinRequest((prev) => ({
          uid: fbUser.uid,
          displayName: cleanFullName,
          email: cleanEmail,
          phone: fullPhone,
          phoneCountryCode: parsed.data.phoneCountryCode,
          photoURL: prev?.photoURL || fbUser.photoURL || undefined,
          title: prev?.title || currentUser.title || 'عضو جديد',
          note: prev?.note || '',
          requestedDepartmentId: parsed.data.requestedDepartmentId,
          secondaryDepartmentId: secondaryDept,
          onboardingCompleted: true,
          status: 'pending',
          createdAt: prev?.createdAt || nowIso,
          updatedAt: nowIso,
        }));

        showToast('تم حفظ بياناتك وإرسال طلب الانضمام للإدارة بنجاح.');
        triggerCelebration({
          kind: 'onboarding',
          dedupeKey: `onboarding:${fbUser.uid}`,
          persistDedupe: 'session',
          title: 'مرحباً بك في ساجب!',
          subtitle: 'تم حفظ بياناتك وإرسال طلب الانضمام بنجاح.',
          badge: 'تم الإرسال',
          tone: 'success',
        });
        return { ok: true };
      } catch {
        return {
          ok: false,
          error: 'تعذّر حفظ بيانات التسجيل حالياً. تحقق من الاتصال وحاول مجدداً.',
        };
      }
    },
    [currentUser, fbUser, myJoinRequest, showToast]
  );

  const updateMyProfile = useCallback(
    async (input: UpdateMyProfileInput): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
      }

      const parsed = profileEditSchema.safeParse({
        fullName: input.fullName,
        title: input.title,
        phoneCountryCode: input.phoneCountryCode,
        phoneLocal: input.phoneLocal,
        emergencyPhoneCountryCode: input.emergencyPhoneCountryCode,
        emergencyPhoneLocal: input.emergencyPhoneLocal,
        ...(input.photoURL !== undefined ? { photoURL: input.photoURL } : {}),
      });
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.',
        };
      }

      const extractErr = (err: unknown): { code: string; message: string } => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const message =
          err instanceof Error
            ? err.message
            : err && typeof err === 'object' && 'message' in err
            ? String((err as { message?: unknown }).message || '')
            : String(err || '');
        return { code, message };
      };

      const runWithTokenRetry = async <T,>(op: () => Promise<T>): Promise<T> => {
        try {
          return await op();
        } catch (err) {
          const info = extractErr(err);
          if (info.code === 'permission-denied') {
            console.warn(
              '[SAGB Profile] permission-denied — refreshing ID token and retrying once...',
              { uid: fbUser.uid, code: info.code, message: info.message }
            );
            try {
              await fbUser.getIdToken(true);
            } catch (tokErr) {
              console.warn('[SAGB Profile] getIdToken(true) failed:', tokErr);
            }
            return await op();
          }
          throw err;
        }
      };

      const isAdmin = currentUser.role === 'admin' || currentUser.role === 'executive';
      const cleanFullName = sanitizePlainText(parsed.data.fullName).slice(0, 80);
      const cleanTitle = parsed.data.title
        ? sanitizePlainText(parsed.data.title).slice(0, 80)
        : currentUser.title;

      const photoExplicitlySubmitted =
        input.photoURL !== undefined || Boolean(input.explicitRemovePhoto);
      let cleanPhoto = currentUser.photoURL || '';
      if (photoExplicitlySubmitted) {
        if (input.explicitRemovePhoto) {
          cleanPhoto = '';
        } else {
          const rawCandidate = (input.photoURL || '').trim();
          if (!rawCandidate) {
            cleanPhoto = currentUser.photoURL || '';
          } else if (rawCandidate.toLowerCase().startsWith('data:image/')) {
            const commaIdx = rawCandidate.indexOf(',');
            cleanPhoto =
              commaIdx >= 0
                ? `${rawCandidate.slice(0, commaIdx + 1)}${rawCandidate
                    .slice(commaIdx + 1)
                    .replace(/\s+/g, '')}`
                : '';
          } else {
            cleanPhoto = sanitizeStoredPhotoUrl(rawCandidate);
          }
        }
      }

      const fullPhone = formatFullPhone(parsed.data.phoneCountryCode, parsed.data.phoneLocal).slice(
        0,
        24
      );
      const rawEmLocal = (parsed.data.emergencyPhoneLocal || '').trim();
      const hasEmergency = Boolean(rawEmLocal && parsed.data.emergencyPhoneCountryCode);
      const fullEmergency = hasEmergency
        ? formatFullPhone(parsed.data.emergencyPhoneCountryCode || '', rawEmLocal).slice(0, 24)
        : '';
      const emCode = hasEmergency ? (parsed.data.emergencyPhoneCountryCode || '').slice(0, 8) : '';
      const emailToKeep = (currentUser.email || fbUser.email || 'no-email@pending.local').slice(
        0,
        160
      );

      const nameChanged = cleanFullName !== currentUser.displayName;
      const titleChanged = cleanTitle !== currentUser.title;
      const photoChanged =
        photoExplicitlySubmitted && cleanPhoto !== (currentUser.photoURL || '');
      const phoneChanged =
        fullPhone !== (currentUser.phone || '') ||
        parsed.data.phoneCountryCode !== (currentUser.phoneCountryCode || '');
      const emergencyChanged =
        input.emergencyPhoneLocal !== undefined &&
        fullEmergency !== (currentUser.emergencyPhone || '');

      const memberChanged = nameChanged || titleChanged || photoChanged;
      const privateChanged = phoneChanged || emergencyChanged;

      const changedFields: string[] = [];
      if (nameChanged) changedFields.push('الاسم الثلاثي');
      if (titleChanged) changedFields.push('المسمى الوظيفي');
      if (phoneChanged) changedFields.push('رقم الهاتف');
      if (emergencyChanged) changedFields.push('رقم الطوارئ');
      if (photoChanged) changedFields.push('الصورة الشخصية');

      if (!memberChanged && !privateChanged) {
        trackSkippedNoOp();
        return { ok: true };
      }

      const lockKey = `profile:self:${fbUser.uid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ حفظ التعديلات بالفعل، انتظر لحظة.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const logId = generateSafeId('log');
      let memberSaved = false;
      let privateSaved = false;
      let privateErrorDetail = '';
      let auditSaved = false;

      try {
        // Step 1: Primary Member document update (ONLY changed fields, isolated from PII & audit)
        if (memberChanged) {
          const memberPatch: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (nameChanged) memberPatch.displayName = cleanFullName;
          if (titleChanged) memberPatch.title = cleanTitle;
          if (photoChanged) {
            memberPatch.photoURL = cleanPhoto;
            memberPatch.photoUpdatedAt = serverTimestamp();
          }
          await runWithTokenRetry(() => updateDoc(doc(db, 'members', fbUser.uid), memberPatch));
          memberSaved = true;
          trackWrite(1);
        }

        // Step 2: Secondary Private Info (PII) update — isolated so failures never roll back member fields
        if (privateChanged) {
          const privatePatch: Record<string, unknown> = {
            uid: fbUser.uid,
            email: emailToKeep,
            updatedAt: serverTimestamp(),
          };
          if (phoneChanged) {
            privatePatch.phone = fullPhone;
            privatePatch.phoneCountryCode = parsed.data.phoneCountryCode;
          }
          if (emergencyChanged) {
            privatePatch.emergencyPhone = fullEmergency;
            privatePatch.emergencyPhoneCountryCode = emCode;
          }
          try {
            await runWithTokenRetry(() =>
              setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), privatePatch, {
                merge: true,
              })
            );
            privateSaved = true;
            trackWrite(1);
          } catch (privErr) {
            const pInfo = extractErr(privErr);
            privateErrorDetail = `${pInfo.code || 'unknown'}: ${pInfo.message}`;
            console.error('[SAGB Profile] users/{uid}/private/info update failed:', {
              path: `users/${fbUser.uid}/private/info`,
              uid: fbUser.uid,
              fields: Object.keys(privatePatch),
              code: pInfo.code,
              message: pInfo.message,
              err: privErr,
            });
          }
        }

        // Step 3: Non-blocking Immutable Audit Log entry
        if (memberSaved || privateSaved) {
          try {
            await setDoc(doc(db, 'audit_logs', logId), {
              id: logId,
              actorId: fbUser.uid,
              actorName: cleanFullName,
              targetId: fbUser.uid,
              targetName: cleanFullName,
              action: 'PROFILE_UPDATED',
              summary: `تحديث البيانات الشخصية (${changedFields.join('، ')})`,
              createdAt: serverTimestamp(),
            });
            auditSaved = true;
            trackWrite(1);
          } catch (auditErr) {
            const aInfo = extractErr(auditErr);
            console.warn('[SAGB Profile] audit_logs write skipped/failed:', {
              path: `audit_logs/${logId}`,
              code: aInfo.code,
              message: aInfo.message,
            });
          }
        }

        // Update local state strictly for the documents that ACTUALLY succeeded
        if (memberSaved || privateSaved) {
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  ...(memberSaved && nameChanged ? { displayName: cleanFullName } : {}),
                  ...(memberSaved && titleChanged ? { title: cleanTitle } : {}),
                  ...(memberSaved && photoChanged
                    ? { photoURL: cleanPhoto || undefined, photoUpdatedAt: nowIso }
                    : {}),
                  ...(privateSaved && phoneChanged
                    ? { phone: fullPhone, phoneCountryCode: parsed.data.phoneCountryCode }
                    : {}),
                  ...(privateSaved && emergencyChanged
                    ? { emergencyPhone: fullEmergency, emergencyPhoneCountryCode: emCode }
                    : {}),
                  updatedAt: nowIso,
                }
              : prev
          );
          if (memberSaved) {
            setMembers((prev) =>
              prev.map((m) =>
                m.uid === fbUser.uid
                  ? {
                      ...m,
                      ...(nameChanged ? { displayName: cleanFullName } : {}),
                      ...(titleChanged ? { title: cleanTitle } : {}),
                      ...(photoChanged
                        ? { photoURL: cleanPhoto || undefined, photoUpdatedAt: nowIso }
                        : {}),
                      updatedAt: nowIso,
                    }
                  : m
              )
            );
          }
          if (isAdmin && auditSaved) {
            setAuditLogs((prev) => [
              {
                id: logId,
                actorId: fbUser.uid,
                actorName: cleanFullName,
                targetId: fbUser.uid,
                targetName: cleanFullName,
                action: 'PROFILE_UPDATED',
                summary: `تحديث البيانات الشخصية (${changedFields.join('، ')})`,
                createdAt: nowIso,
              },
              ...prev,
            ]);
          }
        }

        if (privateChanged && !privateSaved) {
          const msg = memberSaved
            ? `تم حفظ بيانات الملف الأساسية (الاسم/المسمى/الصورة)، لكن تعذّر حفظ بيانات التواصل الخاصة في users/${fbUser.uid}/private/info (${privateErrorDetail}).`
            : `رُفض تحديث بيانات التواصل الخاصة (${privateErrorDetail}). تأكد من نشر أحدث ملف firestore.rules.`;
          showToast(msg, 'error');
          return { ok: false, error: msg };
        }

        showToast(
          auditSaved
            ? 'تم حفظ تحديثات الملف الشخصي وتسجيلها في سجل التدقيق.'
            : 'تم حفظ تحديثات الملف الشخصي بنجاح.'
        );
        return { ok: true };
      } catch (err) {
        const info = extractErr(err);
        console.error('[SAGB Profile] members/{uid} update failed:', {
          path: `members/${fbUser.uid}`,
          uid: fbUser.uid,
          role: currentUser.role,
          email: fbUser.email,
          emailVerified: fbUser.emailVerified,
          code: info.code,
          message: info.message,
          err,
        });
        const detail = info.code ? ` [${info.code}${info.message ? `: ${info.message}` : ''}]` : '';
        return {
          ok: false,
          error:
            info.code === 'permission-denied'
              ? `رُفض التعديل من قواعد الأمان في Firestore على members/${fbUser.uid}${detail}. تأكد من نشر أحدث ملف firestore.rules وتطابق projectId.`
              : `تعذّر حفظ التعديلات حالياً${detail}. يرجى المحاولة مجدداً.`,
        };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [currentUser, fbUser, showToast]
  );

  const uploadMyAvatar = useCallback(
    async (
      input: string | PreparedAvatarUpload
    ): Promise<{
      ok: boolean;
      url?: string;
      storageProvider?: 'firebase' | 'server';
      localFallback?: boolean;
      error?: string;
    }> => {
      if (!fbUser) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً لحفظ الصورة الشخصية.' };
      }

      const dataBase64 = typeof input === 'string' ? input.trim() : input.dataUrl.trim();
      if (!isValidFirestoreAvatarDataUrl(dataBase64)) {
        return {
          ok: false,
          error:
            'حجم الصورة أو صيغتها غير مناسبة للحفظ المجاني. الحد الأقصى 65 KB بصيغة WebP أو JPEG أو PNG.',
        };
      }

      clearLocalAvatar(fbUser.uid);
      return { ok: true, url: dataBase64 };
    },
    [fbUser]
  );

  const saveMyAvatarProfile = useCallback(
    async (input: {
      photoURL?: string;
      avatarAccessory?: AvatarAccessoryId;
      avatarAccessoryId?: string | null;
      avatarAccessoryConfig?: AvatarAccessoryConfig | null;
      explicitRemove?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
      }

      const previousPhoto = (currentUser.photoURL || '').trim();
      const shouldUpdatePhoto = input.photoURL !== undefined || Boolean(input.explicitRemove);
      let nextPhoto = previousPhoto;

      if (shouldUpdatePhoto) {
        const rawCandidate = typeof input.photoURL === 'string' ? input.photoURL.trim() : '';
        const preserved = resolveSafePreservedPhotoUrl(
          rawCandidate,
          previousPhoto,
          Boolean(input.explicitRemove)
        );
        if (preserved) {
          const validated = sanitizeStoredPhotoUrl(preserved);
          if (!validated) {
            return {
              ok: false,
              error:
                'الصورة غير صالحة أو تتجاوز الحد المسموح (65 KB مضغوطة WebP/JPEG/PNG أو رابط https:// صحيح).',
            };
          }
          nextPhoto = validated;
        } else {
          nextPhoto = '';
        }
      }

      const hasValidAccessory =
        input.avatarAccessory !== undefined && isValidAvatarAccessory(input.avatarAccessory);
      const nextAccessory = hasValidAccessory ? input.avatarAccessory : undefined;
      const photoChanged =
        shouldUpdatePhoto && (nextPhoto !== previousPhoto || Boolean(input.explicitRemove));
      const accessoryChanged =
        nextAccessory !== undefined && nextAccessory !== (currentUser.avatarAccessory ?? 'none');

      const shouldUpdateCustomId = input.avatarAccessoryId !== undefined;
      const nextCustomId: string | null | undefined = !shouldUpdateCustomId
        ? undefined
        : input.avatarAccessoryId === null || input.avatarAccessoryId === ''
        ? null
        : isValidCustomAccessoryId(input.avatarAccessoryId)
        ? input.avatarAccessoryId
        : null;
      const customIdChanged =
        shouldUpdateCustomId &&
        (nextCustomId ?? null) !== (currentUser.avatarAccessoryId ?? null);

      const shouldUpdateCustomCfg = input.avatarAccessoryConfig !== undefined;
      const nextCustomCfg: AvatarAccessoryConfig | null | undefined = !shouldUpdateCustomCfg
        ? undefined
        : input.avatarAccessoryConfig === null
        ? null
        : clampAccessoryConfig(input.avatarAccessoryConfig);
      const prevCfg = currentUser.avatarAccessoryConfig ?? null;
      const customCfgChanged =
        shouldUpdateCustomCfg &&
        JSON.stringify(nextCustomCfg ?? null) !== JSON.stringify(prevCfg);

      if (!photoChanged && !accessoryChanged && !customIdChanged && !customCfgChanged) {
        return { ok: true };
      }

      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (photoChanged) {
        patch.photoURL = nextPhoto;
        patch.photoUpdatedAt = serverTimestamp();
      }
      if (nextAccessory !== undefined && (accessoryChanged || currentUser.avatarAccessory === undefined)) {
        patch.avatarAccessory = nextAccessory;
      }
      if (customIdChanged) {
        patch.avatarAccessoryId = nextCustomId;
      }
      if (customCfgChanged) {
        patch.avatarAccessoryConfig = nextCustomCfg;
      }

      const memberDocRef = doc(db, 'members', fbUser.uid);
      try {
        try {
          await updateDoc(memberDocRef, patch);
        } catch (firstErr) {
          const firstDetails = extractFirestoreErrorDetails(firstErr);
          if (firstDetails.code === 'permission-denied' && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await updateDoc(memberDocRef, patch);
          } else {
            throw firstErr;
          }
        }
        trackWrite(1);

        // Sync Firebase Auth only for external HTTPS URLs (Auth rejects large base64 data URLs)
        if (photoChanged) {
          const externalUrl = toCompactExternalPhotoUrl(nextPhoto, 1000);
          if (externalUrl || nextPhoto === '') {
            try {
              await updateProfile(fbUser, { photoURL: externalUrl || null });
            } catch (authSyncErr) {
              console.warn('[SAGB Auth] Non-blocking Auth photoURL sync skipped:', authSyncErr);
            }
          }

          // Best-effort cleanup of replaced legacy Firebase Storage avatar owned by this user
          const oldStoragePath = extractOwnStorageAvatarPath(previousPhoto, fbUser.uid);
          const newStoragePath = extractOwnStorageAvatarPath(nextPhoto, fbUser.uid);
          if (oldStoragePath && oldStoragePath !== newStoragePath) {
            void deleteObject(storageRef(storage, oldStoragePath)).catch(() => {
              // Non-blocking cleanup
            });
          }
          clearLocalAvatar(fbUser.uid);
        }

        if (nextAccessory !== undefined) {
          saveAvatarAccessory(fbUser.uid, nextAccessory);
        }

        const nowIso = new Date().toISOString();
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                ...(photoChanged
                  ? { photoURL: nextPhoto || undefined, photoUpdatedAt: nowIso }
                  : {}),
                ...(nextAccessory !== undefined ? { avatarAccessory: nextAccessory } : {}),
                ...(customIdChanged ? { avatarAccessoryId: nextCustomId } : {}),
                ...(customCfgChanged ? { avatarAccessoryConfig: nextCustomCfg } : {}),
                updatedAt: nowIso,
              }
            : prev
        );
        setMembers((prev) =>
          prev.map((m) =>
            m.uid === fbUser.uid
              ? {
                  ...m,
                  ...(photoChanged
                    ? { photoURL: nextPhoto || undefined, photoUpdatedAt: nowIso }
                    : {}),
                  ...(nextAccessory !== undefined ? { avatarAccessory: nextAccessory } : {}),
                  ...(customIdChanged ? { avatarAccessoryId: nextCustomId } : {}),
                  ...(customCfgChanged ? { avatarAccessoryConfig: nextCustomCfg } : {}),
                  updatedAt: nowIso,
                }
              : m
          )
        );
        return { ok: true };
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        const codeTag = details.code ? `[${details.code}] ` : '';
        console.error('saveMyAvatarProfile failed:', details.code, { patchKeys: Object.keys(patch) }, err);
        return {
          ok: false,
          error:
            details.code === 'permission-denied'
              ? `${codeTag}رُفض حفظ الصورة/الإكسسوار من قواعد الأمان في Firestore (${Object.keys(patch).join(', ')}). تأكد من نشر أحدث ملف firestore.rules.`
              : `${codeTag}تعذّر حفظ الصورة أو الإكسسوار في حسابك حالياً.`,
        };
      }
    },
    [currentUser, fbUser]
  );

  const uploadCustomAvatarAccessory = useCallback(
    async (input: {
      name: string;
      dataUrl: string;
      defaultConfig: AvatarAccessoryConfig;
    }): Promise<{ ok: boolean; accessory?: CustomAvatarAccessory; error?: string }> => {
      if (!fbUser || !currentUser) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
      }
      if (currentUser.role !== 'admin' && currentUser.approvalStatus !== 'approved') {
        return { ok: false, error: 'رفع الإكسسوارات متاح للأعضاء المعتمدين فقط.' };
      }
      const cleanName = sanitizePlainText(input.name || '').slice(0, 60);
      if (!cleanName) {
        return { ok: false, error: 'أدخل اسماً مناسباً للإكسسوار (1–60 حرفاً).' };
      }

      let resolvedUrl = '';
      let resolvedMime: 'image/png' | 'image/webp' = 'image/webp';
      let resolvedWidth = 256;
      let resolvedHeight = 256;
      let resolvedSizeBytes = 0;

      // 1) Try server upload route first (when running on Express backend)
      let serverUploadError = '';
      try {
        const idToken = await fbUser.getIdToken();
        const resp = await fetch('/api/accessories/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ dataBase64: input.dataUrl }),
        });

        const contentType = resp.headers.get('content-type') || '';
        const payload = contentType.includes('application/json')
          ? ((await resp.json().catch(() => ({}))) as {
              url?: string;
              mimeType?: string;
              width?: number;
              height?: number;
              sizeBytes?: number;
              error?: string;
            })
          : {};

        if (
          resp.ok &&
          payload.url &&
          isSafeAccessoryUrl(payload.url) &&
          (payload.mimeType === 'image/png' || payload.mimeType === 'image/webp')
        ) {
          resolvedUrl = payload.url;
          resolvedMime = payload.mimeType;
          resolvedWidth = Math.min(
            CUSTOM_ACCESSORY_MAX_DIM,
            Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.round(Number(payload.width) || 256))
          );
          resolvedHeight = Math.min(
            CUSTOM_ACCESSORY_MAX_DIM,
            Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.round(Number(payload.height) || 256))
          );
          resolvedSizeBytes = Math.min(
            524288,
            Math.max(1, Math.round(Number(payload.sizeBytes) || 1))
          );
        } else {
          serverUploadError = payload.error || `HTTP ${resp.status}`;
        }
      } catch (netErr) {
        serverUploadError = netErr instanceof Error ? netErr.message : 'network-error';
      }

      // 2) Automatic reliable fallback: compress transparent PNG/WebP to <= 256x256 Base64 and store in Firestore
      if (!resolvedUrl) {
        if (serverUploadError) {
          console.warn(
            '[SAGB Accessories] Server upload unavailable, using Firestore Base64 fallback:',
            serverUploadError
          );
        }
        try {
          const compacted = await compactAccessoryDataUrlForFirestore(input.dataUrl);
          resolvedUrl = compacted.dataUrl;
          resolvedMime = compacted.mimeType;
          resolvedWidth = compacted.width;
          resolvedHeight = compacted.height;
          resolvedSizeBytes = compacted.sizeBytes;
        } catch (compactErr) {
          console.error('compactAccessoryDataUrlForFirestore failed:', compactErr);
          return {
            ok: false,
            error:
              compactErr instanceof Error
                ? compactErr.message
                : 'تعذّر ضغط صورة الإكسسوار للحفظ المباشر في Firestore.',
          };
        }
      }

      try {
        const safeCfg = clampAccessoryConfig(input.defaultConfig);
        const accessoryId = generateSafeId('acc');
        const createdByName =
          sanitizePlainText(currentUser.displayName || 'عضو ساجب').slice(0, 80) || 'عضو ساجب';
        const docPayload = {
          id: accessoryId,
          name: cleanName,
          url: resolvedUrl,
          mimeType: resolvedMime,
          width: resolvedWidth,
          height: resolvedHeight,
          sizeBytes: resolvedSizeBytes,
          defaultConfig: safeCfg,
          createdBy: fbUser.uid,
          createdByName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const accessoryRef = doc(db, 'avatar_accessories', accessoryId);
        try {
          await setDoc(accessoryRef, docPayload);
        } catch (firstErr) {
          const firstDetails = extractFirestoreErrorDetails(firstErr);
          if (firstDetails.code === 'permission-denied' && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await setDoc(accessoryRef, docPayload);
          } else {
            throw firstErr;
          }
        }
        trackWrite(1);

        const nowIso = new Date().toISOString();
        const created: CustomAvatarAccessory = {
          id: accessoryId,
          name: cleanName,
          url: resolvedUrl,
          mimeType: resolvedMime,
          width: resolvedWidth,
          height: resolvedHeight,
          sizeBytes: resolvedSizeBytes,
          defaultConfig: safeCfg,
          createdBy: fbUser.uid,
          createdByName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        setCustomAccessories((prev) => {
          const next = [created, ...prev.filter((item) => item.id !== created.id)];
          syncCustomAvatarAccessories(next);
          return next;
        });

        return { ok: true, accessory: created };
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        const codeTag = details.code ? `[${details.code}] ` : '';
        console.error('uploadCustomAvatarAccessory failed:', details.code, err);
        return {
          ok: false,
          error:
            details.code === 'permission-denied'
              ? `${codeTag}رُفض حفظ الإكسسوار في Firestore من قواعد الأمان. تأكد أن حسابك معتمد وأن أحدث firestore.rules منشورة.`
              : `${codeTag}تعذّر حفظ الإكسسوار في Firestore حالياً. (${details.message || 'حاول مرة أخرى'})`,
        };
      }
    },
    [currentUser, fbUser]
  );

  const updateCustomAvatarAccessory = useCallback(
    async (
      id: string,
      input: { name?: string; defaultConfig: AvatarAccessoryConfig }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || !isValidCustomAccessoryId(id)) {
        return { ok: false, error: 'بيانات الإكسسوار غير صالحة.' };
      }
      const existing = customAccessories.find((item) => item.id === id);
      if (!existing) {
        return { ok: false, error: 'الإكسسوار غير موجود.' };
      }
      const canEdit =
        currentUser.role === 'admin' || existing.createdBy === fbUser.uid;
      if (!canEdit) {
        return { ok: false, error: 'تعديل الإعداد الافتراضي متاح لصاحب الإكسسوار أو الأدمن فقط.' };
      }

      const nextName =
        input.name !== undefined
          ? sanitizePlainText(input.name).slice(0, 60) || existing.name
          : existing.name;
      const safeCfg = clampAccessoryConfig(input.defaultConfig);

      try {
        await updateDoc(doc(db, 'avatar_accessories', id), {
          id: existing.id,
          name: nextName,
          url: existing.url,
          mimeType: existing.mimeType,
          width: existing.width,
          height: existing.height,
          sizeBytes: existing.sizeBytes,
          defaultConfig: safeCfg,
          createdBy: existing.createdBy,
          createdByName: existing.createdByName,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);

        const nowIso = new Date().toISOString();
        setCustomAccessories((prev) => {
          const next = prev.map((item) =>
            item.id === id
              ? { ...item, name: nextName, defaultConfig: safeCfg, updatedAt: nowIso }
              : item
          );
          syncCustomAvatarAccessories(next);
          return next;
        });
        return { ok: true };
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('updateCustomAvatarAccessory failed:', details.code, err);
        return { ok: false, error: 'تعذّر تحديث الموضع الافتراضي للإكسسوار.' };
      }
    },
    [currentUser, customAccessories, fbUser]
  );

  const deleteCustomAvatarAccessory = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || !isValidCustomAccessoryId(id)) {
        return { ok: false, error: 'معرّف الإكسسوار غير صالح.' };
      }
      const existing = customAccessories.find((item) => item.id === id);
      if (!existing) {
        return { ok: false, error: 'الإكسسوار غير موجود.' };
      }
      const canDelete =
        currentUser.role === 'admin' || existing.createdBy === fbUser.uid;
      if (!canDelete) {
        return { ok: false, error: 'حذف الإكسسوار متاح لصاحبه أو للأدمن فقط.' };
      }

      try {
        await deleteDoc(doc(db, 'avatar_accessories', id));
        trackWrite(1);

        setCustomAccessories((prev) => {
          const next = prev.filter((item) => item.id !== id);
          syncCustomAvatarAccessories(next);
          return next;
        });

        // If the current user was wearing the deleted accessory, detach it cleanly
        if (currentUser.avatarAccessoryId === id) {
          await saveMyAvatarProfile({ avatarAccessoryId: null, avatarAccessoryConfig: null });
        }
        return { ok: true };
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('deleteCustomAvatarAccessory failed:', details.code, err);
        return { ok: false, error: 'تعذّر حذف الإكسسوار حالياً.' };
      }
    },
    [currentUser, customAccessories, fbUser, saveMyAvatarProfile]
  );

  const updateMyAvatarUrl = useCallback(
    async (
      photoURL: string,
      options?: { explicitRemove?: boolean }
    ): Promise<{ ok: boolean; error?: string }> =>
      saveMyAvatarProfile({ photoURL, explicitRemove: options?.explicitRemove }),
    [saveMyAvatarProfile]
  );

  const loadMemberPrivateInfo = useCallback(
    async (uid: string): Promise<MemberPrivateInfo | null> => {
      if (!currentUser || currentUser.role !== 'admin') return null;
      const cleanUid = uid.trim();
      if (!cleanUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) return null;
      try {
        const snap = await getDoc(doc(db, 'users', cleanUid, 'private', 'info'));
        trackRead(1, `users/${cleanUid}/private`);
        if (!snap.exists()) return null;
        const d = snap.data() as Record<string, unknown>;
        return {
          uid: cleanUid,
          email: typeof d.email === 'string' ? d.email : '',
          phone: typeof d.phone === 'string' ? d.phone : '',
          phoneCountryCode: typeof d.phoneCountryCode === 'string' ? d.phoneCountryCode : '',
          emergencyPhone: typeof d.emergencyPhone === 'string' ? d.emergencyPhone : '',
          emergencyPhoneCountryCode:
            typeof d.emergencyPhoneCountryCode === 'string' ? d.emergencyPhoneCountryCode : '',
        };
      } catch {
        return null;
      }
    },
    [currentUser]
  );

  const adminUpdateMemberProfile = useCallback(
    async (input: AdminUpdateMemberInput): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'هذا الإجراء مخصص للسوبر أدمن فقط.' };
      }

      const parsed = adminEditMemberSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.',
        };
      }

      const data = parsed.data;
      const target = members.find((m) => m.uid === data.uid);
      if (!target) {
        return { ok: false, error: 'لم يتم العثور على العضو المطلوب.' };
      }

      const isSelf = data.uid === currentUser.uid;
      if (isSelf && data.role !== 'admin') {
        return { ok: false, error: 'لا يمكنك إزالة صلاحية الأدمن عن حسابك بنفسك.' };
      }
      if (isSelf && data.approvalStatus !== 'approved') {
        return { ok: false, error: 'لا يمكنك إلغاء اعتماد حسابك بنفسك.' };
      }

      const cleanName = sanitizePlainText(data.displayName).slice(0, 80);
      const cleanTitle = sanitizePlainText(data.title).slice(0, 80);
      const cleanEmail = data.email.trim().slice(0, 160);
      const photoExplicitlySubmitted =
        input.photoURL !== undefined || Boolean(input.explicitRemovePhoto);
      let cleanPhoto = target.photoURL || '';
      if (photoExplicitlySubmitted) {
        if (input.explicitRemovePhoto) {
          cleanPhoto = '';
        } else {
          const rawCandidate = (input.photoURL || '').trim();
          if (!rawCandidate) {
            cleanPhoto = target.photoURL || '';
          } else if (rawCandidate.toLowerCase().startsWith('data:image/')) {
            const commaIdx = rawCandidate.indexOf(',');
            cleanPhoto =
              commaIdx >= 0
                ? `${rawCandidate.slice(0, commaIdx + 1)}${rawCandidate
                    .slice(commaIdx + 1)
                    .replace(/\s+/g, '')}`
                : '';
          } else {
            cleanPhoto = sanitizeStoredPhotoUrl(rawCandidate);
          }
        }
      }
      const hasPhone = Boolean((data.phoneLocal || '').trim() && data.phoneCountryCode);
      const fullPhone = hasPhone
        ? formatFullPhone(data.phoneCountryCode || '', data.phoneLocal || '').slice(0, 24)
        : '';
      const phoneCode = hasPhone ? (data.phoneCountryCode || '').slice(0, 8) : '';
      const hasEmergency = Boolean(
        (data.emergencyPhoneLocal || '').trim() && data.emergencyPhoneCountryCode
      );
      const fullEmergency = hasEmergency
        ? formatFullPhone(
            data.emergencyPhoneCountryCode || '',
            data.emergencyPhoneLocal || ''
          ).slice(0, 24)
        : '';
      const emCode = hasEmergency ? (data.emergencyPhoneCountryCode || '').slice(0, 8) : '';

      const lockKey = `adminEdit:${data.uid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ حفظ التعديلات بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const existingJr = joinRequests.find((r) => r.uid === data.uid);
      const nameChanged = cleanName !== target.displayName;
      const titleChanged = cleanTitle !== target.title;
      const photoChanged = cleanPhoto !== (target.photoURL || '');
      const roleChanged = data.role !== target.role;
      const statusChanged = data.approvalStatus !== target.approvalStatus;
      const prevEmergency = existingJr?.emergencyPhone || target.emergencyPhone || '';
      const emergencyChanged = fullEmergency !== prevEmergency;
      const emailForPrivate = (
        cleanEmail ||
        existingJr?.email ||
        (isSelf ? currentUser.email || fbUser.email || '' : '')
      ).slice(0, 160);

      const changedFields: string[] = [];
      if (nameChanged) changedFields.push('الاسم');
      if (titleChanged) changedFields.push('المسمى الوظيفي');
      if (photoChanged) changedFields.push('الصورة الشخصية');
      if (roleChanged) changedFields.push('الدور');
      if (statusChanged) changedFields.push('حالة الاعتماد');
      if (cleanEmail && cleanEmail !== (existingJr?.email || target.email || '')) {
        changedFields.push('البريد الإلكتروني');
      }
      if (fullPhone !== (existingJr?.phone || target.phone || '')) {
        changedFields.push('الهاتف');
      }
      if (emergencyChanged) changedFields.push('هاتف الطوارئ');

      const uniqueChanged = Array.from(new Set(changedFields));

      const memberChanged =
        nameChanged || titleChanged || photoChanged || roleChanged || statusChanged;
      const privateFieldsChanged =
        (Boolean(cleanEmail) && cleanEmail !== (existingJr?.email || target.email || '')) ||
        fullPhone !== (existingJr?.phone || target.phone || '') ||
        emergencyChanged;

      if (!memberChanged && !privateFieldsChanged) {
        trackSkippedNoOp();
        inFlightMutationsRef.current.delete(lockKey);
        showToast('لا توجد تغييرات جديدة للحفظ.', 'info');
        return { ok: true };
      }

      const extractAdminErr = (err: unknown): { code: string; message: string } => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const message =
          err instanceof Error
            ? err.message
            : err && typeof err === 'object' && 'message' in err
            ? String((err as { message?: unknown }).message || '')
            : String(err || '');
        return { code, message };
      };

      const runAdminWithRetry = async <T,>(op: () => Promise<T>): Promise<T> => {
        try {
          return await op();
        } catch (err) {
          const info = extractAdminErr(err);
          if (info.code === 'permission-denied') {
            console.warn(
              '[SAGB AdminEdit] permission-denied — refreshing ID token and retrying once...',
              { actorUid: fbUser.uid, targetUid: data.uid, code: info.code, message: info.message }
            );
            try {
              await fbUser.getIdToken(true);
            } catch (tokErr) {
              console.warn('[SAGB AdminEdit] getIdToken(true) failed:', tokErr);
            }
            return await op();
          }
          throw err;
        }
      };

      try {
        const logId = generateSafeId('log');
        const summary = `تعديل ملف ${cleanName} (${
          uniqueChanged.length > 0 ? uniqueChanged.join('، ') : 'تحديث البيانات'
        })`;

        // Step 1: Decoupled primary members/{uid} update (ONLY changed fields)
        if (memberChanged) {
          const memberUpdate: Record<string, unknown> = {
            updatedAt: serverTimestamp(),
          };
          if (nameChanged) memberUpdate.displayName = cleanName;
          if (titleChanged) memberUpdate.title = cleanTitle;
          if (photoChanged) {
            memberUpdate.photoURL = cleanPhoto;
            memberUpdate.photoUpdatedAt = serverTimestamp();
          }
          if (roleChanged) memberUpdate.role = data.role;
          if (statusChanged) {
            memberUpdate.approvalStatus = data.approvalStatus;
            if (data.approvalStatus === 'approved' && target.approvalStatus !== 'approved') {
              memberUpdate.onboardingStatus = 'approved';
              memberUpdate.onboardingCompleted = true;
              memberUpdate.moderationReason = '';
              memberUpdate.suspendedUntil = null;
            }
          }
          await runAdminWithRetry(() => updateDoc(doc(db, 'members', data.uid), memberUpdate));
          trackWrite(1);
        }

        // Step 2: Sync /admins/{uid} marker separately if role transitioned
        if (roleChanged && data.role === 'admin' && target.role !== 'admin') {
          try {
            await runAdminWithRetry(() =>
              setDoc(doc(db, 'admins', data.uid), {
                uid: data.uid,
                grantedBy: fbUser.uid,
                createdAt: serverTimestamp(),
              })
            );
            trackWrite(1);
          } catch (admErr) {
            console.error('[SAGB AdminEdit] admins/{uid} marker set failed:', admErr);
          }
        } else if (roleChanged && data.role !== 'admin' && target.role === 'admin' && !isSelf) {
          try {
            await runAdminWithRetry(() => deleteDoc(doc(db, 'admins', data.uid)));
            trackWrite(1);
          } catch (admErr) {
            console.error('[SAGB AdminEdit] admins/{uid} marker delete failed:', admErr);
          }
        }

        // Step 3: Non-blocking audit log write
        try {
          await setDoc(doc(db, 'audit_logs', logId), {
            id: logId,
            actorId: fbUser.uid,
            actorName: currentUser.displayName,
            targetId: data.uid,
            targetName: cleanName,
            action: 'ADMIN_MEMBER_UPDATED',
            summary,
            createdAt: serverTimestamp(),
          });
          trackWrite(1);
        } catch (auditErr) {
          console.warn('[SAGB AdminEdit] audit_logs write skipped/failed:', auditErr);
        }

        // Step 2: Sync isolated PII & join_request only when relevant.
        // Never write empty emergencyPhone strings unless clearing an existing value,
        // keeping saves compatible even before updated Firestore rules are redeployed.
        let emergencySkippedByRules = false;
        let piiWarning = false;
        const shouldIncludeEmergency = Boolean(fullEmergency || (emergencyChanged && prevEmergency));

        if (privateFieldsChanged || (existingJr && memberChanged)) {
          try {
            const piiBatch = writeBatch(db);
            let piiWrites = 0;

            if (privateFieldsChanged && emailForPrivate.length >= 3) {
              const privatePayload: Record<string, unknown> = {
                uid: data.uid,
                email: emailForPrivate,
                updatedAt: serverTimestamp(),
              };
              if (fullPhone || (existingJr?.phone || target.phone)) {
                privatePayload.phone = fullPhone;
                privatePayload.phoneCountryCode = phoneCode;
              }
              if (shouldIncludeEmergency) {
                privatePayload.emergencyPhone = fullEmergency;
                privatePayload.emergencyPhoneCountryCode = emCode;
              }
              piiBatch.set(doc(db, 'users', data.uid, 'private', 'info'), privatePayload, {
                merge: true,
              });
              piiWrites += 1;
            }

            if (existingJr) {
              const jrPayload: Record<string, unknown> = {
                updatedAt: serverTimestamp(),
              };
              if (nameChanged) jrPayload.displayName = cleanName;
              if (titleChanged) jrPayload.title = cleanTitle;
              if (photoChanged) jrPayload.photoURL = toCompactExternalPhotoUrl(cleanPhoto);
              if (statusChanged) jrPayload.status = data.approvalStatus;
              if (emailForPrivate && emailForPrivate !== existingJr.email) {
                jrPayload.email = emailForPrivate;
              }
              if (fullPhone !== (existingJr.phone || '')) {
                jrPayload.phone = fullPhone;
                jrPayload.phoneCountryCode = phoneCode;
              }
              if (shouldIncludeEmergency) {
                jrPayload.emergencyPhone = fullEmergency;
                jrPayload.emergencyPhoneCountryCode = emCode;
              }
              if (Object.keys(jrPayload).length > 1) {
                piiBatch.update(doc(db, 'join_requests', data.uid), jrPayload);
                piiWrites += 1;
              }
            }

            if (piiWrites > 0) {
              await piiBatch.commit();
              trackWrite(piiWrites);
            }
          } catch (piiErr) {
            console.error('adminUpdateMemberProfile PII sync failed:', piiErr);
            // Retry without emergencyPhone in case live rules don't allow it yet
            if (shouldIncludeEmergency) {
              try {
                const retryBatch = writeBatch(db);
                let retryWrites = 0;
                if (emailForPrivate.length >= 3) {
                  const basePriv: Record<string, unknown> = {
                    uid: data.uid,
                    email: emailForPrivate,
                    updatedAt: serverTimestamp(),
                  };
                  if (fullPhone || (existingJr?.phone || target.phone)) {
                    basePriv.phone = fullPhone;
                    basePriv.phoneCountryCode = phoneCode;
                  }
                  retryBatch.set(doc(db, 'users', data.uid, 'private', 'info'), basePriv, {
                    merge: true,
                  });
                  retryWrites += 1;
                }
                if (existingJr) {
                  const baseJr: Record<string, unknown> = {
                    updatedAt: serverTimestamp(),
                  };
                  if (nameChanged) baseJr.displayName = cleanName;
                  if (titleChanged) baseJr.title = cleanTitle;
                  if (photoChanged) baseJr.photoURL = toCompactExternalPhotoUrl(cleanPhoto);
                  if (statusChanged) baseJr.status = data.approvalStatus;
                  if (emailForPrivate && emailForPrivate !== existingJr.email) {
                    baseJr.email = emailForPrivate;
                  }
                  if (fullPhone !== (existingJr.phone || '')) {
                    baseJr.phone = fullPhone;
                    baseJr.phoneCountryCode = phoneCode;
                  }
                  if (Object.keys(baseJr).length > 1) {
                    retryBatch.update(doc(db, 'join_requests', data.uid), baseJr);
                    retryWrites += 1;
                  }
                }
                if (retryWrites > 0) {
                  await retryBatch.commit();
                  trackWrite(retryWrites);
                }
                emergencySkippedByRules = true;
              } catch (retryErr) {
                console.error('adminUpdateMemberProfile PII retry failed:', retryErr);
                piiWarning = true;
              }
            } else {
              piiWarning = true;
            }
          }
        }

        const nowIso = new Date().toISOString();
        setMembers((prev) =>
          prev.map((m) =>
            m.uid === data.uid
              ? {
                  ...m,
                  displayName: cleanName,
                  title: cleanTitle,
                  photoURL: photoChanged ? cleanPhoto || undefined : m.photoURL,
                  ...(photoChanged ? { photoUpdatedAt: nowIso } : {}),
                  role: data.role,
                  approvalStatus: data.approvalStatus,
                  onboardingStatus:
                    data.approvalStatus === 'approved' && target.approvalStatus !== 'approved'
                      ? 'approved'
                      : m.onboardingStatus,
                  onboardingCompleted:
                    data.approvalStatus === 'approved' && target.approvalStatus !== 'approved'
                      ? true
                      : m.onboardingCompleted,
                  email: emailForPrivate || m.email,
                  phone: !piiWarning ? fullPhone || undefined : m.phone,
                  phoneCountryCode: !piiWarning ? phoneCode || undefined : m.phoneCountryCode,
                  emergencyPhone:
                    !piiWarning && !emergencySkippedByRules
                      ? fullEmergency || undefined
                      : m.emergencyPhone,
                  emergencyPhoneCountryCode:
                    !piiWarning && !emergencySkippedByRules
                      ? emCode || undefined
                      : m.emergencyPhoneCountryCode,
                  updatedAt: nowIso,
                }
              : m
          )
        );

        if (isSelf) {
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  displayName: cleanName,
                  title: cleanTitle,
                  photoURL: photoChanged ? cleanPhoto || undefined : prev.photoURL,
                  ...(photoChanged ? { photoUpdatedAt: nowIso } : {}),
                  email: emailForPrivate || prev.email,
                  phone: !piiWarning ? fullPhone || undefined : prev.phone,
                  phoneCountryCode: !piiWarning ? phoneCode || undefined : prev.phoneCountryCode,
                  emergencyPhone:
                    !piiWarning && !emergencySkippedByRules
                      ? fullEmergency || undefined
                      : prev.emergencyPhone,
                  emergencyPhoneCountryCode:
                    !piiWarning && !emergencySkippedByRules
                      ? emCode || undefined
                      : prev.emergencyPhoneCountryCode,
                  updatedAt: nowIso,
                }
              : prev
          );
        }

        if (existingJr && !piiWarning) {
          setJoinRequests((prev) =>
            prev.map((r) =>
              r.uid === data.uid
                ? {
                    ...r,
                    displayName: cleanName,
                    title: cleanTitle,
                    email: emailForPrivate || r.email,
                    phone: fullPhone,
                    phoneCountryCode: phoneCode,
                    emergencyPhone: !emergencySkippedByRules ? fullEmergency : r.emergencyPhone,
                    emergencyPhoneCountryCode: !emergencySkippedByRules
                      ? emCode
                      : r.emergencyPhoneCountryCode,
                    photoURL: photoChanged ? cleanPhoto : r.photoURL,
                    status: data.approvalStatus,
                    updatedAt: nowIso,
                  }
                : r
            )
          );
        }

        setAuditLogs((prev) => [
          {
            id: logId,
            actorId: fbUser.uid,
            actorName: currentUser.displayName,
            targetId: data.uid,
            targetName: cleanName,
            action: 'ADMIN_MEMBER_UPDATED',
            summary,
            createdAt: nowIso,
          },
          ...prev,
        ]);

        if (emergencySkippedByRules) {
          showToast(
            `تم حفظ تعديلات ${cleanName} (الاسم والمسمى الوظيفي والبيانات الأساسية). لتفعيل حفظ هاتف الطوارئ، انشر firestore.rules.`,
            'info'
          );
        } else if (piiWarning) {
          showToast(
            `تم حفظ الاسم والمسمى الوظيفي لـ ${cleanName}، لكن تعذّر تحديث بيانات التواصل الخاصة.`,
            'info'
          );
        } else {
          showToast(`تم حفظ تعديلات ملف ${cleanName} بنجاح.`);
        }
        return { ok: true };
      } catch (err) {
        const info = extractAdminErr(err);
        console.error('[SAGB AdminEdit] member update failed:', {
          path: `members/${data.uid}`,
          actorUid: fbUser.uid,
          actorEmail: fbUser.email,
          actorEmailVerified: fbUser.emailVerified,
          code: info.code,
          message: info.message,
          err,
        });
        const detail = info.code ? ` [${info.code}${info.message ? `: ${info.message}` : ''}]` : '';
        return {
          ok: false,
          error:
            info.code === 'permission-denied'
              ? `رُفض حفظ التعديل من قواعد الأمان في Firestore على members/${data.uid}${detail}. تأكد من نشر أحدث firestore.rules أو وجود حسابك داخل admins.`
              : `تعذّر حفظ تعديلات ملف العضو${detail}. تحقق من الاتصال وحاول مجدداً.`,
        };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [currentUser, fbUser, joinRequests, members, showToast]
  );

  const uploadBrandLogo = useCallback(
    async (
      dataBase64: string
    ): Promise<{ ok: boolean; url?: string; error?: string; status?: number }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'تغيير شعار الموقع مخصص للسوبر أدمن فقط.' };
      }
      try {
        const token = await fbUser.getIdToken();
        const res = await fetch('/api/branding/logo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ dataBase64 }),
        });
        const rawText = await res.text();
        let data: { url?: string; error?: string } = {};
        try {
          data = JSON.parse(rawText) as { url?: string; error?: string };
        } catch {
          data = {};
        }
        if (!res.ok || !data.url) {
          return {
            ok: false,
            status: res.status,
            error:
              data.error ||
              (res.status === 413
                ? 'حجم الشعار يتجاوز الحد المسموح (15 MB).'
                : res.status === 404
                  ? 'خادم رفع الملفات غير متاح على هذا الرابط حالياً (404). حدّث رابط المعاينة أو الصق رابط https:// مباشر لصورة GIF بالأسفل.'
                  : `تعذّر رفع صورة الشعار (رمز الاستجابة ${res.status}).`),
          };
        }
        return { ok: true, url: data.url, status: res.status };
      } catch {
        return { ok: false, error: 'تعذّر الاتصال بالخادم لرفع الشعار.' };
      }
    },
    [currentUser, fbUser]
  );

  const updateSiteBranding = useCallback(
    async (input: {
      siteName: string;
      logoMark: string;
      logoUrl: string;
      authTitle?: string;
      authSubtitle?: string;
      heroTitle?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'تعديل هوية الموقع مخصص للسوبر أدمن فقط.' };
      }

      const parsed = siteBrandingSchema.safeParse({
        siteName: sanitizePlainText(input.siteName),
        logoMark: sanitizePlainText(input.logoMark || deriveLogoMark(input.siteName)),
        logoUrl: (input.logoUrl || '').trim(),
        authTitle:
          input.authTitle !== undefined
            ? sanitizePlainText(input.authTitle)
            : branding.authTitle ?? DEFAULT_BRANDING.authTitle,
        authSubtitle:
          input.authSubtitle !== undefined
            ? sanitizePlainText(input.authSubtitle)
            : branding.authSubtitle ?? DEFAULT_BRANDING.authSubtitle,
        heroTitle:
          input.heroTitle !== undefined
            ? sanitizePlainText(input.heroTitle)
            : branding.heroTitle ?? DEFAULT_BRANDING.heroTitle,
      });
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'تحقق من بيانات الهوية.',
        };
      }

      const nextClean: SiteBranding = {
        siteName: parsed.data.siteName.slice(0, 40),
        logoMark: parsed.data.logoMark.slice(0, 3),
        logoUrl: parsed.data.logoUrl.slice(0, 500),
        authTitle: (parsed.data.authTitle || DEFAULT_BRANDING.authTitle || '').slice(0, 80),
        authSubtitle: (parsed.data.authSubtitle || DEFAULT_BRANDING.authSubtitle || '').slice(0, 160),
        heroTitle: (parsed.data.heroTitle || DEFAULT_BRANDING.heroTitle || '').slice(0, 100),
      };

      const coreChanged =
        nextClean.siteName !== branding.siteName ||
        nextClean.logoMark !== branding.logoMark ||
        nextClean.logoUrl !== branding.logoUrl;
      const loginCopyChanged =
        nextClean.authTitle !== branding.authTitle ||
        nextClean.authSubtitle !== branding.authSubtitle ||
        nextClean.heroTitle !== branding.heroTitle;

      if (!coreChanged && !loginCopyChanged) {
        trackSkippedNoOp();
        showToast('لا توجد تغييرات جديدة في الهوية.', 'info');
        return { ok: true };
      }

      const nowIso = new Date().toISOString();
      const nextWithTs: SiteBranding = { ...nextClean, updatedAt: nowIso };
      setBranding(nextWithTs);
      saveCachedBranding(nextWithTs);

      // If only local login copy changed, skip Firestore write
      if (!coreChanged) {
        trackSkippedNoOp();
        showToast('تم تحديث عنوان ووصف صفحة الدخول بنجاح.', 'success');
        return { ok: true };
      }

      const lockKey = 'branding:update';
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ حفظ الهوية بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      try {
        const logId = generateSafeId('log');
        const batch = writeBatch(db);
        batch.set(doc(db, 'site_settings', 'branding'), {
          siteName: nextClean.siteName,
          logoMark: nextClean.logoMark,
          logoUrl: nextClean.logoUrl === OFFICIAL_SAGB_LOGO_URL ? '' : nextClean.logoUrl,
          updatedBy: fbUser.uid,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'audit_logs', logId), {
          id: logId,
          actorId: fbUser.uid,
          actorName: currentUser.displayName,
          targetId: 'branding',
          targetName: nextClean.siteName,
          action: 'BRANDING_UPDATED',
          summary: `تحديث هوية الموقع إلى "${nextClean.siteName}"${nextClean.logoUrl ? ' مع شعار مخصص' : ''}`,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        trackWrite(2);

        setAuditLogs((prev) => [
          {
            id: logId,
            actorId: fbUser.uid,
            actorName: currentUser.displayName,
            targetId: 'branding',
            targetName: nextClean.siteName,
            action: 'BRANDING_UPDATED',
            summary: `تحديث هوية الموقع إلى "${nextClean.siteName}"${nextClean.logoUrl ? ' مع شعار مخصص' : ''}`,
            createdAt: nowIso,
          },
          ...prev,
        ]);
        showToast(`تم تحديث هوية الموقع إلى "${nextClean.siteName}" بنجاح.`);
        return { ok: true };
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        console.error('updateSiteBranding failed:', code, err);
        if (code === 'permission-denied') {
          showToast(
            'تم تطبيق الاسم والشعار في هذا المتصفح. لمزامنته لجميع الأعضاء انشر أحدث firestore.rules.',
            'info'
          );
          return { ok: true };
        }
        showToast('تعذّر حفظ الهوية في قاعدة البيانات، لكنها محفوظة محلياً.', 'info');
        return { ok: true };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [
      branding.authSubtitle,
      branding.authTitle,
      branding.heroTitle,
      branding.logoMark,
      branding.logoUrl,
      branding.siteName,
      currentUser,
      fbUser,
      showToast,
    ]
  );

  const updateMyJoinRequest = useCallback(
    async (title: string, note: string): Promise<boolean> => {
      if (!fbUser || !currentUser) return false;
      const cleanTitle = sanitizePlainText(title).slice(0, 80);
      const cleanNote = sanitizePlainText(note).slice(0, 500);

      const extractJrErr = (err: unknown): { code: string; message: string } => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        const message =
          err instanceof Error
            ? err.message
            : err && typeof err === 'object' && 'message' in err
            ? String((err as { message?: unknown }).message || '')
            : String(err || '');
        return { code, message };
      };

      const runJrWithRetry = async <T,>(op: () => Promise<T>): Promise<T> => {
        try {
          return await op();
        } catch (err) {
          if (extractJrErr(err).code === 'permission-denied') {
            try {
              await fbUser.getIdToken(true);
            } catch (tokErr) {
              console.warn('[SAGB JoinRequest] getIdToken(true) failed:', tokErr);
            }
            return await op();
          }
          throw err;
        }
      };

      try {
        const jrRef = doc(db, 'join_requests', fbUser.uid);
        const jrExists = Boolean(myJoinRequest) || (await getDoc(jrRef)).exists();
        if (jrExists) {
          await runJrWithRetry(() =>
            updateDoc(jrRef, {
              displayName: currentUser.displayName,
              title: cleanTitle,
              note: cleanNote,
              status: 'pending',
              updatedAt: serverTimestamp(),
            })
          );
        } else {
          await runJrWithRetry(() =>
            setDoc(jrRef, {
              uid: fbUser.uid,
              displayName: currentUser.displayName,
              email: fbUser.email || 'no-email@pending.local',
              photoURL: toCompactExternalPhotoUrl(fbUser.photoURL || ''),
              title: cleanTitle,
              note: cleanNote,
              status: 'pending',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
        trackWrite(1);

        try {
          await runJrWithRetry(() =>
            updateDoc(doc(db, 'members', fbUser.uid), {
              title: cleanTitle,
              updatedAt: serverTimestamp(),
            })
          );
          trackWrite(1);
        } catch (memberErr) {
          const mInfo = extractJrErr(memberErr);
          console.warn('[SAGB JoinRequest] members/{uid} title sync failed:', {
            path: `members/${fbUser.uid}`,
            code: mInfo.code,
            message: mInfo.message,
          });
        }

        const nowIso = new Date().toISOString();
        setMyJoinRequest((prev) =>
          prev
            ? { ...prev, title: cleanTitle, note: cleanNote, status: 'pending', updatedAt: nowIso }
            : {
                uid: fbUser.uid,
                displayName: currentUser.displayName,
                email: fbUser.email || '',
                title: cleanTitle,
                note: cleanNote,
                status: 'pending',
                createdAt: nowIso,
                updatedAt: nowIso,
              }
        );
        setCurrentUser((prev) => (prev ? { ...prev, title: cleanTitle } : prev));
        showToast('تم إرسال تحديث طلب الانضمام إلى الأدمن بنجاح.');
        return true;
      } catch (err) {
        const info = extractJrErr(err);
        console.error('[SAGB JoinRequest] update failed:', {
          path: `join_requests/${fbUser.uid}`,
          code: info.code,
          message: info.message,
          err,
        });
        showToast(
          `تعذّر تحديث طلب الانضمام${info.code ? ` [${info.code}]` : ''}. يرجى المحاولة مجدداً.`,
          'error'
        );
        return false;
      }
    },
    [currentUser, fbUser, myJoinRequest, showToast]
  );

  const resolveTargetEmailForGuard = useCallback(
    async (uid: string): Promise<string | undefined> => {
      const m = members.find((item) => item.uid === uid);
      if (m?.email) return m.email;
      const jr = joinRequests.find((item) => item.uid === uid);
      if (jr?.email) return jr.email;
      try {
        const priv = await getDoc(doc(db, 'users', uid, 'private', 'info'));
        if (priv.exists()) {
          const email = priv.data()?.email;
          if (typeof email === 'string' && email.trim()) return email.trim();
        }
      } catch {
        // Non-blocking fallback
      }
      try {
        const reqSnap = await getDoc(doc(db, 'join_requests', uid));
        if (reqSnap.exists()) {
          const email = reqSnap.data()?.email;
          if (typeof email === 'string' && email.trim()) return email.trim();
        }
      } catch {
        // Non-blocking fallback
      }
      return undefined;
    },
    [joinRequests, members]
  );

  const sendMemberTransactionalEmail = useCallback(
    async (input: {
      uid: string;
      email?: string;
      memberName: string;
      eventType: TransactionalEmailEventType;
      details: TransactionalEmailDetails;
    }) => {
      try {
        const targetEmail =
          input.email?.trim() || (await resolveTargetEmailForGuard(input.uid));
        if (!targetEmail) {
          console.warn('[SAGB Email] Target member email not found; skipping notification.', {
            uid: input.uid,
            eventType: input.eventType,
          });
          return;
        }
        const res = await dispatchTransactionalEmailNotification({
          to: targetEmail,
          eventType: input.eventType,
          memberName: input.memberName,
          details: input.details,
        });
        if (res.ok && !res.skipped) {
          showToast(TRANSACTIONAL_EMAIL_SENT_TOAST_AR, 'success');
        }
      } catch (err) {
        console.error('[SAGB Email] Unexpected error dispatching member email:', err);
      }
    },
    [resolveTargetEmailForGuard, showToast]
  );

  const approveJoinRequest = useCallback(
    async (input: ApproveJoinRequestInput): Promise<boolean> => {
      if (!currentUser || currentUser.role !== 'admin') {
        showToast('اعتماد الطلبات مخصص للأدمن فقط.', 'error');
        return false;
      }
      const lockKey = `approve:${input.uid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      const req = joinRequests.find((r) => r.uid === input.uid);
      if (!req) return false;
      inFlightMutationsRef.current.add(lockKey);

      // Enforce max 2 heads per department (admins have implicit authority without occupying head slots)
      const finalHeadDepts: DepartmentSlug[] =
        input.role === 'admin'
          ? []
          : input.headDepartmentIds.filter((dId) => input.departmentIds.includes(dId));

      for (const deptId of finalHeadDepts) {
        const dept = departments.find((d) => d.id === deptId);
        if (dept) {
          const check = canPromoteToHead(dept, input.uid);
          if (!check.allowed) {
            showToast(`${dept.name}: ${check.reason}`, 'error');
            return false;
          }
        }
      }

      const finalDepts: DepartmentSlug[] =
        input.role === 'admin'
          ? ['management', 'planning', 'ideas']
          : Array.from(new Set(input.departmentIds));

      const effectiveRole: UserRole =
        input.role === 'admin'
          ? 'admin'
          : input.role === 'deputy_head'
          ? 'deputy_head'
          : input.role === 'department_head'
          ? 'department_head'
          : finalHeadDepts.length > 0
          ? 'head'
          : 'member';

      const cleanTitle = sanitizePlainText(input.title).slice(0, 80);
      const cleanAdminNote = sanitizePlainText(input.adminNote).slice(0, 400);

      try {
        const batch = writeBatch(db);

        // 1. Update member doc
        batch.update(doc(db, 'members', input.uid), {
          title: cleanTitle,
          role: effectiveRole,
          approvalStatus: 'approved',
          onboardingCompleted: true,
          onboardingStatus: 'approved',
          departmentIds: finalDepts,
          headDepartmentIds: finalHeadDepts,
          writeDepartmentIds: finalDepts,
          points: input.initialPoints,
          updatedAt: serverTimestamp(),
        });

        // 2. Grant admin marker if admin role selected
        if (effectiveRole === 'admin') {
          batch.set(doc(db, 'admins', input.uid), {
            uid: input.uid,
            grantedBy: currentUser.uid,
            createdAt: serverTimestamp(),
          });
        }

        // 3. Department memberships & headIds
        for (const deptId of finalDepts) {
          const isHeadForDept = finalHeadDepts.includes(deptId);
          batch.set(doc(db, 'departments', deptId, 'members', input.uid), {
            uid: input.uid,
            isHead: isHeadForDept,
            canWrite: true,
            grantedBy: currentUser.uid,
            grantedAt: serverTimestamp(),
          });

          if (isHeadForDept) {
            const dept = departments.find((d) => d.id === deptId);
            if (dept && !dept.headIds.includes(input.uid)) {
              batch.update(doc(db, 'departments', deptId), {
                headIds: [...dept.headIds, input.uid],
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        // 4. Optional initial points ledger entry
        if (input.initialPoints > 0) {
          const ledgerId = generateSafeId('pts');
          batch.set(doc(db, 'points_ledger', ledgerId), {
            id: ledgerId,
            targetUserId: input.uid,
            targetUserName: req.displayName,
            delta: input.initialPoints,
            category: 'مبادرة قيادية',
            reason: cleanAdminNote || 'نقاط ترحيبية عند اعتماد الانضمام',
            actorId: currentUser.uid,
            actorName: currentUser.displayName,
            createdAt: serverTimestamp(),
          });
        }

        // 5. Mark join request approved
        batch.update(doc(db, 'join_requests', input.uid), {
          status: 'approved',
          adminNote: cleanAdminNote,
          reviewedBy: currentUser.displayName,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        trackWrite(3 + finalDepts.length);

        // Optimistic local sync (eliminates full ~560-doc reloadApprovedAgencyData re-fetch!)
        const nowIso = new Date().toISOString();
        setJoinRequests((prev) =>
          prev.map((r) =>
            r.uid === input.uid
              ? { ...r, status: 'approved', adminNote: cleanAdminNote, reviewedBy: currentUser.displayName, updatedAt: nowIso }
              : r
          )
        );
        setMembers((prev) => {
          const existingMember = prev.find((m) => m.uid === input.uid);
          const exists = Boolean(existingMember);
          const approvedProfile: MemberProfile = {
            uid: input.uid,
            displayName: req.displayName,
            title: cleanTitle,
            photoURL:
              resolveSafePreservedPhotoUrl(req.photoURL, existingMember?.photoURL, false) ||
              undefined,
            ...(existingMember?.photoUpdatedAt
              ? { photoUpdatedAt: existingMember.photoUpdatedAt }
              : {}),
            ...(existingMember?.avatarAccessory
              ? { avatarAccessory: existingMember.avatarAccessory }
              : {}),
            role: effectiveRole,
            approvalStatus: 'approved',
            onboardingCompleted: true,
            onboardingStatus: 'approved',
            requestedDepartmentId: req.requestedDepartmentId,
            secondaryDepartmentId: req.secondaryDepartmentId,
            points: input.initialPoints,
            departmentIds: finalDepts,
            headDepartmentIds: finalHeadDepts,
            writeDepartmentIds: finalDepts,
            achievements: effectiveRole === 'admin' ? ['قيادة ساجب', 'صلاحيات الإدارة الكاملة'] : ['عضو معتمد'],
            createdAt: req.createdAt,
            updatedAt: nowIso,
          };
          return exists
            ? prev.map((m) => (m.uid === input.uid ? approvedProfile : m))
            : [approvedProfile, ...prev];
        });
        if (finalHeadDepts.length > 0) {
          setDepartments((prev) =>
            prev.map((d) =>
              finalHeadDepts.includes(d.id) && !d.headIds.includes(input.uid)
                ? { ...d, headIds: [...d.headIds, input.uid], updatedAt: nowIso }
                : d
            )
          );
        }

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: req.uid,
          targetName: req.displayName,
          action: 'JOIN_APPROVED',
          summary: `اعتماد انضمام العضو (${effectiveRole === 'admin' ? 'أدمن' : effectiveRole === 'deputy_head' ? 'نائب مدير القسم' : effectiveRole === 'head' || effectiveRole === 'department_head' ? 'مدير قسم' : 'عضو'}) · نقاط ابتدائية: ${input.initialPoints}`,
        });

        await pushNotificationEvent(
          'ON_JOIN_APPROVED',
          [req.uid],
          'تم اعتماد حسابك في ساجب',
          cleanAdminNote || `رحّب بك ${currentUser.displayName} وتم تفعيل صلاحياتك وأقسامك بنجاح.`,
          'dashboard'
        );

        showToast(`تم اعتماد وتفعيل حساب ${req.displayName}`);
        void sendMemberTransactionalEmail({
          uid: req.uid,
          email: req.email,
          memberName: req.displayName,
          eventType: 'join_status',
          details: {
            status: 'تم قبول طلب الانضمام',
            notes: cleanAdminNote || 'تم تفعيل حسابك وصلاحياتك في بوابة وكالة ساجب بنجاح.',
            adminName: currentUser.displayName,
            date: nowIso,
          },
        });
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: { uid: req.uid, displayName: req.displayName, photoURL: req.photoURL },
          text: [
            `🎉 أهلاً بك في وكالة ساجب يا ${req.displayName}!`,
            'تم قبول طلب انضمامك وتفعيل حسابك بنجاح.',
            cleanAdminNote ? `ملاحظة الإدارة: ${cleanAdminNote}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        void notifyTelegramEvent({
          eventType: 'join_reviewed',
          entityId: `join_ok_${req.uid}`,
          title: `قبول عضو جديد: ${req.displayName}`,
          messageText: [
            `📌 القرار: تم قبول طلب الانضمام`,
            `🎖️ الدور: ${effectiveRole === 'admin' ? 'أدمن' : effectiveRole === 'deputy_head' ? 'نائب مدير القسم' : effectiveRole === 'head' || effectiveRole === 'department_head' ? 'مدير قسم' : 'عضو'}`,
            input.initialPoints > 0 ? `🏅 نقاط ابتدائية: ${input.initialPoints}` : '',
            cleanAdminNote ? `💬 ملاحظة: ${cleanAdminNote.slice(0, 200)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        void postPublicEventMessage({
          sender: currentUser,
          channelId: 'general',
          text: `🎉 نرحّب بانضمام ${req.displayName} إلى فريق وكالة ساجب (SAGB)!`,
        });
        return true;
      } catch {
        showToast('تعذّر اعتماد طلب الانضمام. تحقق من الصلاحيات وحاول مجدداً.', 'error');
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, departments, joinRequests, pushNotificationEvent, sendMemberTransactionalEmail, showToast]
  );

  const rejectJoinRequest = useCallback(
    async (uid: string, adminNote: string): Promise<boolean> => {
      if (!currentUser || currentUser.role !== 'admin') return false;
      const lockKey = `reject:${uid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      const req = joinRequests.find((r) => r.uid === uid);
      if (!req) return false;
      inFlightMutationsRef.current.add(lockKey);
      const cleanNote = sanitizePlainText(adminNote).slice(0, 400);

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'join_requests', uid), {
          status: 'rejected',
          adminNote: cleanNote,
          reviewedBy: currentUser.displayName,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'members', uid), {
          approvalStatus: 'rejected',
          onboardingStatus: 'rejected',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        trackWrite(2);

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: req.uid,
          targetName: req.displayName,
          action: 'JOIN_REJECTED',
          summary: cleanNote ? `رفض طلب الانضمام — ${cleanNote}` : 'رفض طلب الانضمام',
        });
        showToast(`تم رفض طلب ${req.displayName}`, 'info');
        void sendMemberTransactionalEmail({
          uid: req.uid,
          email: req.email,
          memberName: req.displayName,
          eventType: 'join_status',
          details: {
            status: 'تم رفض طلب الانضمام',
            notes: cleanNote || 'نشكرك على اهتمامك بالانضمام إلى وكالة ساجب.',
            adminName: currentUser.displayName,
            date: new Date().toISOString(),
          },
        });
        void notifyTelegramEvent({
          eventType: 'join_reviewed',
          entityId: `join_rej_${req.uid}`,
          title: `رفض طلب انضمام: ${req.displayName}`,
          messageText: [
            `📌 القرار: تم رفض طلب الانضمام`,
            cleanNote ? `💬 السبب: ${cleanNote.slice(0, 200)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        return true;
      } catch {
        showToast('تعذّر رفض الطلب حالياً. حاول مجدداً.', 'error');
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, joinRequests, sendMemberTransactionalEmail, showToast]
  );

  const suspendMember = useCallback(
    async (
      targetUid: string,
      rawReason: string,
      duration: SuspendDurationKey
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'هذا الإجراء مخصص لمديري النظام (الأدمن) فقط.' };
      }
      const parsedReason = moderationReasonSchema.safeParse(rawReason);
      if (!parsedReason.success) {
        return { ok: false, error: parsedReason.error.issues[0]?.message || 'سبب التوقيف غير صالح.' };
      }
      const targetEmail = await resolveTargetEmailForGuard(targetUid);
      const guard = canModerateMember(currentUser, targetUid, targetEmail);
      if (!guard.allowed) {
        return { ok: false, error: guard.reasonAr || 'لا يمكن توقيف هذا الحساب.' };
      }

      const lockKey = `moderate:${targetUid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ تنفيذ إجراء على هذا الحساب بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const targetMember = members.find((m) => m.uid === targetUid);
      const targetJr = joinRequests.find((r) => r.uid === targetUid);
      const targetName = targetMember?.displayName || targetJr?.displayName || targetUid;
      const cleanReason = sanitizePlainText(parsedReason.data).slice(0, 400);
      const suspendedUntilIso = computeSuspendedUntilIso(duration);
      const nowIso = new Date().toISOString();

      try {
        const batch = writeBatch(db);
        if (targetMember) {
          batch.update(doc(db, 'members', targetUid), {
            approvalStatus: 'suspended',
            moderationReason: cleanReason,
            suspendedUntil: suspendedUntilIso,
            moderatedAt: serverTimestamp(),
            moderatedBy: currentUser.uid,
            moderatedByName: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
        }
        if (targetJr) {
          batch.update(doc(db, 'join_requests', targetUid), {
            status: 'suspended',
            adminNote: cleanReason,
            reviewedBy: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        trackWrite((targetMember ? 1 : 0) + (targetJr ? 1 : 0));

        setMembers((prev) =>
          prev.map((m) =>
            m.uid === targetUid
              ? {
                  ...m,
                  approvalStatus: 'suspended',
                  moderationReason: cleanReason,
                  suspendedUntil: suspendedUntilIso,
                  moderatedAt: nowIso,
                  moderatedBy: currentUser.uid,
                  moderatedByName: currentUser.displayName,
                  updatedAt: nowIso,
                }
              : m
          )
        );
        setJoinRequests((prev) =>
          prev.map((r) =>
            r.uid === targetUid
              ? { ...r, status: 'suspended', adminNote: cleanReason, reviewedBy: currentUser.displayName, updatedAt: nowIso }
              : r
          )
        );

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: targetUid,
          targetName,
          action: 'MEMBER_SUSPENDED',
          summary: cleanReason
            ? `توقيف مؤقت للحساب — ${cleanReason}`
            : 'توقيف مؤقت للحساب',
        });
        showToast(`تم توقيف حساب ${targetName} مؤقتاً.`, 'info');
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: { uid: targetUid, displayName: targetName, photoURL: targetMember?.photoURL },
          text: [
            '⚠️ تم توقيف حسابك في ساجب مؤقتاً.',
            cleanReason ? `السبب: ${cleanReason}` : '',
            suspendedUntilIso ? `حتى تاريخ: ${suspendedUntilIso}` : '',
            `بواسطة: ${currentUser.displayName}`,
          ]
            .filter(Boolean)
            .join('\n'),
        });
        void sendMemberTransactionalEmail({
          uid: targetUid,
          email: targetEmail,
          memberName: targetName,
          eventType: 'account_moderation',
          details: {
            status: 'توقيف مؤقت للحساب',
            dateRange: suspendedUntilIso || undefined,
            reason: cleanReason || undefined,
            adminName: currentUser.displayName,
            date: nowIso,
          },
        });
        return { ok: true };
      } catch (err) {
        console.error('suspendMember failed:', err);
        return { ok: false, error: 'تعذّر توقيف الحساب حالياً. تأكد من نشر أحدث قواعد Firestore.' };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, fbUser, joinRequests, members, resolveTargetEmailForGuard, sendMemberTransactionalEmail, showToast]
  );

  const banMember = useCallback(
    async (
      targetUid: string,
      rawReason: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'هذا الإجراء مخصص لمديري النظام (الأدمن) فقط.' };
      }
      const parsedReason = moderationReasonSchema.safeParse(rawReason);
      if (!parsedReason.success) {
        return { ok: false, error: parsedReason.error.issues[0]?.message || 'سبب الحظر غير صالح.' };
      }
      const targetEmail = await resolveTargetEmailForGuard(targetUid);
      const guard = canModerateMember(currentUser, targetUid, targetEmail);
      if (!guard.allowed) {
        return { ok: false, error: guard.reasonAr || 'لا يمكن حظر هذا الحساب.' };
      }

      const lockKey = `moderate:${targetUid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ تنفيذ إجراء على هذا الحساب بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const targetMember = members.find((m) => m.uid === targetUid);
      const targetJr = joinRequests.find((r) => r.uid === targetUid);
      const targetName = targetMember?.displayName || targetJr?.displayName || targetUid;
      const cleanReason = sanitizePlainText(parsedReason.data).slice(0, 400);
      const nowIso = new Date().toISOString();

      try {
        const batch = writeBatch(db);
        let writes = 0;

        const banDoc: Record<string, unknown> = {
          uid: targetUid,
          displayName: targetName.slice(0, 80),
          reason: cleanReason,
          bannedBy: currentUser.uid,
          bannedByName: currentUser.displayName.slice(0, 80),
          createdAt: serverTimestamp(),
        };
        if (targetEmail) banDoc.email = targetEmail.slice(0, 160);
        batch.set(doc(db, 'banned_users', targetUid), banDoc);
        writes += 1;

        if (targetMember) {
          batch.update(doc(db, 'members', targetUid), {
            role: 'member',
            approvalStatus: 'banned',
            departmentIds: [],
            assignedDepartments: [],
            headDepartmentIds: [],
            writeDepartmentIds: [],
            moderationReason: cleanReason,
            suspendedUntil: null,
            moderatedAt: serverTimestamp(),
            moderatedBy: currentUser.uid,
            moderatedByName: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
          writes += 1;
        }
        if (targetJr) {
          batch.update(doc(db, 'join_requests', targetUid), {
            status: 'banned',
            adminNote: cleanReason,
            reviewedBy: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
          writes += 1;
        }

        // Remove admin marker and all department memberships
        batch.delete(doc(db, 'admins', targetUid));
        writes += 1;

        for (const dept of departments) {
          batch.delete(doc(db, 'departments', dept.id, 'members', targetUid));
          writes += 1;
          if (dept.headIds.includes(targetUid)) {
            batch.update(doc(db, 'departments', dept.id), {
              headIds: dept.headIds.filter((id) => id !== targetUid),
              updatedAt: serverTimestamp(),
            });
            writes += 1;
          }
        }

        await batch.commit();
        trackWrite(writes);

        setMembers((prev) =>
          prev.map((m) =>
            m.uid === targetUid
              ? {
                  ...m,
                  role: 'member',
                  approvalStatus: 'banned',
                  departmentIds: [],
                  assignedDepartments: [],
                  headDepartmentIds: [],
                  writeDepartmentIds: [],
                  moderationReason: cleanReason,
                  suspendedUntil: null,
                  moderatedAt: nowIso,
                  moderatedBy: currentUser.uid,
                  moderatedByName: currentUser.displayName,
                  updatedAt: nowIso,
                }
              : m
          )
        );
        setJoinRequests((prev) =>
          prev.map((r) =>
            r.uid === targetUid
              ? { ...r, status: 'banned', adminNote: cleanReason, reviewedBy: currentUser.displayName, updatedAt: nowIso }
              : r
          )
        );
        setDepartments((prev) =>
          prev.map((d) =>
            d.headIds.includes(targetUid)
              ? { ...d, headIds: d.headIds.filter((id) => id !== targetUid), updatedAt: nowIso }
              : d
          )
        );

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: targetUid,
          targetName,
          action: 'MEMBER_BANNED',
          summary: cleanReason
            ? `حظر نهائي وإلغاء كافة الصلاحيات — ${cleanReason}`
            : 'حظر نهائي وإلغاء كافة الصلاحيات',
        });
        showToast(`تم حظر حساب ${targetName} نهائياً وسحب صلاحياته.`, 'info');
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: { uid: targetUid, displayName: targetName, photoURL: targetMember?.photoURL },
          text: [
            '⛔ تم حظر حسابك في ساجب وسحب صلاحيات الدخول.',
            cleanReason ? `السبب: ${cleanReason}` : '',
            `بواسطة: ${currentUser.displayName}`,
          ]
            .filter(Boolean)
            .join('\n'),
        });
        void sendMemberTransactionalEmail({
          uid: targetUid,
          email: targetEmail,
          memberName: targetName,
          eventType: 'account_moderation',
          details: {
            status: 'حظر نهائي للحساب',
            reason: cleanReason || undefined,
            adminName: currentUser.displayName,
            date: nowIso,
          },
        });
        return { ok: true };
      } catch (err) {
        console.error('banMember failed:', err);
        return { ok: false, error: 'تعذّر حظر الحساب حالياً. تأكد من نشر أحدث قواعد Firestore.' };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, departments, fbUser, joinRequests, members, resolveTargetEmailForGuard, sendMemberTransactionalEmail, showToast]
  );

  const restoreMember = useCallback(
    async (targetUid: string): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'هذا الإجراء مخصص لمديري النظام (الأدمن) فقط.' };
      }
      const targetEmail = await resolveTargetEmailForGuard(targetUid);
      const guard = canModerateMember(currentUser, targetUid, targetEmail);
      if (!guard.allowed) {
        return { ok: false, error: guard.reasonAr || 'لا يمكن تنفيذ هذا الإجراء.' };
      }

      const lockKey = `moderate:${targetUid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ تنفيذ إجراء على هذا الحساب بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const targetMember = members.find((m) => m.uid === targetUid);
      const targetJr = joinRequests.find((r) => r.uid === targetUid);
      const targetName = targetMember?.displayName || targetJr?.displayName || targetUid;
      const nowIso = new Date().toISOString();
      const wasBanned = targetMember?.approvalStatus === 'banned' || targetJr?.status === 'banned';

      try {
        const batch = writeBatch(db);
        let writes = 0;

        batch.delete(doc(db, 'banned_users', targetUid));
        writes += 1;

        if (targetMember) {
          batch.update(doc(db, 'members', targetUid), {
            approvalStatus: 'approved',
            onboardingStatus: 'approved',
            onboardingCompleted: true,
            moderationReason: '',
            suspendedUntil: null,
            moderatedAt: serverTimestamp(),
            moderatedBy: currentUser.uid,
            moderatedByName: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
          writes += 1;
        }
        if (targetJr) {
          batch.update(doc(db, 'join_requests', targetUid), {
            status: 'approved',
            adminNote: '',
            reviewedBy: currentUser.displayName,
            updatedAt: serverTimestamp(),
          });
          writes += 1;
        }

        await batch.commit();
        trackWrite(writes);

        setMembers((prev) =>
          prev.map((m) =>
            m.uid === targetUid
              ? {
                  ...m,
                  approvalStatus: 'approved',
                  onboardingStatus: 'approved',
                  onboardingCompleted: true,
                  moderationReason: undefined,
                  suspendedUntil: null,
                  moderatedAt: nowIso,
                  moderatedBy: currentUser.uid,
                  moderatedByName: currentUser.displayName,
                  updatedAt: nowIso,
                }
              : m
          )
        );
        setJoinRequests((prev) =>
          prev.map((r) =>
            r.uid === targetUid
              ? { ...r, status: 'approved', adminNote: '', reviewedBy: currentUser.displayName, updatedAt: nowIso }
              : r
          )
        );

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: targetUid,
          targetName,
          action: wasBanned ? 'MEMBER_UNBANNED' : 'MEMBER_REACTIVATED',
          summary: wasBanned ? 'فك الحظر وإعادة تفعيل العضو' : 'رفع التوقيف وإعادة تفعيل العضو',
        });
        showToast(`تمت إعادة تفعيل حساب ${targetName} بنجاح.`, 'success');
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: { uid: targetUid, displayName: targetName, photoURL: targetMember?.photoURL },
          text: `✅ تمت إعادة تفعيل حسابك في بوابة ساجب بواسطة ${currentUser.displayName}. مرحباً بعودتك!`,
        });
        void sendMemberTransactionalEmail({
          uid: targetUid,
          email: targetEmail,
          memberName: targetName,
          eventType: 'account_moderation',
          details: {
            status: wasBanned ? 'فك الحظر وإعادة التفعيل' : 'رفع التوقيف وإعادة التفعيل',
            reason: 'تمت استعادة صلاحية دخولك إلى بوابة وكالة ساجب بنجاح.',
            adminName: currentUser.displayName,
            date: nowIso,
          },
        });
        return { ok: true };
      } catch (err) {
        console.error('restoreMember failed:', err);
        return { ok: false, error: 'تعذّر إعادة تفعيل الحساب حالياً.' };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, fbUser, joinRequests, members, resolveTargetEmailForGuard, sendMemberTransactionalEmail, showToast]
  );

  const deleteMemberAccount = useCallback(
    async (
      targetUid: string,
      options?: { alsoBan?: boolean; reason?: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!fbUser || !currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'هذا الإجراء مخصص لمديري النظام (الأدمن) فقط.' };
      }
      const targetEmail = await resolveTargetEmailForGuard(targetUid);
      const guard = canModerateMember(currentUser, targetUid, targetEmail);
      if (!guard.allowed) {
        return { ok: false, error: guard.reasonAr || 'لا يمكن حذف هذا الحساب.' };
      }

      const lockKey = `moderate:${targetUid}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return { ok: false, error: 'جارٍ تنفيذ إجراء على هذا الحساب بالفعل.' };
      }
      inFlightMutationsRef.current.add(lockKey);

      const targetMember = members.find((m) => m.uid === targetUid);
      const targetJr = joinRequests.find((r) => r.uid === targetUid);
      const targetName = targetMember?.displayName || targetJr?.displayName || targetUid;
      const cleanReason = sanitizePlainText(options?.reason || '').slice(0, 400);
      const nowIso = new Date().toISOString();

      try {
        const batch = writeBatch(db);
        let writes = 0;

        if (options?.alsoBan) {
          const banDoc: Record<string, unknown> = {
            uid: targetUid,
            displayName: targetName.slice(0, 80),
            reason: cleanReason || 'حذف مع حظر من إدارة ساجب',
            bannedBy: currentUser.uid,
            bannedByName: currentUser.displayName.slice(0, 80),
            createdAt: serverTimestamp(),
          };
          if (targetEmail) banDoc.email = targetEmail.slice(0, 160);
          batch.set(doc(db, 'banned_users', targetUid), banDoc);
          writes += 1;
        }

        batch.delete(doc(db, 'members', targetUid));
        batch.delete(doc(db, 'join_requests', targetUid));
        batch.delete(doc(db, 'users', targetUid, 'private', 'info'));
        batch.delete(doc(db, 'admins', targetUid));
        writes += 4;

        for (const dept of departments) {
          batch.delete(doc(db, 'departments', dept.id, 'members', targetUid));
          writes += 1;
          if (dept.headIds.includes(targetUid)) {
            batch.update(doc(db, 'departments', dept.id), {
              headIds: dept.headIds.filter((id) => id !== targetUid),
              updatedAt: serverTimestamp(),
            });
            writes += 1;
          }
        }

        await batch.commit();
        trackWrite(writes);

        setMembers((prev) => prev.filter((m) => m.uid !== targetUid));
        setJoinRequests((prev) => prev.filter((r) => r.uid !== targetUid));
        setDepartments((prev) =>
          prev.map((d) =>
            d.headIds.includes(targetUid)
              ? { ...d, headIds: d.headIds.filter((id) => id !== targetUid), updatedAt: nowIso }
              : d
          )
        );

        await appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: targetUid,
          targetName,
          action: options?.alsoBan ? 'MEMBER_DELETED_AND_BANNED' : 'MEMBER_DELETED',
          summary: options?.alsoBan
            ? `حذف نهائي وحظر إعادة التسجيل${cleanReason ? ` — ${cleanReason}` : ''}`
            : `حذف بيانات العضو من البوابة${cleanReason ? ` — ${cleanReason}` : ''}`,
        });
        showToast(
          options?.alsoBan
            ? `تم حذف ${targetName} وإدراجه في قائمة الحظر.`
            : `تم حذف حساب ${targetName} من البوابة بنجاح.`,
          'info'
        );
        return { ok: true };
      } catch (err) {
        console.error('deleteMemberAccount failed:', err);
        return { ok: false, error: 'تعذّر حذف الحساب حالياً. تأكد من نشر أحدث قواعد Firestore.' };
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, departments, fbUser, joinRequests, members, resolveTargetEmailForGuard, showToast]
  );

  const grantMemberToDepartment = useCallback(
    async (targetUid: string, deptId: DepartmentSlug) => {
      if (!currentUser || currentUser.role !== 'admin') {
        showToast('هذه الصلاحية مخصصة لمديري النظام (الأدمن) فقط.', 'error');
        return;
      }
      const lockKey = `grant:${targetUid}:${deptId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return;
      }
      const target = members.find((m) => m.uid === targetUid);
      const dept = departments.find((d) => d.id === deptId);
      if (!target || !dept || target.departmentIds.includes(deptId)) {
        trackSkippedNoOp();
        return;
      }
      inFlightMutationsRef.current.add(lockKey);

      const wasPending = target.approvalStatus !== 'approved';
      const updatedDepts = [...target.departmentIds, deptId];
      const updatedWriteDepts = Array.from(new Set([...target.writeDepartmentIds, deptId]));

      setMembers((prev) =>
        prev.map((m) =>
          m.uid === targetUid
            ? {
                ...m,
                approvalStatus: wasPending ? 'approved' : m.approvalStatus,
                onboardingCompleted: wasPending ? true : m.onboardingCompleted,
                onboardingStatus: wasPending ? 'approved' : m.onboardingStatus,
                departmentIds: updatedDepts,
                writeDepartmentIds: updatedWriteDepts,
                updatedAt: new Date().toISOString(),
              }
            : m
        )
      );

      try {
        const batch = writeBatch(db);
        const memberUpdate: Record<string, unknown> = {
          departmentIds: updatedDepts,
          writeDepartmentIds: updatedWriteDepts,
          updatedAt: serverTimestamp(),
        };
        if (wasPending) {
          memberUpdate.approvalStatus = 'approved';
          memberUpdate.onboardingCompleted = true;
          memberUpdate.onboardingStatus = 'approved';
        }
        batch.update(doc(db, 'members', targetUid), memberUpdate);
        batch.set(doc(db, 'departments', deptId, 'members', targetUid), {
          uid: targetUid,
          isHead: false,
          canWrite: true,
          grantedBy: currentUser.uid,
          grantedAt: serverTimestamp(),
        });
        if (wasPending) {
          const pendingReq = joinRequests.find((r) => r.uid === targetUid);
          if (pendingReq) {
            batch.update(doc(db, 'join_requests', targetUid), {
              status: 'approved',
              reviewedBy: currentUser.displayName,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        if (wasPending) {
          setJoinRequests((prev) =>
            prev.map((r) =>
              r.uid === targetUid
                ? {
                    ...r,
                    status: 'approved',
                    reviewedBy: currentUser.displayName,
                    updatedAt: new Date().toISOString(),
                  }
                : r
            )
          );
        }
      } catch {
        setMembers((prev) => prev.map((m) => (m.uid === targetUid ? target : m)));
        showToast('تعذّر منح الصلاحية في السحابة. تم التراجع عن التغيير.', 'error');
        return;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      await appendAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        targetId: target.uid,
        targetName: target.displayName,
        action: wasPending ? 'JOIN_APPROVED' : 'DEPARTMENT_GRANTED',
        summary: wasPending
          ? `اعتماد العضو بالسحب والإفلات وإضافته إلى ${dept.name}`
          : `منح صلاحية الوصول إلى ${dept.name}`,
      });
      await pushNotificationEvent(
        wasPending ? 'ON_JOIN_APPROVED' : 'ON_DEPARTMENT_ACCESS_GRANTED',
        [target.uid],
        wasPending ? `تم اعتماد حسابك في ${dept.name}` : `تم منحك صلاحية دخول ${dept.name}`,
        wasPending
          ? `اعتمدك ${currentUser.displayName} ومنحك صلاحية الدخول إلى ${dept.name}.`
          : `أضافك ${currentUser.displayName} إلى ${dept.name}.`,
        `dept-${deptId}` as AppRoute
      );
      showToast(
        wasPending
          ? `تم اعتماد ${target.displayName} وإضافته إلى ${dept.name}`
          : `تمت إضافة ${target.displayName} إلى ${dept.name}`
      );
    },
    [appendAuditLog, currentUser, departments, joinRequests, members, pushNotificationEvent, showToast]
  );

  const removeMemberFromDepartment = useCallback(
    async (targetUid: string, deptId: DepartmentSlug) => {
      if (!currentUser || currentUser.role !== 'admin') {
        showToast('هذه الصلاحية مخصصة للأدمن فقط.', 'error');
        return;
      }
      const lockKey = `remove:${targetUid}:${deptId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return;
      }
      const target = members.find((m) => m.uid === targetUid);
      const dept = departments.find((d) => d.id === deptId);
      if (!target || !dept || !target.departmentIds.includes(deptId)) {
        trackSkippedNoOp();
        return;
      }
      inFlightMutationsRef.current.add(lockKey);

      const updatedDepts = target.departmentIds.filter((d) => d !== deptId);
      const updatedHeadDepts = target.headDepartmentIds.filter((d) => d !== deptId);
      const updatedWriteDepts = target.writeDepartmentIds.filter((d) => d !== deptId);
      const updatedDeptHeads = dept.headIds.filter((id) => id !== targetUid);
      const nextRole = computeEffectiveRole({
        ...target,
        headDepartmentIds: updatedHeadDepts,
      });

      setMembers((prev) =>
        prev.map((m) =>
          m.uid === targetUid
            ? {
                ...m,
                role: nextRole,
                departmentIds: updatedDepts,
                headDepartmentIds: updatedHeadDepts,
                writeDepartmentIds: updatedWriteDepts,
                updatedAt: new Date().toISOString(),
              }
            : m
        )
      );
      setDepartments((prev) =>
        prev.map((d) => (d.id === deptId ? { ...d, headIds: updatedDeptHeads } : d))
      );

      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'departments', deptId, 'members', targetUid));
        batch.update(doc(db, 'members', targetUid), {
          role: nextRole,
          departmentIds: updatedDepts,
          headDepartmentIds: updatedHeadDepts,
          writeDepartmentIds: updatedWriteDepts,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'departments', deptId), {
          headIds: updatedDeptHeads,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        trackWrite(3);
      } catch {
        setMembers((prev) => prev.map((m) => (m.uid === targetUid ? target : m)));
        setDepartments((prev) => prev.map((d) => (d.id === deptId ? dept : d)));
        showToast('تعذّر إزالة العضو من القسم. تم التراجع عن التغيير.', 'error');
        return;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      await appendAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        targetId: target.uid,
        targetName: target.displayName,
        action: 'DEPARTMENT_REVOKED',
        summary: `إزالة العضو من ${dept.name}`,
      });
      showToast(`تمت إزالة ${target.displayName} من ${dept.name}`, 'info');
    },
    [appendAuditLog, currentUser, departments, members, showToast]
  );

  const toggleDepartmentHead = useCallback(
    async (targetUid: string, deptId: DepartmentSlug) => {
      if (!currentUser || currentUser.role !== 'admin') {
        showToast('ترقية مديري الأقسام مخصصة للأدمن فقط.', 'error');
        return;
      }
      const lockKey = `head:${targetUid}:${deptId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return;
      }
      const target = members.find((m) => m.uid === targetUid);
      const dept = departments.find((d) => d.id === deptId);
      if (!target || !dept) return;
      inFlightMutationsRef.current.add(lockKey);

      const isAlreadyHead = dept.headIds.includes(targetUid);
      if (!isAlreadyHead) {
        const check = canPromoteToHead(dept, targetUid);
        if (!check.allowed) {
          inFlightMutationsRef.current.delete(lockKey);
          showToast(check.reason || 'بلغ القسم الحد الأقصى للمديرين.', 'error');
          return;
        }
      }

      const nextHeadIds = isAlreadyHead
        ? dept.headIds.filter((id) => id !== targetUid)
        : [...dept.headIds, targetUid];
      const nextMemberHeadDepts = isAlreadyHead
        ? target.headDepartmentIds.filter((d) => d !== deptId)
        : Array.from(new Set([...target.headDepartmentIds, deptId]));
      const nextRole = computeEffectiveRole({
        ...target,
        headDepartmentIds: nextMemberHeadDepts,
      });

      setDepartments((prev) =>
        prev.map((d) => (d.id === deptId ? { ...d, headIds: nextHeadIds } : d))
      );
      setMembers((prev) =>
        prev.map((m) =>
          m.uid === targetUid
            ? {
                ...m,
                role: nextRole,
                headDepartmentIds: nextMemberHeadDepts,
                updatedAt: new Date().toISOString(),
              }
            : m
        )
      );

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'departments', deptId), {
          headIds: nextHeadIds,
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'departments', deptId, 'members', targetUid),
          {
            uid: targetUid,
            isHead: !isAlreadyHead,
            canWrite: true,
            grantedBy: currentUser.uid,
            grantedAt: serverTimestamp(),
          },
          { merge: true }
        );
        batch.update(doc(db, 'members', targetUid), {
          role: nextRole,
          headDepartmentIds: nextMemberHeadDepts,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        trackWrite(3);
      } catch {
        setDepartments((prev) => prev.map((d) => (d.id === deptId ? dept : d)));
        setMembers((prev) => prev.map((m) => (m.uid === targetUid ? target : m)));
        showToast('تعذّر تحديث صلاحية مدير القسم. تم التراجع عن التغيير.', 'error');
        return;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      const actionLabel = isAlreadyHead
        ? `إلغاء صلاحية مدير ${dept.name}`
        : `ترقية إلى مدير ${dept.name}`;
      await appendAuditLog({
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        targetId: target.uid,
        targetName: target.displayName,
        action: isAlreadyHead ? 'ROLE_DEMOTED' : 'ROLE_PROMOTED',
        summary: actionLabel,
      });
      await pushNotificationEvent(
        'ON_ROLE_CHANGED',
        [target.uid],
        actionLabel,
        `قام ${currentUser.displayName} بتحديث دورك في ${dept.name}.`,
        `dept-${deptId}` as AppRoute
      );
      showToast(`${actionLabel}: ${target.displayName}`);
    },
    [appendAuditLog, currentUser, departments, members, pushNotificationEvent, showToast]
  );

  const toggleDepartmentWrite = useCallback(
    async (targetUid: string, deptId: DepartmentSlug) => {
      if (!currentUser || currentUser.role !== 'admin') return;
      const lockKey = `write:${targetUid}:${deptId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return;
      }
      const target = members.find((m) => m.uid === targetUid);
      if (!target) return;
      inFlightMutationsRef.current.add(lockKey);
      const hasWrite = target.writeDepartmentIds.includes(deptId);
      const nextWrite = hasWrite
        ? target.writeDepartmentIds.filter((d) => d !== deptId)
        : [...target.writeDepartmentIds, deptId];

      setMembers((prev) =>
        prev.map((m) => (m.uid === targetUid ? { ...m, writeDepartmentIds: nextWrite } : m))
      );

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'departments', deptId, 'members', targetUid), {
          canWrite: !hasWrite,
          grantedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'members', targetUid), {
          writeDepartmentIds: nextWrite,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        trackWrite(2);
      } catch {
        setMembers((prev) => prev.map((m) => (m.uid === targetUid ? target : m)));
        showToast('تعذّر تحديث صلاحية الكتابة. تم التراجع عن التغيير.', 'error');
        return;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
      showToast(
        !hasWrite
          ? `تم تفعيل صلاحية الإضافة لـ ${target.displayName}`
          : `تم تحويل ${target.displayName} إلى قراءة فقط`,
        'info'
      );
    },
    [currentUser, members, showToast]
  );

  const awardPoints = useCallback(
    async (input: {
      targetUserId: string;
      delta: number;
      category: string;
      reason: string;
    }): Promise<boolean> => {
      if (!currentUser || currentUser.role !== 'admin') {
        showToast('منح أو خصم النقاط مخصص للأدمن فقط.', 'error');
        return false;
      }
      const lockKey = `points:${input.targetUserId}:${input.delta}:${input.reason.trim()}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      const target = members.find((m) => m.uid === input.targetUserId);
      if (!target || input.delta === 0) return false;
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const entryId = generateSafeId('pts');
      const logId = generateSafeId('log');
      const notifId = generateSafeId('notif');
      const sign = input.delta > 0 ? `+${input.delta}` : `${input.delta}`;

      const entry: PointsLedgerEntry = {
        id: entryId,
        targetUserId: target.uid,
        targetUserName: target.displayName,
        delta: input.delta,
        category: sanitizePlainText(input.category),
        reason: sanitizePlainText(input.reason),
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        createdAt: nowIso,
      };

      const logEntry: AuditLogEntry = {
        id: logId,
        actorId: currentUser.uid,
        actorName: currentUser.displayName,
        targetId: target.uid,
        targetName: target.displayName,
        action: input.delta > 0 ? 'POINTS_AWARDED' : 'POINTS_DEDUCTED',
        summary: `${sign} نقطة — ${entry.reason}`,
        createdAt: nowIso,
      };

      setPointsLedger((prev) => [entry, ...prev]);
      setAuditLogs((prev) => [logEntry, ...prev]);
      setMembers((prev) =>
        prev.map((m) =>
          m.uid === target.uid
            ? { ...m, points: m.points + input.delta, updatedAt: nowIso }
            : m
        )
      );
      if (currentUser.uid === target.uid) {
        setCurrentUser((prev) => (prev ? { ...prev, points: prev.points + input.delta } : prev));
      }

      try {
        // Atomic transaction commits ledger + member increment + audit log + notification together
        await runTransaction(db, async (tx) => {
          const memberRef = doc(db, 'members', target.uid);
          const mSnap = await tx.get(memberRef);
          if (!mSnap.exists()) throw new Error('target_missing');
          tx.set(doc(db, 'points_ledger', entry.id), {
            ...entry,
            createdAt: serverTimestamp(),
          });
          tx.update(memberRef, {
            points: increment(input.delta),
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'audit_logs', logId), {
            ...logEntry,
            createdAt: serverTimestamp(),
          });
          tx.set(doc(db, 'notifications', notifId), {
            id: notifId,
            recipientId: target.uid,
            type: 'ON_POINTS_AWARDED',
            title: input.delta > 0 ? 'تم منحك نقاط جديدة' : 'تم تحديث رصيد نقاطك',
            message: `${sign} نقطة (${entry.category}): ${entry.reason}`,
            read: false,
            link: 'profile',
            createdAt: serverTimestamp(),
          });
        });
        trackRead(1, `tx_member/${target.uid}`);
        trackWrite(4);
      } catch {
        setPointsLedger((prev) => prev.filter((p) => p.id !== entry.id));
        setAuditLogs((prev) => prev.filter((l) => l.id !== logId));
        setMembers((prev) => prev.map((m) => (m.uid === target.uid ? target : m)));
        if (currentUser.uid === target.uid) {
          setCurrentUser((prev) => (prev ? { ...prev, points: target.points } : prev));
        }
        showToast('تعذّر حفظ حركة النقاط. تم التراجع عن التغيير.', 'error');
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      const newBalance = target.points + input.delta;
      const beforeTeamLeader = splitLeaderboardMembers(members).teamMembers[0];
      const projectedMembers = members.map((m) =>
        m.uid === target.uid ? { ...m, points: newBalance } : m
      );
      const afterTeamLeader = splitLeaderboardMembers(projectedMembers).teamMembers[0];

      showToast(`تم تسجيل ${sign} نقطة لـ ${target.displayName}`);
      void sendMemberTransactionalEmail({
        uid: target.uid,
        email: target.email,
        memberName: target.displayName,
        eventType: 'points_updated',
        details: {
          pointsDelta: input.delta,
          newBalance,
          reason: entry.reason || entry.category,
          adminName: currentUser.displayName,
          date: nowIso,
        },
      });
      void sendPrivateEventMessage({
        sender: currentUser,
        recipient: { uid: target.uid, displayName: target.displayName, photoURL: target.photoURL },
        text: [
          input.delta > 0 ? `🏆 تم منحك ${sign} نقطة جديدة!` : `📌 تم خصم ${sign} نقطة من رصيدك`,
          `الرصيد الحالي: ${newBalance} نقطة`,
          `السبب: ${entry.reason || entry.category}`,
          `بواسطة: ${currentUser.displayName}`,
        ].join('\n'),
      });
      void notifyTelegramEvent({
        eventType: 'points_awarded',
        entityId: entry.id,
        title: `${target.displayName} (${sign} نقطة)`,
        messageText: [
          `الرصيد الجديد: ${newBalance} نقطة`,
          entry.reason || entry.category ? `السبب: ${entry.reason || entry.category}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      });
      if (
        afterTeamLeader &&
        afterTeamLeader.points > 0 &&
        afterTeamLeader.uid !== beforeTeamLeader?.uid
      ) {
        const topTeamRows = splitLeaderboardMembers(projectedMembers)
          .teamMembers.slice(0, 3)
          .map((m, idx) => {
            const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
            return `${medal} ${m.displayName} — ${m.points} نقطة`;
          });
        void notifyTelegramEvent({
          eventType: 'leaderboard_top1',
          entityId: `top1_${afterTeamLeader.uid}_${entry.id}`,
          title: `${afterTeamLeader.displayName} يتصدّر المركز الأول!`,
          messageText: topTeamRows.join('\n'),
        });
      }
      if (input.delta > 0) {
        if (currentUser.uid === target.uid) {
          selfAwardedPointsRef.current = newBalance;
        }
        triggerCelebration({
          kind: 'points',
          points: input.delta,
          dedupeKey: `points:${entryId}`,
          persistDedupe: 'session',
          title: `مبارك! نقاط جديدة`,
          subtitle: `${target.displayName} — ${entry.reason}`,
          badge: `${sign}`,
          tone: 'points',
        });
      }
      return true;
    },
    [currentUser, members, sendMemberTransactionalEmail, showToast]
  );

  const awardPointsBatch = useCallback(
    async (input: {
      targetUserIds: string[];
      delta: number;
      category: string;
      reason: string;
    }): Promise<BatchPointsResult> => {
      if (!currentUser || currentUser.role !== 'admin') {
        const msg = 'منح أو خصم النقاط مخصص للأدمن فقط.';
        showToast(msg, 'error');
        return { batchId: '', delta: input.delta, succeeded: [], failed: [], globalError: msg };
      }

      const uniqueInputIds = dedupeTargetUserIds(input.targetUserIds);
      const parsed = batchAwardPointsSchema.safeParse({
        targetUserIds: uniqueInputIds,
        delta: input.delta,
        category: input.category,
        reason: input.reason,
      });

      if (!parsed.success) {
        const msg = parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.';
        return { batchId: '', delta: input.delta, succeeded: [], failed: [], globalError: msg };
      }

      const { targetUserIds, delta, category, reason } = parsed.data;
      const lockKey = `points_batch:${[...targetUserIds].sort().join(',')}:${delta}:${reason}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return {
          batchId: '',
          delta,
          succeeded: [],
          failed: [],
          globalError: 'جارٍ تنفيذ نفس الدفعة حالياً. انتظر قليلاً.',
        };
      }
      inFlightMutationsRef.current.add(lockKey);

      const batchId = generateSafeId('ptsb');
      const nowIso = new Date().toISOString();
      const sign = delta > 0 ? `+${delta}` : `${delta}`;
      const cleanCategory = sanitizePlainText(category).slice(0, 60);
      const reasonWithBatch = formatBatchPointsReason(reason, batchId);
      const auditSummary = formatBatchAuditSummary(sign, batchId, reasonWithBatch);
      const notifMessage = `${sign} نقطة (${cleanCategory}): ${reasonWithBatch}`.slice(0, 400);

      const memberById = new Map<string, MemberProfile>();
      for (const m of members) {
        memberById.set(m.uid, m);
      }

      const beforeTeamLeader = splitLeaderboardMembers(members).teamMembers[0];
      const succeeded: BatchPointsMemberResult[] = [];
      const failed: BatchPointsMemberResult[] = [];
      const committedEntries: PointsLedgerEntry[] = [];
      const committedLogs: AuditLogEntry[] = [];
      const balanceDeltaByUid = new Map<string, number>();

      try {
        for (const uid of targetUserIds) {
          const target = memberById.get(uid);
          if (!target) {
            failed.push({
              uid,
              displayName: uid,
              error: 'سجل العضو غير موجود في القائمة الحالية.',
            });
            continue;
          }

          const entryId = generateSafeId('pts');
          const logId = generateSafeId('log');
          const notifId = generateSafeId('notif');

          // Exact keys required by firestore.rules isValidPointsLedger (no extra top-level batchId field)
          const entry: PointsLedgerEntry = {
            id: entryId,
            targetUserId: target.uid,
            targetUserName: target.displayName.slice(0, 80),
            delta,
            category: cleanCategory,
            reason: reasonWithBatch,
            actorId: currentUser.uid,
            actorName: currentUser.displayName.slice(0, 80),
            createdAt: nowIso,
          };

          // Exact keys required by firestore.rules isValidAuditLog
          const logEntry: AuditLogEntry = {
            id: logId,
            actorId: currentUser.uid,
            actorName: currentUser.displayName.slice(0, 80),
            targetId: target.uid,
            targetName: target.displayName.slice(0, 80),
            action: delta > 0 ? 'POINTS_AWARDED' : 'POINTS_DEDUCTED',
            summary: auditSummary,
            createdAt: nowIso,
          };

          try {
            await runTransaction(db, async (tx) => {
              const memberRef = doc(db, 'members', target.uid);
              const mSnap = await tx.get(memberRef);
              if (!mSnap.exists()) throw new Error('target_missing');
              tx.set(doc(db, 'points_ledger', entry.id), {
                ...entry,
                createdAt: serverTimestamp(),
              });
              tx.update(memberRef, {
                points: increment(delta),
                updatedAt: serverTimestamp(),
              });
              tx.set(doc(db, 'audit_logs', logId), {
                ...logEntry,
                createdAt: serverTimestamp(),
              });
              tx.set(doc(db, 'notifications', notifId), {
                id: notifId,
                recipientId: target.uid,
                type: 'ON_POINTS_AWARDED',
                title: delta > 0 ? 'تم منحك نقاط جديدة' : 'تم تحديث رصيد نقاطك',
                message: notifMessage,
                read: false,
                link: 'profile',
                createdAt: serverTimestamp(),
              });
            });

            trackRead(1, `tx_member/${target.uid}`);
            trackWrite(4);

            const newBalance = target.points + delta;
            committedEntries.push(entry);
            committedLogs.push(logEntry);
            balanceDeltaByUid.set(target.uid, delta);
            succeeded.push({
              uid: target.uid,
              displayName: target.displayName,
              newBalance,
              entryId: entry.id,
            });
          } catch (err) {
            failed.push({
              uid: target.uid,
              displayName: target.displayName,
              error: formatBatchFirestoreError(err, 'ar'),
            });
          }
        }
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      if (committedEntries.length > 0) {
        setPointsLedger((prev) => [...committedEntries.slice().reverse(), ...prev]);
        setAuditLogs((prev) => [...committedLogs.slice().reverse(), ...prev]);
        setMembers((prev) =>
          prev.map((m) =>
            balanceDeltaByUid.has(m.uid)
              ? { ...m, points: m.points + (balanceDeltaByUid.get(m.uid) ?? 0), updatedAt: nowIso }
              : m
          )
        );
        if (balanceDeltaByUid.has(currentUser.uid)) {
          const updatedSelfPoints = currentUser.points + (balanceDeltaByUid.get(currentUser.uid) ?? 0);
          setCurrentUser((prev) => (prev ? { ...prev, points: updatedSelfPoints } : prev));
          if (delta > 0) {
            selfAwardedPointsRef.current = updatedSelfPoints;
          }
        }

        const projectedMembers = members.map((m) =>
          balanceDeltaByUid.has(m.uid)
            ? { ...m, points: m.points + (balanceDeltaByUid.get(m.uid) ?? 0) }
            : m
        );
        const afterTeamLeader = splitLeaderboardMembers(projectedMembers).teamMembers[0];

        for (const item of succeeded) {
          const target = memberById.get(item.uid);
          if (!target) continue;
          const newBalance = item.newBalance ?? target.points + delta;
          void sendMemberTransactionalEmail({
            uid: target.uid,
            email: target.email,
            memberName: target.displayName,
            eventType: 'points_updated',
            details: {
              pointsDelta: delta,
              newBalance,
              reason: reasonWithBatch,
              adminName: currentUser.displayName,
              date: nowIso,
            },
          });
          void sendPrivateEventMessage({
            sender: currentUser,
            recipient: {
              uid: target.uid,
              displayName: target.displayName,
              photoURL: target.photoURL,
            },
            text: [
              delta > 0 ? `🏆 تم منحك ${sign} نقطة جديدة!` : `📌 تم خصم ${sign} نقطة من رصيدك`,
              `الرصيد الحالي: ${newBalance} نقطة`,
              `السبب: ${reasonWithBatch}`,
              `بواسطة: ${currentUser.displayName}`,
            ].join('\n'),
          });
        }

        const previewNames = succeeded
          .slice(0, 5)
          .map((s) => s.displayName)
          .join('، ');
        const extraCount = succeeded.length > 5 ? ` +${succeeded.length - 5}` : '';
        void notifyTelegramEvent({
          eventType: 'points_awarded',
          entityId: batchId,
          title:
            succeeded.length === 1
              ? `${succeeded[0].displayName} (${sign} نقطة)`
              : `دفعة نقاط جماعية (${succeeded.length} أعضاء · ${sign} نقطة لكل عضو)`,
          messageText: [
            `الأعضاء: ${previewNames}${extraCount}`,
            `السبب: ${reasonWithBatch}`,
          ].join('\n'),
        });

        if (
          afterTeamLeader &&
          afterTeamLeader.points > 0 &&
          afterTeamLeader.uid !== beforeTeamLeader?.uid
        ) {
          const topTeamRows = splitLeaderboardMembers(projectedMembers)
            .teamMembers.slice(0, 3)
            .map((m, idx) => {
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
              return `${medal} ${m.displayName} — ${m.points} نقطة`;
            });
          void notifyTelegramEvent({
            eventType: 'leaderboard_top1',
            entityId: `top1_${afterTeamLeader.uid}_${batchId}`,
            title: `${afterTeamLeader.displayName} يتصدّر المركز الأول!`,
            messageText: topTeamRows.join('\n'),
          });
        }

        if (delta > 0) {
          triggerCelebration({
            kind: 'points',
            points: delta,
            dedupeKey: `points_batch:${batchId}`,
            persistDedupe: 'session',
            title: succeeded.length === 1 ? 'مبارك! نقاط جديدة' : `تم منح نقاط لـ ${succeeded.length} أعضاء`,
            subtitle:
              succeeded.length === 1
                ? `${succeeded[0].displayName} — ${reasonWithBatch}`
                : reasonWithBatch,
            badge: `${sign}`,
            tone: 'points',
          });
        }
      }

      if (failed.length === 0) {
        showToast(
          succeeded.length === 1
            ? `تم تسجيل ${sign} نقطة لـ ${succeeded[0].displayName}`
            : `تم تنفيذ الدفعة بنجاح: ${sign} نقطة لـ ${succeeded.length} أعضاء.`
        );
      } else if (succeeded.length > 0) {
        showToast(
          `تم تنفيذ الدفعة جزئياً: نجح لـ ${succeeded.length} وفشل لـ ${failed.length}. راجع التفاصيل أدناه.`,
          'error'
        );
      } else {
        showToast(`تعذّر حفظ حركة النقاط لجميع الأعضاء المحددين (${failed.length}).`, 'error');
      }

      return { batchId, delta, succeeded, failed };
    },
    [currentUser, members, sendMemberTransactionalEmail, showToast]
  );

  const loadMoreIdeas = useCallback(async () => {
    if (!currentUser) return;
    const hasAccess = canAccessDepartment(currentUser, 'ideas');
    if (!hasAccess || !ideasLastDocRef.current || ideasLoadingMore || !ideasHasMore) return;
    if (inFlightMutationsRef.current.has('ideas:loadMore')) {
      trackDeduped();
      return;
    }
    inFlightMutationsRef.current.add('ideas:loadMore');
    setIdeasLoadingMore(true);
    try {
      const nextQuery = query(
        collection(db, 'ideas'),
        orderBy('createdAt', 'desc'),
        startAfter(ideasLastDocRef.current),
        limit(IDEAS_PAGE_SIZE)
      );
      const snap = await getDocs(nextQuery);
      trackRead(snap.size || 1, 'ideas-page');
      if (snap.docs.length > 0) {
        ideasLastDocRef.current = snap.docs[snap.docs.length - 1];
      }
      setIdeasHasMore(snap.size === IDEAS_PAGE_SIZE);
      const nextItems = filterActiveIdeas(
        snap.docs.map((d) => mapIdeaDoc(d.id, d.data()))
      );
      setIdeas((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const merged = [...prev];
        for (const item of nextItems) {
          if (!seen.has(item.id)) {
            merged.push(item);
            seen.add(item.id);
          }
        }
        return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
    } catch {
      showToast('تعذّر تحميل المزيد من الأفكار حالياً.', 'error');
    } finally {
      setIdeasLoadingMore(false);
      inFlightMutationsRef.current.delete('ideas:loadMore');
    }
  }, [currentUser, ideasHasMore, ideasLoadingMore, showToast]);

  const loadFeaturedIdeas = useCallback(
    async (force = false) => {
      if (!currentUser) return;
      const hasAccess = canAccessDepartment(currentUser, 'ideas');
      if (!hasAccess) {
        setFeaturedIdeas([]);
        setFeaturedLoaded(true);
        return;
      }
      const now = Date.now();
      if (!force && featuredLoaded && now - featuredFetchedAtRef.current < SECTION_TTL_MS) {
        trackCacheHit(1);
        return;
      }
      if (featuredInFlightRef.current) {
        trackDeduped();
        return;
      }
      featuredInFlightRef.current = true;
      setFeaturedLoading(true);
      try {
        let items: IdeaSubmission[] = [];
        try {
          const featuredQuery = query(
            collection(db, 'ideas'),
            where('isFeatured', '==', true),
            orderBy('featuredAt', 'desc'),
            limit(FEATURED_IDEAS_LIMIT)
          );
          const snap = await getDocs(featuredQuery);
          trackRead(snap.size || 1, 'ideas-featured');
          items = snap.docs.map((d) => mapIdeaDoc(d.id, d.data()));
        } catch (err) {
          const code =
            err && typeof err === 'object' && 'code' in err
              ? String((err as { code?: unknown }).code)
              : '';
          if (code === 'failed-precondition') {
            // Fallback while composite index is being deployed
            const fallbackQuery = query(
              collection(db, 'ideas'),
              where('isFeatured', '==', true),
              limit(FEATURED_IDEAS_LIMIT)
            );
            const snap = await getDocs(fallbackQuery);
            trackRead(snap.size || 1, 'ideas-featured-fallback');
            items = snap.docs.map((d) => mapIdeaDoc(d.id, d.data()));
          } else {
            throw err;
          }
        }
        items = filterActiveIdeas(items);
        items.sort((a, b) => (b.featuredAt || b.createdAt).localeCompare(a.featuredAt || a.createdAt));
        setFeaturedIdeas(items);
        setFeaturedLoaded(true);
        featuredFetchedAtRef.current = Date.now();
      } catch {
        showToast('تعذّر تحميل قائمة أبرز الأفكار.', 'error');
      } finally {
        setFeaturedLoading(false);
        featuredInFlightRef.current = false;
      }
    },
    [currentUser, featuredLoaded, showToast]
  );

  const loadArchivedIdeas = useCallback(
    async (force = false) => {
      if (!currentUser) return;
      if (!canAccessIdeaTrash(currentUser, ideaReviewCommittee)) {
        setArchivedIdeas([]);
        setArchivedLoaded(true);
        return;
      }
      const now = Date.now();
      if (!force && archivedLoaded && now - archivedFetchedAtRef.current < SECTION_TTL_MS) {
        trackCacheHit(1);
        return;
      }
      if (archivedInFlightRef.current) {
        trackDeduped();
        return;
      }
      archivedInFlightRef.current = true;
      setArchivedLoading(true);
      try {
        const archivedQuery = query(
          collection(db, 'ideas'),
          where('isArchived', '==', true),
          limit(ARCHIVED_IDEAS_LIMIT)
        );
        const snap = await getDocs(archivedQuery);
        trackRead(snap.size || 1, 'ideas-archived');
        const items = sortArchivedIdeasDesc(
          snap.docs.map((d) => mapIdeaDoc(d.id, d.data()))
        );
        setArchivedIdeas(items);
        setArchivedLoaded(true);
        archivedFetchedAtRef.current = Date.now();
      } catch (err) {
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'تحميل سلة محذوفات الأفكار',
            actionEn: 'load archived ideas',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
      } finally {
        setArchivedLoading(false);
        archivedInFlightRef.current = false;
      }
    },
    [archivedLoaded, currentUser, ideaReviewCommittee, showToast]
  );

  const submitIdea = useCallback(
    async (
      payload: Record<string, string>,
      options?: {
        onError?: (details: { code: string; message: string; status: number | null }) => void;
      }
    ): Promise<boolean> => {
      const isEn =
        typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-lang') === 'en';

      if (!currentUser) return false;
      if (!canCreateIdea(currentUser)) {
        const deniedDetails = {
          code: 'permission-denied',
          message: 'Client guard: account lacks create access in Ideas module.',
          status: null,
        };
        console.error('[submitIdea] Blocked by client permission guard', {
          uid: currentUser.uid,
          role: currentUser.role,
          departmentIds: currentUser.departmentIds,
          assignedDepartments: currentUser.assignedDepartments,
          permissions: currentUser.permissions,
        });
        options?.onError?.(deniedDetails);
        showToast(
          isEn
            ? 'Unable to publish right now. Your idea is saved locally and will not be lost (permission-denied).'
            : 'تعذر النشر حالياً، فكرتك محفوظة محلياً ولن تضيع (permission-denied).',
          'error'
        );
        return false;
      }
      const activeAuthUser = auth.currentUser;
      if (!activeAuthUser) {
        showToast(
          isEn
            ? 'Your login session expired. Please sign in again.'
            : 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً (مسودتك محفوظة).',
          'error'
        );
        return false;
      }
      if (activeAuthUser.uid !== currentUser.uid) {
        console.error('[submitIdea] Auth UID mismatch', {
          authUid: activeAuthUser.uid,
          profileUid: currentUser.uid,
        });
        showToast(
          isEn
            ? 'Active session does not match your profile. Refresh and sign in again.'
            : 'الجلسة الحالية لا تطابق ملفك الشخصي. حدّث الصفحة وأعد تسجيل الدخول.',
          'error'
        );
        return false;
      }

      const rawCategory = (payload.category || '').trim();
      const matchedCategoryMeta = IDEA_CATEGORIES.find(
        (c) => c.id === rawCategory || c.label === rawCategory
      );
      const normalizedCategory =
        matchedCategoryMeta?.id || normalizeIdeaCategory(rawCategory) || rawCategory;

      const parsed = suggestIdeaSchema.safeParse({
        title: sanitizePlainText(payload.title || ''),
        description: sanitizePlainText(payload.description || ''),
        category: normalizedCategory,
      });
      if (!parsed.success) {
        const msg = parsed.error.issues[0]?.message || (isEn ? 'Please check the idea fields.' : 'تحقق من بيانات الفكرة المدخلة.');
        if (import.meta.env.DEV) {
          console.warn('[submitIdea] Validation failed', {
            issues: parsed.error.issues,
            rawCategory,
          });
        }
        showToast(msg, 'error');
        return false;
      }

      const lockKey = `idea:${activeAuthUser.uid}:${parsed.data.title.slice(0, 60)}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const safeAuthorName = sanitizePlainText(currentUser.displayName || '').slice(0, 80);
      const resolvedAuthorName = safeAuthorName.length >= 2 ? safeAuthorName : 'عضو ساجب';
      const now = new Date().toISOString();
      const newIdea: IdeaSubmission = {
        id: generateSafeId('idea'),
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        goal: sanitizePlainText(payload.goal || '').slice(0, 600),
        status: 'new',
        authorId: activeAuthUser.uid,
        authorName: resolvedAuthorName,
        authorPhotoURL: toCompactExternalPhotoUrl(currentUser.photoURL),
        feedback: '',
        ratingSum: 0,
        ratingCount: 0,
        ratingAvg: 0,
        isFeatured: false,
        featuredAt: null,
        featuredBy: null,
        createdAt: now,
        updatedAt: now,
      };

      const writePayload = {
        ...newIdea,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const parsedQuick = parseQuickIdeaDetails(newIdea);
      const optimisticIdea: IdeaSubmission = parsedQuick.meta
        ? { ...newIdea, quickMeta: parsedQuick.meta }
        : newIdea;

      setIdeas((prev) => [optimisticIdea, ...prev]);

      try {
        try {
          await setDoc(doc(db, 'ideas', newIdea.id), writePayload);
        } catch (firstErr) {
          const firstCode = (firstErr as { code?: string })?.code;
          if (firstCode === 'permission-denied') {
            // Refresh ID token once in case roles or admin markers changed since login
            await activeAuthUser.getIdToken(true);
            await setDoc(doc(db, 'ideas', newIdea.id), writePayload);
          } else if (isTransientFirestoreError(firstErr)) {
            await new Promise((resolve) => window.setTimeout(resolve, 650));
            await setDoc(doc(db, 'ideas', newIdea.id), writePayload);
          } else {
            throw firstErr;
          }
        }
        trackWrite(1);
        // Atomic zero-waste analytics rollup increment
        const catKey = parsed.data.category;
        void incrementMonthlyRollup({
          ideasTotal: increment(1),
          ideasByCategory: { [catKey]: increment(1) },
        });
        if (isAdminPermission(currentUser)) {
          void updateDoc(doc(db, 'members', activeAuthUser.uid), {
            'stats.ideasCount': increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[submitIdea] Firestore write failed', {
          collection: 'ideas',
          docId: newIdea.id,
          code: details.code,
          message: details.message,
          status: details.status,
          uid: activeAuthUser.uid,
          authorId: newIdea.authorId,
          email: activeAuthUser.email,
          role: currentUser.role,
          departmentIds: currentUser.departmentIds,
          assignedDepartments: currentUser.assignedDepartments,
          headDepartmentIds: currentUser.headDepartmentIds,
          permissions: currentUser.permissions,
          category: newIdea.category,
          ideaStatus: newIdea.status,
          titleLen: newIdea.title.length,
          descLen: newIdea.description.length,
          goalLen: newIdea.goal.length,
          authorPhotoURLLen: (newIdea.authorPhotoURL || '').length,
          payloadKeys: Object.keys(writePayload),
        });
        setIdeas((prev) => prev.filter((i) => i.id !== newIdea.id));
        options?.onError?.(details);

        const friendlyMsg = isEn
          ? `Unable to publish right now. Your idea is saved locally and will not be lost (${details.code}).`
          : `تعذر النشر حالياً، فكرتك محفوظة محلياً ولن تضيع (${details.code}).`;

        showToast(friendlyMsg, 'error');
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      // Notification discipline: skip routine idea-submission fan-out to protect write quotas.
      // Authors receive milestone notifications when an idea is featured or points are awarded.
      showToast(
        isEn ? 'Idea published in Ideas Department!' : 'تم نشر الفكرة بنجاح في قسم الأفكار'
      );
      {
        const meta = parsedQuick.meta || null;
        const authorName =
          meta?.submitterName?.trim() || resolvedAuthorName || 'عضو ساجب';
        const categoryLabel = getIdeaCategoryMeta(newIdea.category).label;
        const domainLabel = meta?.domain ? getIdeaDomainMeta(meta.domain).label : '';
        const requirementsText =
          meta?.requirements && meta.requirements.length > 0
            ? meta.requirements.map((req) => getIdeaRequirementLabel(req)).join('، ')
            : '';
        const descriptionText = (parsedQuick.cleanDescription || newIdea.description || '')
          .trim()
          .slice(0, 480);
        const goalText = (parsedQuick.goalAndAudience || newIdea.goal || '').trim().slice(0, 240);
        const ideaLines = [
          `👤 صاحب الفكرة: ${authorName}`,
          `🗂️ التصنيف: ${categoryLabel}${domainLabel && domainLabel !== categoryLabel ? ` (${domainLabel})` : ''}`,
          descriptionText ? `📝 التفاصيل: ${descriptionText}` : '',
          goalText ? `🎯 الهدف والجمهور: ${goalText}` : '',
          meta?.executionSummary?.trim()
            ? `⚙️ آلية التنفيذ: ${meta.executionSummary.trim().slice(0, 220)}`
            : '',
          meta?.estimatedDuration?.trim()
            ? `⏱️ المدة المتوقعة: ${meta.estimatedDuration.trim().slice(0, 80)}`
            : '',
          requirementsText ? `🧰 المتطلبات: ${requirementsText.slice(0, 140)}` : '',
          meta?.uniqueValue?.trim()
            ? `✨ القيمة المضافة: ${meta.uniqueValue.trim().slice(0, 180)}`
            : '',
          meta?.attachmentsOrNotes?.trim()
            ? `📎 ملاحظات: ${meta.attachmentsOrNotes.trim().slice(0, 160)}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 1800);
        void notifyTelegramEvent({
          eventType: 'idea_submitted',
          entityId: newIdea.id,
          title: newIdea.title,
          messageText: ideaLines,
        });
      }
      triggerCelebration({
        kind: 'publish',
        dedupeKey: `idea-publish:${newIdea.id}`,
        persistDedupe: 'session',
        title: isEn ? 'Idea Published!' : 'تم نشر فكرتك بنجاح!',
        subtitle: newIdea.title,
        tone: 'publish',
      });
      return true;
    },
    [currentUser, incrementMonthlyRollup, showToast]
  );

  const rateIdea = useCallback(
    async (ideaId: string, score: number): Promise<boolean> => {
      if (!currentUser) return false;
      const activeAuthUser = auth.currentUser;
      if (!activeAuthUser) {
        showToast('يرجى تسجيل الدخول لتقييم الأفكار.', 'error');
        return false;
      }
      const isGlobalAdmin = isAdminPermission(currentUser);
      const isBlockedStatus =
        currentUser.approvalStatus === 'suspended' ||
        currentUser.approvalStatus === 'banned';
      const isExplicitlyDenied =
        !isGlobalAdmin && currentUser.permissions?.ideas === 'none';
      const canVote =
        isGlobalAdmin ||
        (currentUser.approvalStatus === 'approved' &&
          !isBlockedStatus &&
          !isExplicitlyDenied);
      if (!canVote) {
        showToast('ليس لديك صلاحية تقييم الأفكار حالياً.', 'error');
        return false;
      }
      const parsed = ideaRatingSchema.safeParse({ ideaId, score });
      if (!parsed.success) {
        showToast(parsed.error.issues[0]?.message || 'اختر تقييماً بين 1 و 10.', 'error');
        return false;
      }

      const lockKey = `rate:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const executeVoteTransaction = async () => {
        const ideaRef = doc(db, 'ideas', parsed.data.ideaId);
        const voteRef = doc(db, 'ideas', parsed.data.ideaId, 'votes', activeAuthUser.uid);

        return runTransaction(db, async (tx) => {
          const [ideaSnap, voteSnap] = await Promise.all([tx.get(ideaRef), tx.get(voteRef)]);
          trackRead(2, 'ideas-vote');
          if (!ideaSnap.exists()) {
            throw new Error('IDEA_NOT_FOUND');
          }
          const ideaData = ideaSnap.data();
          const oldSum =
            typeof ideaData.ratingSum === 'number' && Number.isFinite(ideaData.ratingSum)
              ? Math.max(0, Math.trunc(ideaData.ratingSum))
              : 0;
          const oldCount =
            typeof ideaData.ratingCount === 'number' && Number.isFinite(ideaData.ratingCount)
              ? Math.max(0, Math.trunc(ideaData.ratingCount))
              : 0;

          const existed = voteSnap.exists();
          const oldScore =
            existed &&
            typeof voteSnap.data().score === 'number' &&
            Number.isFinite(voteSnap.data().score)
              ? Math.trunc(voteSnap.data().score as number)
              : 0;

          if (existed && oldScore === parsed.data.score) {
            const unchangedAvg =
              oldCount > 0
                ? Math.min(10, Math.max(0, Math.round((oldSum / oldCount) * 10) / 10))
                : 0;
            return {
              skipped: true as const,
              ratingSum: oldSum,
              ratingCount: oldCount,
              ratingAvg: unchangedAvg,
            };
          }

          const newCount = Math.max(1, existed ? oldCount : oldCount + 1);
          const newSum = Math.max(
            0,
            Math.trunc(
              existed ? oldSum - oldScore + parsed.data.score : oldSum + parsed.data.score
            )
          );
          const newAvg = Math.min(
            10,
            Math.max(0, Math.round((newSum / newCount) * 10) / 10)
          );

          // Exact keys required by firestore.rules isValidIdeaVote
          tx.set(voteRef, {
            uid: activeAuthUser.uid,
            score: parsed.data.score,
            updatedAt: serverTimestamp(),
          });
          // Exact keys required by firestore.rules isValidIdeaVoteUpdate
          tx.update(ideaRef, {
            ratingSum: newSum,
            ratingCount: newCount,
            ratingAvg: newAvg,
            updatedAt: serverTimestamp(),
          });
          return {
            skipped: false as const,
            ratingSum: newSum,
            ratingCount: newCount,
            ratingAvg: newAvg,
          };
        });
      };

      try {
        let result;
        try {
          result = await executeVoteTransaction();
        } catch (firstErr) {
          const firstCode = extractFirestoreErrorDetails(firstErr).code;
          if (firstCode === 'permission-denied') {
            await activeAuthUser.getIdToken(true);
            result = await executeVoteTransaction();
          } else {
            throw firstErr;
          }
        }

        if (result.skipped) {
          trackSkippedNoOp();
          return true;
        }
        trackWrite(2);

        const nowIso = new Date().toISOString();
        const applyRating = (item: IdeaSubmission): IdeaSubmission =>
          item.id === parsed.data.ideaId
            ? {
                ...item,
                ratingSum: result.ratingSum,
                ratingCount: result.ratingCount,
                ratingAvg: result.ratingAvg,
                updatedAt: nowIso,
              }
            : item;

        setIdeas((prev) => prev.map(applyRating));
        setFeaturedIdeas((prev) => prev.map(applyRating));
        setMyIdeaVotes((prev) => {
          const next = { ...prev, [parsed.data.ideaId]: parsed.data.score };
          writeMyVotesToStorage(activeAuthUser.uid, next);
          return next;
        });

        // Secondary analytics/stats updates are strictly isolated from the vote transaction
        void (async () => {
          try {
            await incrementMonthlyRollup({
              ratingsTotal: increment(1),
              ratingsSum: increment(parsed.data.score),
            });
          } catch {
            // Never fail a committed rating due to analytics rollup failure
          }
          if (isGlobalAdmin) {
            try {
              await updateDoc(doc(db, 'members', activeAuthUser.uid), {
                'stats.ratingsCount': increment(1),
                updatedAt: serverTimestamp(),
              });
            } catch {
              // Never fail a committed rating due to stats update failure
            }
          }
        })();

        showToast(`تم تسجيل تقييمك: ${parsed.data.score} / 10`);
        return true;
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[rateIdea] Firestore transaction failed', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: activeAuthUser.uid,
          ideaId: parsed.data.ideaId,
        });
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'حفظ التقييم',
            actionEn: 'save the rating',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [currentUser, incrementMonthlyRollup, showToast]
  );

  const toggleFeatureIdea = useCallback(
    async (ideaId: string, nextFeatured: boolean): Promise<boolean> => {
      if (!currentUser) return false;
      const isAllowed = canEditIdea(currentUser);
      if (!isAllowed) {
        showToast('حفظ الأفكار ضمن أبرز الأفكار مخصص لمدير قسم الأفكار أو الأدمن.', 'error');
        return false;
      }
      const target =
        ideas.find((i) => i.id === ideaId) || featuredIdeas.find((i) => i.id === ideaId);
      if (!target) return false;

      if (Boolean(target.isFeatured) === nextFeatured) {
        trackSkippedNoOp();
        return true;
      }

      const lockKey = `feature:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const updatedTarget: IdeaSubmission = {
        ...target,
        isFeatured: nextFeatured,
        featuredAt: nextFeatured ? nowIso : null,
        featuredBy: nextFeatured ? currentUser.uid : null,
        updatedAt: nowIso,
      };

      const prevIdeas = ideas;
      const prevFeatured = featuredIdeas;

      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? updatedTarget : i)));
      setFeaturedIdeas((prev) => {
        if (!nextFeatured) return prev.filter((i) => i.id !== ideaId);
        const without = prev.filter((i) => i.id !== ideaId);
        return [updatedTarget, ...without].sort((a, b) =>
          (b.featuredAt || b.createdAt).localeCompare(a.featuredAt || a.createdAt)
        );
      });

      try {
        await updateDoc(doc(db, 'ideas', ideaId), {
          isFeatured: nextFeatured,
          featuredAt: nextFeatured ? serverTimestamp() : null,
          featuredBy: nextFeatured ? currentUser.uid : null,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        if (nextFeatured) {
          void incrementMonthlyRollup({ featuredTotal: increment(1) });
        }
        if (nextFeatured && target.authorId && target.authorId !== currentUser.uid) {
          await pushNotificationEvent(
            'ON_IDEA_STATUS_UPDATED',
            [target.authorId],
            'تم حفظ فكرتك ضمن أبرز الأفكار (PDF)',
            `اختار ${currentUser.displayName} فكرتك "${target.title}" ضمن تقرير أبرز الأفكار ونالت شارة الإدراج في PDF.`,
            'dept-ideas'
          );
        }
        if (nextFeatured && !target.isFeatured) {
          const authorMember = members.find((m) => m.uid === target.authorId);
          void postPublicEventMessage({
            sender: currentUser,
            channelId: 'general',
            text: `⭐ فكرة مميزة جديدة: "${target.title}" (${target.authorName || authorMember?.displayName || 'عضو ساجب'}) أُدرجت ضمن أبرز الأفكار المعتمدة في ساجب!`,
          });
          if (target.authorId) {
            void sendPrivateEventMessage({
              sender: currentUser,
              recipient: {
                uid: target.authorId,
                displayName: target.authorName || authorMember?.displayName,
                photoURL: authorMember?.photoURL,
              },
              text: `⭐ تهانينا! تم اختيار فكرتك "${target.title}" ضمن أبرز الأفكار (PDF) بواسطة ${currentUser.displayName}.`,
            });
            void sendMemberTransactionalEmail({
              uid: target.authorId,
              email: authorMember?.email,
              memberName: target.authorName || authorMember?.displayName || 'عضو ساجب',
              eventType: 'idea_featured',
              details: {
                title: target.title,
                status: 'ضمن أبرز الأفكار (PDF)',
                notes: `اختار ${currentUser.displayName} فكرتك ضمن أبرز الأفكار المعتمدة للتقارير الرسمية.`,
                adminName: currentUser.displayName,
                date: nowIso,
              },
            });
          }
        }
        showToast(
          nextFeatured
            ? 'تم حفظ الفكرة ضمن أبرز الأفكار'
            : 'تمت إزالة الفكرة من قائمة أبرز الأفكار'
        );
        if (nextFeatured && !target.isFeatured) {
          triggerCelebration({
            kind: 'task-completed',
            dedupeKey: `idea-featured:${ideaId}`,
            persistDedupe: 'session',
            title: 'تم تمييز الفكرة ضمن الأبرز!',
            subtitle: target.title,
            badge: 'PDF',
            tone: 'publish',
          });
        }
        return true;
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[toggleFeatureIdea] Firestore update failed', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: currentUser.uid,
          ideaId,
        });
        setIdeas(prevIdeas);
        setFeaturedIdeas(prevFeatured);
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'تحديث تمييز الفكرة',
            actionEn: 'update featured state',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [currentUser, featuredIdeas, ideas, incrementMonthlyRollup, members, pushNotificationEvent, sendMemberTransactionalEmail, showToast]
  );

  const saveIdeaReviewCommittee = useCallback(
    async (
      next: Pick<IdeaReviewCommittee, 'lead_reviewer' | 'deputy_1' | 'deputy_2'>
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || !isAdminPermission(currentUser)) {
        return { ok: false, error: 'تشكيل لجنة مراجعة الأفكار مخصص للإدارة العليا فقط.' };
      }
      const parsed = ideaReviewCommitteeSchema.safeParse(next);
      if (!parsed.success) {
        return {
          ok: false,
          error: parsed.error.issues[0]?.message || 'يرجى التحقق من تشكيل لجنة المراجعة.',
        };
      }

      const nowIso = new Date().toISOString();
      const sanitizeSeat = (
        seat: IdeaReviewCommittee['lead_reviewer']
      ): IdeaReviewCommittee['lead_reviewer'] => {
        if (!seat) return null;
        return {
          uid: seat.uid,
          displayName: sanitizePlainText(seat.displayName).slice(0, 80),
          ...(seat.title ? { title: sanitizePlainText(seat.title).slice(0, 80) } : {}),
          ...(seat.photoURL && /^https:\/\/|^\/assets\/|^\/api\//.test(seat.photoURL)
            ? { photoURL: seat.photoURL.slice(0, 500) }
            : {}),
          assignedAt: seat.assignedAt || nowIso,
          assignedBy: currentUser.uid,
        };
      };

      const cleanPayload = {
        lead_reviewer: sanitizeSeat(parsed.data.lead_reviewer),
        deputy_1: sanitizeSeat(parsed.data.deputy_1),
        deputy_2: sanitizeSeat(parsed.data.deputy_2),
      };

      const cleanState: IdeaReviewCommittee = {
        ...cleanPayload,
        updatedAt: nowIso,
        updatedBy: currentUser.uid,
      };

      const prevCommittee = ideaReviewCommittee;
      try {
        await setDoc(doc(db, 'portal_config', 'idea_committee'), {
          ...cleanPayload,
          updatedBy: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        setIdeaReviewCommittee(cleanState);
        saveCachedIdeaCommittee(cleanState);

        const summaryParts = IDEA_COMMITTEE_ROLE_KEYS.map((slot) => {
          const meta = getCommitteeSlotMeta(slot);
          const seat = cleanState[slot];
          return `${meta.shortLabelAr}: ${seat ? seat.displayName : 'شاغر'}`;
        });
        void appendAuditLog({
          actorId: currentUser.uid,
          actorName: currentUser.displayName,
          targetId: 'idea_committee',
          targetName: 'لجنة مراجعة وتقييم الأفكار',
          action: 'IDEA_COMMITTEE_UPDATED',
          summary: summaryParts.join(' | ').slice(0, 260),
        });

        const prevUids = new Set(getCommitteeUids(prevCommittee));
        const nextUids = new Set(getCommitteeUids(cleanState));
        const addedUids = Array.from(nextUids).filter((uid) => !prevUids.has(uid));
        const removedUids = Array.from(prevUids).filter((uid) => !nextUids.has(uid));

        if (addedUids.length > 0) {
          void pushNotificationEvent(
            'ON_ROLE_CHANGED',
            addedUids,
            'تعيينك في لجنة مراجعة وتقييم الأفكار',
            'تم تعيينك رسمياً ضمن لجنة مراجعة وتقييم الأفكار في بوابة ساجب (صلاحية التقييم الإداري).',
            'dept-ideas'
          );
        }
        if (removedUids.length > 0) {
          void pushNotificationEvent(
            'ON_ROLE_CHANGED',
            removedUids,
            'تحديث عضوية لجنة مراجعة الأفكار',
            'تم تحديث تشكيل لجنة مراجعة وتقييم الأفكار وإلغاء مقعدك من اللجنة.',
            'dept-ideas'
          );
        }

        showToast('تم حفظ تشكيل لجنة مراجعة الأفكار وتحديث الصلاحيات.');
        return { ok: true };
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[saveIdeaReviewCommittee] failed:', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: currentUser.uid,
          email: currentUser.email,
        });
        const formatted = formatFirestoreOperationError(err, {
          actionAr: 'حفظ تشكيل لجنة المراجعة',
          actionEn: 'save idea review committee',
          moduleLabelAr: 'لجنة مراجعة الأفكار',
          moduleLabelEn: 'Ideas Review Committee',
        });
        const isPermDenied = details.code === 'permission-denied';
        return {
          ok: false,
          error: isPermDenied
            ? `${formatted} — تأكد من نشر أحدث قواعد firestore.rules في Firebase Console ومن أن حسابك أدمن.`
            : formatted,
        };
      }
    },
    [appendAuditLog, currentUser, ideaReviewCommittee, pushNotificationEvent, showToast]
  );

  const reviewIdea = useCallback(
    async (ideaId: string, status: IdeaStatus, feedback: string): Promise<boolean> => {
      if (!currentUser) return false;
      const isAllowed = canOfficiallyEvaluateIdea(currentUser, ideaReviewCommittee);
      if (!isAllowed) {
        showToast(
          'التقييم والمراجعة الرسمية محصوران بأعضاء لجنة المراجعة الثلاثية أو الإدارة العليا.',
          'error'
        );
        return false;
      }
      const targetIdea =
        ideas.find((i) => i.id === ideaId) || featuredIdeas.find((i) => i.id === ideaId);
      if (!targetIdea) return false;

      let cleanFeedback = sanitizePlainText(feedback);
      const isStructuredAdminEval = cleanFeedback.startsWith(EVAL_MARKER);
      const effectiveRole = resolveEffectiveReviewerRole(currentUser, ideaReviewCommittee);
      let parsedEval = parseAdminEvaluationFromFeedback(cleanFeedback, ideaId);
      if (isStructuredAdminEval && parsedEval && effectiveRole && !parsedEval.reviewerRole) {
        const enrichedEval: IdeaAdminEvaluation = {
          ...parsedEval,
          reviewerRole: effectiveRole,
          reviewerRoleLabel: getReviewerRoleMeta(effectiveRole, 'ar')?.label,
        };
        cleanFeedback = packAdminEvaluationFeedback(enrichedEval);
        parsedEval = {
          ...enrichedEval,
          reviewerUid: currentUser.uid,
        };
      } else if (parsedEval) {
        parsedEval = {
          ...parsedEval,
          reviewerUid: currentUser.uid,
          ...(effectiveRole && !parsedEval.reviewerRole
            ? {
                reviewerRole: effectiveRole,
                reviewerRoleLabel: getReviewerRoleMeta(effectiveRole, 'ar')?.label,
              }
            : {}),
        };
      }
      // No-op guard: skip write & notification when status and feedback did not change
      if (targetIdea.status === status && targetIdea.feedback === cleanFeedback) {
        trackSkippedNoOp();
        return true;
      }
      const nowIso = new Date().toISOString();
      const applyReview = (i: IdeaSubmission): IdeaSubmission =>
        i.id === ideaId
          ? {
              ...i,
              status,
              feedback: cleanFeedback,
              reviewedBy: currentUser.displayName,
              adminEvaluation: parsedEval || undefined,
              updatedAt: nowIso,
            }
          : i;

      setIdeas((prev) => prev.map(applyReview));
      setFeaturedIdeas((prev) => prev.map(applyReview));

      try {
        await updateDoc(doc(db, 'ideas', ideaId), {
          status,
          feedback: cleanFeedback,
          reviewedBy: currentUser.displayName,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[reviewIdea] Firestore update failed', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: currentUser.uid,
          ideaId,
        });
        setIdeas((prev) => prev.map((i) => (i.id === ideaId ? targetIdea : i)));
        setFeaturedIdeas((prev) => prev.map((i) => (i.id === ideaId ? targetIdea : i)));
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'حفظ مراجعة الفكرة',
            actionEn: 'save idea review',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      }

      const decisionMeta = parsedEval ? getIdeaDecisionMeta(parsedEval.decision) : null;
      const statusText =
        decisionMeta?.label ||
        (status === 'approved'
          ? 'معتمدة'
          : status === 'reviewing'
          ? 'قيد المراجعة'
          : status === 'rejected'
          ? 'مرفوضة'
          : 'جديدة');
      await pushNotificationEvent(
        'ON_IDEA_STATUS_UPDATED',
        [targetIdea.authorId],
        `تحديث حالة الفكرة: ${statusText}`,
        parsedEval
          ? `تم تقييم "${targetIdea.title}" (${parsedEval.totalScore}/25) — القرار: ${statusText}.`
          : `قام ${currentUser.displayName} بتحديث "${targetIdea.title}" إلى (${statusText}).`,
        'dept-ideas'
      );
      showToast(
        parsedEval
          ? `تم حفظ التقييم الإداري (${parsedEval.totalScore}/25) — "${statusText}"`
          : `تم تحديث حالة الفكرة إلى "${statusText}"`
      );
      const evalNotesParts: string[] = [];
      if (parsedEval) {
        if (parsedEval.strengths?.trim()) evalNotesParts.push(`نقاط القوة: ${parsedEval.strengths.trim()}`);
        if (parsedEval.improvements?.trim()) evalNotesParts.push(`نقاط التحسين: ${parsedEval.improvements.trim()}`);
        if (parsedEval.recommendations?.trim()) evalNotesParts.push(`التوصيات: ${parsedEval.recommendations.trim()}`);
        if (parsedEval.decisionRationale?.trim()) evalNotesParts.push(`مبرر القرار: ${parsedEval.decisionRationale.trim()}`);
      }
      const authorMember = members.find((m) => m.uid === targetIdea.authorId);
      void sendMemberTransactionalEmail({
        uid: targetIdea.authorId,
        email: authorMember?.email,
        memberName: targetIdea.authorName || authorMember?.displayName || 'عضو ساجب',
        eventType: 'idea_status',
        details: {
          title: targetIdea.title,
          status: statusText,
          score: parsedEval ? parsedEval.totalScore : undefined,
          maxScore: 25,
          notes: parsedEval
            ? evalNotesParts.join('\n') || 'تم توثيق التقييم في بوابة ساجب.'
            : cleanFeedback || undefined,
          adminName: parsedEval?.reviewerName || currentUser.displayName,
          date: parsedEval?.reviewDate || nowIso,
        },
      });
      void sendPrivateEventMessage({
        sender: currentUser,
        recipient: {
          uid: targetIdea.authorId,
          displayName: targetIdea.authorName || authorMember?.displayName,
          photoURL: authorMember?.photoURL,
        },
        text: [
          `💡 تحديث تقييم فكرتك: "${targetIdea.title}"`,
          `الحالة الجديدة: ${statusText}`,
          parsedEval ? `الدرجة: ${parsedEval.totalScore} / 25` : '',
          parsedEval && evalNotesParts.length > 0
            ? evalNotesParts[0]
            : cleanFeedback
            ? `ملاحظات: ${cleanFeedback.slice(0, 220)}`
            : '',
          `المراجع: ${parsedEval?.reviewerName || currentUser.displayName}`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      const buildIdeaTelegramDetails = (opts: {
        idea: IdeaSubmission;
        statusLabel: string;
        authorFallback?: string;
        evalData?: IdeaAdminEvaluation | null;
        feedbackText?: string;
      }): string => {
        const parsedQuick = parseQuickIdeaDetails(opts.idea);
        const meta = parsedQuick.meta || opts.idea.quickMeta || null;
        const authorName =
          meta?.submitterName?.trim() ||
          opts.idea.authorName?.trim() ||
          opts.authorFallback?.trim() ||
          'غير محدد';
        const categoryLabel = getIdeaCategoryMeta(opts.idea.category).label;
        const domainLabel = meta?.domain ? getIdeaDomainMeta(meta.domain).label : '';
        const requirementsText =
          meta?.requirements && meta.requirements.length > 0
            ? meta.requirements.map((req) => getIdeaRequirementLabel(req)).join('، ')
            : '';
        const descriptionText = (parsedQuick.cleanDescription || opts.idea.description || '')
          .trim()
          .slice(0, 420);
        const goalText = (parsedQuick.goalAndAudience || opts.idea.goal || '').trim().slice(0, 220);

        const lines: string[] = [
          `👤 صاحب الفكرة: ${authorName}`,
          `🗂️ التصنيف: ${categoryLabel}${domainLabel && domainLabel !== categoryLabel ? ` (${domainLabel})` : ''}`,
          `📌 الحالة: ${opts.statusLabel}`,
        ];

        if (opts.evalData) {
          lines.push(`⭐ التقييم الإداري: ${opts.evalData.totalScore}/25`);
        }
        if (descriptionText) {
          lines.push(`📝 التفاصيل: ${descriptionText}`);
        }
        if (goalText) {
          lines.push(`🎯 الهدف والجمهور: ${goalText}`);
        }
        if (meta?.executionSummary?.trim()) {
          lines.push(`⚙️ آلية التنفيذ: ${meta.executionSummary.trim().slice(0, 200)}`);
        }
        if (meta?.estimatedDuration?.trim()) {
          lines.push(`⏱️ المدة المتوقعة: ${meta.estimatedDuration.trim().slice(0, 80)}`);
        }
        if (requirementsText) {
          lines.push(`🧰 المتطلبات: ${requirementsText.slice(0, 140)}`);
        }
        if (meta?.uniqueValue?.trim()) {
          lines.push(`✨ القيمة المضافة: ${meta.uniqueValue.trim().slice(0, 180)}`);
        }
        if (opts.evalData) {
          if (opts.evalData.strengths?.trim()) {
            lines.push(`💪 نقاط القوة: ${opts.evalData.strengths.trim().slice(0, 180)}`);
          }
          if (opts.evalData.improvements?.trim()) {
            lines.push(`🔧 نقاط التحسين: ${opts.evalData.improvements.trim().slice(0, 180)}`);
          }
          if (opts.evalData.recommendations?.trim()) {
            lines.push(`💡 التوصيات: ${opts.evalData.recommendations.trim().slice(0, 180)}`);
          }
          if (opts.evalData.decisionRationale?.trim()) {
            lines.push(`🧾 مبرر القرار: ${opts.evalData.decisionRationale.trim().slice(0, 180)}`);
          }
        } else if (opts.feedbackText?.trim()) {
          lines.push(`💬 ملاحظات المراجع: ${opts.feedbackText.trim().slice(0, 240)}`);
        }

        return lines.join('\n').slice(0, 1800);
      };

      const fullIdeaSummary = buildIdeaTelegramDetails({
        idea: targetIdea,
        statusLabel: statusText,
        authorFallback: authorMember?.displayName,
        evalData: parsedEval,
        feedbackText: cleanFeedback,
      });

      if (status === 'approved' && targetIdea.status !== 'approved') {
        void notifyIdeaApprovedTelegram({
          ideaId,
          ideaTitle: targetIdea.title,
          summary: fullIdeaSummary,
        });
        triggerCelebration({
          kind: 'task-completed',
          dedupeKey: `idea-approved:${ideaId}`,
          persistDedupe: 'session',
          title: 'تم اعتماد الفكرة بنجاح!',
          subtitle: targetIdea.title,
          badge: 'معتمدة',
          tone: 'success',
        });
      } else if (parsedEval || status !== targetIdea.status) {
        void notifyTelegramEvent({
          eventType: 'idea_evaluated',
          entityId: ideaId,
          title: targetIdea.title,
          messageText: fullIdeaSummary,
        });
      }
      return true;
    },
    [currentUser, featuredIdeas, ideaReviewCommittee, ideas, members, pushNotificationEvent, sendMemberTransactionalEmail, showToast]
  );

  const updateIdea = useCallback(
    async (
      ideaId: string,
      input: {
        title: string;
        category: IdeaCategoryId;
        description: string;
        goal: string;
        status?: IdeaStatus;
        feedback?: string;
      }
    ): Promise<boolean> => {
      if (!currentUser) return false;
      const targetIdea =
        ideas.find((i) => i.id === ideaId) || featuredIdeas.find((i) => i.id === ideaId);
      if (!targetIdea) return false;

      const isAdminRole = isAdminPermission(currentUser);
      const isManager = isAdminRole || canManageDepartment(currentUser, 'ideas');
      const isAuthor = targetIdea.authorId === currentUser.uid && canCreateIdea(currentUser);
      if (!isManager && !isAuthor) {
        showToast('ليس لديك صلاحية تعديل هذه الفكرة.', 'error');
        return false;
      }

      const parsed = suggestIdeaSchema.safeParse({
        title: sanitizePlainText(input.title || ''),
        description: sanitizePlainText(input.description || ''),
        category: input.category,
      });
      if (!parsed.success) {
        showToast(parsed.error.issues[0]?.message || 'تحقق من بيانات الفكرة.', 'error');
        return false;
      }

      const cleanGoal = sanitizePlainText(input.goal || '').slice(0, 600);
      const updatePayload: Record<string, unknown> = {};
      const optimisticPatch: Partial<IdeaSubmission> = {};

      if (parsed.data.title !== targetIdea.title) {
        updatePayload.title = parsed.data.title;
        optimisticPatch.title = parsed.data.title;
      }
      if (parsed.data.category !== targetIdea.category) {
        updatePayload.category = parsed.data.category;
        optimisticPatch.category = parsed.data.category;
      }
      if (parsed.data.description !== targetIdea.description) {
        updatePayload.description = parsed.data.description;
        optimisticPatch.description = parsed.data.description;
      }
      if (cleanGoal !== (targetIdea.goal || '')) {
        updatePayload.goal = cleanGoal;
        optimisticPatch.goal = cleanGoal;
      }

      // Strictly include review fields only for Global Admin or appointed 3-seat committee reviewers
      const canEditReviewFields = canOfficiallyEvaluateIdea(currentUser, ideaReviewCommittee);
      if (canEditReviewFields) {
        if (input.status && input.status !== targetIdea.status) {
          updatePayload.status = input.status;
          optimisticPatch.status = input.status;
        }
        if (typeof input.feedback === 'string') {
          const cleanFeedback = sanitizePlainText(input.feedback).slice(0, 1200);
          if (cleanFeedback !== (targetIdea.feedback || '')) {
            updatePayload.feedback = cleanFeedback;
            optimisticPatch.feedback = cleanFeedback;
            optimisticPatch.adminEvaluation =
              parseAdminEvaluationFromFeedback(cleanFeedback, ideaId) || undefined;
          }
        }
        if ('status' in updatePayload || 'feedback' in updatePayload) {
          updatePayload.reviewedBy = currentUser.displayName;
          optimisticPatch.reviewedBy = currentUser.displayName;
        }
      }

      if (Object.keys(updatePayload).length === 0) {
        trackSkippedNoOp();
        showToast('لم يتم إجراء أي تغييرات جديدة.');
        return true;
      }

      const lockKey = `idea-edit:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const nextQuick = parseQuickIdeaDetails({
        description: (optimisticPatch.description ?? targetIdea.description) || '',
        goal: (optimisticPatch.goal ?? targetIdea.goal) || '',
        authorName: targetIdea.authorName,
        createdAt: targetIdea.createdAt,
      });
      const applyUpdate = (item: IdeaSubmission): IdeaSubmission =>
        item.id === ideaId
          ? {
              ...item,
              ...optimisticPatch,
              quickMeta: nextQuick.meta || undefined,
              updatedAt: nowIso,
            }
          : item;

      setIdeas((prev) => prev.map(applyUpdate));
      setFeaturedIdeas((prev) => prev.map(applyUpdate));

      try {
        await updateDoc(doc(db, 'ideas', ideaId), {
          ...updatePayload,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        if (isAdminRole) {
          const changedKeys = Object.keys(updatePayload).join(', ');
          void appendAuditLog({
            actorId: currentUser.uid,
            actorName: currentUser.displayName,
            targetId: ideaId,
            targetName: parsed.data.title.slice(0, 80),
            action: 'IDEA_UPDATED',
            summary: `تعديل إداري للفكرة (${changedKeys})`,
          });
        }
        if (isManager && input.status === 'approved' && targetIdea.status !== 'approved') {
          const resolvedGoal = optimisticPatch.goal ?? targetIdea.goal ?? '';
          const resolvedFeedback = optimisticPatch.feedback ?? input.feedback ?? targetIdea.feedback ?? '';
          const updatedIdeaForNotify: IdeaSubmission = {
            ...targetIdea,
            ...optimisticPatch,
            title: parsed.data.title,
            category: parsed.data.category,
            description: parsed.data.description,
            goal: resolvedGoal,
            quickMeta: nextQuick.meta || targetIdea.quickMeta,
          };
          const authorMember = members.find((m) => m.uid === targetIdea.authorId);
          const meta = nextQuick.meta || targetIdea.quickMeta || null;
          const authorName =
            meta?.submitterName?.trim() ||
            targetIdea.authorName?.trim() ||
            authorMember?.displayName?.trim() ||
            'غير محدد';
          const categoryLabel = getIdeaCategoryMeta(updatedIdeaForNotify.category).label;
          const domainLabel = meta?.domain ? getIdeaDomainMeta(meta.domain).label : '';
          const requirementsText =
            meta?.requirements && meta.requirements.length > 0
              ? meta.requirements.map((req) => getIdeaRequirementLabel(req)).join('، ')
              : '';
          const descriptionText = (nextQuick.cleanDescription || parsed.data.description || '')
            .trim()
            .slice(0, 420);
          const goalText = (nextQuick.goalAndAudience || resolvedGoal).trim().slice(0, 220);
          const parsedEvalForNotify =
            parseAdminEvaluationFromFeedback(resolvedFeedback) ||
            targetIdea.adminEvaluation ||
            null;
          const lines: string[] = [
            `👤 صاحب الفكرة: ${authorName}`,
            `🗂️ التصنيف: ${categoryLabel}${domainLabel && domainLabel !== categoryLabel ? ` (${domainLabel})` : ''}`,
            `📌 الحالة: معتمدة`,
            ...(parsedEvalForNotify ? [`⭐ التقييم الإداري: ${parsedEvalForNotify.totalScore}/25`] : []),
            ...(descriptionText ? [`📝 التفاصيل: ${descriptionText}`] : []),
            ...(goalText ? [`🎯 الهدف والجمهور: ${goalText}`] : []),
            ...(meta?.executionSummary?.trim()
              ? [`⚙️ آلية التنفيذ: ${meta.executionSummary.trim().slice(0, 200)}`]
              : []),
            ...(meta?.estimatedDuration?.trim()
              ? [`⏱️ المدة المتوقعة: ${meta.estimatedDuration.trim().slice(0, 80)}`]
              : []),
            ...(requirementsText ? [`🧰 المتطلبات: ${requirementsText.slice(0, 140)}`] : []),
            ...(meta?.uniqueValue?.trim()
              ? [`✨ القيمة المضافة: ${meta.uniqueValue.trim().slice(0, 180)}`]
              : []),
            ...(parsedEvalForNotify
              ? [
                  ...(parsedEvalForNotify.strengths?.trim()
                    ? [`💪 نقاط القوة: ${parsedEvalForNotify.strengths.trim().slice(0, 180)}`]
                    : []),
                  ...(parsedEvalForNotify.improvements?.trim()
                    ? [`🔧 نقاط التحسين: ${parsedEvalForNotify.improvements.trim().slice(0, 180)}`]
                    : []),
                  ...(parsedEvalForNotify.recommendations?.trim()
                    ? [`💡 التوصيات: ${parsedEvalForNotify.recommendations.trim().slice(0, 180)}`]
                    : []),
                  ...(parsedEvalForNotify.decisionRationale?.trim()
                    ? [`🧾 مبرر القرار: ${parsedEvalForNotify.decisionRationale.trim().slice(0, 180)}`]
                    : []),
                ]
              : resolvedFeedback.trim()
              ? [`💬 ملاحظات المراجع: ${resolvedFeedback.trim().slice(0, 240)}`]
              : []),
          ];
          void notifyIdeaApprovedTelegram({
            ideaId,
            ideaTitle: parsed.data.title,
            summary: lines.join('\n').slice(0, 1800),
          });
        }
        showToast('تم حفظ تعديلات الفكرة بنجاح.');
        return true;
      } catch (err) {
        setIdeas((prev) => prev.map((i) => (i.id === ideaId ? targetIdea : i)));
        setFeaturedIdeas((prev) => prev.map((i) => (i.id === ideaId ? targetIdea : i)));
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'تعديل الفكرة',
            actionEn: 'update idea',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, currentUser, featuredIdeas, ideaReviewCommittee, ideas, members, showToast]
  );

  const archiveIdea = useCallback(
    async (ideaId: string): Promise<boolean> => {
      if (!currentUser) return false;
      if (!canArchiveIdea(currentUser, ideaReviewCommittee)) {
        showToast('نقل الأفكار إلى الأرشيف مخصص للأدمن ولجنة مراجعة الأفكار فقط.', 'error');
        return false;
      }
      const targetIdea =
        ideas.find((i) => i.id === ideaId) || featuredIdeas.find((i) => i.id === ideaId);
      if (!targetIdea) return false;

      const lockKey = `idea-archive:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const actorName = normalizeArchiveActorName(currentUser.displayName);
      const archivedEntry: IdeaSubmission = {
        ...targetIdea,
        isArchived: true,
        archivedAt: nowIso,
        archivedBy: currentUser.uid,
        archivedByName: actorName,
        updatedAt: nowIso,
      };

      const prevIdeas = ideas;
      const prevFeatured = featuredIdeas;
      const prevArchived = archivedIdeas;
      setIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      setFeaturedIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      setArchivedIdeas((prev) =>
        sortArchivedIdeasDesc([archivedEntry, ...prev.filter((i) => i.id !== ideaId)])
      );

      try {
        await updateDoc(doc(db, 'ideas', ideaId), {
          isArchived: true,
          archivedAt: serverTimestamp(),
          archivedBy: currentUser.uid,
          archivedByName: actorName,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        void appendAuditLog({
          actorId: currentUser.uid,
          actorName,
          targetId: ideaId,
          targetName: targetIdea.title.slice(0, 80),
          action: 'IDEA_ARCHIVED',
          summary: buildArchiveAuditSummary(targetIdea.title),
        });
        showToast('تم نقل الفكرة إلى الأرشيف / سلة المحذوفات ويمكن استرجاعها لاحقاً.');
        return true;
      } catch (err) {
        setIdeas(prevIdeas);
        setFeaturedIdeas(prevFeatured);
        setArchivedIdeas(prevArchived);
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'نقل الفكرة إلى الأرشيف',
            actionEn: 'archive idea',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, archivedIdeas, currentUser, featuredIdeas, ideaReviewCommittee, ideas, showToast]
  );

  const restoreIdea = useCallback(
    async (ideaId: string): Promise<boolean> => {
      if (!currentUser) return false;
      if (!canArchiveIdea(currentUser, ideaReviewCommittee)) {
        showToast('استرجاع الأفكار مخصص للأدمن ولجنة مراجعة الأفكار فقط.', 'error');
        return false;
      }
      const targetIdea = archivedIdeas.find((i) => i.id === ideaId);
      if (!targetIdea) return false;

      const lockKey = `idea-restore:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const nowIso = new Date().toISOString();
      const actorName = normalizeArchiveActorName(currentUser.displayName);
      const restoredEntry: IdeaSubmission = {
        ...targetIdea,
        isArchived: false,
        archivedAt: null,
        archivedBy: null,
        archivedByName: null,
        updatedAt: nowIso,
      };

      const prevIdeas = ideas;
      const prevFeatured = featuredIdeas;
      const prevArchived = archivedIdeas;
      setArchivedIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      setIdeas((prev) =>
        [restoredEntry, ...prev.filter((i) => i.id !== ideaId)].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        )
      );
      if (restoredEntry.isFeatured) {
        setFeaturedIdeas((prev) =>
          [restoredEntry, ...prev.filter((i) => i.id !== ideaId)].sort((a, b) =>
            (b.featuredAt || b.createdAt).localeCompare(a.featuredAt || a.createdAt)
          )
        );
      }

      try {
        await updateDoc(doc(db, 'ideas', ideaId), {
          isArchived: false,
          archivedAt: null,
          archivedBy: null,
          archivedByName: null,
          updatedAt: serverTimestamp(),
        });
        trackWrite(1);
        void appendAuditLog({
          actorId: currentUser.uid,
          actorName,
          targetId: ideaId,
          targetName: targetIdea.title.slice(0, 80),
          action: 'IDEA_RESTORED',
          summary: buildRestoreAuditSummary(targetIdea.title),
        });
        showToast('تم استرجاع الفكرة بنجاح بكامل تقييماتها وبياناتها.');
        return true;
      } catch (err) {
        setIdeas(prevIdeas);
        setFeaturedIdeas(prevFeatured);
        setArchivedIdeas(prevArchived);
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'استرجاع الفكرة',
            actionEn: 'restore idea',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, archivedIdeas, currentUser, featuredIdeas, ideaReviewCommittee, ideas, showToast]
  );

  const deleteIdea = useCallback(
    async (ideaId: string): Promise<boolean> => {
      if (!currentUser) return false;
      if (!canPermanentlyDeleteIdea(currentUser)) {
        showToast('الحذف النهائي للأفكار مخصص للأدمن الأعلى فقط.', 'error');
        return false;
      }
      const targetIdea =
        archivedIdeas.find((i) => i.id === ideaId) ||
        ideas.find((i) => i.id === ideaId) ||
        featuredIdeas.find((i) => i.id === ideaId);
      if (!targetIdea) return false;

      const lockKey = `idea-delete:${ideaId}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const prevIdeas = ideas;
      const prevFeatured = featuredIdeas;
      const prevArchived = archivedIdeas;
      setIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      setFeaturedIdeas((prev) => prev.filter((i) => i.id !== ideaId));
      setArchivedIdeas((prev) => prev.filter((i) => i.id !== ideaId));

      try {
        await deleteDoc(doc(db, 'ideas', ideaId));
        trackWrite(1);
        void appendAuditLog({
          actorId: currentUser.uid,
          actorName: normalizeArchiveActorName(currentUser.displayName),
          targetId: ideaId,
          targetName: targetIdea.title.slice(0, 80),
          action: 'IDEA_DELETED',
          summary: buildPermanentDeleteAuditSummary(targetIdea.title),
        });
        showToast('تم حذف الفكرة نهائياً من قاعدة البيانات.');
        return true;
      } catch (err) {
        setIdeas(prevIdeas);
        setFeaturedIdeas(prevFeatured);
        setArchivedIdeas(prevArchived);
        showToast(
          formatFirestoreOperationError(err, {
            actionAr: 'الحذف النهائي للفكرة',
            actionEn: 'permanently delete idea',
            moduleLabelAr: 'قسم الأفكار',
            moduleLabelEn: 'Ideas',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
    },
    [appendAuditLog, archivedIdeas, currentUser, featuredIdeas, ideas, showToast]
  );

  const createTask = useCallback(
    async (input: {
      title: string;
      description: string;
      priority: TaskPriority;
      assigneeId?: string;
      assigneeIds?: string[];
      dueDate: string;
      departmentId: DepartmentSlug;
    }): Promise<boolean> => {
      const isEn =
        typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-lang') === 'en';
      if (!currentUser) return false;
      if (input.departmentId === 'planning' && !canCreatePlan(currentUser)) {
        showToast(
          isEn
            ? 'Your account does not have permission to create tasks in Planning.'
            : 'حسابك لا يملك صلاحية إنشاء مهام في قسم التخطيط حالياً.',
          'error'
        );
        return false;
      }
      const activeAuthUser = auth.currentUser;
      if (!activeAuthUser) {
        showToast(
          isEn
            ? 'Your login session expired. Please sign in again.'
            : 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مجدداً.',
          'error'
        );
        return false;
      }
      if (activeAuthUser.uid !== currentUser.uid) {
        console.error('[createTask] Auth UID mismatch', {
          authUid: activeAuthUser.uid,
          profileUid: currentUser.uid,
        });
        showToast(
          isEn
            ? 'Active session does not match your profile. Refresh and sign in again.'
            : 'الجلسة الحالية لا تطابق ملفك الشخصي. حدّث الصفحة وأعد تسجيل الدخول.',
          'error'
        );
        return false;
      }

      const requestedIds = Array.from(
        new Set(
          (Array.isArray(input.assigneeIds) && input.assigneeIds.length > 0
            ? input.assigneeIds
            : input.assigneeId
            ? [input.assigneeId]
            : []
          )
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        )
      ).slice(0, 50);

      if (requestedIds.length === 0) {
        showToast(
          isEn
            ? 'Select at least one department member.'
            : 'اختر عضواً واحداً على الأقل من أعضاء القسم.',
          'error'
        );
        return false;
      }

      const eligibleDeptMembers = filterDepartmentMembers(members, input.departmentId);
      const eligibleUidSet = new Set(eligibleDeptMembers.map((m) => m.uid));
      const assignees = requestedIds
        .map((uid) => members.find((m) => m.uid === uid))
        .filter((m): m is MemberProfile => Boolean(m && eligibleUidSet.has(m.uid)));

      if (assignees.length === 0) {
        showToast(
          isEn
            ? 'Selected assignee(s) must belong to this department.'
            : 'يجب أن يكون المكلفون من أعضاء القسم المحدد فقط.',
          'error'
        );
        return false;
      }

      const cleanTitle = sanitizePlainText(input.title).slice(0, 140);
      const cleanDescription = sanitizePlainText(input.description).slice(0, 1200);
      const cleanDueDate = (input.dueDate || '').slice(0, 32);
      const lockKey = `task:${input.departmentId}:${cleanTitle.slice(0, 60)}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const now = new Date().toISOString();
      const newTasks: DepartmentTask[] = assignees.map((assignee) => {
        const cleanAssigneeName = sanitizePlainText(assignee.displayName || '').slice(0, 80);
        const resolvedAssigneeName = cleanAssigneeName.length >= 2 ? cleanAssigneeName : 'عضو ساجب';
        return {
          id: generateSafeId('task'),
          title: cleanTitle,
          description: cleanDescription,
          status: 'todo',
          priority: input.priority,
          departmentId: input.departmentId,
          assigneeId: assignee.uid,
          assigneeName: resolvedAssigneeName,
          dueDate: cleanDueDate,
          createdBy: activeAuthUser.uid,
          createdAt: now,
          updatedAt: now,
        };
      });
      const newTaskIds = new Set(newTasks.map((t) => t.id));

      const commitTaskBatch = async () => {
        const batch = writeBatch(db);
        for (const task of newTasks) {
          batch.set(doc(db, 'tasks', task.id), {
            ...task,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      };

      setTasks((prev) => [...newTasks, ...prev]);

      try {
        try {
          await commitTaskBatch();
        } catch (firstErr) {
          const firstDetails = extractFirestoreErrorDetails(firstErr);
          if (firstDetails.code === 'permission-denied') {
            await activeAuthUser.getIdToken(true);
            await commitTaskBatch();
          } else {
            throw firstErr;
          }
        }
        trackWrite(newTasks.length);
        void incrementMonthlyRollup({ tasksByStatus: { todo: increment(newTasks.length) } });
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[createTask] Firestore write failed', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: activeAuthUser.uid,
          email: activeAuthUser.email,
          role: currentUser.role,
          departmentId: input.departmentId,
          assigneesCount: assignees.length,
          departmentIds: currentUser.departmentIds,
          assignedDepartments: currentUser.assignedDepartments,
          headDepartmentIds: currentUser.headDepartmentIds,
          permissions: currentUser.permissions,
        });
        setTasks((prev) => prev.filter((t) => !newTaskIds.has(t.id)));
        showToast(
          formatFirestoreOperationError(err, {
            lang: isEn ? 'en' : 'ar',
            actionAr: 'إنشاء المهمة',
            actionEn: 'create the task',
            moduleLabelAr: 'قسم التخطيط',
            moduleLabelEn: 'Planning',
          }),
          'error'
        );
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }

      showToast(
        newTasks.length === 1
          ? isEn
            ? 'Task added to the Planning board'
            : 'تمت إضافة المهمة إلى لوحة التخطيط'
          : isEn
          ? `Task created and assigned to ${newTasks.length} members`
          : `تمت إضافة المهمة وإسنادها إلى ${newTasks.length} أعضاء`
      );

      const priorityLabel =
        input.priority === 'high'
          ? 'عالية'
          : input.priority === 'medium'
          ? 'متوسطة'
          : 'منخفضة';

      for (let i = 0; i < assignees.length; i += 1) {
        const assignee = assignees[i];
        const task = newTasks[i];
        if (!assignee.uid || assignee.uid === currentUser.uid) continue;
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: {
            uid: assignee.uid,
            displayName: task.assigneeName,
            photoURL: assignee.photoURL,
          },
          text: [
            `📋 تم إسناد مهمة جديدة إليك: "${task.title}"`,
            `الأولوية: ${priorityLabel}${task.dueDate ? ` · الموعد: ${task.dueDate}` : ''}`,
            task.description ? `التفاصيل: ${task.description.slice(0, 240)}` : '',
            `المُكلِّف: ${currentUser.displayName}`,
          ]
            .filter(Boolean)
            .join('\n'),
        });
        void sendMemberTransactionalEmail({
          uid: assignee.uid,
          email: assignee.email,
          memberName: task.assigneeName,
          eventType: 'task_assigned',
          details: {
            title: task.title,
            priority: priorityLabel,
            dateRange: task.dueDate || undefined,
            notes: task.description || undefined,
            adminName: currentUser.displayName,
            date: now,
          },
        });
      }

      const assignedNamesSummary = newTasks.map((t) => t.assigneeName).join('، ');
      void notifyTelegramEvent({
        eventType: 'task_assigned',
        entityId: newTasks[0].id,
        title: newTasks[0].title,
        messageText: [
          `المكلفون: ${assignedNamesSummary}`,
          `الأولوية: ${priorityLabel}${newTasks[0].dueDate ? ` · الموعد: ${newTasks[0].dueDate}` : ''}`,
        ].join('\n'),
      });

      triggerCelebration({
        kind: 'publish',
        dedupeKey: `task-create:${newTasks[0].id}`,
        persistDedupe: 'session',
        title:
          newTasks.length === 1
            ? 'تمت إضافة مهمة جديدة!'
            : `تمت إضافة مهمة لـ ${newTasks.length} أعضاء!`,
        subtitle: newTasks[0].title,
        tone: 'publish',
      });
      return true;
    },
    [currentUser, incrementMonthlyRollup, members, sendMemberTransactionalEmail, showToast]
  );

  const updateTaskStatus = useCallback(
    async (taskId: string, status: TaskStatus) => {
      const isEn =
        typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-lang') === 'en';
      const previous = tasks.find((t) => t.id === taskId);
      if (previous && !canEditPlan(currentUser, previous)) {
        showToast(
          isEn
            ? 'Your account does not have permission to update this task.'
            : 'حسابك لا يملك صلاحية تعديل هذه المهمة حالياً.',
          'error'
        );
        return;
      }
      if (previous && previous.status === status) {
        trackSkippedNoOp();
        return;
      }
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status, updatedAt: new Date().toISOString() } : t
        )
      );
      try {
        try {
          await updateDoc(doc(db, 'tasks', taskId), {
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (firstErr) {
          const firstDetails = extractFirestoreErrorDetails(firstErr);
          if (firstDetails.code === 'permission-denied' && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await updateDoc(doc(db, 'tasks', taskId), {
              status,
              updatedAt: serverTimestamp(),
            });
          } else {
            throw firstErr;
          }
        }
        trackWrite(1);
        if (status === 'done' || status === 'in_progress') {
          void incrementMonthlyRollup({ tasksByStatus: { [status]: increment(1) } });
        }
        if (status === 'done' && previous && isAdminPermission(currentUser)) {
          void updateDoc(doc(db, 'members', previous.assigneeId), {
            'stats.tasksCompleted': increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (status === 'done' && previous) {
          void notifyTelegramEvent({
            eventType: 'task_completed',
            entityId: taskId,
            title: previous.title,
            messageText: previous.assigneeName
              ? `المنجز: ${previous.assigneeName}`
              : 'تم نقل المهمة إلى مكتملة.',
          });
          triggerCelebration({
            kind: 'task-completed',
            dedupeKey: `task-done:${taskId}`,
            persistDedupe: 'session',
            title: 'أُنجزت المهمة بنجاح!',
            subtitle: previous.title,
            tone: 'success',
          });
        }
        if (previous && previous.assigneeId) {
          const statusLabel =
            status === 'done'
              ? 'مكتملة'
              : status === 'in_progress'
              ? 'قيد التنفيذ'
              : 'مجدولة';
          const assigneeMember = members.find((m) => m.uid === previous.assigneeId);
          void sendMemberTransactionalEmail({
            uid: previous.assigneeId,
            email: assigneeMember?.email,
            memberName: previous.assigneeName || assigneeMember?.displayName || 'عضو ساجب',
            eventType: 'plan_status',
            details: {
              title: previous.title,
              status: statusLabel,
              notes: previous.description || undefined,
              adminName: currentUser?.displayName || undefined,
              date: new Date().toISOString(),
            },
          });
          if (currentUser && currentUser.uid !== previous.assigneeId) {
            void sendPrivateEventMessage({
              sender: currentUser,
              recipient: {
                uid: previous.assigneeId,
                displayName: previous.assigneeName || assigneeMember?.displayName,
                photoURL: assigneeMember?.photoURL,
              },
              text: [
                `📌 تحديث حالة مهمتك: "${previous.title}"`,
                `الحالة الجديدة: ${statusLabel}`,
                `بواسطة: ${currentUser.displayName}`,
              ].join('\n'),
            });
          }
        }
      } catch (err) {
        const details = extractFirestoreErrorDetails(err);
        console.error('[updateTaskStatus] Firestore update failed', {
          code: details.code,
          message: details.message,
          status: details.status,
          uid: currentUser?.uid,
          role: currentUser?.role,
          taskId,
          nextStatus: status,
          permissions: currentUser?.permissions,
        });
        if (previous) {
          setTasks((prev) => prev.map((t) => (t.id === taskId ? previous : t)));
        }
        showToast(
          formatFirestoreOperationError(err, {
            lang: isEn ? 'en' : 'ar',
            actionAr: 'تحديث حالة المهمة',
            actionEn: 'update task status',
            moduleLabelAr: 'قسم التخطيط',
            moduleLabelEn: 'Planning',
          }),
          'error'
        );
      }
    },
    [currentUser, incrementMonthlyRollup, members, sendMemberTransactionalEmail, showToast, tasks]
  );

  const createAnnouncement = useCallback(
    async (title: string, body: string): Promise<boolean> => {
      if (!currentUser) return false;
      const lockKey = `ann:${currentUser.uid}:${sanitizePlainText(title).slice(0, 60)}`;
      if (inFlightMutationsRef.current.has(lockKey)) {
        trackDeduped();
        return false;
      }
      inFlightMutationsRef.current.add(lockKey);

      const newAnn: AgencyAnnouncement = {
        id: generateSafeId('ann'),
        title: sanitizePlainText(title),
        body: sanitizePlainText(body),
        authorId: currentUser.uid,
        authorName: currentUser.displayName,
        createdAt: new Date().toISOString(),
      };
      setAnnouncements((prev) => [newAnn, ...prev]);

      try {
        await setDoc(doc(db, 'announcements', newAnn.id), {
          ...newAnn,
          createdAt: serverTimestamp(),
        });
        trackWrite(1);
      } catch {
        setAnnouncements((prev) => prev.filter((a) => a.id !== newAnn.id));
        showToast('تعذّر نشر التعميم الرسمي. تأكد من صلاحية الإدارة.', 'error');
        return false;
      } finally {
        inFlightMutationsRef.current.delete(lockKey);
      }
      showToast('تم نشر التعميم الرسمي');
      // Multi-channel broadcast: Public #general chat + Email BCC broadcast + In-App Notifications
      void postPublicEventMessage({
        sender: currentUser,
        channelId: 'general',
        text: `📢 تعميم رسمي: ${newAnn.title}\n${newAnn.body.slice(0, 600)}`,
      });
      void notifyTelegramEvent({
        eventType: 'official_announcement',
        entityId: newAnn.id,
        title: newAnn.title,
        messageText: newAnn.body.slice(0, 1100),
      });
      void dispatchTransactionalEmailBroadcast({
        eventType: 'announcement_created',
        scope: 'all',
        excludeSender: true,
        details: {
          title: newAnn.title,
          notes: newAnn.body,
          adminName: currentUser.displayName,
          date: newAnn.createdAt,
        },
      });
      const annRecipients = members
        .filter((m) => m.uid !== currentUser.uid && m.approvalStatus === 'approved')
        .map((m) => m.uid)
        .slice(0, 40);
      if (annRecipients.length > 0) {
        void pushNotificationEvent(
          'ON_CHAT_ANNOUNCEMENT',
          annRecipients,
          `تعميم رسمي: ${newAnn.title}`.slice(0, 120),
          newAnn.body.slice(0, 400),
          'dept-management'
        );
      }
      triggerCelebration({
        kind: 'publish',
        dedupeKey: `announcement:${newAnn.id}`,
        persistDedupe: 'session',
        title: 'تم نشر التعميم الرسمي!',
        subtitle: newAnn.title,
        tone: 'publish',
      });
      return true;
    },
    [currentUser, members, pushNotificationEvent, showToast]
  );

  const markNotificationRead = useCallback(async (notifId: string) => {
    const target = notifications.find((n) => n.id === notifId);
    if (target?.read) {
      trackSkippedNoOp();
      return;
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
    );
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
      trackWrite(1);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
    }
  }, [notifications]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser?.uid) return;
    const unreadIds = notifications
      .filter((n) => n.recipientId === currentUser.uid && !n.read)
      .map((n) => n.id);
    if (unreadIds.length === 0) {
      trackSkippedNoOp();
      return;
    }
    setNotifications((prev) =>
      prev.map((n) => (n.recipientId === currentUser.uid ? { ...n, read: true } : n))
    );
    const batch = writeBatch(db);
    for (const id of unreadIds) {
      batch.update(doc(db, 'notifications', id), { read: true });
    }
    try {
      await batch.commit();
      trackWrite(unreadIds.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'notifications');
    }
  }, [currentUser?.uid, notifications]);

  const authEmail = fbUser?.email || currentUser?.email || '';
  const authEmailReadOnly = Boolean(fbUser?.email);

  const value: PortalContextValue = {
    authReady,
    workspaceLoading,
    sessionMode,
    authEmail,
    authEmailReadOnly,
    currentUser,
    myJoinRequest,
    joinRequests,
    pendingRequestsCount,
    activeRoute,
    setActiveRoute,
    members,
    departments,
    ideas,
    ideasHasMore,
    ideasLoadingMore,
    featuredIdeas,
    featuredLoaded,
    featuredLoading,
    archivedIdeas,
    archivedLoaded,
    archivedLoading,
    myIdeaVotes,
    tasks,
    announcements,
    pointsLedger,
    auditLogs,
    notifications: userNotifications,
    unreadCount,
    toast,
    clearToast,
    showToast,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPasswordWithEmail,
    logout,
    completeOnboarding,
    updateMyProfile,
    uploadMyAvatar,
    customAccessories,
    saveMyAvatarProfile,
    uploadCustomAvatarAccessory,
    updateCustomAvatarAccessory,
    deleteCustomAvatarAccessory,
    updateMyAvatarUrl,
    loadMemberPrivateInfo,
    resolveMemberEmail: resolveTargetEmailForGuard,
    adminUpdateMemberProfile,
    suspendMember,
    banMember,
    restoreMember,
    deleteMemberAccount,
    branding,
    resolvedLogoUrl,
    hasLocalLogo: Boolean(localLogoBlobUrl),
    saveLocalLogo,
    clearLocalLogo,
    uploadBrandLogo,
    updateSiteBranding,
    updateMyJoinRequest,
    approveJoinRequest,
    rejectJoinRequest,
    grantMemberToDepartment,
    removeMemberFromDepartment,
    toggleDepartmentHead,
    toggleDepartmentWrite,
    awardPoints,
    awardPointsBatch,
    submitIdea,
    loadMoreIdeas,
    loadFeaturedIdeas,
    loadArchivedIdeas,
    rateIdea,
    toggleFeatureIdea,
    reviewIdea,
    updateIdea,
    archiveIdea,
    restoreIdea,
    deleteIdea,
    createTask,
    updateTaskStatus,
    createAnnouncement,
    markNotificationRead,
    markAllNotificationsRead,
    refreshWorkspace,
    engagementConfig,
    saveEngagementConfig,
    ideaReviewCommittee,
    saveIdeaReviewCommittee,
    assignMemberBadges,
    trackIdeaHandoffRollup,
  };

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
};

export function usePortal(): PortalContextValue {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error('usePortal must be used inside PortalProvider');
  }
  return ctx;
}
