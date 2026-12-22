import type {
  DepartmentSlug,
  MemberProfile,
  ModuleAccess,
  PermissionModule,
  UserPermissions,
  UserRole,
} from '../types/sagb';

export type PermissionSubject = Pick<
  MemberProfile,
  'role' | 'departmentIds' | 'headDepartmentIds'
> & {
  email?: string | null;
  assignedDepartments?: DepartmentSlug[];
  permissions?: UserPermissions;
};

const VALID_ACCESS_VALUES: ReadonlySet<string> = new Set(['none', 'view', 'edit']);

export const PRIMARY_ADMIN_EMAILS = [
  'auradesignm@gmail.com',
  'mysteriousblackbearblake@gmail.com',
  'ceosagb@gmail.com',
] as const;

export function isPrimaryAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return PRIMARY_ADMIN_EMAILS.some((e) => e.trim().toLowerCase() === normalized);
}

/**
 * Legacy helper retained for type compatibility.
 * Note: Under the 3-tier access matrix, Executive Suite and Permissions
 * are strictly reserved for Global Admins (`isAdmin(user)`).
 */
export function isExecutive(
  user: Pick<MemberProfile, 'role'> | null | undefined
): boolean {
  return user?.role === 'executive';
}

/**
 * Returns true ONLY for Global Admins:
 * - Server-verified `role === 'admin'` OR
 * - Email matching one of the exact 3 primary admin emails (lowercase/trimmed).
 * Note: A Global Admin may ALSO be assigned as a department head via `headDepartmentIds`
 * without ever losing `admin` privileges.
 */
export function isAdmin(
  user: (Pick<MemberProfile, 'role'> & { email?: string | null }) | null | undefined
): boolean {
  if (!user) return false;
  return user.role === 'admin' || isPrimaryAdminEmail(user.email);
}

/**
 * Returns true for Top Management (strictly Global Admins under the 3-tier matrix).
 */
export function isTopManagement(
  user: (Pick<MemberProfile, 'role'> & { email?: string | null }) | null | undefined
): boolean {
  return isAdmin(user);
}

/**
 * Strictly Admins ONLY: Executive Suite (`/executive`).
 */
export function canAccessExecutive(
  user: (Pick<MemberProfile, 'role'> & { email?: string | null }) | null | undefined
): boolean {
  return isAdmin(user);
}

/**
 * Strictly Admins ONLY: Permissions & Roles Management (`/admin/permissions` / `admin-roles`).
 */
export function canManagePermissions(
  user: (Pick<MemberProfile, 'role'> & { email?: string | null }) | null | undefined
): boolean {
  return isAdmin(user);
}

/**
 * Returns true if the role carries department-manager privileges within assigned departments.
 * Supports both new roles ('department_head', 'deputy_head') and legacy 'head'.
 */
export function isDepartmentManagerRole(role: UserRole | undefined | null): boolean {
  return role === 'department_head' || role === 'deputy_head' || role === 'head';
}

/**
 * Management Section (`management`):
 * Granted to Global Admins AND Department Heads / Deputies.
 * Strictly denied to regular members.
 */
export function canAccessManagement(
  user: (Pick<MemberProfile, 'role'> & { email?: string | null }) | null | undefined
): boolean {
  if (!user) return false;
  return isAdmin(user) || isDepartmentManagerRole(user.role);
}

/**
 * Resolves the union of departments assigned to a user across both
 * `assignedDepartments` (new canonical field) and legacy `departmentIds` / `headDepartmentIds`.
 */
export function getAssignedDepartments(
  user: Partial<PermissionSubject> | null | undefined
): DepartmentSlug[] {
  if (!user) return [];
  const merged = new Set<DepartmentSlug>();
  if (Array.isArray(user.assignedDepartments)) {
    for (const d of user.assignedDepartments) merged.add(d);
  }
  if (Array.isArray(user.departmentIds)) {
    for (const d of user.departmentIds) merged.add(d);
  }
  if (Array.isArray(user.headDepartmentIds)) {
    for (const d of user.headDepartmentIds) merged.add(d);
  }
  return Array.from(merged);
}

/**
 * Sanitizes a raw permissions object into a clean UserPermissions map
 * containing only valid enum/boolean values.
 */
export function sanitizePermissionsOverride(raw: unknown): UserPermissions {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: UserPermissions = {};

  for (const key of ['ideas', 'planning', 'reports', 'adminAlerts', 'events'] as const) {
    const val = src[key];
    if (typeof val === 'string' && VALID_ACCESS_VALUES.has(val)) {
      out[key] = val as ModuleAccess;
    }
  }
  for (const flag of ['dm', 'canExportPdf', 'canApproveLeaves'] as const) {
    if (typeof src[flag] === 'boolean') {
      out[flag] = src[flag] as boolean;
    }
  }
  return out;
}

