import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';

const NO_CACHE_HEADERS: Record<string, string> = {
	'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
	Pragma: 'no-cache',
	Expires: '0'
};

export const GET: RequestHandler = async () => {
	const mittwaldRestUrl = (env.RAPLA_POSTGREST_URL || process.env.RAPLA_POSTGREST_URL || '').trim();
	const mittwaldJwt = (env.RAPLA_POSTGREST_JWT || process.env.RAPLA_POSTGREST_JWT || '').trim();
	const isMittwald = Boolean(mittwaldRestUrl) || env.RAPLA_MITTWALD === '1' || process.env.RAPLA_MITTWALD === '1';

	try {
		let checkUrl: string;
		let headers: Record<string, string>;

		if (isMittwald) {
			if (!mittwaldRestUrl || !mittwaldJwt) {
				return json(
					{ status: 'error', backend: 'mittwald-postgrest', error: 'Missing PostgREST configuration' },
					{ status: 503, headers: NO_CACHE_HEADERS }
				);
			}
			checkUrl = `${mittwaldRestUrl.replace(/\/+$/, '')}/app_state?select=key&limit=1`;
			headers = {
				Authorization: `Bearer ${mittwaldJwt}`,
				Accept: 'application/json'
			};
		} else {
			const supabaseUrl = (
				env.VITE_SUPABASE_URL ||
				process.env.VITE_SUPABASE_URL ||
				'https://aogwygeeapwsjgvppnpz.supabase.co'
			).replace(/\/+$/, '');
			const supabaseKey =
				env.VITE_SUPABASE_ANON_KEY ||
				process.env.VITE_SUPABASE_ANON_KEY ||
				'sb_publishable_zy3vmo9BttNohbAjzHprSQ_v2oRliyR';
			checkUrl = `${supabaseUrl}/rest/v1/app_state?select=key&limit=1`;
			headers = {
				apikey: supabaseKey,
				Authorization: `Bearer ${supabaseKey}`,
				Accept: 'application/json'
			};
		}

		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 5000);
		try {
			const res = await fetch(checkUrl, {
				method: 'GET',
				headers,
				cache: 'no-store',
				signal: controller.signal
			});
			if (!res.ok) {
				return json(
					{ status: 'error', backend: isMittwald ? 'mittwald-postgrest' : 'supabase-cloud', httpStatus: res.status },
					{ status: 503, headers: NO_CACHE_HEADERS }
				);
			}
			const rows = await res.json();
			return json(
				{
					status: 'ok',
					backend: isMittwald ? 'mittwald-postgrest' : 'supabase-cloud',
					ready: Array.isArray(rows),
					serverTime: new Date().toISOString()
				},
				{ status: 200, headers: NO_CACHE_HEADERS }
			);
		} finally {
			clearTimeout(timer);
		}
	} catch (err: any) {
		return json(
			{ status: 'error', backend: isMittwald ? 'mittwald-postgrest' : 'supabase-cloud', error: err?.message || 'Health check failed' },
			{ status: 503, headers: NO_CACHE_HEADERS }
		);
	}
};
