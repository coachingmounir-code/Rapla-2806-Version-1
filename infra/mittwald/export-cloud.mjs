#!/usr/bin/env node
/**
 * Export live Rapla `public.app_state` rows from Supabase Cloud into a private directory
 * and generate a transactional, SHA-256-verified `import.sql` for Mittwald PostgreSQL.
 *
 * Usage:
 *   node infra/mittwald/export-cloud.mjs /tmp/rapla-priv.XXXXXXXX
 */
import { createHash } from 'node:crypto';
import { statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.umask(0o077);

const outDirArg = process.argv[2];
if (!outDirArg) {
	throw new Error('Usage: node infra/mittwald/export-cloud.mjs /tmp/rapla-priv.XXXXXXXX');
}
const outDir = resolve(outDirArg);
if (!outDir.startsWith('/tmp/rapla-priv.') || (statSync(outDir).mode & 0o077) !== 0) {
	throw new Error('Expected a private (chmod 700) directory under /tmp/rapla-priv.*');
}

const cloudUrl = (
	process.env.CLOUD_SUPABASE_URL ||
	process.env.VITE_SUPABASE_URL ||
	'https://aogwygeeapwsjgvppnpz.supabase.co'
).replace(/\/+$/, '');
const cloudKey =
	process.env.CLOUD_SUPABASE_KEY ||
	process.env.VITE_SUPABASE_ANON_KEY ||
	'sb_publishable_zy3vmo9BttNohbAjzHprSQ_v2oRliyR';

const restUrl = `${cloudUrl}/rest/v1/app_state?select=key,value&order=key.asc`;

const res = await fetch(restUrl, {
	method: 'GET',
	headers: {
		apikey: cloudKey,
		Authorization: `Bearer ${cloudKey}`,
		Accept: 'application/json'
	},
	signal: AbortSignal.timeout(20000)
});

if (!res.ok) {
	const errBody = await res.text().catch(() => '');
	throw new Error(`Supabase Cloud export failed (HTTP ${res.status}): ${errBody}`);
}

const rows = await res.json();
if (!Array.isArray(rows) || rows.length === 0) {
	throw new Error('Supabase Cloud returned no rows from public.app_state');
}

const SAFE_KEY = /^[a-zA-Z0-9_-]{1,120}$/;
const normalized = rows.map((row) => {
	if (!row || typeof row.key !== 'string' || !SAFE_KEY.test(row.key)) {
		throw new Error(`Invalid app_state key encountered: ${JSON.stringify(row?.key)}`);
	}
	const value = typeof row.value === 'string' ? row.value : JSON.stringify(row.value);
	return { key: row.key, value };
});

normalized.sort((a, b) => a.key.localeCompare(b.key, 'en'));

const canonicalJson = JSON.stringify(normalized, null, 2) + '\n';
const digest = createHash('sha256').update(canonicalJson, 'utf8').digest('hex');

writeFileSync(`${outDir}/cloud-export.json`, canonicalJson, { mode: 0o600 });
writeFileSync(`${outDir}/cloud-export.sha256`, `${digest}\n`, { mode: 0o600 });

const sqlLines = [
	'-- Transactional, verified one-time import of Rapla app_state from Supabase Cloud',
	`-- Exported at: ${new Date().toISOString()}`,
	`-- Source: ${cloudUrl}`,
	`-- Rows: ${normalized.length}`,
	`-- Canonical JSON SHA-256: ${digest}`,
	''
];

for (const row of normalized) {
	const b64 = Buffer.from(row.value, 'utf8').toString('base64');
	const escapedKey = row.key.replace(/'/g, "''");
	sqlLines.push(
		`insert into public.app_state (key, value) values ('${escapedKey}', convert_from(decode('${b64}', 'base64'), 'UTF8')) on conflict (key) do update set value = excluded.value;`
	);
}

sqlLines.push('');
sqlLines.push(
	`insert into private.migration_receipt (id, source, row_count, sha256) values (1, '${cloudUrl.replace(/'/g, "''")}', ${normalized.length}, '${digest}') on conflict (id) do nothing;`
);
sqlLines.push('');

writeFileSync(`${outDir}/import.sql`, sqlLines.join('\n'), { mode: 0o600 });

let totalBytes = 0;
for (const row of normalized) {
	const bytes = Buffer.byteLength(row.value, 'utf8');
	totalBytes += bytes;
	console.log(`  - ${row.key} (${(bytes / 1024).toFixed(1)} KB)`);
}
console.log(
	`Exported ${normalized.length} rows (${(totalBytes / 1024).toFixed(1)} KB), SHA-256: ${digest.slice(0, 16)}...`
);
