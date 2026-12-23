import { APP_ROUTES } from '../config/app';
import type { AppRoute } from '../config/app';

export function parseRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0]?.trim().toLowerCase() ?? '';
  return (APP_ROUTES as readonly string[]).includes(cleaned) ? (cleaned as AppRoute) : 'home';
}

export function routeToHash(route: AppRoute): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

export function navigateToRoute(route: AppRoute): void {
  const target = routeToHash(route);
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}
