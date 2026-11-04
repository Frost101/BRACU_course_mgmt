/** True when `pathname` is the page `href` points at, or (unless exact) a page below it. */
export function isActivePath(pathname: string, href: string, exact = false): boolean {
  const target = href.split(/[?#]/)[0] ?? href;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (path === target) return true;
  if (exact || target === '/') return false;
  return path.startsWith(`${target}/`);
}
