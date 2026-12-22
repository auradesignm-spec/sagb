import { canAccessDepartment, isAdminUser } from './rbac.ts';
import type { AppRoute, DepartmentSlug, MemberProfile } from '../types/sagb.ts';

export type TourAccessRule =
  | { type: 'all' }
  | { type: 'admin' }
  | { type: 'department'; department: DepartmentSlug };

export interface BilingualText {
  ar: string;
  en: string;
}

export interface TourStepDefinition {
  id: string;
  route: AppRoute;
  targetId: string;
  fallbackTargetId?: string;
  sectionLabel: BilingualText;
  title: BilingualText;
  why: BilingualText;
  whatHappens: [BilingualText, BilingualText, BilingualText];
  accessRule: TourAccessRule;
  accessRequirement: BilingualText;
}

export interface TourStepAccessInfo {
  allowed: boolean;
  statusText: BilingualText;
  requirementText: BilingualText;
}

export const TOUR_STEPS: TourStepDefinition[] = [
  {
    id: 'dashboard',
    route: 'dashboard',
    targetId: 'tour-dashboard',
    sectionLabel: { ar: 'عام', en: 'General' },
    title: { ar: 'لوحة القيادة الرئيسية', en: 'Main Leadership Dashboard' },
    why: {
      ar: 'تجمع لك نبض الوكالة وأهم المؤشرات في شاشة واحدة فور دخولك لتبدأ عملك بوضوح.',
      en: 'Brings agency pulse and core metrics together in one view so you can start each day with clarity.',
    },
    whatHappens: [
      {
        ar: 'متابعة عدد الأعضاء والأفكار ومجموع النقاط الممنوحة ورتبتك الحالية.',
        en: 'Track active members, total ideas, awarded points, and your current rank.',
      },
      {
        ar: 'الوصول السريع إلى الأقسام المصرح لك بدخولها والمهام اليومية.',
        en: 'Jump quickly into your authorized departments and daily quests.',
      },
      {
        ar: 'الاطلاع على متصدري النقاط وآخر الإعلانات والتنبيهات المهمة.',
        en: 'View top leaderboard members and recent agency announcements.',
      },
    ],
    accessRule: { type: 'all' },
    accessRequirement: { ar: 'متاح لجميع الأعضاء المعتمدين', en: 'Available to all approved members' },
  },
  {
    id: 'chat',
    route: 'chat',
    targetId: 'tour-chat',
    sectionLabel: { ar: 'التواصل', en: 'Communication' },
    title: { ar: 'المحادثات الداخلية', en: 'Internal Team Chat' },
    why: {
      ar: 'يبقي التواصل الرسمي وتنسيق الحملات داخل قنوات منظمة بدلاً من تشتت الرسائل خارجياً.',
      en: 'Keeps official communication and campaign coordination organized inside dedicated channels.',
    },
    whatHappens: [
      {
        ar: 'قناة عامة لجميع الأعضاء بالإضافة إلى قنوات خاصة بكل قسم حسب صلاحياتك.',
        en: 'A general channel for everyone plus private channels per department based on your access.',
      },
      {
        ar: 'مشاركة الرسائل النصية والوسائط والروابط والملاحظات الصوتية والملصقات.',
        en: 'Share text messages, media, links, voice notes, and agency stickers.',
      },
      {
        ar: 'تنظيم وإدارة القنوات من قِبل الإدارة ومديري الأقسام لضمان تركيز النقاش.',
        en: 'Channel policies and moderation managed by admins and department heads.',
      },
    ],
    accessRule: { type: 'all' },
    accessRequirement: { ar: 'القناة العامة متاحة للجميع، وقنوات الأقسام حسب عضويتك', en: 'General is open to all; dept channels follow membership' },
  },
  {
    id: 'profile',
    route: 'profile',
    targetId: 'tour-profile',
    sectionLabel: { ar: 'الحساب', en: 'Account' },
    title: { ar: 'الملف الشخصي', en: 'Your Profile' },
    why: {
      ar: 'مساحتك الخاصة لمراجعة بيانات حسابك ورتبتك والأقسام المفتوحة لك وسجل نقاطك.',
      en: 'Your personal space to manage account info, view your tier, assigned departments, and points history.',
    },
    whatHappens: [
      {
        ar: 'تحديث الاسم الكامل وصورة الحساب وأرقام التواصل الخاصة بك.',
        en: 'Update your full name, avatar, and private contact numbers.',
      },
      {
        ar: 'متابعة التقدم نحو الرتبة التالية واستعراض الإنجازات المكتسبة.',
        en: 'Track progress toward the next rank tier and view earned achievements.',
      },
      {
        ar: 'مراجعة الأقسام التي يمكنك قراءتها أو الكتابة فيها وسجل النقاط الممنوحة لك.',
        en: 'Review departments you can view or edit and inspect your personal points ledger.',
      },
    ],
    accessRule: { type: 'all' },
    accessRequirement: { ar: 'متاح لكل عضو لعرض بياناته الخاصة', en: 'Available to every member for their own profile' },
  },
  {
    id: 'admin-requests',
    route: 'admin-requests',
    targetId: 'tour-admin-requests',
    fallbackTargetId: 'tour-group-leadership',
    sectionLabel: { ar: 'القيادة والتقييم', en: 'Leadership' },
    title: { ar: 'طلبات الانضمام', en: 'Join Requests' },
    why: {
      ar: 'بوابة الأمان الأولى لاعتماد الأعضاء الجدد والتحقق من هويتهم قبل دخول البوابة الداخلية.',
      en: 'The primary security gate for reviewing and verifying new members before granting portal access.',
    },
    whatHappens: [
      {
        ar: 'استعراض طلبات التسجيل المعلّقة وبيانات المتقدمين والأقسام المطلوبة.',
        en: 'Inspect pending registrations, applicant profiles, and requested departments.',
      },
      {
        ar: 'قبول الطلب مع تحديد الرتبة والأقسام المصرح بها والنقاط الابتدائية، أو رفضه مع ملاحظة.',
        en: 'Approve with role, authorized departments, and starting points, or decline with feedback.',
      },
      {
        ar: 'تفعيل حساب العضو فورياً وإرسال إشعار بالقرار لتسريع انضمام الفريق.',
        en: 'Activate approved members instantly and dispatch notification updates.',
      },
    ],
    accessRule: { type: 'admin' },
    accessRequirement: { ar: 'مقتصر على الإدارة العليا (الأدمن) فقط', en: 'Restricted to agency Admins only' },
  },
  {
    id: 'admin-roles',
    route: 'admin-roles',
    targetId: 'tour-admin-roles',
    fallbackTargetId: 'tour-group-leadership',
    sectionLabel: { ar: 'القيادة والتقييم', en: 'Leadership' },
    title: { ar: 'إدارة الصلاحيات والأقسام', en: 'Roles & Department Access' },
    why: {
      ar: 'يضمن حصول كل عضو على الصلاحية الدقيقة التي يحتاجها فقط دون تعريض أقسام أخرى.',
      en: 'Ensures every member holds only the exact access needed without exposing other departments.',
    },
    whatHappens: [
      {
        ar: 'توزيع الأعضاء بين الأقسام بالسحب والإفلات وتحديث صلاحيات الكتابة.',
        en: 'Assign members across departments via drag-and-drop and toggle write permissions.',
      },
      {
        ar: 'ترقية مديري الأقسام (بحد أقصى مديرين لكل قسم) أو تعديل بيانات الأعضاء.',
        en: 'Promote department heads (up to two per department) or edit member details.',
      },
      {
        ar: 'حفظ سجل تدقيق رسمي يوثّق كل تعديل في الصلاحيات والأدوار.',
        en: 'Record every role and permission change inside the official audit log.',
      },
    ],
    accessRule: { type: 'admin' },
    accessRequirement: { ar: 'مقتصر على الإدارة العليا (الأدمن) فقط', en: 'Restricted to agency Admins only' },
  },
  {
    id: 'admin-points',
    route: 'admin-points',
    targetId: 'tour-admin-points',
    sectionLabel: { ar: 'القيادة والتقييم', en: 'Leadership' },
    title: { ar: 'نظام النقاط والترتيب', en: 'Points & Leaderboard' },
    why: {
      ar: 'يحفّز الأداء الإبداعي والالتزام عبر نظام نقاط شفاف ورتب تصاعدية واضحة للجميع.',
      en: 'Rewards creativity and delivery through a transparent points system and rank ladder.',
    },
    whatHappens: [
      {
        ar: 'استعراض لوحة المتصدرين وترتيب الأعضاء حسب مجموع النقاط الموثّقة.',
        en: 'Explore the leaderboard ranked by verified total points.',
      },
      {
        ar: 'عرض سجل النقاط الممنوحة أو المخصومة مع السبب والتصنيف الرسمي.',
        en: 'Inspect logged point awards and deductions with official reasons and categories.',
      },
      {
        ar: 'إمكانية منح أو تعديل النقاط متاحة للإدارة العليا (الأدمن) مع توثيق فوري.',
        en: 'Admins can award or adjust points with immediate ledger documentation.',
      },
    ],
    accessRule: { type: 'all' },
    accessRequirement: { ar: 'المشاهدة متاحة للجميع · منح النقاط للأدمن فقط', en: 'Viewable by all · awarding restricted to Admins' },
  },
  {
    id: 'dept-management',
    route: 'dept-management',
    targetId: 'tour-dept-management',
    sectionLabel: { ar: 'الأقسام', en: 'Departments' },
    title: { ar: 'قسم الإدارة', en: 'Management Department' },
    why: {
      ar: 'مركز التوجيه الداخلي لإصدار القرارات الرسمية والإعلانات ومتابعة التزامات الوكالة.',
      en: 'The internal leadership hub for issuing official decisions, announcements, and agency oversight.',
    },
    whatHappens: [
      {
        ar: 'نشر الإعلانات والتعميمات الرسمية التي تصل مباشرة إلى جميع أعضاء البوابة.',
        en: 'Publish official announcements broadcast across the entire portal.',
      },
      {
        ar: 'متابعة مؤشرات النشاط العام وملخص الأداء عبر الأقسام والفرق.',
        en: 'Monitor agency-wide activity metrics and cross-department summaries.',
      },
      {
        ar: 'مراجعة سجل التدقيق والقرارات الإدارية الخاصة بأعضاء القسم والإدارة.',
        en: 'Review administrative updates and audit logs reserved for authorized staff.',
      },
    ],
    accessRule: { type: 'department', department: 'management' },
    accessRequirement: { ar: 'متاح لأعضاء قسم الإدارة والأدمن فقط', en: 'Restricted to Management Dept members and Admins' },
  },
  {
    id: 'dept-planning',
    route: 'dept-planning',
    targetId: 'tour-dept-planning',
    sectionLabel: { ar: 'الأقسام', en: 'Departments' },
    title: { ar: 'قسم التخطيط', en: 'Planning Department' },
    why: {
      ar: 'يحوّل الأفكار المعتمدة إلى خطط عمل ومهام واضحة بمواعيد تسليم ومسؤولين محددين.',
      en: 'Turns approved ideas into structured execution plans with clear owners and due dates.',
    },
    whatHappens: [
      {
        ar: 'إنشاء وتكليف المهام للأعضاء مع تحديد الأولوية وتاريخ الاستحقاق.',
        en: 'Create and assign tasks with priority levels and target deadlines.',
      },
      {
        ar: 'تحديث حالات التنفيذ ومتابعة سير العمل من البدء وحتى التسليم.',
        en: 'Update task statuses and track progress from kickoff to delivery.',
      },
      {
        ar: 'تنسيق الجداول الزمنية للحملات بين أعضاء فريق التخطيط والقيادة.',
        en: 'Coordinate campaign timelines across planning team members and leads.',
      },
    ],
    accessRule: { type: 'department', department: 'planning' },
    accessRequirement: { ar: 'متاح لأعضاء قسم التخطيط والأدمن فقط', en: 'Restricted to Planning Dept members and Admins' },
  },
  {
    id: 'dept-ideas',
    route: 'dept-ideas',
    targetId: 'tour-dept-ideas',
    sectionLabel: { ar: 'الأقسام', en: 'Departments' },
    title: { ar: 'قسم الأفكار', en: 'Ideas Department' },
    why: {
      ar: 'المعمل الإبداعي للوكالة لطرح الأفكار وتقييمها جماعياً وتوثيق أفضلها لتنفيذ الحملات.',
      en: 'The agency creative lab for pitching, scoring, and curating campaign-ready ideas.',
    },
    whatHappens: [
      {
        ar: 'اقتراح أفكار جديدة ضمن 4 تصنيفات: تسويقية، ترفيهية، إعلانية، وتعليمية.',
        en: 'Submit ideas across 4 categories: Marketing, Entertainment, Advertising, and Educational.',
      },
      {
        ar: 'تقييم الأفكار من 1 إلى 10 ومراجعتها مع ملاحظات مديري القسم.',
        en: 'Score ideas from 1 to 10 and review feedback from department leads.',
      },
      {
        ar: 'تمييز الأفكار الأفضل وتصدير تقارير PDF عربية جاهزة للطباعة والعرض.',
        en: 'Feature standout ideas and export print-ready Arabic PDF reports.',
      },
    ],
    accessRule: { type: 'department', department: 'ideas' },
    accessRequirement: { ar: 'متاح لأعضاء قسم الأفكار والأدمن فقط', en: 'Restricted to Ideas Dept members and Admins' },
  },
];

export function getTourStepAccess(
  step: TourStepDefinition,
  user: MemberProfile | null
): TourStepAccessInfo {
  const isAdmin = isAdminUser(user);
  let allowed = false;

  if (step.accessRule.type === 'all') {
    allowed = Boolean(user);
  } else if (step.accessRule.type === 'admin') {
    allowed = isAdmin;
  } else {
    allowed = canAccessDepartment(user, step.accessRule.department);
  }

  return {
    allowed,
    statusText: allowed
      ? { ar: 'متاح لحسابك الآن', en: 'Available to your account' }
      : { ar: 'للاطلاع فقط · خارج صلاحياتك حالياً', en: 'Overview only · locked for your role' },
    requirementText: step.accessRequirement,
  };
}

export function getTourStorageKey(uid: string): string {
  return `sagb_portal_tour_v1:${uid}`;
}

export function hasCompletedTour(uid: string): boolean {
  if (typeof window === 'undefined' || !uid) return true;
  try {
    return window.localStorage.getItem(getTourStorageKey(uid)) === 'done';
  } catch {
    return false;
  }
}

export function markTourCompleted(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(getTourStorageKey(uid), 'done');
  } catch {
    // Ignore storage quota errors
  }
}
