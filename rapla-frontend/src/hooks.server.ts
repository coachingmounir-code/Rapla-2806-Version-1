import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);

	const pathname = event.url.pathname;
	const contentType = response.headers.get('content-type') || '';

	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'no-referrer');

	// Never cache HTML document shells, API responses, or SvelteKit data endpoints in browsers, routers, or Wi-Fi proxies.
	// Works for both root ('/') and subpath deployments ('/rapla/...').
	if (contentType.includes('text/event-stream')) {
		response.headers.set('Cache-Control', 'private, no-cache, no-store, no-transform');
		response.headers.set('X-Accel-Buffering', 'no');
	} else if (
		!pathname.includes('/_app/immutable/') &&
		(contentType.includes('text/html') || pathname.endsWith('/__data.json') || pathname.includes('/api/'))
	) {
		response.headers.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate');
		response.headers.set('CDN-Cache-Control', 'no-store');
		response.headers.set('Vercel-CDN-Cache-Control', 'no-store');
		response.headers.set('Pragma', 'no-cache');
		response.headers.set('Expires', '0');
	}

	return response;
};
