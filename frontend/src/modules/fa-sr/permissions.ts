export function hasFaSrPermission(
  permissions: string[],
  action: string,
  isSuperAdmin = false,
): boolean {
  if (isSuperAdmin) return true;
  return permissions.includes(`fa_sr.diamond_stock.${action}`);
}
