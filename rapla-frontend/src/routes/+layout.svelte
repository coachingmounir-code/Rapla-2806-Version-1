<script lang="ts">
	import '../global.css';
	import nataraja from '$lib/assets/nataraja.jpg';
	import { onMount } from 'svelte';
	import { todoManager } from '$lib/todoStore.svelte';
	import { adminTodoStore } from '$lib/adminTodoStore.svelte';
	import { getStoredUserRole, clearStoredUserRole } from '$lib/authRole';
	import UpcomingSeminarsPopup from '$lib/components/UpcomingSeminarsPopup.svelte';

	let dbModulePromise: Promise<typeof import('$lib/db')> | null = null;
	function getDb() {
		if (!dbModulePromise) {
			dbModulePromise = import('$lib/db');
		}
		return dbModulePromise.then((m) => m.db);
	}

	let { children } = $props();

	function getCategoryLabel(cat: string) {
		switch (cat) {
			case 'check': return '🔍 Prüfen';
			case 'prepare': return '🛠️ Vorbereiten';
			case 'communicate': return '💬 Kommunizieren';
			case 'materials': return '📦 Material';
			default: return '📋 Aufgabe';
		}
	}

	// Simple client-side page tracking
	import { page, updated } from '$app/state';
	import { goto, beforeNavigate } from '$app/navigation';
	import { appPath, routePath } from '$lib/paths';

	// If a new Vercel deployment occurred while the tab/smartphone was open (e.g. across Wi-Fi switches),
	// perform a clean full-page navigation instead of requesting deleted chunk hashes.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) {
			window.location.href = to.url.href;
		}
	});

	function triggerSafeVersionReload() {
		if (typeof window === 'undefined') return;
		try {
			const now = Date.now();
			const last = parseInt(sessionStorage.getItem('rapla_version_reload_ts') || '0', 10);
			if (now - last < 30000) return;
			sessionStorage.setItem('rapla_version_reload_ts', String(now));
		} catch {}
		if (typeof (window as any).__raplaTriggerFreshReload === 'function') {
			(window as any).__raplaTriggerFreshReload();
		} else {
			const url = new URL(window.location.href);
			url.searchParams.set('_r', String(Date.now()));
			window.location.replace(url.toString());
		}
	}

	// On read-only /wochenplan tabs (where users stay on the same route and switch weeks via buttons),
	// automatically reload cleanly when a new deployment is detected so they never stay on stale code.
	$effect(() => {
		if (typeof window === 'undefined') return;
		if (updated.current && routePath(page.url.pathname).startsWith('/wochenplan')) {
			triggerSafeVersionReload();
		}
	});

	let showTeachersDropdown = $state(false);
	let showScheduleDropdown = $state(false);
	let showTopOrgaDropdown = $state(false);
	let topOrgaDropdownRef: HTMLDivElement | null = $state(null);
	let showSidebarOrgaDropdown = $state(false);
	let mobileMenuOpen = $state(false);
	let shivaOpenCount = $state(0);

	function refreshShivaOpenCount() {
		if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
		try {
			const PREFIX = 'zeitflow_seva_v1:';
			const last = localStorage.getItem(PREFIX + 'active-account') || 'local';
			const scope = /^(team|pending):/.test(last) ? 'local' : last;
			const opPrefix = PREFIX + scope + ':op:';
			const ops: any[] = [];
			for (let i = 0; i < localStorage.length; i++) {
				const k = localStorage.key(i);
				if (k && k.startsWith(opPrefix)) {
					try {
						ops.push(JSON.parse(localStorage.getItem(k) || ''));
					} catch (_) {}
				}
			}
			ops.sort((a, b) => (a.time || 0) - (b.time || 0) || String(a.id).localeCompare(String(b.id)));
			const entities = new Map<string, any>();
			for (const op of ops) {
				if (!op || !op.entityId || !op.kind || !op.patch) continue;
				const key = `${op.kind}:${op.entityId}`;
				const prev = entities.get(key) || { id: op.entityId, kind: op.kind, status: 'open', deleted: false };
				Object.assign(prev, op.patch);
				entities.set(key, prev);
			}
			let openTasks = 0;
			for (const ent of entities.values()) {
				if (ent.kind === 'task' && !ent.deleted && ent.status !== 'done') {
					openTasks++;
				}
			}
			shivaOpenCount = openTasks;
		} catch (_) {}
	}

	let userRole = $state<string | null>(null);
	let authChecked = $state(false);
	let redirectFallbackTimer: ReturnType<typeof setTimeout> | null = null;

	function safeRedirect(targetUrl: string) {
		if (typeof window === 'undefined') return;
		if (redirectFallbackTimer) {
			clearTimeout(redirectFallbackTimer);
			redirectFallbackTimer = null;
		}
		const resolvedUrl = appPath(targetUrl);
		const targetPath = resolvedUrl.split('?')[0];
		redirectFallbackTimer = setTimeout(() => {
			if (typeof window !== 'undefined' && !window.location.pathname.startsWith(targetPath)) {
				window.location.replace(resolvedUrl);
			}
		}, 3500);

		goto(resolvedUrl, { replaceState: true })
			.then(() => {
				if (redirectFallbackTimer) {
					clearTimeout(redirectFallbackTimer);
					redirectFallbackTimer = null;
				}
			})
			.catch(() => {
				if (redirectFallbackTimer) {
					clearTimeout(redirectFallbackTimer);
					redirectFallbackTimer = null;
				}
				window.location.replace(resolvedUrl);
			});
	}

	let currentRoute = $derived(routePath(page.url.pathname));

	let canRenderCurrentRoute = $derived(
		authChecked &&
			(currentRoute === '/login' ||
				userRole === 'admin' ||
				userRole === 'viewer' ||
				(userRole === 'team' && currentRoute.startsWith('/wochenplan')))
	);

	let hasTriggeredInitialRoleSync = false;

	$effect(() => {
		if (typeof window === 'undefined') return;

		const path = routePath(page.url.pathname);
		mobileMenuOpen = false; // close mobile menu on page navigation
		if (path.startsWith('/sevakas') || path.startsWith('/teachers') || path.startsWith('/karma-yogis')) {
			showTeachersDropdown = true;
		}
		if (path.startsWith('/schedule') || path.startsWith('/ai-planning')) {
			showScheduleDropdown = true;
		}
		if (path.startsWith('/raumbelegung') || page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'raumbelegung' || page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto' || page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike') {
			showSidebarOrgaDropdown = true;
		}

		const storedRole = getStoredUserRole();
		userRole = storedRole;

		if (!storedRole) {
			hasTriggeredInitialRoleSync = false;
			clearStoredUserRole();
			if (path !== '/login') {
				safeRedirect('/login');
			}
		} else {
			if (!hasTriggeredInitialRoleSync) {
				hasTriggeredInitialRoleSync = true;
				syncData(false);
			}
			if (storedRole === 'team') {
				if (path.startsWith('/seminare')) {
					safeRedirect('/wochenplan?tab=seminare');
				} else if (path.startsWith('/raumbelegung')) {
					safeRedirect('/wochenplan?tab=raumbelegung');
				} else if (path.startsWith('/autoorga')) {
					safeRedirect('/wochenplan?tab=autoorga');
				} else if (path.startsWith('/ebikeorga') || path.startsWith('/ebike')) {
					safeRedirect('/wochenplan?tab=ebikeorga');
				} else if (!path.startsWith('/wochenplan') && path !== '/login') {
					safeRedirect('/wochenplan');
				}
			} else if (storedRole === 'admin' || storedRole === 'viewer') {
				if (path === '/login') {
					safeRedirect('/');
				} else if (storedRole === 'viewer' && path.startsWith('/admin-todos')) {
					safeRedirect('/');
				}
			}
		}
		authChecked = true;
		(window as any).__raplaBootOk = true;
	});

	let isSyncing = $state(false);

	async function syncData(force = true) {
		if (isSyncing) return;
		isSyncing = true;
		try {
			if (force) {
				const hasNewVersion = await updated.check().catch(() => false);
				if (hasNewVersion && routePath(page.url.pathname).startsWith('/wochenplan')) {
					triggerSafeVersionReload();
					return;
				}
			}
			const db = await getDb();
			await db.syncWithServerAndCloud({ force });
		} catch (e) {
			console.error('Failed to sync data:', e);
		} finally {
			isSyncing = false;
		}
	}

	onMount(() => {
		(window as any).__raplaBootOk = true;
		if (getStoredUserRole()) {
			syncData();
		}

		todoManager.checkReminders();
		const interval = setInterval(() => {
			todoManager.checkReminders();
		}, 10000);

		// Smartphone resume, bfcache restore & Wi-Fi reconnect listeners
		const handleVisibility = () => {
			if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
				updated.check().catch(() => {});
				if (getStoredUserRole()) {
					getDb().then((db) => db.checkCloudUpdates()).catch(() => {});
				}
			}
		};
		const handleOnline = () => {
			updated.check().catch(() => {});
			if (getStoredUserRole()) {
				syncData();
			}
		};
		const handlePageShow = (event: PageTransitionEvent) => {
			if (event.persisted) {
				userRole = getStoredUserRole();
				updated.check().catch(() => {});
				if (userRole) {
					syncData();
				}
			}
		};
		window.addEventListener('visibilitychange', handleVisibility);
		window.addEventListener('focus', handleVisibility);
		window.addEventListener('online', handleOnline);
		window.addEventListener('pageshow', handlePageShow);
		refreshShivaOpenCount();
		window.addEventListener('storage', refreshShivaOpenCount);
		window.addEventListener('seva-operations-changed', refreshShivaOpenCount);

		// Background polling heartbeat every 15s to keep all connected team/smartphone browsers live
		const cloudPollInterval = setInterval(() => {
			if (typeof document !== 'undefined' && document.visibilityState === 'visible' && getStoredUserRole()) {
				getDb().then((db) => db.checkCloudUpdates()).catch(() => {});
			}
		}, 15000);

		return () => {
			if (redirectFallbackTimer) clearTimeout(redirectFallbackTimer);
			clearInterval(interval);
			clearInterval(cloudPollInterval);
			window.removeEventListener('visibilitychange', handleVisibility);
			window.removeEventListener('focus', handleVisibility);
			window.removeEventListener('online', handleOnline);
			window.removeEventListener('pageshow', handlePageShow);
			window.removeEventListener('storage', refreshShivaOpenCount);
			window.removeEventListener('seva-operations-changed', refreshShivaOpenCount);
		};
	});
