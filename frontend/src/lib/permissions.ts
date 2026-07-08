export function can(role: string | undefined, action: "admin" | "review" | "field") {
  if (!role) return false;
  if (role === "super_admin") return true;
  if (action === "admin") return role === "admin";
  if (action === "review") return ["admin", "manager"].includes(role);
  return true;
}
