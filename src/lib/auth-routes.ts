// Shared role → home view/path mapping used by server redirects and client guards.
export type HomeView = "dashboard" | "admin" | "operator";

export function homeViewForRole(role?: string | null): HomeView {
  if (role === "super_admin") return "admin";
  if (role === "operator") return "operator";
  return "dashboard";
}

export function homePathForRole(role?: string | null): string {
  return `/?view=${homeViewForRole(role)}`;
}
