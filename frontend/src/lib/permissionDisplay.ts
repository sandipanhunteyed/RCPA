export type PermissionRecord = { id: string; code: string; description?: string };

export function humanPermission(code: string) {
  return code.replaceAll(".", " ").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function moduleLabel(module: string) {
  return module.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Groups a role's real permission codes ("retailers.view", "reports.export", ...) by their
 * module prefix so read-only permission previews (Create User wizard, Profile page) don't each
 * reimplement the same "code.split('.')" grouping logic. */
export function groupPermissionsByModule(permissions: PermissionRecord[]) {
  const groups = new Map<string, PermissionRecord[]>();
  for (const permission of permissions) {
    const module = permission.code.split(".")[0] ?? permission.code;
    const list = groups.get(module) ?? [];
    list.push(permission);
    groups.set(module, list);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
}
