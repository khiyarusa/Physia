import { APP_ROUTES } from '../config/app';
import type { AppRoute } from '../config/app';

export function parseRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0]?.trim().toLowerCase() ?? '';
  return (APP_ROUTES as readonly string[]).includes(cleaned) ? (cleaned as AppRoute) : 'home';
}

export function routeToHash(route: AppRoute): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

function prefersReducedMotionNow(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.dataset.reducedMotion === 'true') return true;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function navigateToRoute(
  route: AppRoute,
  options?: { readonly transition?: boolean },
): void {
  const target = routeToHash(route);
  if (window.location.hash === target) {
    return;
  }
  const apply = () => {
    window.location.hash = target;
  };
  if (
    options?.transition === true &&
    !prefersReducedMotionNow() &&
    typeof document.startViewTransition === 'function'
  ) {
    document.startViewTransition(apply);
    return;
  }
  apply();
}
