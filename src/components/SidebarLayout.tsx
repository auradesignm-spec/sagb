import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  Camera,
  CheckCheck,
  ClipboardCheck,
  Compass,
  Crown,
  FileBarChart2,
  LayoutDashboard,
  Lightbulb,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquareLock,
  Pencil,
  Shield,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import { LEAVES_CHANGED_EVENT } from '../lib/leaves';
import { notificationTypeLabel } from '../lib/notifications';
import {
  canAccessExecutive,
  canAccessManagement,
  canManagePermissions,
  canUseDm,
  canViewModule,
} from '../lib/permissions';
import {
  canAccessDepartment,
  isAdminUser,
} from '../lib/rbac';
import {
  formatPortalDateTime,
  pickText,
  roleLabel,
  useLang,
  type LangMode,
} from '../lib/i18n';
import type { AppRoute, DepartmentSlug } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { BrandEditModal } from './BrandEditModal';
import { BrandLogo } from './BrandLogo';
import { GuidedTourOverlay } from './GuidedTourOverlay';
import { LanguageToggle } from './LanguageToggle';
import { MemberProfilePreviewModal } from './MemberProfilePreviewModal';
import { ThemeToggle } from './ThemeToggle';
import { hasCompletedTour, markTourCompleted } from '../lib/tour';

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
  department?: DepartmentSlug;
}

const getRouteMeta = (route: AppRoute, lang: LangMode): { title: string; section: string } => {
  const map: Record<AppRoute, { title: string; section: string }> =
    lang === 'en'
      ? {
          dashboard: { title: 'Main Dashboard', section: 'Home' },
          chat: { title: 'Internal Chat', section: 'Comms' },
          messages: { title: 'Direct Messages', section: 'Comms' },
          events: { title: 'Events & Schedule', section: 'Agency' },
          executive: { title: 'Executive Suite', section: 'Executive' },
          'admin-reports': { title: 'Admin Reports', section: 'Admin' },
          'admin-incidents': { title: 'Management Incidents', section: 'Admin' },
          'admin-requests': { title: 'Join Requests', section: 'Admin' },
          'admin-roles': { title: 'Roles & Departments', section: 'Admin' },
          'admin-leaves': { title: 'Leave Requests', section: 'Admin' },
          'admin-points': { title: 'Points & Leaderboard', section: 'Admin' },
          profile: { title: 'Profile', section: 'Account' },
          'dept-management': { title: 'Management Dept', section: 'Departments' },
          'dept-planning': { title: 'Planning Dept', section: 'Departments' },
          'dept-ideas': { title: 'Ideas Dept', section: 'Departments' },
        }
      : {
          dashboard: { title: 'لوحة القيادة الرئيسية', section: 'الرئيسية' },
          chat: { title: 'المحادثات الداخلية', section: 'التواصل' },
          messages: { title: 'الرسائل الخاصة', section: 'التواصل' },
          events: { title: 'الفعاليات والمواعيد', section: 'الوكالة' },
          executive: { title: 'جناح الإدارة العليا', section: 'الإدارة العليا' },
          'admin-reports': { title: 'التقارير الإدارية', section: 'الإدارة' },
          'admin-incidents': { title: 'التنبيهات والمخالفات', section: 'الإدارة' },
          'admin-requests': { title: 'طلبات الانضمام', section: 'الإدارة' },
          'admin-roles': { title: 'إدارة الصلاحيات والأقسام', section: 'الإدارة' },
          'admin-leaves': { title: 'طلبات الإجازة', section: 'الإدارة' },
          'admin-points': { title: 'نظام النقاط والترتيب', section: 'الإدارة' },
          profile: { title: 'الملف الشخصي', section: 'الحساب' },
          'dept-management': { title: 'قسم الإدارة', section: 'الأقسام' },
          'dept-planning': { title: 'قسم التخطيط', section: 'الأقسام' },
          'dept-ideas': { title: 'قسم الأفكار', section: 'الأقسام' },
        };
  return map[route];
};

