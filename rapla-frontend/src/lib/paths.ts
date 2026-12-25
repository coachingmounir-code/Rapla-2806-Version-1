import { base } from '$app/paths';

/**
 * Prepends the configured SvelteKit base path ('' locally, '/rapla' on Mittwald)
 * to an app-internal path like '/', '/schedule', '/api/cloud-state', or '/favicon.ico'.
 */
export function appPath(path: string): string {
	if (!path || path === '/') {
		return base ? `${base}/` : '/';
	}
	if (/^https?:\/\//i.test(path)) {
		return path;
	}
	const normalized = path.startsWith('/') ? path : `/${path}`;
	if (base && (normalized === base || normalized.startsWith(`${base}/`))) {
		return normalized;
	}
	return `${base}${normalized}`;
}

/**
 * Strips the configured SvelteKit base path from a URL pathname so route matching
 * (e.g. `routePath(page.url.pathname).startsWith('/wochenplan')`) works identically
 * under '/' and '/rapla'.
 */
export function routePath(pathname: string): string {
	if (!pathname) return '/';
	if (base && pathname === base) return '/';
	if (base && pathname.startsWith(`${base}/`)) {
		const stripped = pathname.slice(base.length);
		return stripped || '/';
	}
	return pathname;
}
