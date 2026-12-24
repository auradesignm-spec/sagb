export type UserRole =
  | 'executive'
  | 'admin'
  | 'head'
  | 'department_head'
  | 'deputy_head'
  | 'member';

export type ModuleAccess = 'none' | 'view' | 'edit';

export type PermissionModule =
  | 'ideas'
  | 'planning'
  | 'reports'
  | 'adminAlerts'
  | 'events';

export interface UserPermissions {
  ideas?: ModuleAccess;
  planning?: ModuleAccess;
  reports?: ModuleAccess;
  adminAlerts?: ModuleAccess;
  events?: ModuleAccess;
  dm?: boolean;
  canExportPdf?: boolean;
  canApproveLeaves?: boolean;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended' | 'banned';

export type OnboardingStatus = 'incomplete' | 'pending_approval' | 'approved' | 'rejected';

export type DepartmentSlug = 'management' | 'planning' | 'ideas';

export type IdeaStatus = 'new' | 'reviewing' | 'approved' | 'rejected';

export type IdeaCategoryId = 'marketing' | 'entertainment' | 'advertising' | 'educational';

export type IdeaDomainId =
  | 'tech_innovation'
  | 'education_dev'
  | 'community_initiatives'
  | 'events_activities'
  | 'admin_org_dev'
  | 'other';

export type IdeaRequirementId =
  | 'budget'
  | 'team'
  | 'tools'
  | 'tech_support'
  | 'external_collab'
  | 'venue'
  | 'other';

export type IdeaEvalCriterionId =
  | 'clarity'
  | 'creativity'
  | 'importance'
  | 'impact'
  | 'feasibility';

export type IdeaDecisionId =
  | 'approved_initial'
  | 'approved_with_edits'
  | 'return_for_dev'
  | 'deferred'
  | 'rejected';

export interface IdeaEvalScores {
  clarity: number;
  creativity: number;
  importance: number;
  impact: number;
  feasibility: number;
}

export interface IdeaQuickMeta {
  submitterName: string;
  submittedDate: string;
  domain: IdeaDomainId;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

export type IdeaCommitteeRole = 'lead_reviewer' | 'deputy_1' | 'deputy_2';

export interface IdeaCommitteeMember {
  uid: string;
  displayName: string;
  title?: string;
  photoURL?: string;
  assignedAt: string;
  assignedBy: string;
}

export interface IdeaReviewCommittee {
  lead_reviewer: IdeaCommitteeMember | null;
  deputy_1: IdeaCommitteeMember | null;
  deputy_2: IdeaCommitteeMember | null;
  updatedAt: string;
  updatedBy: string;
}

export interface IdeaAdminEvaluation {
  ideaRef: string;
  reviewerName: string;
  reviewerUid?: string;
  reviewerRole?: IdeaCommitteeRole | 'admin';
  reviewerRoleLabel?: string;
  reviewDate: string;
  scores: IdeaEvalScores;
  totalScore: number;
  strengths: string;
  improvements: string;
  recommendations: string;
  decision: IdeaDecisionId;
  decisionRationale: string;
  headName: string;
  deputyName: string;
  deputy2Name?: string;
  approvalDate: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type TaskPriority = 'high' | 'medium' | 'low';

export type NotificationType =
  | 'ON_ROLE_CHANGED'
  | 'ON_DEPARTMENT_ACCESS_GRANTED'
  | 'ON_POINTS_AWARDED'
  | 'ON_IDEA_SUBMITTED'
  | 'ON_IDEA_STATUS_UPDATED'
  | 'ON_JOIN_REQUEST'
  | 'ON_JOIN_APPROVED'
  | 'ON_USER_ONBOARDED'
  | 'ON_CHAT_MENTION'
  | 'ON_CHAT_ANNOUNCEMENT'
  | 'ON_LEAVE_REQUEST_SUBMITTED'
  | 'ON_LEAVE_REQUEST_DECIDED'
  | 'ON_ADMIN_INCIDENT'
  | 'ON_MEMBER_REPORT'
  | 'ON_DM_MESSAGE'
  | 'ON_EVENT_CREATED'
  | 'ON_PERMISSIONS_UPDATED';

export type AppRoute =
  | 'dashboard'
  | 'chat'
  | 'messages'
  | 'events'
  | 'executive'
  | 'admin-reports'
  | 'admin-incidents'
  | 'admin-requests'
  | 'admin-roles'
  | 'admin-leaves'
  | 'admin-points'
  | 'profile'
  | 'dept-management'
  | 'dept-planning'
  | 'dept-ideas';

export type ChatChannelId = 'general' | 'management' | 'planning' | 'ideas';

export type ChatSendPermission = 'all' | 'admins_and_heads' | 'admins_only';

export type ChatMessageType = 'text' | 'media' | 'voice' | 'sticker';

export type StickerPackId = 'sagb-brand' | 'reactions' | 'campaigns';

export type StickerUploadPermission = 'admins_only' | 'admins_and_heads' | 'all';

export interface StickerPack {
  id: StickerPackId;
  name: string;
  nameAr: string;
}

export interface StickerItem {
  id: string;
  packId: StickerPackId;
  label: string;
  url: string;
  builtIn?: boolean;
  mimeType?: 'image/png' | 'image/webp' | 'image/svg+xml';
  width?: number;
  height?: number;
  sizeBytes?: number;
  uploadedBy?: string;
  uploadedByName?: string;
  createdAt?: string;
}

export interface CustomSticker extends StickerItem {
  mimeType: 'image/png' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
}

export interface ChatChannel {
  id: ChatChannelId;
  name: string;
  description: string;
  departmentSlug: DepartmentSlug | null;
  sendPermission: ChatSendPermission;
  allowMedia: boolean;
  allowLinks: boolean;
  allowVoiceNotes: boolean;
  allowStickers: boolean;
  stickerUploadPermission: StickerUploadPermission;
  locked: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface ChatReplyRef {
  id: string;
  authorName: string;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  channelId: ChatChannelId;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  authorPhotoURL?: string;
  type: ChatMessageType;
  text: string;
  mediaUrl?: string;
  mediaName?: string;
  voiceDurationSec?: number;
  stickerUrl?: string;
  stickerLabel?: string;
  stickerPackId?: StickerPackId;
  replyTo?: ChatReplyRef | null;
  mentions: string[];
  pinned: boolean;
  deleted: boolean;
  readBy: string[];
  pending?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMute {
  uid: string;
  targetName: string;
  reason: string;
  mutedBy: string;
  permanent: boolean;
  mutedUntil: string | null;
  createdAt: string;
}

export interface ChatTypingUser {
  uid: string;
  displayName: string;
  updatedAt: string;
}

export interface MemberEngagementStats {
  ideasCount: number;
  commentsCount: number;
  ratingsCount: number;
  tasksCompleted: number;
  visitDaysCount: number;
  streakDays: number;
}

export type BadgeColorToken = 'maroon' | 'amber' | 'emerald' | 'sky' | 'zinc';

export type BadgeIconToken =
  | 'sparkles'
  | 'flame'
  | 'trophy'
  | 'lightbulb'
  | 'radar'
  | 'message'
  | 'crown'
  | 'zap';

export type BadgeRuleType =
  | 'manual'
  | 'ideas_min'
  | 'ratings_min'
  | 'tasks_min'
  | 'visits_min'
  | 'points_min';

export interface EngagementChallenge {
  isActive: boolean;
  title: string;
  description: string;
  targetCategory: IdeaCategoryId | 'all';
  targetDepartment: DepartmentSlug | 'all';
  deadline: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD (Asia/Muscat)
  bonusPoints: number;
}

export interface EngagementBadge {
  id: string;
  label: string;
  description: string;
  icon: BadgeIconToken;
  color: BadgeColorToken;
  ruleType: BadgeRuleType;
  ruleThreshold: number;
}

export interface EngagementConfig {
  challenge: EngagementChallenge;
  hallOfFame: {
    minRating: number;
    minVotes: number;
  };
  badges: EngagementBadge[];
  seasonRewardLabel: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AnalyticsRollup {
  month: string; // YYYY-MM
  ideasTotal: number;
  ideasByCategory: {
    marketing: number;
    entertainment: number;
    advertising: number;
    educational: number;
  };
  featuredTotal: number;
  handoffsTotal: number;
  tasksByStatus: {
    todo: number;
    reviewing: number;
    in_progress: number;
    done: number;
  };
  ratingsTotal: number;
  ratingsSum: number;
  commentsTotal: number;
  activeVisitsTotal: number;
  updatedAt: string;
}

export interface MemberProfile {
  uid: string;
  displayName: string;
  title: string;
  email?: string;
  phone?: string;
  phoneCountryCode?: string;
  emergencyPhone?: string;
  emergencyPhoneCountryCode?: string;
  photoURL?: string;
  photoUpdatedAt?: string;
  avatarAccessory?: 'none' | 'medal' | 'necktie' | 'hair-clip';
  avatarAccessoryId?: string | null;
  avatarAccessoryConfig?: AvatarAccessoryConfig | null;
  role: UserRole;
  approvalStatus: ApprovalStatus;
  onboardingCompleted: boolean;
  onboardingStatus: OnboardingStatus;
  requestedDepartmentId?: DepartmentSlug | null;
  secondaryDepartmentId?: DepartmentSlug | null;
  points: number;
  departmentIds: DepartmentSlug[];
  assignedDepartments?: DepartmentSlug[];
  headDepartmentIds: DepartmentSlug[];
  writeDepartmentIds: DepartmentSlug[];
  permissions?: UserPermissions;
  achievements: string[];
  badgeIds?: string[];
  stats?: MemberEngagementStats;
  lastActiveDay?: string;
  lastActiveAt?: string;
  moderationReason?: string;
  suspendedUntil?: string | null;
  moderatedAt?: string;
  moderatedBy?: string;
  moderatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JoinRequest {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  phoneCountryCode?: string;
  emergencyPhone?: string;
  emergencyPhoneCountryCode?: string;
  photoURL?: string;
  title: string;
  note: string;
  requestedDepartmentId?: DepartmentSlug | null;
  secondaryDepartmentId?: DepartmentSlug | null;
  onboardingCompleted?: boolean;
  status: ApprovalStatus;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: DepartmentSlug;
  slug: DepartmentSlug;
  name: string;
  shortName: string;
  description: string;
  headIds: string[];
  updatedAt: string;
}

export interface IdeaSubmission {
  id: string;
  title: string;
  category: string;
  description: string;
  goal: string;
  status: IdeaStatus;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  feedback: string;
  reviewedBy?: string;
  ratingSum?: number;
  ratingCount?: number;
  ratingAvg?: number;
  isFeatured?: boolean;
  featuredAt?: string | null;
  featuredBy?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  archivedBy?: string | null;
  archivedByName?: string | null;
  quickMeta?: IdeaQuickMeta;
  adminEvaluation?: IdeaAdminEvaluation;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaDraft {
  id: string;
  authorId: string;
  title: string;
  category: IdeaCategoryId | '';
  description: string;
  goal: string;
  submitterName?: string;
  domain?: IdeaDomainId | '';
  executionSummary?: string;
  requirements?: IdeaRequirementId[];
  estimatedDuration?: string;
  uniqueValue?: string;
  attachmentsOrNotes?: string;
  synced: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentTask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  departmentId: DepartmentSlug;
  assigneeId: string;
  assigneeName: string;
  dueDate: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgencyAnnouncement {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}

export interface PointsLedgerEntry {
  id: string;
  targetUserId: string;
  targetUserName: string;
  delta: number;
  category: string;
  reason: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  targetId: string;
  targetName: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  link: AppRoute;
  createdAt: string;
}

export interface TierInfo {
  id: string;
  label: string;
  minPoints: number;
  nextPoints: number | null;
  progressPercent: number;
  colorClass: string;
}

export type IdeaFieldType = 'text' | 'textarea' | 'select';

export interface IdeaFormFieldConfig {
  id: 'title' | 'category' | 'description' | 'goal' | string;
  label: string;
  placeholder: string;
  type: IdeaFieldType;
  required: boolean;
  minLength?: number;
  maxLength: number;
  options?: { value: string; label: string }[];
  helperText?: string;
  showInPdf?: boolean;
}

export type LeaveType = 'annual' | 'emergency' | 'sick' | 'other';

export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveRequest {
  id: string;
  uid: string;
  memberName: string;
  memberPhotoURL?: string;
  departmentNames: string[];
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  daysCount: number;
  type: LeaveType;
  reason: string;
  handoverNote: string;
  status: LeaveStatus;
  adminNote: string;
  reviewedBy: string | null;
  reviewedByName?: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ReportStatus = 'draft' | 'published' | 'archived';

export interface AdminReport {
  id: string;
  title: string;
  departmentId: DepartmentSlug | 'all';
  period: string;
  summary: string;
  metrics: string;
  actionItems: string;
  status: ReportStatus;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export type IncidentCategory = 'behavior' | 'performance' | 'attendance' | 'other';
export type IncidentSeverity = 'low' | 'medium' | 'high';
export type IncidentStatus = 'open' | 'reviewed' | 'resolved';

export interface AdminIncident {
  id: string;
  targetUserId: string;
  targetUserName: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  description: string;
  actionTaken: string;
  visibleTo: string[]; // ['executives_only'] | ['all_admins'] | specific uid[]
  status: IncidentStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type MemberReportCategory = 'conduct' | 'harassment' | 'unfairness' | 'technical' | 'other';
export type MemberReportStatus = 'new' | 'reviewing' | 'resolved';

export interface MemberReport {
  id: string;
  subject: string;
  reportedUserId: string;
  reportedUserName: string;
  category: MemberReportCategory;
  details: string;
  isAnonymous: boolean;
  submitterUid: string; // '' when anonymous
  submitterName: string; // 'هوية مخفية' when anonymous
  status: MemberReportStatus;
  executiveNote: string;
  createdAt: string;
  updatedAt: string;
}

export type EventType = 'meeting' | 'shoot' | 'launch' | 'workshop' | 'other';
export type EventRsvpStatus = 'going' | 'declined';

export interface AgencyEvent {
  id: string;
  title: string;
  description: string;
  type: EventType;
  startsAt: string;
  endsAt: string;
  locationOrLink: string;
  targetDepartments: Array<DepartmentSlug | 'all'>;
  goingCount: number;
  declinedCount: number;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventRsvp {
  uid: string;
  displayName: string;
  status: EventRsvpStatus;
  updatedAt: string;
}

export interface DmThread {
  id: string; // [uidA, uidB].sort().join('_')
  participants: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
  lastMessage: string;
  lastMessageBy: string;
  lastMessageAt: string;
  unreadBy: Record<string, number>;
  lastReadAt?: Record<string, string>;
}

export type AvatarAccessoryAnchor =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export interface AvatarAccessoryConfig {
  anchor: AvatarAccessoryAnchor;
  offsetX: number; // % relative to avatar box (-50..50)
  offsetY: number; // % relative to avatar box (-50..50)
  scale: number; // multiplier (0.3..2.0)
  rotation: number; // degrees (-180..180)
}

export interface CustomAvatarAccessory {
  id: string;
  name: string;
  url: string;
  mimeType: 'image/png' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  defaultConfig: AvatarAccessoryConfig;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface DmMessage {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  deliveredTo?: string[];
  readBy?: string[];
  pending?: boolean;
}

