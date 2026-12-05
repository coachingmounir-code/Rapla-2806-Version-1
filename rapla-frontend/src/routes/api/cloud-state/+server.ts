import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { createHash } from 'crypto';

const SUPABASE_URL =
	env.VITE_SUPABASE_URL ||
	process.env.VITE_SUPABASE_URL ||
	'https://aogwygeeapwsjgvppnpz.supabase.co';
const SUPABASE_KEY =
	env.VITE_SUPABASE_ANON_KEY ||
	process.env.VITE_SUPABASE_ANON_KEY ||
	'sb_publishable_zy3vmo9BttNohbAjzHprSQ_v2oRliyR';

const NO_CACHE_HEADERS: Record<string, string> = {
	'Cache-Control': 'private, no-cache, no-store, max-age=0, must-revalidate',
	'CDN-Cache-Control': 'no-store',
	'Vercel-CDN-Cache-Control': 'no-store',
	Pragma: 'no-cache',
	Expires: '0',
	Vary: 'Accept-Encoding'
};

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;

function hashValue(val: string): string {
	return createHash('sha256').update(val).digest('hex').slice(0, 16);
}

async function fetchSupabaseWithRetry(
	url: string,
	init: RequestInit,
	timeoutMs = 10000
): Promise<Response> {
	const attempt = async () => {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeoutMs);
		try {
			return await fetch(url, {
				...init,
				cache: 'no-store',
				signal: controller.signal
			});
		} finally {
			clearTimeout(timer);
		}
	};

	try {
		return await attempt();
	} catch (firstErr) {
		await new Promise((r) => setTimeout(r, 250));
		return await attempt();
	}
}

export const GET: RequestHandler = async ({ url }) => {
	try {
		const metaOnly = url.searchParams.get('meta') === '1';
		const keysParam = url.searchParams.get('keys');

		let restUrl = `${SUPABASE_URL}/rest/v1/app_state?select=key,value`;
		if (keysParam) {
			const requestedKeys = keysParam
				.split(',')
				.map((k) => k.trim())
				.filter((k) => SAFE_KEY_PATTERN.test(k));
			if (requestedKeys.length > 0) {
				restUrl += `&key=in.(${requestedKeys.map(encodeURIComponent).join(',')})`;
			}
		}

		const res = await fetchSupabaseWithRetry(restUrl, {
			method: 'GET',
			headers: {
				apikey: SUPABASE_KEY,
				Authorization: `Bearer ${SUPABASE_KEY}`,
				Accept: 'application/json'
			}
		});

		if (!res.ok) {
			const errText = await res.text().catch(() => '');
			console.error('[api/cloud-state] Supabase GET failed:', res.status, errText);
			return json(
				{ ok: false, error: `Supabase HTTP ${res.status}` },
				{ status: 502, headers: NO_CACHE_HEADERS }
			);
		}

		const rows: Array<{ key: string; value: string }> = await res.json();
		if (!Array.isArray(rows)) {
			return json(
				{ ok: false, error: 'Invalid Supabase response format' },
				{ status: 502, headers: NO_CACHE_HEADERS }
			);
		}

		const hashes: Record<string, string> = {};
		for (const row of rows) {
			if (row?.key && typeof row.value === 'string') {
				hashes[row.key] = hashValue(row.value);
			}
		}

		if (metaOnly) {
			return json(
				{
					ok: true,
					serverTime: new Date().toISOString(),
					hashes
				},
				{ headers: NO_CACHE_HEADERS }
			);
		}

		return json(
			{
				ok: true,
				serverTime: new Date().toISOString(),
				hashes,
				rows
			},
			{ headers: NO_CACHE_HEADERS }
		);
	} catch (err: any) {
		console.error('[api/cloud-state] GET error:', err);
		return json(
			{ ok: false, error: err?.message || 'Cloud sync proxy failed' },
			{ status: 502, headers: NO_CACHE_HEADERS }
		);
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = await request.json();
		const key = typeof body?.key === 'string' ? body.key.trim() : '';
		const value = typeof body?.value === 'string' ? body.value : null;

		if (!key || !SAFE_KEY_PATTERN.test(key) || !key.startsWith('rapla_') || value === null) {
			return json(
				{ ok: false, error: 'Invalid key or value' },
				{ status: 400, headers: NO_CACHE_HEADERS }
			);
		}

		const restUrl = `${SUPABASE_URL}/rest/v1/app_state?on_conflict=key`;
		const res = await fetchSupabaseWithRetry(restUrl, {
			method: 'POST',
			headers: {
				apikey: SUPABASE_KEY,
				Authorization: `Bearer ${SUPABASE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'resolution=merge-duplicates,return=minimal'
			},
			body: JSON.stringify({ key, value })
		});

		if (!res.ok) {
			const errText = await res.text().catch(() => '');
			console.error('[api/cloud-state] Supabase POST failed:', res.status, errText);
			return json(
				{ ok: false, error: `Supabase HTTP ${res.status}` },
				{ status: 502, headers: NO_CACHE_HEADERS }
			);
		}

		return json(
			{
				ok: true,
				serverTime: new Date().toISOString(),
				hash: hashValue(value)
			},
			{ headers: NO_CACHE_HEADERS }
		);
	} catch (err: any) {
		console.error('[api/cloud-state] POST error:', err);
		return json(
			{ ok: false, error: err?.message || 'Cloud save proxy failed' },
			{ status: 502, headers: NO_CACHE_HEADERS }
		);
	}
};
