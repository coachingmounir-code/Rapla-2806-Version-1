<script lang="ts">
  import { onMount } from 'svelte';
  import { todoManager } from '$lib/todoStore.svelte';
  import { SEMINAR_ROOMS } from '$lib/seminarData';
  import { appPath } from '$lib/paths';
  import {
    ALL_NORDSEE_SEMINARS,
    NORDSEE_SEMINAR_LIST_2026_2027,
    getLocalTodayIso,
    isSeminarUpcomingOrOngoing,
    getDeletedUpcomingSeminarIds,
    getUpcomingSeminarOverrides,
    getEffectiveNordseeSeminars,
    deleteUpcomingSeminar,
    restoreUpcomingSeminar,
    updateUpcomingSeminarItem,
    type UpcomingSeminarItem
  } from '$lib/upcomingSeminarsData';

  let nowTick = $state(Date.now());
  let todayIso = $derived(getLocalTodayIso(new Date(nowTick)));

  let deletedUpcomingIds = $state<string[]>(getDeletedUpcomingSeminarIds());
  let upcomingOverrides = $state(getUpcomingSeminarOverrides());

  let effectiveSeminars = $derived<UpcomingSeminarItem[]>(
    getEffectiveNordseeSeminars({
      includeDeleted: false,
      deletedIds: deletedUpcomingIds,
      overrides: upcomingOverrides
    })
  );

  let cancelledSeminars = $derived<UpcomingSeminarItem[]>(
    getEffectiveNordseeSeminars({
      includeDeleted: true,
      deletedIds: deletedUpcomingIds,
      overrides: upcomingOverrides
    }).filter((s) => s.isManuallyCancelled)
  );

  let upcomingSeminars = $derived(
    effectiveSeminars.filter((s) => isSeminarUpcomingOrOngoing(s, todayIso))
  );

  // Seminarauswertung (20.11. bis 06.12.2026)
  let evalNovDecSeminars = $derived(
    effectiveSeminars.filter(
      (s) => s.startDate >= '2026-11-20' && s.endDate <= '2026-12-06'
    )
  );
  let evalNovDecPayingTotal = $derived(
    evalNovDecSeminars.reduce((sum, s) => sum + (s.currentTN || 0), 0)
  );
  let evalNovDecNonPayingTotal = $derived(
    evalNovDecSeminars.reduce((sum, s) => sum + (s.extraStat ?? 0), 0)
  );

  let searchQuery = $state('');
  let filterStatus = $state<'all' | 'open' | 'assigned' | 'eval_nov_dec' | 'cancelled'>('all');
  let lastDeletedSeminar = $state<UpcomingSeminarItem | null>(null);
  let editingSeminarId = $state<string | null>(null);
  let editZahlend = $state(0);
  let editNichtZahlend = $state(0);
  let editMaxTN = $state(10);
  let editLeader = $state('');
  let editRoomId = $state('');
  let saveFeedbackMessage = $state<string | null>(null);
  let saveFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

  function showSaveFeedback(msg: string) {
    saveFeedbackMessage = msg;
    if (saveFeedbackTimer) clearTimeout(saveFeedbackTimer);
    saveFeedbackTimer = setTimeout(() => {
      saveFeedbackMessage = null;
    }, 5000);
  }

  function refreshUpcomingState() {
    deletedUpcomingIds = getDeletedUpcomingSeminarIds();
    upcomingOverrides = getUpcomingSeminarOverrides();
  }

  function handleDeleteSeminarCard(sem: UpcomingSeminarItem) {
    lastDeletedSeminar = sem;
    deleteUpcomingSeminar(sem.id);
    refreshUpcomingState();
  }

  function handleRestoreSeminarCard(semId: string) {
    restoreUpcomingSeminar(semId);
    if (lastDeletedSeminar?.id === semId) {
      lastDeletedSeminar = null;
    }
    refreshUpcomingState();
  }

  function openEditSeminarCard(sem: UpcomingSeminarItem) {
    editingSeminarId = sem.id;
    editZahlend = sem.currentTN;
    editNichtZahlend = sem.extraStat ?? 0;
    editMaxTN = sem.maxTN;
    editLeader = sem.leader;
    editRoomId = sem.roomId || '';
  }

  function saveEditSeminarCard(semId: string) {
    updateUpcomingSeminarItem(semId, {
      currentTN: Math.max(0, Number(editZahlend) || 0),
      extraStat: Math.max(0, Number(editNichtZahlend) || 0),
      maxTN: Math.max(0, Number(editMaxTN) || 0),
      leader: editLeader.trim(),
      roomId: editRoomId
    });
    editingSeminarId = null;
    refreshUpcomingState();
    const roomLabel = SEMINAR_ROOMS.find((r) => r.id === editRoomId)?.name;
    showSaveFeedback(
      roomLabel
        ? `✓ Gespeichert (Raum: ${roomLabel}) – Überschneidungen bei Raum & Seminarleitung werden bei der Wochenplanung automatisch beachtet.`
        : `✓ Gespeichert – Änderungen bei Seminarleitung & Raum werden bei der Wochenplanung automatisch beachtet.`
    );
  }

  let filteredSeminars = $derived.by(() => {
    const baseList = filterStatus === 'cancelled' ? cancelledSeminars : upcomingSeminars;
    return baseList.filter((s) => {
      // Filter by status
      if (filterStatus === 'open' && s.leader !== '') return false;
      if (filterStatus === 'assigned' && s.leader === '') return false;
      if (filterStatus === 'eval_nov_dec' && !(s.startDate >= '2026-11-20' && s.endDate <= '2026-12-06')) return false;

      // Filter by search query
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase().trim();
        const normalizedQuery = query.replace(/–/g, '-');
        const matchesTitle = s.title.toLowerCase().includes(query);
        const matchesLeader = s.leader.toLowerCase().includes(query);
        const matchesRoom = s.roomName ? s.roomName.toLowerCase().includes(query) : false;
        const matchesDate = s.date.toLowerCase().includes(query) || s.date.replace(/–/g, '-').toLowerCase().includes(normalizedQuery);
        const matchesNote = s.note ? s.note.toLowerCase().includes(query) : false;
        return matchesTitle || matchesLeader || matchesRoom || matchesDate || matchesNote;
      }

      return true;
    });
  });

  let openCount = $derived(upcomingSeminars.filter((s) => s.leader === '').length);
  let assignedCount = $derived(upcomingSeminars.filter((s) => s.leader !== '').length);

  let activeSeminarForTodo = $state<UpcomingSeminarItem | null>(null);
  let newTodoText = $state('');
  let newTodoCategory = $state<'check' | 'prepare' | 'communicate' | 'materials'>('check');
  let newTodoReminderTime = $state('');

  function handleAddTodo() {
    if (!newTodoText.trim() || !activeSeminarForTodo) return;
    todoManager.addTodo(
      activeSeminarForTodo.title,
      activeSeminarForTodo.date,
      newTodoText.trim(),
      newTodoCategory,
      newTodoReminderTime ? newTodoReminderTime : null
    );
    newTodoText = '';
    newTodoReminderTime = '';
  }

  function getSeminarTodos(title: string, date: string) {
    return todoManager.todos.filter(t => t.seminarTitle === title && t.seminarDate === date);
  }

  function getCategoryLabel(cat: string) {
    switch (cat) {
      case 'check': return '🔍 Prüfen';
      case 'prepare': return '🛠️ Vorbereiten';
      case 'communicate': return '💬 Kommunizieren';
      case 'materials': return '📦 Material';
      default: return '📋 Aufgabe';
    }
  }
  onMount(() => {
    if (typeof window !== 'undefined') {
      refreshUpcomingState();
      const handleSync = () => {
        refreshUpcomingState();
      };
      const refreshClock = () => { nowTick = Date.now(); };
      const clockInterval = setInterval(refreshClock, 60000);
      window.addEventListener('rapla-data-synced', handleSync);
      window.addEventListener('upcoming-seminars-updated', refreshUpcomingState);
      window.addEventListener('storage', handleSync);
      window.addEventListener('focus', refreshClock);
      document.addEventListener('visibilitychange', refreshClock);
      return () => {
        clearInterval(clockInterval);
        window.removeEventListener('rapla-data-synced', handleSync);
        window.removeEventListener('upcoming-seminars-updated', refreshUpcomingState);
        window.removeEventListener('storage', handleSync);
        window.removeEventListener('focus', refreshClock);
        document.removeEventListener('visibilitychange', refreshClock);
      };
    }
  });
