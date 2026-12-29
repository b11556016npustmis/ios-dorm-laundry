import type { Role, UserStatus } from './types';

export type Action =
  | 'viewMachines' | 'useDemoWash' | 'viewOwnBalance' | 'viewOwnNotifications'
  | 'viewOwnHistory' | 'queue' | 'cancelQueue'
  | 'listUsers' | 'viewUserRoles' | 'setUserStatus' | 'manageSystemConfig'
  | 'viewAuditLog' | 'viewSystemStats'
  | 'createAdmin' | 'modifyOwnRole' | 'modifyOtherUserData' | 'readAdminSecrets';

const STUDENT: ReadonlySet<Action> = new Set([
  'viewMachines', 'useDemoWash', 'viewOwnBalance', 'viewOwnNotifications',
  'viewOwnHistory', 'queue', 'cancelQueue',
]);
const ADMIN: ReadonlySet<Action> = new Set([
  ...STUDENT,
  'listUsers', 'viewUserRoles', 'setUserStatus', 'manageSystemConfig',
  'viewAuditLog', 'viewSystemStats',
]);
/** 任何角色都不可經一般介面執行（唯一管理員只能由可信任後端流程建立/更換） */
const NOBODY: ReadonlySet<Action> = new Set([
  'createAdmin', 'modifyOwnRole', 'modifyOtherUserData', 'readAdminSecrets',
]);

export function can(role: Role | null, status: UserStatus | null, action: Action): boolean {
  if (NOBODY.has(action)) return false;
  if (!role || status !== 'active') return false; // 停用使用者不可執行受保護操作
  return role === 'admin' ? ADMIN.has(action) : STUDENT.has(action);
}

/**
 * 角色判定只信任 Custom Claims（伺服器端授予）。
 * Firestore profile.role 僅供顯示；前端竄改 profile 或本地狀態不能取得 admin。
 */
export function roleFromClaims(claims: Record<string, unknown>): Role {
  return claims['admin'] === true ? 'admin' : 'student';
}
