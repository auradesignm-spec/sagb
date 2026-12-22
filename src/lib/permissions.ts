import type { DepartmentSlug, MemberProfile, UserRole } from '../types/sagb';

export type PermissionSubject = Pick<
  MemberProfile,
  'role' | 'departmentIds' | 'headDepartmentIds'
> & {
  assignedDepartments?: DepartmentSlug[];
};

/**
 * Returns true if the user holds a global Admin role (supports the 3 designated admins).
 */
export function isAdmin(user: Pick<MemberProfile, 'role'> | null | undefined): boolean {
  return user?.role === 'admin';
}

/**
 * Returns true if the role carries department-manager privileges within assigned departments.
 * Supports both new roles ('department_head', 'deputy_head') and legacy 'head'.
 */
export function isDepartmentManagerRole(role: UserRole | undefined | null): boolean {
  return role === 'department_head' || role === 'deputy_head' || role === 'head';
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
 * Checks whether a user can enter/view a given department.
 * Global Admins always have access across all departments.
 */
export function canAccessDepartment(
  user: Partial<PermissionSubject> | null | undefined,
  deptId: DepartmentSlug
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'>)) return true;
  return getAssignedDepartments(user).includes(deptId);
}

/**
 * Checks whether a user holds full department-manager permissions for `deptId`:
 * - Global `admin` (all departments)
 * - `department_head` / legacy `head` assigned to `deptId`
 * - `deputy_head` (نائب مدير القسم) assigned to `deptId`
 * - Legacy explicit `headDepartmentIds` membership containing `deptId`
 *
 * NOTE: This does NOT grant global Admin-only actions (deleting users, changing global roles,
 * or approving global leave requests). Use `isAdmin(user)` for those.
 */
export function canManageDepartment(
  user: Partial<PermissionSubject> | null | undefined,
  deptId: DepartmentSlug
): boolean {
  if (!user) return false;
  if (isAdmin(user as Pick<MemberProfile, 'role'>)) return true;
  if (isDepartmentManagerRole(user.role) && getAssignedDepartments(user).includes(deptId)) {
    return true;
  }
  return Array.isArray(user.headDepartmentIds) && user.headDepartmentIds.includes(deptId);
}
