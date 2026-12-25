import adapterAuto from '@sveltejs/adapter-auto';
import adapterNode from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const isMittwald = process.env.RAPLA_TARGET === 'mittwald';
const rawBase = (process.env.RAPLA_BASE_PATH ?? (isMittwald ? '/rapla' : '')).trim();
const normalizedBase: '' | `/${string}` =
	rawBase && rawBase !== '/' ? (`/${rawBase.replace(/^\/+|\/+$/g, '')}` as `/${string}`) : '';

// Automatically compile rules during Vite initialization (dev/build)
try {
	const rulesJsonPath = path.resolve('src/lib/data/wochenplan_rules.json');
	const scriptPath = path.resolve('scripts/compile_rules.js');
	if (!fs.existsSync(rulesJsonPath) && fs.existsSync(scriptPath)) {
		console.log('[VITE] Triggering Wochenplan rules compilation...');
		execSync(`node "${scriptPath}"`, { stdio: 'inherit' });
	}
} catch (e) {
	console.error('[VITE ERROR] Rules compilation failed:', e);
}

export default defineConfig({
	ssr: isMittwald ? { noExternal: ['@supabase/supabase-js'] } : undefined,
	server: {
		host: '0.0.0.0',
		port: 5173,
		strictPort: false
	},
	preview: {
		host: '0.0.0.0',
		port: 5173,
		strictPort: false
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			paths: {
				base: normalizedBase
			},

			// Poll for new deployments so open tabs / smartphones switching Wi-Fi seamlessly reload fresh chunks
			version: {
				pollInterval: 60000
			},

			adapter: isMittwald ? adapterNode({ out: 'build' }) : adapterAuto()
		})
	]
});
