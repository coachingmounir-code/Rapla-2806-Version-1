#!/usr/bin/env node
/**
 * Package Rapla 2.0 for Mittwald mStudio (https://yvn-orga.de/rapla/).
 *
 * Initial stack generation (creates credentials, stack.yml, app & ops bundles):
 *   release=$(mktemp -d /tmp/rapla-priv.XXXXXXXX)
 *   node infra/mittwald/export-cloud.mjs "$release"
 *   node infra/mittwald/compose.mjs "$release" --init --with-cloud-export
 *
 * Subsequent app release (preserves DB, credentials, volumes):
 *   release=$(mktemp -d /tmp/rapla-priv.XXXXXXXX)
 *   node infra/mittwald/compose.mjs "$release" --release [--ops]
 */
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

process.umask(0o077);

const privArg = process.argv[2];
if (!privArg) {
	throw new Error(
		'Usage: node infra/mittwald/compose.mjs /tmp/rapla-priv.XXXXXXXX [--init [--with-cloud-export] | --release [--ops]]'
	);
}
const priv = resolve(privArg);
if (!priv.startsWith('/tmp/rapla-priv.') || (statSync(priv).mode & 0o077) !== 0) {
	throw new Error('Expected a private (chmod 700) temporary directory under /tmp/rapla-priv.*');
}

const isInit = process.argv.includes('--init');
const isRelease = process.argv.includes('--release');
const includeOpsInRelease = process.argv.includes('--ops');
const withCloudExport = process.argv.includes('--with-cloud-export');

if (isInit && isRelease) {
	throw new Error('Cannot combine --init and --release');
}
if (!isInit && !isRelease) {
	throw new Error('Specify either --init or --release');
}
if (isRelease && withCloudExport) {
	throw new Error('--with-cloud-export is only allowed with --init');
}

const remoteRootFlagIdx = process.argv.indexOf('--remote-root');
const remoteRoot = (
	remoteRootFlagIdx !== -1 && process.argv[remoteRootFlagIdx + 1]
		? process.argv[remoteRootFlagIdx + 1]
		: '/home/p-kgnqd7/html/rapla-2'
).replace(/\/+$/, '');

const infraRoot = resolve('infra/mittwald');
const frontendRoot = resolve('rapla-frontend');
const buildDir = resolve(frontendRoot, 'build');