export const SidebarLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    branding,
    resolvedLogoUrl,
    activeRoute,
    setActiveRoute,
    notifications,
    unreadCount,
    pendingRequestsCount,
    sessionMode,
    markNotificationRead,
    markAllNotificationsRead,
    logout,
    toast,
    clearToast,
    showToast,
  } = usePortal();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [brandEditOpen, setBrandEditOpen] = useState(false);
  const [brandEditFocus, setBrandEditFocus] = useState<'name' | 'logo'>('name');
  const [tourOpen, setTourOpen] = useState(false);
  const [pendingLeavesCount, setPendingLeavesCount] = useState(0);

  const lang = useLang();
  const isEn = lang === 'en';
  const isAdmin = isAdminUser(currentUser);
  const currentUserUid = currentUser?.uid || '';

  // One-shot pending leave count for Admins only (zero global snapshot listeners)
  useEffect(() => {
    if (!isAdmin || sessionMode !== 'firebase') {
      setPendingLeavesCount(0);
      return;
    }
    let cancelled = false;
    const fetchCount = async () => {
      try {
        const snap = await getCountFromServer(
          query(collection(db, 'leave_requests'), where('status', '==', 'pending'))
        );
        if (!cancelled) {
          setPendingLeavesCount(snap.data().count || 0);
        }
      } catch {
        // Ignore gracefully if leave rules are not yet deployed
      }
    };
    void fetchCount();
    const handleChanged = () => {
      void fetchCount();
    };
    window.addEventListener(LEAVES_CHANGED_EVENT, handleChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(LEAVES_CHANGED_EVENT, handleChanged);
    };
  }, [isAdmin, sessionMode]);

  // Auto-start guided tour once for each user upon first approved entry
  useEffect(() => {
    if (!currentUserUid) return;
    if (hasCompletedTour(currentUserUid)) return;
    const timer = window.setTimeout(() => {
      setTourOpen(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [currentUserUid]);

  const handleCloseTour = useCallback(
    (completed: boolean) => {
      setTourOpen(false);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileOpen(false);
      }
      if (currentUserUid) {
        markTourCompleted(currentUserUid);
      }
      if (completed) {
        showToast(
          pickText(
            lang,
            'تم إنهاء الجولة التعريفية. يمكنك إعادتها في أي وقت من زر «جولة» في الأعلى.',
            'Guided tour finished. Replay it anytime from the Tour button above.'
          ),
          'info'
        );
      }
    },
    [currentUserUid, lang, showToast]
  );

  const handleTourNavigateAllowed = useCallback(
    (route: AppRoute) => {
      if (route === 'admin-requests' || route === 'admin-roles' || route === 'admin-leaves') {
        if (!isAdmin) return;
      } else if (route === 'dept-management' && !canAccessDepartment(currentUser, 'management')) {
        return;
      } else if (route === 'dept-planning' && !canAccessDepartment(currentUser, 'planning')) {
        return;
      } else if (route === 'dept-ideas' && !canAccessDepartment(currentUser, 'ideas')) {
        return;
      }
      setActiveRoute(route);
      setTourOpen(false);
      setMobileOpen(false);
      if (currentUserUid) {
        markTourCompleted(currentUserUid);
      }
    },
    [currentUser, currentUserUid, isAdmin, setActiveRoute]
  );

  const openBrandEditor = (focus: 'name' | 'logo') => {
    setBrandEditFocus(focus);
    setBrandEditOpen(true);
    setMobileOpen(false);
  };

  const primaryNav: NavItem[] = [
    { route: 'dashboard', label: pickText(lang, 'لوحة القيادة', 'Dashboard'), icon: LayoutDashboard },
    { route: 'chat', label: pickText(lang, 'المحادثات', 'Chat'), icon: MessageSquare },
    ...(canUseDm(currentUser)
      ? [{ route: 'messages' as AppRoute, label: pickText(lang, 'الرسائل الخاصة', 'Direct Messages'), icon: MessageSquareLock }]
      : []),
    ...(canViewModule(currentUser, 'events')
      ? [{ route: 'events' as AppRoute, label: pickText(lang, 'الفعاليات', 'Events'), icon: Calendar }]
      : []),
    { route: 'profile', label: pickText(lang, 'الملف الشخصي', 'Profile'), icon: UserRound },
  ];

  const adminNav: NavItem[] = [
    ...(canAccessExecutive(currentUser)
      ? [{ route: 'executive' as AppRoute, label: pickText(lang, 'الإدارة العليا', 'Executive Suite'), icon: Crown, adminOnly: true }]
      : []),
    ...(canViewModule(currentUser, 'reports')
      ? [{ route: 'admin-reports' as AppRoute, label: pickText(lang, 'التقارير الإدارية', 'Admin Reports'), icon: FileBarChart2 }]
      : []),
    ...(isAdmin || canViewModule(currentUser, 'adminAlerts')
      ? [{ route: 'admin-incidents' as AppRoute, label: pickText(lang, 'التنبيهات والمخالفات', 'Incidents'), icon: AlertTriangle }]
      : []),
    { route: 'admin-requests', label: pickText(lang, 'طلبات الانضمام', 'Join Requests'), icon: UserPlus, adminOnly: true },
    { route: 'admin-leaves', label: pickText(lang, 'طلبات الإجازة', 'Leave Requests'), icon: ClipboardCheck, adminOnly: true },
    ...(canManagePermissions(currentUser)
      ? [{ route: 'admin-roles' as AppRoute, label: pickText(lang, 'الصلاحيات والأقسام', 'Roles & Depts'), icon: Shield, adminOnly: true }]
      : []),
    { route: 'admin-points', label: pickText(lang, 'النقاط والترتيب', 'Points & Rank'), icon: Award },
  ];

  const departmentNav: NavItem[] = [
    { route: 'dept-management', label: pickText(lang, 'قسم الإدارة', 'Management'), icon: Building2, department: 'management' },
    { route: 'dept-planning', label: pickText(lang, 'قسم التخطيط', 'Planning'), icon: CalendarClock, department: 'planning' },
    { route: 'dept-ideas', label: pickText(lang, 'قسم الأفكار', 'Ideas'), icon: Lightbulb, department: 'ideas' },
  ];

  const handleSelectRoute = (route: AppRoute, locked: boolean) => {
    if (locked) return;
    setActiveRoute(route);
    setMobileOpen(false);
    setNotifOpen(false);
  };

  const renderSidebarContent = () => (
    <div
      className={`flex flex-col h-full bg-[#0F0F13] ${
        isEn ? 'border-r' : 'border-l'
      } border-white/[0.08]`}
    >
      {/* Brand */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.08] shrink-0">
        {isAdmin ? (
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => openBrandEditor('logo')}
              title={pickText(lang, 'تغيير صورة الشعار', 'Change logo image')}
              aria-label={pickText(lang, 'تغيير صورة الشعار', 'Change logo image')}
              className="relative group rounded-lg shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#630404]/60"
            >
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="sm"
                className="transition-transform duration-150 group-hover:scale-105"
              />
              <span
                data-theme-static="dark"
                className="absolute inset-0 rounded-lg bg-black/60 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 flex items-center justify-center"
              >
                <Camera className="w-3.5 h-3.5 text-white" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => openBrandEditor('name')}
              title={pickText(lang, 'تعديل اسم الموقع', 'Edit site name')}
              aria-label={pickText(lang, 'تعديل اسم الموقع', 'Edit site name')}
              className="group inline-flex items-center gap-1.5 min-w-0 px-2 py-1 rounded-lg border border-transparent hover:border-[#630404]/40 hover:bg-white/[0.05] transition-all duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#630404]/60"
            >
              <span className="text-lg font-extrabold tracking-wide whitespace-nowrap truncate text-white">
                {branding.siteName}
              </span>
              <Pencil className="w-3.5 h-3.5 text-[#8A0B0B] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 shrink-0" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleSelectRoute('dashboard', false)}
            className="flex items-center gap-3 px-1 cursor-pointer min-w-0"
          >
            <BrandLogo
              logoUrl={resolvedLogoUrl}
              logoMark={branding.logoMark}
              siteName={branding.siteName}
              size="sm"
            />
            <span className="text-lg font-extrabold tracking-wide whitespace-nowrap truncate">
              {branding.siteName}
            </span>
          </button>
        )}
        <button
          type="button"
          aria-label={pickText(lang, 'إغلاق القائمة', 'Close menu')}
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-[#A1A1AA] hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav aria-label={pickText(lang, 'التنقل الرئيسي', 'Main navigation')} className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div className="space-y-1">
          <div className="px-3 mb-2 text-xs font-semibold text-zinc-500">
            {pickText(lang, 'عام', 'General')}
          </div>
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.route;
            return (
              <motion.button
                key={item.route}
                type="button"
                data-tour-id={`tour-${item.route}`}
                whileHover={{ x: isEn ? 3 : -3 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => handleSelectRoute(item.route, false)}
                className={`group relative isolate w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'sagb-on-red'
                    : 'text-[var(--text)] opacity-75 hover:opacity-100 hover:bg-[var(--hover-bg)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 z-0 block rounded-xl sagb-pill-red"
                  />
                )}
                <Icon
                  className={`relative z-10 w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                    active ? 'text-white' : 'text-[#630404]'
                  }`}
                />
                <span className={`relative z-10 ${active ? 'text-white' : ''}`}>{item.label}</span>
              </motion.button>
            );
          })}
        </div>

        <div className="space-y-1">
          <div
            data-tour-id="tour-group-leadership"
            className="px-3 mb-2 text-xs font-semibold text-zinc-500"
          >
            {pickText(lang, 'القيادة والتقييم', 'Leadership')}
          </div>
          {adminNav.map((item) => {
            const locked = Boolean(item.adminOnly && !isAdmin);
            const Icon = item.icon;
            const active = activeRoute === item.route;
            if (locked) return null;
            return (
              <motion.button
                key={item.route}
                type="button"
                data-tour-id={`tour-${item.route}`}
                whileHover={{ x: isEn ? 3 : -3 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => handleSelectRoute(item.route, false)}
                className={`group relative isolate w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'sagb-on-red'
                    : 'text-[var(--text)] opacity-75 hover:opacity-100 hover:bg-[var(--hover-bg)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 z-0 block rounded-xl sagb-pill-red"
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      active ? 'text-white' : 'text-[#630404]'
                    }`}
                  />
                  <span className={active ? 'text-white' : ''}>{item.label}</span>
                </span>
                {item.route === 'admin-requests' && pendingRequestsCount > 0 && (
                  <span className="relative z-10 sagb-badge-white min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#0A0A0A] font-mono text-[11px] font-extrabold flex items-center justify-center tabular-nums shadow-sm sagb-pulse-dot">
                    {pendingRequestsCount}
                  </span>
                )}
                {item.route === 'admin-leaves' && pendingLeavesCount > 0 && (
                  <span className="relative z-10 sagb-badge-white min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#0A0A0A] font-mono text-[11px] font-extrabold flex items-center justify-center tabular-nums shadow-sm sagb-pulse-dot">
                    {pendingLeavesCount}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        <div className="space-y-1">
          <div className="px-3 mb-2 text-xs font-semibold text-zinc-500">
            {pickText(lang, 'الأقسام', 'Departments')}
          </div>
          {departmentNav.map((item) => {
            const allowed =
              item.department === 'management'
                ? canAccessManagement(currentUser)
                : item.department
                ? canAccessDepartment(currentUser, item.department)
                : true;
            const Icon = item.icon;
            const active = activeRoute === item.route;
            return (
              <motion.button
                key={item.route}
                type="button"
                data-tour-id={`tour-${item.route}`}
                disabled={!allowed}
                whileHover={allowed ? { x: isEn ? 3 : -3 } : undefined}
                whileTap={allowed ? { scale: 0.97 } : undefined}
                onClick={() => handleSelectRoute(item.route, !allowed)}
                className={`group relative isolate w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
                  !allowed
                    ? 'text-[var(--text)] opacity-40 cursor-not-allowed'
                    : active
                    ? 'sagb-on-red cursor-pointer'
                    : 'text-[var(--text)] opacity-75 hover:opacity-100 hover:bg-[var(--hover-bg)] cursor-pointer'
                }`}
              >
                {active && allowed && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 z-0 block rounded-xl sagb-pill-red"
                  />
                )}
                <span className="relative z-10 flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                      allowed ? 'group-hover:scale-110' : ''
                    } ${!allowed ? 'text-zinc-500' : active ? 'text-white' : 'text-[#630404]'}`}
                  />
                  <span className={active && allowed ? 'text-white' : ''}>{item.label}</span>
                </span>
                {!allowed && (
                  <Lock
                    className="relative z-10 w-3.5 h-3.5 text-zinc-500 shrink-0"
                    aria-label={pickText(lang, 'قسم مقفل', 'Locked department')}
                  />
                )}
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Language, Theme Toggles & Current User Footer */}
      <div className="p-3 border-t border-white/[0.08] shrink-0 space-y-2">
        <LanguageToggle variant="sidebar" />
        <ThemeToggle variant="sidebar" />
        {currentUser && (
          <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#14141A]">
            <button
              type="button"
              onClick={() => handleSelectRoute('profile', false)}
              className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                isEn ? 'text-left' : 'text-right'
              } cursor-pointer`}
            >
              <AvatarWithFlame
                member={currentUser}
                name={currentUser.displayName}
                src={currentUser.photoURL}
                uid={currentUser.uid}
                disablePreview
                showFlameChip={false}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-sm font-bold text-white leading-relaxed py-0.5 truncate">
                  {currentUser.displayName}
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <MaroonBadgeStrip member={currentUser} maxBadges={1} compact />
                  <span className="text-xs font-mono tabular-nums text-zinc-300 shrink-0">
                    {currentUser.points}
                  </span>
                </div>
              </div>
            </button>
            <button
              type="button"
              aria-label={pickText(lang, 'تسجيل الخروج', 'Sign out')}
              title={pickText(lang, 'تسجيل الخروج', 'Sign out')}
              onClick={() => void logout()}
              className="sagb-act-logout p-2 rounded-lg text-zinc-400 hover:text-[#8A0B0B] hover:bg-white/[0.05] transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const meta = getRouteMeta(activeRoute, lang);

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="min-h-screen max-w-full overflow-x-clip bg-[#070709] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 z-30 h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden no-print"
            />
            <motion.aside
              initial={{ x: isEn ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isEn ? '-100%' : '100%' }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className={`fixed inset-y-0 ${isEn ? 'left-0' : 'right-0'} z-50 w-[272px] lg:hidden no-print`}
            >
              {renderSidebarContent()}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-[#070709]/85 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label={pickText(lang, 'فتح القائمة', 'Open menu')}
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="text-zinc-500 hidden sm:inline whitespace-nowrap">{meta.section}</span>
              <span className="text-zinc-600 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-bold text-white leading-relaxed py-0.5 truncate whitespace-nowrap">{meta.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 relative">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setNotifOpen(false);
                setTourOpen(true);
              }}
              aria-label={pickText(lang, 'بدء الجولة التعريفية', 'Start guided tour')}
              title={pickText(lang, 'جولة تعريفية بالأقسام', 'Guided portal tour')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/[0.14] bg-[#14141A] text-white hover:border-[#8A0B0B] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="w-4 h-4 text-[#8A0B0B] shrink-0" />
              <span className="hidden sm:inline">{pickText(lang, 'جولة تعريفية', 'Tour')}</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.06, y: -1 }}
              whileTap={{ scale: 0.94 }}
              aria-label={pickText(
                lang,
                `الإشعارات (${unreadCount} غير مقروءة)`,
                `Notifications (${unreadCount} unread)`
              )}
              onClick={() => setNotifOpen((prev) => !prev)}
              className="sagb-btn-white sagb-bell-hover relative p-2.5 rounded-xl cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#630404]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-[19px] h-[19px] px-1 rounded-full bg-[#630404] text-white font-mono text-[10px] font-extrabold flex items-center justify-center tabular-nums sagb-pulse-dot shadow-md">
                  {unreadCount}
                </span>
              )}
            </motion.button>

            <AnimatePresence>
              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.16 }}
                    className={`absolute ${
                      isEn ? 'right-0' : 'left-0'
                    } top-12 z-40 w-[min(330px,calc(100vw-2rem))] sm:w-[360px] max-h-[440px] flex flex-col bg-[#14141A] border border-white/[0.12] rounded-xl shadow-2xl overflow-hidden`}
                  >
                    <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-white">
                        {pickText(lang, 'الإشعارات', 'Notifications')}
                      </h2>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotificationsRead()}
                          className="inline-flex items-center gap-1 text-xs text-[#8A0B0B] hover:text-red-300 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>{pickText(lang, 'تحديد الكل كمقروء', 'Mark all read')}</span>
                        </button>
                      )}
                    </div>
                    <div className="overflow-y-auto divide-y divide-white/[0.06]">
                      {notifications.length === 0 ? (
                        <div className="p-8 text-center text-sm text-[#A1A1AA]">
                          {pickText(lang, 'لا توجد إشعارات جديدة حالياً.', 'No new notifications right now.')}
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              void markNotificationRead(n.id);
                              setActiveRoute(n.link);
                              setNotifOpen(false);
                            }}
                            className={`w-full ${isEn ? 'text-left' : 'text-right'} p-4 transition-colors cursor-pointer hover:bg-white/[0.03] ${
                              !n.read ? 'bg-[#630404]/[0.05]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] mb-1">
                              <span className={!n.read ? 'text-[#8A0B0B] font-semibold' : ''}>
                                {notificationTypeLabel(n.type, lang)}
                              </span>
                              <span className="tabular-nums">{formatPortalDateTime(n.createdAt, lang)}</span>
                            </div>
                            <div className="text-sm font-bold text-white mb-0.5">{n.title}</div>
                            <p className="text-xs text-[#A1A1AA] leading-relaxed">{n.message}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 min-w-0 px-3 sm:px-8 py-4 sm:py-8 max-w-[1380px] w-full mx-auto overflow-x-clip">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRoute}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            className={`fixed bottom-6 ${isEn ? 'right-6' : 'left-6'} z-50 no-print`}
          >
            <div
              role="status"
              className={`max-w-[calc(100vw-2rem)] px-4 py-3 rounded-lg border text-sm font-semibold shadow-2xl flex items-center gap-3 ${
                toast.tone === 'error'
                  ? 'bg-[#220B0E] border-red-500/40 text-red-200'
                  : toast.tone === 'info'
                  ? 'bg-[#14141A] border-white/[0.14] text-zinc-100'
                  : 'bg-[#0C1F17] border-emerald-500/35 text-emerald-200'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                aria-label={pickText(lang, 'إغلاق التنبيه', 'Dismiss alert')}
                onClick={clearToast}
                className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isAdmin && (
        <BrandEditModal
          open={brandEditOpen}
          initialFocus={brandEditFocus}
          onClose={() => setBrandEditOpen(false)}
        />
      )}

      <GuidedTourOverlay
        open={tourOpen}
        currentUser={currentUser}
        activeRoute={activeRoute}
        onClose={handleCloseTour}
        onNavigateAllowed={handleTourNavigateAllowed}
        onRequestMobileSidebar={setMobileOpen}
      />

      <MemberProfilePreviewModal onNavigate={setActiveRoute} />
    </div>
  );
};
