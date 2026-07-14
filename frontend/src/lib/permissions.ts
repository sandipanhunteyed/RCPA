import type { UserMe } from "@/types/auth";

export function hasPermission(user: UserMe | undefined, permission: string) {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return user.permissions.includes(permission);
}

export function can(role: string | undefined, action: "admin" | "review" | "field") {
  if (!role) return false;
  if (role === "super_admin") return true;
  if (action === "admin") return role === "admin";
  if (action === "review") return ["admin", "manager"].includes(role);
  return true;
}