function b64url(input) {
	return Buffer.from(input)
		.toString('base64')
		.replace(/=/g, '')
		.replace(/\+/g, '-')
		.replace(/\//g, '_');
}

function signPostgrestJwt(secret, role = 'rapla_service', years = 10) {
	const now = Math.floor(Date.now() / 1000);
	const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
	const payload = b64url(
		JSON.stringify({
			role,
			aud: 'authenticated',
			iss: 'rapla-mittwald',
			iat: now,
			exp: now + years * 365 * 24 * 60 * 60
		})
	);
	const data = `${header}.${payload}`;
	const sig = createHmac('sha256', secret).update(data).digest();
	return `${data}.${b64url(sig)}`;
}

function verifyMittwaldBuild() {
	if (!existsSync(`${buildDir}/index.js`) || !existsSync(`${buildDir}/client/rapla/_app`)) {
		throw new Error(
			'Mittwald build missing or not compiled for /rapla. Run `cd rapla-frontend && npm run build:mittwald` first.'
		);
	}
	const immutableDir = `${buildDir}/client/rapla/_app/immutable`;
	if (!existsSync(immutableDir)) {
		throw new Error('Unexpected SvelteKit build layout (missing client/rapla/_app/immutable).');
	}
}

function createArtifact(folder, label, execCmd) {
	const tmpTar = `${priv}/tmp-${label}.tgz`;
	execFileSync('tar', ['-czf', tmpTar, '-C', folder, '.'], {
		env: { ...process.env, COPYFILE_DISABLE: '1' }
	});
	const bundle = readFileSync(tmpTar);
	rmSync(tmpTar, { force: true });
	rmSync(folder, { recursive: true, force: true });
	const sum = createHash('sha256').update(bundle).digest('hex');
	const dir = `rapla-${label}-${sum.slice(0, 12)}`;
	mkdirSync(`${priv}/${dir}`, { recursive: true });
	writeFileSync(`${priv}/${dir}/app.tgz`, bundle);
	chmodSync(`${priv}/${dir}`, 0o755);
	chmodSync(`${priv}/${dir}/app.tgz`, 0o644);
	console.log(`Artifact created: ${dir} (${(bundle.length / 1024 / 1024).toFixed(2)} MB, sha256:${sum.slice(0, 12)})`);
	return {
		dir,
		sha256: sum,
		bind: `${remoteRoot}/${dir}:/release`,
		command: [
			'sh',
			'-ec',
			`umask 077; cd /tmp; rm -rf /tmp/app && mkdir -p /tmp/app && cd /tmp/app; cp /release/app.tgz .; echo '${sum}  app.tgz' | sha256sum -c -; tar xzf app.tgz; rm -f app.tgz; exec ${execCmd}`
		]
	};
}

function packageApp() {
	verifyMittwaldBuild();
	const appDir = mkdtempSync(`${priv}/bundle-app-`);
	cpSync(buildDir, `${appDir}/build`, { recursive: true });
	writeFileSync(
		`${appDir}/package.json`,
		JSON.stringify({ name: 'rapla-mittwald', private: true, type: 'module' }, null, 2) + '\n'
	);
	// Include fallback static absences JSON so /rapla/api/sevafrei has defaults before first save to /data
	const absencesFile = resolve(frontendRoot, 'src/lib/data/sevafrei_absences.json');
	if (existsSync(absencesFile)) {
		mkdirSync(`${appDir}/src/lib/data`, { recursive: true });
		cpSync(absencesFile, `${appDir}/src/lib/data/sevafrei_absences.json`);
	}
	return createArtifact(appDir, 'app', 'node build/index.js');
}

function packageOps() {
	const opsDir = mkdtempSync(`${priv}/bundle-ops-`);
	for (const file of ['bootstrap.sql', 'schema.sql', 'maintenance.sh']) {
		cpSync(`${infraRoot}/${file}`, `${opsDir}/${file}`);
	}
	if (withCloudExport) {
		const importSqlPath = `${priv}/import.sql`;
		if (!existsSync(importSqlPath)) {
			throw new Error(
				`Missing ${importSqlPath}. Run \`node infra/mittwald/export-cloud.mjs "${priv}"\` first.`
			);
		}
		cpSync(importSqlPath, `${opsDir}/import.sql`);
	}
	return createArtifact(opsDir, 'ops', 'sh maintenance.sh');
}

if (isRelease) {
	const app = packageApp();
	writeFileSync(
		`${priv}/release.json`,
		JSON.stringify(
			{
				service: 'rapla-app',
				uploadFolder: app.dir,
				remoteTarget: `${remoteRoot}/${app.dir}`,
				volumes: ['rapladata:/data', app.bind],
				command: app.command
			},
			null,
			2
		) + '\n'
	);
	if (includeOpsInRelease) {
		const ops = packageOps();
		writeFileSync(
			`${priv}/ops.json`,
			JSON.stringify(
				{
					service: 'rapla-ops',
					uploadFolder: ops.dir,
					remoteTarget: `${remoteRoot}/${ops.dir}`,
					volumes: ['raplabackup:/backups', ops.bind],
					command: ops.command
				},
				null,
				2
			) + '\n'
		);
	}
	console.log(`Release metadata written to ${priv}/release.json`);
	process.exit(0);
}

// Initial Mittwald Docker Stack generation (--init)
const credFile = `${priv}/credentials.json`;
if (!existsSync(credFile)) {
	const creds = {
		db: randomBytes(32).toString('hex'),
		rest: randomBytes(32).toString('hex'),
		jwt: randomBytes(32).toString('hex')
	};
	writeFileSync(credFile, JSON.stringify(creds, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
const s = JSON.parse(readFileSync(credFile, 'utf8'));
const postgrestJwt = signPostgrestJwt(s.jwt, 'rapla_service', 10);

const app = packageApp();
const ops = packageOps();

const unit = (image, port, mem, environment, more = {}) => ({
	image,
	...(port ? { ports: [`${port}/tcp`] } : {}),
	deploy: { resources: { limits: { memory: mem.toLowerCase() } } },
	environment,
	...more
});

const pgImage = 'postgres:17-alpine';

const services = {
	'rapla-db': unit(
		pgImage,
		5432,
		'512M',
		{
			POSTGRES_DB: 'postgres',
			POSTGRES_PASSWORD: s.db,
			PGDATA: '/var/lib/postgresql/data/main',
			POSTGRES_INITDB_ARGS: '--auth-host=scram-sha-256'
		},
		{
			volumes: ['rapladb:/var/lib/postgresql/data'],
			command: [
				'postgres',
				'-c',
				'max_connections=50',
				'-c',
				'log_min_error_statement=panic',
				'-c',
				'log_error_verbosity=terse'
			]
		}
	),
	'rapla-ops': unit(
		pgImage,
		null,
		'192M',
		{
			PGHOST: 'rapla-db',
			PGDATABASE: 'postgres',
			PGUSER: 'postgres',
			PGPASSWORD: s.db,
			REST_PASS: s.rest
		},
		{
			volumes: ['raplabackup:/backups', ops.bind],
			command: ops.command
		}
	),
	'rapla-rest': unit('postgrest/postgrest:v14.18', 3000, '192M', {
		PGRST_DB_URI: `postgres://authenticator:${s.rest}@rapla-db:5432/postgres`,
		PGRST_DB_SCHEMAS: 'public',
		PGRST_DB_POOL: '6',
		PGRST_DB_MAX_ROWS: '1000',
		PGRST_JWT_SECRET: s.jwt,
		PGRST_JWT_AUD: 'authenticated',
		PGRST_DB_ANON_ROLE: 'anon',
		PGRST_OPENAPI_MODE: 'disabled',
		PGRST_LOG_LEVEL: 'error',
		GHCRTS: '-N1'
	}),
	'rapla-app': unit(
		'node:24-bookworm',
		8080,
		'384M',
		{
			NODE_ENV: 'production',
			HOST: '0.0.0.0',
			PORT: '8080',
			PROTOCOL_HEADER: 'x-forwarded-proto',
			BODY_SIZE_LIMIT: '10485760',
			RAPLA_MITTWALD: '1',
			RAPLA_POSTGREST_URL: 'http://rapla-rest:3000',
			RAPLA_POSTGREST_JWT: postgrestJwt,
			RAPLA_DATA_DIR: '/data'
		},
		{
			volumes: ['rapladata:/data', app.bind],
			command: app.command
		}
	)
};

const volumes = {
	rapladb: {},
	raplabackup: {},
	rapladata: {}
};

writeFileSync(`${priv}/stack.yml`, JSON.stringify({ services, volumes }, null, 2) + '\n', {
	mode: 0o600
});

console.log(`Initial Mittwald stack written to ${priv}/stack.yml`);
console.log(`Upload these two folders via Cyberduck to ${remoteRoot}/ :`);
console.log(`  1. ${priv}/${app.dir}`);
console.log(`  2. ${priv}/${ops.dir}`);