</script>

<!-- Hero Section -->
<div class="hero-card animate-fade-in" style={`background-image: linear-gradient(rgba(0, 0, 0, 0.45), rgba(0, 0, 0, 0.65)), url('${appPath('/nordsee_yoga_beach.jpg')}');`}>
  <div class="hero-content">
    <div class="hero-top-flower">🪷</div>
    <h1>Kommende & offene Seminare</h1>
    <p class="hero-subtitle">Übersicht aller Seminare & Veranstaltungen im Haus Yoga Vidya Nordsee</p>
  </div>
</div>

<div id="seminars-list-anchor"></div>

<div class="seminars-container animate-fade-in">
  <!-- Seminarauswertung Highlight Card (20.11. – 06.12.2026) -->
  <div class="eval-summary-card glass-card">
    <div class="eval-summary-left">
      <span class="eval-eyebrow">📊 SEMINARAUSWERTUNG · YOGA VIDYA NORDSEE</span>
      <h3>Zeitraum: 20. November bis 6. Dezember 2026</h3>
      <p>Mittlere Zahl = <strong>zahlende Gäste</strong> · Rechte Zahl = <strong>nicht zahlende Gäste</strong></p>
    </div>
    <div class="eval-metrics-row">
      <div class="eval-metric-box">
        <span class="eval-metric-num">{evalNovDecSeminars.length}</span>
        <span class="eval-metric-label">Seminare</span>
      </div>
      <div class="eval-metric-box paying">
        <span class="eval-metric-num">{evalNovDecPayingTotal}</span>
        <span class="eval-metric-label">Zahlende Gäste</span>
      </div>
      <div class="eval-metric-box nonpaying">
        <span class="eval-metric-num">{evalNovDecNonPayingTotal}</span>
        <span class="eval-metric-label">Nicht zahlende</span>
      </div>
      <button
        type="button"
        class="eval-filter-btn"
        class:active={filterStatus === 'eval_nov_dec'}
        onclick={() => (filterStatus = filterStatus === 'eval_nov_dec' ? 'all' : 'eval_nov_dec')}
      >
        {filterStatus === 'eval_nov_dec' ? '✓ Gefiltert (Alle zeigen)' : '🔍 Nur 20.11.–06.12. anzeigen'}
      </button>
    </div>
  </div>

  <!-- Interactive Filters Toolbar -->
  <div class="filters-toolbar glass-card">
    <div class="search-input-wrapper">
      <span class="search-icon">🔍</span>
      <input 
        type="text" 
        placeholder="Seminarname, Seminarleiter oder Datum suchen..." 
        bind:value={searchQuery}
        class="search-input"
      />
      {#if searchQuery}
        <button class="clear-search-btn" onclick={() => searchQuery = ''}>✕</button>
      {/if}
    </div>

    <div class="filter-chips">
      <button 
        class="chip-btn" 
        class:active={filterStatus === 'all'} 
        onclick={() => filterStatus = 'all'}
      >
        <span>🌟 Alle</span>
        <span class="chip-count">{upcomingSeminars.length}</span>
      </button>
      <button 
        class="chip-btn" 
        class:active={filterStatus === 'eval_nov_dec'} 
        onclick={() => filterStatus = 'eval_nov_dec'}
      >
        <span>📊 20.11.–06.12.</span>
        <span class="chip-count">{evalNovDecSeminars.length}</span>
      </button>
      <button 
        class="chip-btn chip-open" 
        class:active={filterStatus === 'open'} 
        onclick={() => filterStatus = 'open'}
      >
        <span>⚠️ Offen (nicht belegt)</span>
        <span class="chip-count count-open">{openCount}</span>
      </button>
      <button 
        class="chip-btn chip-assigned" 
        class:active={filterStatus === 'assigned'} 
        onclick={() => filterStatus = 'assigned'}
      >
        <span>✓ Belegt</span>
        <span class="chip-count count-assigned">{assignedCount}</span>
      </button>
      {#if cancelledSeminars.length > 0}
        <button 
          class="chip-btn chip-cancelled" 
          class:active={filterStatus === 'cancelled'} 
          onclick={() => filterStatus = 'cancelled'}
        >
          <span>🚫 Storniert</span>
          <span class="chip-count">{cancelledSeminars.length}</span>
        </button>
      {/if}
    </div>
  </div>

  {#if lastDeletedSeminar}
    <div class="seminar-undo-banner">
      <span>
        🗑️ Seminar <strong>„{lastDeletedSeminar.title}“</strong> ({lastDeletedSeminar.date}) wurde manuell als storniert gelöscht.
      </span>
      <div class="seminar-undo-actions">
        <button type="button" class="btn-undo-restore" onclick={() => lastDeletedSeminar && handleRestoreSeminarCard(lastDeletedSeminar.id)}>
          ↩️ Rückgängig
        </button>
        <button type="button" class="btn-undo-close" onclick={() => (lastDeletedSeminar = null)}>✕</button>
      </div>
    </div>
  {/if}

  {#if saveFeedbackMessage}
    <div class="seminar-save-feedback-banner">
      <span>{saveFeedbackMessage}</span>
      <button type="button" class="btn-undo-close" onclick={() => (saveFeedbackMessage = null)}>✕</button>
    </div>
  {/if}

  <!-- Seminars Grid / List -->
  <div class="seminars-list">
    {#if filteredSeminars.length === 0}
      <div class="no-results glass-card">
        <span class="no-results-icon">🪷</span>
        <h3>Keine Seminare gefunden</h3>
        <p>Bitte passe deine Suchkriterien oder Filter an.</p>
      </div>
    {:else}
      {#each filteredSeminars as seminar (seminar.id)}
        {@const todos = getSeminarTodos(seminar.title, seminar.date)}
        {@const openTodos = todos.filter(t => t.status === 'pending')}
        <div 
          class="seminar-card glass-card" 
          class:unassigned={seminar.leader === ''}
          class:special-event={seminar.title.includes('Tag der offenen Tür')}
          class:strikethrough-card={seminar.isStrikethrough || seminar.isManuallyCancelled}
        >
          <!-- Left Column: Date & Location Info -->
          <div class="seminar-date-sec">
            <span class="calendar-icon">📅</span>
            <div class="date-text-wrapper">
              <strong class="date-range">{seminar.date}</strong>
              <span class="location-badge">📍 {seminar.location}</span>
            </div>
            {#if seminar.isWE}
              <span class="weekend-tag">WE</span>
            {/if}
          </div>

          <!-- Middle Column: Seminar Title & Leader Info -->
          <div class="seminar-info-sec">
            {#if seminar.title.includes('Tag der offenen Tür')}
              <div class="special-event-pill">
                <span>⭐ Besonderes Event</span>
              </div>
            {/if}
            {#if seminar.isManuallyCancelled}
              <div class="strikethrough-pill">
                <span>🚫 Intern storniert / manuell gelöscht</span>
              </div>
            {:else if seminar.isStrikethrough}
              <div class="strikethrough-pill">
                <span>🚫 Durchgestrichen (Absage unbestätigt)</span>
              </div>
            {/if}
            <h3 class="seminar-title">
              {#if seminar.isStrikethrough || seminar.isManuallyCancelled}
                <del>{seminar.title}</del>
              {:else}
                {seminar.title}
              {/if}
            </h3>
            
            {#if seminar.leader !== ''}
              <div class="leader-row">
                <span class="leader-icon">🧘</span>
                <span class="leader-label">Seminarleiter:</span>
                {#if seminar.leaderPrefixBadge}
                  <span class="leader-prefix-green-badge" title={seminar.note || ''}>{seminar.leaderPrefixBadge}</span>
                {/if}
                <strong class="leader-names">{seminar.leader}</strong>
              </div>
            {:else}
              <div class="leader-row open-leader">
                <span class="leader-icon">⚠️</span>
                <strong class="open-label">Offen / Nicht belegt</strong>
              </div>
            {/if}

            {#if seminar.roomName}
              <div class="seminar-room-row" title="Zugewiesener Seminarraum (wird bei der Wochenplanung gegen Überschneidungen geprüft)">
                <span class="room-pill-icon">🏛️</span>
                <span class="room-pill-label">Raum:</span>
                <strong class="room-pill-name">{seminar.roomName}</strong>
              </div>
            {/if}

            {#if seminar.note}
              <div class="seminar-note-hint">
                <span>ℹ️ {seminar.note}</span>
              </div>
            {/if}

            {#if editingSeminarId === seminar.id}
              <div class="inline-sem-edit-card">
                <div class="inline-sem-edit-grid">
                  <label>
                    <span>Zahlend</span>
                    <input type="number" min="0" bind:value={editZahlend} />
                  </label>
                  <label>
                    <span>Nicht zahlend</span>
                    <input type="number" min="0" bind:value={editNichtZahlend} />
                  </label>
                  <label>
                    <span>Max. TN</span>
                    <input type="number" min="0" bind:value={editMaxTN} />
                  </label>
                </div>
                <label class="inline-sem-leader-label">
                  <span>Seminarleitung</span>
                  <input type="text" placeholder="Name der Seminarleitung (leer = offen)" bind:value={editLeader} />
                </label>
                <label class="inline-sem-leader-label">
                  <span>Raum für dieses Seminar</span>
                  <select bind:value={editRoomId}>
                    <option value="">-- Kein Raum festgelegt --</option>
                    {#each SEMINAR_ROOMS as rm (rm.id)}
                      <option value={rm.id}>{rm.icon} {rm.name}</option>
                    {/each}
                  </select>
                </label>
                <div class="inline-sem-edit-actions">
                  <button type="button" class="btn-inline-save" onclick={() => saveEditSeminarCard(seminar.id)}>
                    ✓ Speichern
                  </button>
                  <button type="button" class="btn-inline-cancel" onclick={() => (editingSeminarId = null)}>
                    Abbrechen
                  </button>
                </div>
              </div>
            {/if}

            <!-- To-Dos & Quick Actions Section -->
            <div class="todo-badge-wrapper">
              <button type="button" class="btn-card-todo" onclick={() => activeSeminarForTodo = seminar}>
                📋 To-Dos
                {#if todos.length > 0}
                  <span class="badge-count" class:has-pending={openTodos.length > 0}>
                    {openTodos.length} offene ({todos.length} gesamt)
                  </span>
                {:else}
                  <span class="badge-count empty">0 Aufgaben</span>
                {/if}
              </button>
              <button
                type="button"
                class="btn-card-edit-stats"
                onclick={() => (editingSeminarId === seminar.id ? (editingSeminarId = null) : openEditSeminarCard(seminar))}
                title="Anmeldezahlen (Zahlend / Nicht zahlend), Seminarleitung oder Raum bearbeiten"
              >
                ✏️ Zahlen / SL / Raum bearbeiten
              </button>
              {#if seminar.isManuallyCancelled}
                <button
                  type="button"
                  class="btn-card-restore-sem"
                  onclick={() => handleRestoreSeminarCard(seminar.id)}
                  title="Storniertes Seminar wiederherstellen"
                >
                  ↩️ Wiederherstellen
                </button>
              {:else}
                <button
                  type="button"
                  class="btn-card-delete-sem"
                  onclick={() => handleDeleteSeminarCard(seminar)}
                  title="Seminar intern stornieren / manuell löschen"
                >
                  🗑️ Stornieren
                </button>
              {/if}
            </div>
          </div>

          <!-- Right Column: Registration / Capacity Info -->
          <div class="seminar-stats-sec">
            <div class="stats-header">
              <span class="stats-icon">👥</span>
              <span>Zahlend:</span>
            </div>
            <div class="participants-count">
              {#if seminar.maxTN > 0}
                <strong class:overbooked-num={seminar.currentTN > seminar.maxTN}>{seminar.currentTN}</strong>
                <span class="cap-slash">/</span>
                <span class="cap-total">{seminar.maxTN}</span>
                {#if seminar.currentTN > seminar.maxTN}
                  <span class="overbooked-pill" title="Zahlende Gäste übersteigen angegebene Maximalzahl">+{seminar.currentTN - seminar.maxTN}</span>
                {/if}
              {:else}
                <strong>{seminar.currentTN}</strong> <span class="cap-unlimited">(Max. 0)</span>
              {/if}
            </div>

            {#if seminar.maxTN > 0}
              {@const pct = (seminar.currentTN / seminar.maxTN) * 100}
              <div class="progress-bar-bg">
                <div class="progress-bar-fill" class:overbooked-fill={seminar.currentTN > seminar.maxTN} style="width: {Math.min(pct, 100)}%;"></div>
              </div>
            {/if}

            <div class="stats-tuple-sub" title="Zahlende Gäste / Nicht zahlende Gäste (Max. {seminar.maxTN})">
              Zahlend: <strong>{seminar.currentTN}</strong> · Nicht zahlend: <strong>{seminar.extraStat ?? 0}</strong>
            </div>
          </div>
        </div>
      {/each}
    {/if}
  </div>

  <!-- Footer Info -->
  <div class="seminar-list-footer">
    <p class="footer-timestamp">Seminar- und Kursliste Nordsee (Oktober 2025 – März 2027 · {NORDSEE_SEMINAR_LIST_2026_2027.length} übertragene Einträge)</p>
  </div>
</div>

{#if activeSeminarForTodo}
  {@const currentTodos = getSeminarTodos(activeSeminarForTodo.title, activeSeminarForTodo.date)}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" onclick={() => activeSeminarForTodo = null}>
    <div class="modal-content glass-card todo-modal" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header">
        <h2>📋 To-Dos & Erinnerungen</h2>
        <button class="close-btn" onclick={() => activeSeminarForTodo = null}>✕</button>
      </div>

      <div class="modal-body">
        <div class="seminar-details-header">
          <h3>{activeSeminarForTodo.title}</h3>
          <p>📅 {activeSeminarForTodo.date} | 📍 {activeSeminarForTodo.location}</p>
        </div>

        <div class="todo-section">
          <h4>Aufgabenliste</h4>
          
          {#if currentTodos.length === 0}
            <p class="no-todos-msg">Bisher keine To-Dos für dieses Seminar angelegt.</p>
          {:else}
            <div class="todo-items-list">
              {#each currentTodos as todo}
                <div class="todo-item" class:completed={todo.status === 'completed'}>
                  <input 
                    type="checkbox" 
                    checked={todo.status === 'completed'} 
                    onchange={() => todoManager.toggleTodo(todo.id)} 
                  />
                  <div class="todo-item-info">
                    <span class="category-badge {todo.category}">
                      {getCategoryLabel(todo.category)}
                    </span>
                    <span class="todo-item-text">{todo.text}</span>
                    {#if todo.reminderTime}
                      <span class="todo-item-time">
                        ⏰ {new Date(todo.reminderTime).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    {/if}
                  </div>
                  <button type="button" class="delete-todo-btn" onclick={() => todoManager.deleteTodo(todo.id)}>🗑️</button>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        <div class="divider"></div>

        <div class="add-todo-section">
          <h4>Neue Aufgabe hinzufügen</h4>
          <div class="form-group">
            <label class="form-label" for="new-todo-text">Aufgabe</label>
            <input 
              id="new-todo-text" 
              type="text" 
              class="form-input" 
              placeholder="z. B. Skripte kopieren, Mail an SL senden..." 
              bind:value={newTodoText} 
            />
          </div>

          <div class="grid-cols-2" style="gap: 1rem; display: grid; grid-template-columns: 1fr 1fr;">
            <div class="form-group">
              <label class="form-label" for="new-todo-cat">Kategorie</label>
              <select id="new-todo-cat" class="form-select" bind:value={newTodoCategory}>
                <option value="check">🔍 Prüfen</option>
                <option value="prepare">🛠️ Vorbereiten</option>
                <option value="communicate">💬 Kommunizieren</option>
                <option value="materials">📦 Material besorgen</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="new-todo-time">Erinnerung am</label>
              <input 
                id="new-todo-time" 
                type="datetime-local" 
                class="form-input" 
                bind:value={newTodoReminderTime} 
              />
            </div>
          </div>

          <button type="button" class="btn btn-primary w-full" style="margin-top: 1rem; width: 100%;" onclick={handleAddTodo}>
            ＋ Aufgabe hinzufügen
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<style>
  /* Hero Card Banner */
  .hero-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background-size: cover;
    background-position: center 33%; /* Adjusted to show faces and bodies in optimal balance */
    border: 1px solid var(--border-color);
    border-radius: 20px;
    padding: 2.25rem 2.5rem;
    box-shadow: var(--shadow-main);
    overflow: hidden;
    position: relative;
    min-height: 220px;
    gap: 2rem;
  }

  .hero-content {
    max-width: 100%;
    z-index: 10;
    color: #ffffff;
    text-shadow: 0 2px 4px rgba(45, 50, 39, 0.4);
  }

  .hero-top-flower {
    font-size: 1.8rem;
    margin-bottom: 0.25rem;
  }

  .hero-content h1 {
    font-family: 'Playfair Display', serif;
    font-size: 2.2rem;
    font-weight: 800;
    color: #ffffff;
    line-height: 1.25;
    margin: 0;
  }

  .hero-subtitle {
    font-size: 0.95rem;
    color: #fff9e6;
    margin-top: 0.5rem;
    font-weight: 500;
    opacity: 0.95;
    line-height: 1.4;
  }

  @media (max-width: 950px) {
    .hero-card {
      flex-direction: column;
      align-items: stretch;
      padding: 1.75rem 1.25rem;
      gap: 1.25rem;
    }
    .hero-content {
      max-width: 100%;
    }
  }

  /* Seminars Section Styling */
  .seminars-container {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    margin-top: 2rem;
  }

  /* Filters Toolbar */
  .filters-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1.5rem;
    padding: 1.25rem 1.5rem;
    background: rgba(255, 253, 248, 0.8);
    border-radius: 16px;
    border: 1px solid var(--border-color);
  }

  @media (max-width: 900px) {
    .filters-toolbar {
      flex-direction: column;
      align-items: stretch;
      gap: 1rem;
    }
  }

  .search-input-wrapper {
    position: relative;
    display: flex;
    align-items: center;
    flex-grow: 1;
    max-width: 480px;
  }

  .search-icon {
    position: absolute;
    left: 1rem;
    font-size: 1rem;
    opacity: 0.6;
  }

  .search-input {
    width: 100%;
    padding: 0.65rem 1rem 0.65rem 2.5rem;
    border-radius: 10px;
    border: 1px solid var(--border-color);
    background: #ffffff;
    font-family: inherit;
    font-size: 0.9rem;
    color: var(--text-primary);
    transition: var(--transition-smooth);
  }

  .search-input:focus {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px rgba(150, 0, 64, 0.1);
  }

  .clear-search-btn {
    position: absolute;
    right: 0.75rem;
    background: none;
    border: none;
    cursor: pointer;
    font-size: 0.85rem;
    opacity: 0.5;
    padding: 0.2rem;
  }

  .clear-search-btn:hover {
    opacity: 0.9;
  }

  .filter-chips {
    display: flex;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .chip-btn {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.55rem 1rem;
    border-radius: 999px;
    border: 1px solid var(--border-color);
    background: #ffffff;
    font-family: inherit;
    font-weight: 600;
    font-size: 0.85rem;
    color: var(--text-secondary);
    cursor: pointer;
    transition: var(--transition-smooth);
  }

  .chip-btn:hover {
    background: #fff9e6;
    color: var(--text-primary);
    border-color: #ffe082;
  }

  .chip-btn.active {
    background: var(--primary);
    color: #ffffff;
    border-color: var(--primary);
  }

  .chip-count {
    font-size: 0.75rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: rgba(150, 0, 64, 0.08);
    color: var(--primary);
    font-weight: 700;
  }

  .chip-btn.active .chip-count {
    background: rgba(255, 255, 255, 0.2);
    color: #ffffff;
  }

  .chip-open .chip-count {
    background: rgba(217, 119, 36, 0.1);
    color: var(--accent);
  }

  .chip-open.active .chip-count {
    background: rgba(255, 255, 255, 0.2);
    color: #ffffff;
  }

  /* Seminars List Grid */
  .seminars-list {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .no-results {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3.5rem 2rem;
    text-align: center;
    background: rgba(255, 253, 248, 0.8);
  }

  .no-results-icon {
    font-size: 3rem;
    margin-bottom: 0.75rem;
  }

  .no-results h3 {
    font-family: 'Playfair Display', serif;
    color: var(--text-primary);
    margin-bottom: 0.35rem;
  }

  .no-results p {
    color: var(--text-secondary);
    font-size: 0.9rem;
  }

  /* Seminar Card */
  .seminar-card {
    display: grid;
    grid-template-columns: 220px 1fr 180px;
    align-items: center;
    gap: 2rem;
    padding: 1.25rem 1.75rem;
    background: #ffffff;
    border-radius: 16px;
    border: 1px solid var(--border-color);
    box-shadow: 0 4px 10px rgba(150, 0, 64, 0.02);
    transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease;
  }

  @media (max-width: 950px) {
    .seminar-card {
      grid-template-columns: 1fr;
      gap: 1rem;
      padding: 1.25rem;
    }
  }

  .seminar-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-main);
    border-color: #ffe082;
    background: #fffdfb;
  }

  /* Highlight Style for Unassigned/Open Seminars */
  .seminar-card.unassigned {
    border-left: 8px solid #ff9800; /* Thicker, high-contrast orange border */
    background: #fff7eb; /* Warmer, distinct background tint */
    box-shadow: 0 4px 12px rgba(217, 119, 36, 0.06);
  }

  .seminar-card.unassigned:hover {
    border-left-width: 8px;
    background: #ffeed6; /* Deeper hover highlight */
    border-color: #e65100;
    box-shadow: 0 6px 15px rgba(217, 119, 36, 0.12);
  }

  /* Highlight Style for Special Events (Tag der offenen Tür) */
  .seminar-card.special-event {
    border-left: 8px solid #ffcc00;
    background: linear-gradient(to right, #fffdf2, #ffffff);
    box-shadow: 0 4px 15px rgba(255, 204, 0, 0.12);
    border-color: #ffd54f;
  }

  .seminar-card.special-event:hover {
    border-left-width: 8px;
    background: linear-gradient(to right, #fff9e6, #fffdf8);
    border-color: #ffc107;
    box-shadow: 0 8px 20px rgba(255, 204, 0, 0.22);
  }

  .special-event-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    background: linear-gradient(135deg, #fff5cc, #ffecb3);
    border: 1px solid #ffe082;
    color: #960040;
    font-size: 0.72rem;
    font-weight: 800;
    padding: 0.15rem 0.55rem;
    border-radius: 6px;
    margin-bottom: 0.25rem;
    width: fit-content;
    box-shadow: 0 1px 3px rgba(150, 0, 64, 0.08);
  }

  /* Date & Location Section */
  .seminar-date-sec {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }

  .calendar-icon {
    font-size: 1.25rem;
    color: var(--primary);
  }

  .seminar-card.unassigned .calendar-icon {
    color: var(--accent);
  }

  .date-text-wrapper {
    display: flex;
    flex-direction: column;
    line-height: 1.35;
  }

  .date-range {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .location-badge {
    font-size: 0.78rem;
    color: var(--text-secondary);
    font-weight: 600;
  }

  .weekend-tag {
    font-size: 0.72rem;
    font-weight: 800;
    background: var(--secondary);
    color: var(--text-primary);
    padding: 0.15rem 0.45rem;
    border-radius: 6px;
    text-transform: uppercase;
  }

  /* Seminar Info Section */
  .seminar-info-sec {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .seminar-card.strikethrough-card {
    border-left: 6px solid #9ca3af;
    background: #f9fafb;
    opacity: 0.85;
  }

  .strikethrough-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    background: #fee2e2;
    border: 1px solid #fca5a5;
    color: #991b1b;
    font-size: 0.72rem;
    font-weight: 800;
    padding: 0.15rem 0.55rem;
    border-radius: 6px;
    margin-bottom: 0.2rem;
    width: fit-content;
  }

  .seminar-title {
    font-family: 'Playfair Display', serif;
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--text-primary);
    margin: 0;
    line-height: 1.3;
  }

  .seminar-title del {
    color: #6b7280;
    text-decoration-thickness: 2px;
  }

  .leader-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.88rem;
  }

  .leader-prefix-green-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: #dcfce7;
    color: #15803d;
    border: 1px solid #86efac;
    font-size: 0.74rem;
    font-weight: 800;
    padding: 0.08rem 0.42rem;
    border-radius: 6px;
    line-height: 1.2;
  }

  .seminar-note-hint {
    font-size: 0.76rem;
    color: var(--text-secondary);
    background: #faf6eb;
    border: 1px dashed #e5dec9;
    border-radius: 6px;
    padding: 0.22rem 0.55rem;
    width: fit-content;
    margin-top: 0.1rem;
  }

  .leader-icon {
    font-size: 1rem;
    opacity: 0.8;
  }

  .leader-label {
    color: var(--text-secondary);
    font-weight: 500;
  }

  .leader-names {
    color: var(--primary);
    font-weight: 600;
  }

  /* Open / Unassigned Style */
  .open-leader {
    background: #ffe5cc; /* High-contrast background */
    border: 1px solid #ff9800; /* Clear accent border */
    padding: 0.4rem 0.85rem;
    border-radius: 8px;
    align-self: flex-start;
    box-shadow: 0 2px 4px rgba(217, 119, 36, 0.05);
  }

  .open-label {
    color: #d35400; /* Darker burnt orange for perfect readability */
    font-weight: 800;
    font-size: 0.82rem;
    letter-spacing: 0.02em;
  }

  /* Stats Capacity Section */
  .seminar-stats-sec {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .stats-header {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    color: var(--text-secondary);
    font-weight: 600;
  }

  .stats-icon {
    font-size: 0.9rem;
  }

  .participants-count {
    font-size: 1rem;
    color: var(--text-primary);
  }

  .participants-count strong {
    font-size: 1.25rem;
    font-weight: 800;
  }

  .cap-slash {
    color: var(--border-color);
    margin: 0 0.1rem;
  }

  .cap-total {
    font-weight: 600;
    color: var(--text-secondary);
  }

  .cap-unlimited {
    font-size: 0.8rem;
    color: var(--text-secondary);
    font-style: italic;
  }

  .progress-bar-bg {
    width: 100%;
    height: 6px;
    background: #efe9d7;
    border-radius: 999px;
    overflow: hidden;
    margin-top: 0.2rem;
  }

  .progress-bar-fill {
    height: 100%;
    background: #a3c485; /* Soft sage green fill for registration levels */
    border-radius: 999px;
  }

  .seminar-card.unassigned .progress-bar-fill {
    background: var(--accent);
  }

  .progress-bar-fill.overbooked-fill {
    background: #15803d;
  }

  .overbooked-num {
    color: #15803d;
  }

  .overbooked-pill {
    display: inline-block;
    margin-left: 0.35rem;
    font-size: 0.7rem;
    font-weight: 800;
    background: #dcfce7;
    color: #15803d;
    border: 1px solid #86efac;
    padding: 0.05rem 0.35rem;
    border-radius: 999px;
    vertical-align: middle;
  }

  .stats-tuple-sub {
    font-size: 0.72rem;
    color: var(--text-secondary);
    margin-top: 0.15rem;
  }

  .stats-tuple-sub strong {
    color: var(--text-primary);
    font-weight: 700;
  }

  /* Seminar Footer styling */
  .seminar-list-footer {
    display: flex;
    justify-content: center;
    padding-top: 1.5rem;
    border-top: 1px solid var(--border-color);
    margin-top: 1rem;
  }

  .footer-timestamp {
    font-size: 0.78rem;
    color: var(--text-secondary);
    font-weight: 600;
    font-style: italic;
  }

  /* Seminar Card To-Do Badge Button */
  .todo-badge-wrapper {
    margin-top: 0.75rem;
  }

  .btn-card-todo {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0.8rem;
    border-radius: 8px;
    border: 1px solid var(--border-color);
    background: #fdfbf7;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
    transition: var(--transition-smooth);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
  }

  .btn-card-todo:hover {
    background: #fcf6e8;
    color: var(--text-primary);
    border-color: #ffe082;
    box-shadow: 0 2px 5px rgba(150, 0, 64, 0.05);
  }

  .badge-count {
    background: rgba(150, 0, 64, 0.06);
    color: var(--primary);
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 700;
  }

  .badge-count.has-pending {
    background: #ffeccf;
    color: #d35400;
  }

  .badge-count.empty {
    background: #f3efe5;
    color: var(--text-secondary);
    font-weight: 500;
    opacity: 0.7;
  }

  /* To-Do Modal styling */
  .todo-modal {
    max-width: 580px !important;
  }

  .seminar-details-header {
    background: rgba(150, 0, 64, 0.03);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 1rem;
    margin-bottom: 1.5rem;
  }

  .seminar-details-header h3 {
    font-family: 'Playfair Display', serif;
    color: var(--primary);
    margin: 0 0 0.25rem 0;
    font-size: 1.25rem;
  }

  .seminar-details-header p {
    margin: 0;
    font-size: 0.85rem;
    color: var(--text-secondary);
    font-weight: 600;
  }

  .todo-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .todo-section h4, .add-todo-section h4 {
    margin: 0 0 0.5rem 0;
    font-size: 0.95rem;
    color: var(--text-primary);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    border-bottom: 1px dashed var(--border-color);
    padding-bottom: 0.25rem;
  }

  .no-todos-msg {
    margin: 0;
    color: var(--text-secondary);
    font-style: italic;
    font-size: 0.9rem;
    padding: 1.5rem 0;
    text-align: center;
  }

  .todo-items-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 240px;
    overflow-y: auto;
    padding-right: 0.25rem;
  }

  .todo-item {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.85rem;
    background: #fdfdfb;
    border: 1px solid var(--border-color);
    border-radius: 8px;
    transition: var(--transition-smooth);
  }

  .todo-item:hover {
    background: #fffefb;
    border-color: #ffe082;
  }

  .todo-item.completed {
    background: #fcfbf8;
    opacity: 0.6;
  }

  .todo-item.completed .todo-item-text {
    text-decoration: line-through;
    color: var(--text-secondary);
  }

  .todo-item-info {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .todo-item-text {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .todo-item-time {
    font-size: 0.75rem;
    color: var(--text-secondary);
    font-weight: 500;
    background: rgba(0, 0, 0, 0.03);
    padding: 0.1rem 0.35rem;
    border-radius: 4px;
  }

  .delete-todo-btn {
    background: none;
    border: none;
    cursor: pointer;
    font-size: 0.9rem;
    opacity: 0.4;
    transition: opacity 0.2s ease, transform 0.2s ease;
    padding: 0.2rem;
  }

  .delete-todo-btn:hover {
    opacity: 1;
    transform: scale(1.1);
  }

  .add-todo-section {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }

  .divider {
    height: 1px;
    background: var(--border-color);
    margin: 1.5rem 0;
  }

  .eval-summary-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1.25rem;
    padding: 1.15rem 1.5rem;
    margin-bottom: 1.25rem;
    background: linear-gradient(135deg, #fffdf9 0%, #fff7ed 60%, #fef3c7 100%);
    border: 1.5px solid #f59e0b;
    border-left: 6px solid #960040;
    border-radius: 16px;
  }

  .eval-summary-left {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .eval-eyebrow {
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #960040;
    text-transform: uppercase;
  }

  .eval-summary-left h3 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 800;
    color: #1e293b;
  }

  .eval-summary-left p {
    margin: 0;
    font-size: 0.82rem;
    color: #475569;
  }

  .eval-metrics-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .eval-metric-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 0.45rem 0.95rem;
    min-width: 92px;
    box-shadow: 0 2px 5px rgba(15, 23, 42, 0.04);
  }

  .eval-metric-box.paying {
    border-color: #86efac;
    background: #f0fdf4;
  }

  .eval-metric-box.nonpaying {
    border-color: #fde68a;
    background: #fffbeb;
  }

  .eval-metric-num {
    font-size: 1.35rem;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.1;
  }

  .eval-metric-box.paying .eval-metric-num {
    color: #15803d;
  }

  .eval-metric-box.nonpaying .eval-metric-num {
    color: #b45309;
  }

  .eval-metric-label {
    font-size: 0.7rem;
    font-weight: 700;
    color: #475569;
  }

  .eval-filter-btn {
    background: #960040;
    color: #ffffff;
    border: none;
    border-radius: 10px;
    padding: 0.55rem 0.95rem;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.18s ease;
  }

  .eval-filter-btn:hover,
  .eval-filter-btn.active {
    background: #7d0034;
  }

  .seminar-undo-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.7rem 1.1rem;
    margin-bottom: 1rem;
    background: #fff1f2;
    border: 1px solid #fecdd3;
    border-radius: 12px;
    color: #881337;
    font-size: 0.85rem;
  }

  .seminar-undo-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .btn-undo-restore {
    background: #960040;
    color: #ffffff;
    border: none;
    border-radius: 6px;
    padding: 0.3rem 0.75rem;
    font-family: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-undo-close {
    background: transparent;
    border: none;
    color: #881337;
    font-size: 0.95rem;
    cursor: pointer;
  }

  .btn-card-edit-stats,
  .btn-card-delete-sem,
  .btn-card-restore-sem {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.34rem 0.7rem;
    border-radius: 8px;
    font-family: inherit;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .btn-card-edit-stats {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    color: #334155;
  }

  .btn-card-edit-stats:hover {
    background: #eff6ff;
    border-color: #93c5fd;
    color: #1d4ed8;
  }

  .btn-card-delete-sem {
    background: #fef2f2;
    border: 1px solid #fca5a5;
    color: #dc2626;
  }

  .btn-card-delete-sem:hover {
    background: #dc2626;
    color: #ffffff;
    border-color: #dc2626;
  }

  .btn-card-restore-sem {
    background: #f0fdf4;
    border: 1px solid #86efac;
    color: #15803d;
  }

  .btn-card-restore-sem:hover {
    background: #16a34a;
    color: #ffffff;
  }

  .inline-sem-edit-card {
    margin-top: 0.5rem;
    padding: 0.75rem;
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-width: 440px;
  }

  .inline-sem-edit-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .inline-sem-edit-grid label,
  .inline-sem-leader-label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.74rem;
    font-weight: 700;
    color: #475569;
  }

  .inline-sem-edit-grid input,
  .inline-sem-leader-label input,
  .inline-sem-leader-label select {
    padding: 0.32rem 0.5rem;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    color: #0f172a;
    background: #ffffff;
  }

  .seminar-room-row {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: fit-content;
    padding: 0.22rem 0.65rem;
    border-radius: 999px;
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    color: #1e40af;
    font-size: 0.8rem;
  }

  .room-pill-label {
    font-weight: 600;
    color: #3b82f6;
  }

  .room-pill-name {
    font-weight: 800;
    color: #1e3a8a;
  }

  .seminar-save-feedback-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.7rem 1rem;
    border-radius: 12px;
    background: #ecfdf5;
    border: 1px solid #6ee7b7;
    color: #065f46;
    font-size: 0.86rem;
    font-weight: 700;
    margin-bottom: 1rem;
  }

  .inline-sem-edit-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .btn-inline-save {
    background: #16a34a;
    color: #ffffff;
    border: none;
    border-radius: 6px;
    padding: 0.32rem 0.75rem;
    font-family: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-inline-cancel {
    background: #ffffff;
    color: #475569;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 0.32rem 0.75rem;
    font-family: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }
</style>