</script>

<svelte:window 
	onclick={(e) => {
		if (showTopOrgaDropdown && topOrgaDropdownRef && !topOrgaDropdownRef.contains(e.target as Node)) {
			showTopOrgaDropdown = false;
		}
	}}
	onkeydown={(e) => {
		if (e.key === 'Escape' && showTopOrgaDropdown) {
			showTopOrgaDropdown = false;
		}
	}}
/>

<svelte:head>
	<link rel="icon" href="https://www.yoga-vidya.de/typo3conf/ext/of_customisation/Resources/Public/Icons/favicon_icon.ico" />
	<link rel="shortcut icon" href={appPath('/favicon.ico')} />
	<link rel="apple-touch-icon" href={appPath('/sivananda.png')} />
	<title>Yoga Vidya Rapla 2.0</title>
</svelte:head>

{#if canRenderCurrentRoute}
	{#if currentRoute.startsWith('/wochenplan') || currentRoute === '/login'}
		{@render children()}
	{:else}
			<div class="layout-container">
				{#if mobileMenuOpen}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<div class="sidebar-backdrop" onclick={() => mobileMenuOpen = false}></div>
				{/if}
				<!-- Sidebar Navigation - Inspired by Yoga Vidya Nordsee branding -->
				<aside class="sidebar" class:open={mobileMenuOpen}>
					<div class="logo-area">
						<div class="logo-img-wrapper">
							<img src={nataraja} alt="Yoga Vidya Logo" class="logo-img" />
						</div>
						<div class="logo-text">
							<h2>YOGA VIDYA</h2>
							<span>NORDSEE</span>
						</div>
					</div>

					<nav class="nav-menu">
						<a href={appPath('/')} class="nav-item" class:active={currentRoute === '/'}>
							<span class="nav-icon">🏠</span>
							<span class="nav-label">Kommende Seminare</span>
						</a>

						<!-- Admin-only Digital Shiva -->
						{#if userRole === 'admin'}
							<div class="nav-dropdown-container">
								<a 
									href={appPath('/admin-todos#start')} 
									class="nav-item admin-nav-item" 
									class:active={currentRoute.startsWith('/admin-todos')}
								>
									<span class="nav-icon">🕉️</span>
									<span class="nav-label">Digital Shiva</span>
									{#if shivaOpenCount > 0}
										<span class="admin-todo-badge">{shivaOpenCount}</span>
									{/if}
								</a>
								{#if currentRoute.startsWith('/admin-todos')}
									<div class="nav-dropdown-menu">
										<a 
											href={appPath('/admin-todos#tagesseva')} 
											class="nav-dropdown-item"
											class:active={page.url.hash === '#tagesseva'}
										>
											<span class="nav-icon">☼</span>
											<span class="nav-label">Tagesseva</span>
										</a>
										<a 
											href={appPath('/admin-todos#ki-projekte')} 
											class="nav-dropdown-item"
											class:active={page.url.hash === '#ki-projekte'}
										>
											<span class="nav-icon">▦</span>
											<span class="nav-label">KI-Projekte</span>
										</a>
									</div>
								{/if}
							</div>
						{/if}

						<!-- Wochenplan -->
						<a 
							href={appPath(userRole === 'team' ? '/wochenplan' : '/schedule')} 
							class="nav-item" 
							class:active={(currentRoute.startsWith('/schedule') || currentRoute.startsWith('/wochenplan')) && page.url.searchParams.get('tab') !== 'occupancy' && page.url.searchParams.get('tab') !== 'raumbelegung' && page.url.searchParams.get('tab') !== 'seminare' && page.url.searchParams.get('tab') !== 'autoorga' && page.url.searchParams.get('tab') !== 'auto' && page.url.searchParams.get('tab') !== 'ebikeorga' && page.url.searchParams.get('tab') !== 'ebike' && page.url.searchParams.get('tab') !== 'ebike-orga' && page.url.searchParams.get('tab') !== 'e-bike'}
						>
							<span class="nav-icon">📅</span>
							<span class="nav-label">Wochenplan</span>
						</a>

						<!-- Seminare (Seminarplanung) -->
						<a 
							href={appPath(userRole === 'team' ? '/wochenplan?tab=seminare' : '/schedule?tab=seminare')} 
							class="nav-item" 
							class:active={currentRoute.startsWith('/seminare') || page.url.searchParams.get('tab') === 'seminare'}
						>
							<span class="nav-icon">🧘‍♀️</span>
							<span class="nav-label">Seminare</span>
							<span class="nav-badge-pill" style="margin-left: auto; font-size: 0.68rem; padding: 0.15rem 0.45rem; background: #ffedd5; color: #c2410c; border-radius: 9999px; font-weight: 700;">Neu</span>
						</a>

						<!-- Orga Dropdown in Sidebar -->
						<div class="nav-dropdown-container">
							<button 
								type="button" 
								class="nav-item nav-dropdown-trigger" 
								class:active={currentRoute.startsWith('/raumbelegung') || page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'raumbelegung' || page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto' || page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike'}
								onclick={() => showSidebarOrgaDropdown = !showSidebarOrgaDropdown}
							>
								<span class="nav-icon">📋</span>
								<span class="nav-label">Orga</span>
								<span class="dropdown-arrow">{showSidebarOrgaDropdown ? '▼' : '▶'}</span>
							</button>
							
							{#if showSidebarOrgaDropdown}
								<div class="nav-dropdown-menu">
									<!-- Raumbelegung -->
									<a 
										href={appPath(userRole === 'team' ? '/wochenplan?tab=raumbelegung' : '/schedule?tab=occupancy')} 
										class="nav-dropdown-item" 
										class:active={currentRoute.startsWith('/raumbelegung') || page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'raumbelegung'}
									>
										<span class="nav-icon">🏛️</span>
										<span class="nav-label">Raumbelegung</span>
										<span class="nav-badge-pill" style="margin-left: auto; font-size: 0.68rem; padding: 0.15rem 0.45rem; background: #e0f2fe; color: #0369a1; border-radius: 9999px; font-weight: 700;">8 Tage</span>
									</a>

									<!-- Autoorga (Ashram-Auto Reservierung) -->
									<a 
										href={appPath(userRole === 'team' ? '/wochenplan?tab=autoorga' : '/schedule?tab=autoorga')} 
										class="nav-dropdown-item" 
										class:active={page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto'}
									>
										<span class="nav-icon">🚗</span>
										<span class="nav-label">Autoorga</span>
										<span class="nav-badge-pill" style="margin-left: auto; font-size: 0.68rem; padding: 0.15rem 0.45rem; background: #e0f2fe; color: #0369a1; border-radius: 9999px; font-weight: 700;">Auto</span>
									</a>

									<!-- E-Bike Orga (Ashram E-Bike Reservierung) -->
									<a 
										href={appPath(userRole === 'team' ? '/wochenplan?tab=ebikeorga' : '/schedule?tab=ebikeorga')} 
										class="nav-dropdown-item" 
										class:active={page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike'}
									>
										<span class="nav-icon">🚲</span>
										<span class="nav-label">E-Bike Orga</span>
										<span class="nav-badge-pill" style="margin-left: auto; font-size: 0.68rem; padding: 0.15rem 0.45rem; background: #dcfce7; color: #15803d; border-radius: 9999px; font-weight: 700;">E-Bike</span>
									</a>
								</div>
							{/if}
						</div>

						<!-- 4-Wöchige Yogalehrer-Ausbildung (YLA) -->
						<a 
							href={appPath('/yla')} 
							class="nav-item" 
							class:active={currentRoute.startsWith('/yla')}
						>
							<span class="nav-icon">🧘‍♂️</span>
							<span class="nav-label">4-Wochen YLA</span>
						</a>

						<!-- Karma-Yogis & externe Seminarleiter als eigener Hauptreiter (1-Klick) -->
						<a 
							href={appPath('/karma-yogis')} 
							class="nav-item" 
							class:active={currentRoute.startsWith('/karma-yogis')}
						>
							<span class="nav-icon">✨</span>
							<span class="nav-label">Karma-Yogis & externe Seminarleiter</span>
						</a>
						
						<!-- Sevafrei Kalender als eigener Hauptreiter -->
						<a 
							href={appPath('/sevafrei')} 
							class="nav-item" 
							class:active={currentRoute.startsWith('/sevafrei')}
						>
							<span class="nav-icon">🏖️</span>
							<span class="nav-label">Sevafrei Kalender</span>
						</a>
						
						<!-- Combined Teachers Dropdown Menu -->
						<div class="nav-dropdown-container">
							<button 
								type="button" 
								class="nav-item nav-dropdown-trigger" 
								class:active={currentRoute.startsWith('/sevakas') || currentRoute.startsWith('/teachers')}
								onclick={() => showTeachersDropdown = !showTeachersDropdown}
							>
								<span class="nav-icon">🧘</span>
								<span class="nav-label">Unterrichtende</span>
								<span class="dropdown-arrow">{showTeachersDropdown ? '▼' : '▶'}</span>
							</button>
							
							{#if showTeachersDropdown}
								<div class="nav-dropdown-menu">
									<a 
										href={appPath('/sevakas')} 
										class="nav-dropdown-item" 
										class:active={currentRoute.startsWith('/sevakas')}
									>
										<span class="nav-icon">👥</span>
										<span class="nav-label">Sevakas</span>
									</a>
									<a 
										href={appPath('/teachers')} 
										class="nav-dropdown-item" 
										class:active={currentRoute.startsWith('/teachers')}
									>
										<span class="nav-icon">👤</span>
										<span class="nav-label">Externe Seminarleiter</span>
									</a>
								</div>
							{/if}
						</div>

						<a 
							href={appPath('/settings')} 
							class="nav-item" 
							class:active={currentRoute === '/settings'}
						>
							<span class="nav-icon">⚙️</span>
							<span class="nav-label">Einstellungen</span>
						</a>

						<!-- Snycronisations Button -->
						<button 
							type="button" 
							class="nav-item sync-action-btn" 
							class:syncing={isSyncing}
							onclick={async () => {
								await syncData();
								window.dispatchEvent(new CustomEvent('rapla-data-synced'));
							}}
							disabled={isSyncing}
							title="Lade neueste Urlaube & Wünsche neu vom Server"
						>
							<span class="nav-icon icon-spin" class:spinning={isSyncing}>🔄</span>
							<span class="nav-label">{isSyncing ? 'Synchronisiere...' : 'Daten synchronisieren'}</span>
						</button>
					</nav>

					<!-- Bottom Logout Button -->
					<div class="sidebar-footer">
						<button 
							type="button" 
							class="logout-sidebar-btn" 
							onclick={() => {
								clearStoredUserRole();
								goto(appPath('/login'));
							}}
						>
							🚪 Abmelden
						</button>
					</div>
				</aside>

				<!-- Main Content Area -->
				<main class="main-content">
					<!-- Header Search Bar & User info -->
					<header class="top-header">
						<div style="display: flex; align-items: center; gap: 0.75rem;">
							<button 
								type="button" 
								class="hamburger-menu" 
								onclick={() => mobileMenuOpen = !mobileMenuOpen} 
								aria-label="Menü öffnen"
							>
								☰
							</button>
							<div class="studio-selector">
								<strong>Yoga Vidya Rapla 2.0</strong>
							</div>
						</div>

						<!-- Quick Navigation Header Pills (Desktop & Tablet) -->
						<div class="top-nav-pills">
							<a 
								href={appPath(userRole === 'team' ? '/wochenplan' : '/schedule')} 
								class="top-pill-btn"
								class:active={(currentRoute.startsWith('/schedule') || currentRoute.startsWith('/wochenplan')) && page.url.searchParams.get('tab') !== 'occupancy' && page.url.searchParams.get('tab') !== 'raumbelegung' && page.url.searchParams.get('tab') !== 'seminare' && page.url.searchParams.get('tab') !== 'autoorga' && page.url.searchParams.get('tab') !== 'auto' && page.url.searchParams.get('tab') !== 'ebikeorga' && page.url.searchParams.get('tab') !== 'ebike' && page.url.searchParams.get('tab') !== 'ebike-orga' && page.url.searchParams.get('tab') !== 'e-bike'}
							>
								<span>📅</span> Wochenplan
							</a>
							<a 
								href={appPath(userRole === 'team' ? '/wochenplan?tab=seminare' : '/schedule?tab=seminare')} 
								class="top-pill-btn pill-seminar"
								class:active={currentRoute.startsWith('/seminare') || page.url.searchParams.get('tab') === 'seminare'}
							>
								<span>🧘‍♀️</span> Seminare
							</a>

							<!-- Orga Dropdown Pill -->
							<div class="top-pill-dropdown-container" bind:this={topOrgaDropdownRef}>
								<button 
									type="button" 
									class="top-pill-btn pill-orga"
									class:active={currentRoute.startsWith('/raumbelegung') || page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'raumbelegung' || page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto' || page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike'}
									onclick={(e) => { e.stopPropagation(); showTopOrgaDropdown = !showTopOrgaDropdown; }}
									aria-haspopup="true"
									aria-expanded={showTopOrgaDropdown}
								>
									<span>📋</span> Orga <span class="pill-chevron" class:open={showTopOrgaDropdown}>▾</span>
								</button>

								{#if showTopOrgaDropdown}
									<div class="top-pill-dropdown-menu" role="menu">
										<a 
											href={appPath(userRole === 'team' ? '/wochenplan?tab=raumbelegung' : '/schedule?tab=occupancy')} 
											class="top-pill-dropdown-item"
											class:active={currentRoute.startsWith('/raumbelegung') || page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'raumbelegung'}
											onclick={() => showTopOrgaDropdown = false}
										>
											<span>🏛️</span> Raumbelegung
										</a>
										<a 
											href={appPath(userRole === 'team' ? '/wochenplan?tab=autoorga' : '/schedule?tab=autoorga')} 
											class="top-pill-dropdown-item"
											class:active={page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto'}
											onclick={() => showTopOrgaDropdown = false}
										>
											<span>🚗</span> Autoorga
										</a>
										<a 
											href={appPath(userRole === 'team' ? '/wochenplan?tab=ebikeorga' : '/schedule?tab=ebikeorga')} 
											class="top-pill-dropdown-item"
											class:active={page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike'}
											onclick={() => showTopOrgaDropdown = false}
										>
											<span>🚲</span> E-Bike Orga
										</a>
									</div>
								{/if}
							</div>
						</div>
					</header>

					<div class="content-wrapper" class:shiva-full-bleed={currentRoute.startsWith('/admin-todos')}>
						{@render children()}
					</div>
				</main>
			</div>

			{#if userRole === 'admin' || userRole === 'viewer'}
				<UpcomingSeminarsPopup />
			{/if}
	{/if}

	{#if todoManager.activeReminder}
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="global-reminder-overlay" onclick={() => todoManager.dismissReminder(todoManager.activeReminder!.id)}>
			<div class="global-reminder-card glass-card" onclick={(e) => e.stopPropagation()}>
				<div class="reminder-header">
					<span class="reminder-icon">⏰</span>
					<h3>Seminar-Aufgabe fällig</h3>
				</div>
				<div class="reminder-body">
					<p class="reminder-seminar">Seminar: <strong>{todoManager.activeReminder.seminarTitle}</strong> ({todoManager.activeReminder.seminarDate})</p>
					<div class="reminder-task-box">
						<span class="category-badge {todoManager.activeReminder.category}">
							{getCategoryLabel(todoManager.activeReminder.category)}
						</span>
						<p class="reminder-text">{todoManager.activeReminder.text}</p>
					</div>
				</div>
				<div class="reminder-footer">
					<button type="button" class="btn btn-secondary btn-snooze" onclick={() => todoManager.snoozeTodo(todoManager.activeReminder!.id)}>
						💤 Später (15 Min.)
					</button>
					<button type="button" class="btn btn-primary btn-done" onclick={() => {
						todoManager.toggleTodo(todoManager.activeReminder!.id);
						todoManager.activeReminder = null;
					}}>
						✓ Erledigt
					</button>
					<button type="button" class="btn btn-close-rem" onclick={() => todoManager.dismissReminder(todoManager.activeReminder!.id)}>
						Ausblenden
					</button>
				</div>
			</div>
		</div>
	{/if}
{:else}
	<div class="auth-loading-screen">
		<div class="spinner"></div>
		<p style="margin-top: 1rem; font-family: 'Outfit', sans-serif;">Yoga Vidya Rapla 2.0 wird geladen...</p>
	</div>
{/if}

<style>
	.layout-container {
		display: flex;
		min-height: 100vh;
		background-color: var(--bg-main);
	}

	.sidebar {
		width: 250px;
		height: 100vh;
		position: fixed;
		top: 0;
		left: 0;
		display: flex;
		flex-direction: column;
		padding: 2rem 1.25rem;
		z-index: 100;
		background-color: var(--secondary); /* Light warm Sand/Beige sidebar */
		color: var(--text-primary);
		border-right: 1px solid var(--border-color);
		transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
	}

	.logo-area {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.75rem;
		padding-bottom: 1rem;
		margin-bottom: 1rem;
		border-bottom: 1px solid rgba(234, 217, 201, 0.6);
	}

	.logo-img-wrapper {
		width: 100px;
		height: 100px;
		border-radius: 50%;
		border: 2px solid var(--border-color);
		background-color: #f7f2eb;
		box-shadow: var(--shadow-main);
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: var(--transition-smooth);
	}

	.logo-img-wrapper:hover {
		transform: scale(1.05);
		border-color: var(--primary);
		box-shadow: var(--shadow-glow);
	}

	.logo-img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		transform: scale(1.25);
		transition: var(--transition-smooth);
	}

	.logo-img-wrapper:hover .logo-img {
		transform: scale(1.35);
	}

	.logo-text h2 {
		font-family: 'Outfit', sans-serif;
		font-size: 1.25rem;
		font-weight: 800;
		color: #960040;
		letter-spacing: 0.05em;
		line-height: 1.2;
		margin: 0;
	}

	.logo-text span {
		font-size: 0.75rem;
		color: var(--text-secondary);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.nav-menu {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		flex-grow: 1;
		overflow-y: auto;
	}

	.nav-menu::-webkit-scrollbar {
		width: 4px;
	}
	.nav-menu::-webkit-scrollbar-thumb {
		background: rgba(217, 119, 36, 0.15);
		border-radius: 2px;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.65rem 0.85rem;
		color: var(--text-secondary);
		text-decoration: none;
		border-radius: 10px;
		font-weight: 600;
		font-size: 0.9rem;
		transition: var(--transition-smooth);
	}

	.nav-item:hover {
		color: var(--text-primary);
		background: rgba(234, 217, 201, 0.5);
	}

	.nav-item.active {
		color: #ffffff;
		background: var(--primary); /* Active solid Saffron background */
		box-shadow: 0 4px 12px 0 rgba(217, 119, 36, 0.25);
	}

	.nav-icon {
		font-size: 1.1rem;
	}

	.admin-todo-badge {
		margin-left: auto;
		background: #ef4444;
		color: #ffffff;
		font-size: 0.72rem;
		font-weight: 800;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		line-height: 1.2;
		box-shadow: 0 2px 5px rgba(239, 68, 68, 0.35);
	}

	.nav-item.active .admin-todo-badge {
		background: #ffffff;
		color: var(--primary);
	}

	.sidebar-footer {
		margin-top: auto;
		padding-top: 1.25rem;
		border-top: 1px solid rgba(234, 217, 201, 0.6);
	}

	.main-content {
		margin-left: 250px;
		flex-grow: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	/* Top Header Bar */
	.top-header {
		height: 70px;
		background: #ffffff;
		border-bottom: 1px solid var(--border-color);
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 2rem;
		position: sticky;
		top: 0;
		z-index: 50;
	}

	.top-nav-pills {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.top-pill-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.95rem;
		border-radius: 9999px;
		font-size: 0.85rem;
		font-weight: 600;
		color: #475569;
		background: #f8fafc;
		text-decoration: none;
		border: 1px solid #e2e8f0;
		transition: all 0.2s ease;
	}

	.top-pill-btn:hover {
		background: #f1f5f9;
		color: #1e293b;
		border-color: #cbd5e1;
	}

	.top-pill-btn.active {
		background: #ea580c;
		color: #ffffff;
		border-color: #ea580c;
		box-shadow: 0 2px 6px rgba(234, 88, 12, 0.25);
	}

	.top-pill-btn.pill-seminar.active {
		background: #d97706;
		border-color: #d97706;
		box-shadow: 0 2px 6px rgba(217, 119, 6, 0.25);
	}

	.top-pill-btn.pill-orga {
		cursor: pointer;
		font-family: inherit;
	}

	.top-pill-btn.pill-orga.active {
		background: #0284c7;
		border-color: #0284c7;
		color: #ffffff;
		box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);
	}

	.top-pill-dropdown-container {
		position: relative;
		display: inline-flex;
	}

	.pill-chevron {
		font-size: 0.75rem;
		margin-left: 0.15rem;
		transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1);
		display: inline-block;
	}

	.pill-chevron.open {
		transform: rotate(180deg);
	}

	.top-pill-dropdown-menu {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		min-width: 190px;
		background: #ffffff;
		border: 1px solid #e2e8f0;
		border-radius: 12px;
		box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.08);
		padding: 0.35rem;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		z-index: 1000;
		animation: fadeInMenu 0.15s ease-out;
	}

	@keyframes fadeInMenu {
		from {
			opacity: 0;
			transform: translateY(-4px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.top-pill-dropdown-item {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.55rem 0.8rem;
		border-radius: 8px;
		color: #475569;
		text-decoration: none;
		font-size: 0.85rem;
		font-weight: 600;
		transition: all 0.15s ease;
	}

	.top-pill-dropdown-item:hover {
		background: #f1f5f9;
		color: #0f172a;
	}

	.top-pill-dropdown-item.active {
		background: #e0f2fe;
		color: #0369a1;
		font-weight: 700;
	}

	@media (max-width: 768px) {
		.top-nav-pills {
			display: none;
		}
	}

	.studio-selector {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.95rem;
		font-weight: 700;
		color: var(--text-primary);
	}





	.content-wrapper {
		max-width: 1400px;
		margin: 0 auto;
		width: 100%;
		padding: 2.5rem;
	}

	.content-wrapper.shiva-full-bleed {
		max-width: none;
		padding: 0;
		margin: 0;
	}

	/* Navigation Dropdown Styles */
	.nav-dropdown-container {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.nav-dropdown-trigger {
		background: transparent;
		border: none;
		width: 100%;
		text-align: left;
		cursor: pointer;
		font-family: inherit;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		position: relative;
	}

	.dropdown-arrow {
		margin-left: auto;
		font-size: 0.7rem;
		opacity: 0.7;
		transition: transform 0.2s ease;
	}

	.nav-dropdown-trigger.active {
		color: var(--text-primary);
		background: rgba(234, 217, 201, 0.4);
	}

	.nav-dropdown-menu {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding-left: 1.25rem;
		border-left: 2px solid rgba(234, 217, 201, 0.4);
		margin-left: 1.25rem;
		margin-top: 0.1rem;
		margin-bottom: 0.25rem;
	}

	.nav-dropdown-item {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		padding: 0.5rem 0.75rem;
		color: var(--text-secondary);
		text-decoration: none;
		border-radius: 8px;
		font-weight: 600;
		font-size: 0.85rem;
		transition: var(--transition-smooth);
	}

	.nav-dropdown-item:hover {
		color: var(--text-primary);
		background: rgba(234, 217, 201, 0.4);
	}

	.nav-dropdown-item.active {
		color: #ffffff;
		background: var(--primary);
		box-shadow: 0 3px 8px 0 rgba(217, 119, 36, 0.15);
	}

	.sidebar-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(42, 27, 27, 0.35);
		backdrop-filter: blur(4px);
		-webkit-backdrop-filter: blur(4px);
		z-index: 999;
	}

	.hamburger-menu {
		display: none;
	}

	@media (max-width: 1024px) {
		.sidebar {
			transform: translateX(-100%);
			z-index: 1000;
		}
		.sidebar.open {
			transform: translateX(0);
		}
		.main-content {
			margin-left: 0 !important;
		}
		.hamburger-menu {
			display: flex;
			align-items: center;
			justify-content: center;
			background: none;
			border: none;
			font-size: 1.75rem;
			cursor: pointer;
			color: var(--primary);
			padding: 0.5rem;
			border-radius: 8px;
			transition: var(--transition-smooth);
		}
		.hamburger-menu:hover {
			background: rgba(150, 0, 64, 0.05);
		}
		.top-header {
			padding: 0 1.25rem;
		}
	}

	@media (max-width: 768px) {


		.content-wrapper {
			padding: 1.25rem 1rem;
		}
	}

	.logout-sidebar-btn {
		width: 100%;
		padding: 0.65rem 0.85rem;
		border: 1px solid var(--border-color);
		background-color: var(--bg-card);
		color: var(--primary);
		border-radius: 10px;
		font-weight: 700;
		font-size: 0.9rem;
		cursor: pointer;
		font-family: inherit;
		transition: var(--transition-smooth);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	.logout-sidebar-btn:hover {
		background-color: var(--primary);
		color: white;
		box-shadow: 0 4px 10px rgba(150, 0, 64, 0.15);
		border-color: var(--primary);
	}

	.auth-loading-screen {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background-color: var(--bg-main);
		font-family: 'Outfit', sans-serif;
		color: var(--text-secondary);
	}

	.spinner {
		width: 40px;
		height: 40px;
		border: 4px solid var(--secondary);
		border-top: 4px solid var(--primary);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		0% { transform: rotate(0deg); }
		100% { transform: rotate(360deg); }
	}

	.sync-action-btn {
		background: rgba(150, 0, 64, 0.05); /* very light primary */
		border: 1px solid rgba(150, 0, 64, 0.15);
		margin-top: 0.5rem;
		width: 100%;
		cursor: pointer;
		font-family: inherit;
		text-align: left;
		color: var(--primary);
	}

	.sync-action-btn:hover {
		background: rgba(150, 0, 64, 0.1);
		color: var(--primary-hover);
	}

	.sync-action-btn.syncing {
		opacity: 0.7;
		cursor: not-allowed;
	}

	.icon-spin.spinning {
		display: inline-block;
		animation: spin 1s linear infinite;
	}

	/* Global Reminder Overlay Popup */
	.global-reminder-overlay {
		position: fixed;
		top: 0;
		left: 0;
		width: 100vw;
		height: 100vh;
		background: rgba(45, 50, 39, 0.45);
		backdrop-filter: blur(4px);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 9999;
		animation: fadeIn 0.2s ease-out;
		font-family: 'Outfit', sans-serif;
	}

	.global-reminder-card {
		width: 100%;
		max-width: 460px;
		background: #ffffff;
		border-radius: 20px;
		border: 1px solid var(--border-color);
		box-shadow: 0 10px 30px rgba(150, 0, 64, 0.12);
		padding: 2rem;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		animation: scaleUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
	}

	.reminder-header {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		border-bottom: 1px solid var(--border-color);
		padding-bottom: 0.75rem;
	}

	.reminder-icon {
		font-size: 1.75rem;
	}

	.reminder-header h3 {
		font-family: 'Playfair Display', serif;
		color: var(--primary);
		margin: 0;
		font-size: 1.4rem;
	}

	.reminder-body {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.reminder-seminar {
		margin: 0;
		font-size: 0.9rem;
		color: var(--text-secondary);
	}

	.reminder-task-box {
		background: #fdfbf7;
		border: 1px solid var(--border-color);
		border-radius: 12px;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.category-badge {
		align-self: flex-start;
		font-size: 0.75rem;
		font-weight: 700;
		padding: 0.25rem 0.65rem;
		border-radius: 999px;
		text-transform: uppercase;
	}

	.category-badge.check {
		background: rgba(0, 112, 243, 0.08);
		color: #0070f3;
	}

	.category-badge.prepare {
		background: rgba(230, 126, 34, 0.08);
		color: #e67e22;
	}

	.category-badge.communicate {
		background: rgba(142, 68, 173, 0.08);
		color: #8e44ad;
	}

	.category-badge.materials {
		background: rgba(39, 174, 96, 0.08);
		color: #27ae60;
	}

	.reminder-text {
		margin: 0;
		font-size: 1.1rem;
		font-weight: 600;
		color: var(--text-primary);
		line-height: 1.4;
	}

	.reminder-footer {
		display: flex;
		gap: 0.5rem;
		justify-content: flex-end;
		flex-wrap: wrap;
	}

	.btn-snooze {
		background: #f5f2eb !important;
		color: var(--text-primary) !important;
		border: 1px solid var(--border-color) !important;
	}

	.btn-snooze:hover {
		background: #e9e4d9 !important;
	}

	.btn-done {
		background: #27ae60 !important;
		color: #ffffff !important;
		border: 1px solid #27ae60 !important;
	}

	.btn-done:hover {
		background: #219653 !important;
	}

	.btn-close-rem {
		background: transparent !important;
		color: var(--text-secondary) !important;
		border: 1px solid transparent !important;
	}

	.btn-close-rem:hover {
		color: var(--text-primary) !important;
		background: rgba(0, 0, 0, 0.04) !important;
	}

	@keyframes fadeIn {
		from { opacity: 0; }
		to { opacity: 1; }
	}

	@keyframes scaleUp {
		from { transform: scale(0.95); opacity: 0; }
		to { transform: scale(1); opacity: 1; }
	}

	@media print {
		.sidebar,
		.sidebar-backdrop,
		.top-header,
		.reminder-modal-backdrop {
			display: none !important;
		}

		.layout-container {
			display: block !important;
			min-height: auto !important;
		}

		.main-content {
			margin-left: 0 !important;
			width: 100% !important;
			max-width: none !important;
			padding: 0 !important;
		}

		.page-container {
			padding: 0 !important;
			margin: 0 !important;
			max-width: none !important;
		}
	}
</style>