/**
 * Resolves granular module access strictly honoring precedence:
 * 1. Global `admin` -> 'edit' (full access across all modules)
 * 2. Explicit per-user `permissions[module]` override (subordinate; never unlocks /executive or /admin/permissions)
 * 3. Fallback to department role within `assignedDepartments`
 */
export function getModuleAccess(
  user: Partial<PermissionSubject> | null | undefined,
  module: PermissionModule
): ModuleAccess {
  if (!user) return 'none';
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return 'edit';

  const override = user.permissions?.[module];
  if (override === 'none' || override === 'view' || override === 'edit') {
    return override;
  }

  const assigned = getAssignedDepartments(user);
  const isMgr = isDepartmentManagerRole(user.role);

  switch (module) {
    case 'ideas':
      if (isMgr && assigned.includes('ideas')) return 'edit';
      if (assigned.includes('ideas')) return 'edit';
      return 'none';
    case 'planning':
      if (isMgr && assigned.includes('planning')) return 'edit';
      if (assigned.includes('planning')) return 'view';
      return 'none';
    case 'reports':
      if (isMgr) return 'view';
      return 'none';
    case 'adminAlerts':
      if (isMgr) return 'view';
      return 'none';
    case 'events':
      return 'view';
  }
}

export function canViewModule(
  user: Partial<PermissionSubject> | null | undefined,
  module: PermissionModule
): boolean {
  const access = getModuleAccess(user, module);
  return access === 'view' || access === 'edit';
}

export function canEditModule(
  user: Partial<PermissionSubject> | null | undefined,
  module: PermissionModule
): boolean {
  return getModuleAccess(user, module) === 'edit';
}

export function canUseDm(
  user: Partial<PermissionSubject> | null | undefined
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return true;
  if (typeof user.permissions?.dm === 'boolean') return user.permissions.dm;
  return true;
}

export function canApproveLeaves(
  user: Partial<PermissionSubject> | null | undefined
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return true;
  return user.permissions?.canApproveLeaves === true;
}

export function canExportPdfPermission(
  user: Partial<PermissionSubject> | null | undefined
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return true;
  if (typeof user.permissions?.canExportPdf === 'boolean') {
    return user.permissions.canExportPdf;
  }
  return canManageDepartment(user, 'ideas');
}

/**
 * Checks whether a user can enter/view a given department under the 3-tier matrix:
 * - Global Admins (`admin`) -> ALL departments
 * - `management` -> Admins + Department Heads / Deputies ONLY (regular members DENIED)
 * - Operational departments (`ideas`, `planning`) -> explicit override if present, else assignedDepartments
 */
export function canAccessDepartment(
  user: Partial<PermissionSubject> | null | undefined,
  deptId: DepartmentSlug
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return true;

  if (deptId === 'management') {
    return canAccessManagement(user as Pick<MemberProfile, 'role'> & { email?: string | null });
  }
  if (deptId === 'ideas' && user.permissions?.ideas !== undefined) {
    return user.permissions.ideas !== 'none';
  }
  if (deptId === 'planning' && user.permissions?.planning !== undefined) {
    return user.permissions.planning !== 'none';
  }
  return getAssignedDepartments(user).includes(deptId);
}

/**
 * Checks whether a user holds full department-manager permissions for `deptId`:
 * - Global `admin` (all departments — including departments where they are explicitly assigned as head)
 * - `management`: `department_head` / `deputy_head` / legacy `head`
 * - Explicit `permissions[deptId] === 'edit'` override for ideas/planning when set
 * - `department_head` / legacy `head` / `deputy_head` assigned to `deptId`
 * - Legacy explicit `headDepartmentIds` membership containing `deptId`
 */
export function canManageDepartment(
  user: Partial<PermissionSubject> | null | undefined,
  deptId: DepartmentSlug
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'> & { email?: string | null })) return true;

  if (deptId === 'management') {
    return canAccessManagement(user as Pick<MemberProfile, 'role'> & { email?: string | null });
  }
  if (deptId === 'ideas' && user.permissions?.ideas !== undefined) {
    return user.permissions.ideas === 'edit';
  }
  if (deptId === 'planning' && user.permissions?.planning !== undefined) {
    return user.permissions.planning === 'edit';
  }

  if (isDepartmentManagerRole(user.role) && getAssignedDepartments(user).includes(deptId)) {
    return true;
  }
  return Array.isArray(user.headDepartmentIds) && user.headDepartmentIds.includes(deptId);
}
