// Shared role → home view/path mapping used by server redirects and client guards.
export type HomeView = "dashboard" | "admin" | "operator";

// Dedicated app-shaped entry/login screen for the installed PWA.
export const PWA_LOGIN_PATH = "/app/login";

export function homeViewForRole(role?: string | null): HomeView {
  if (role === "super_admin") return "admin";
  if (role === "operator") return "operator";
  return "dashboard";
}

export function homePathForRole(role?: string | null): string {
  if (role === "super_admin") return "/?view=admin";
  if (role === "operator") return "/?view=operator";
  // Business owners and other tenant users land on the talks list first,
  // including after login and when launched from the installed PWA.
  return "/?view=dashboard&tab=conversations";
}

export function homeTabForRole(role?: string | null): string | null {
  if (role === "super_admin" || role === "operator") return null;
  return "conversations";
}
