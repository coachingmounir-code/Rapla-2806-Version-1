<script lang="ts">
  import { tick, onDestroy } from 'svelte';
  import type { Course, Teacher, Room } from '$lib/db';
  import {
    getSeminarSlotsForTeacherAndWeek,
    type Seminar,
    type SeminarTeacherWeekSlot
  } from '$lib/seminarData';
  import {
    getYlaSlotsForTeacherAndWeek,
    isDateInYlaRange,
    type YlaTeacherWeekSlot
  } from '$lib/ylaData';

  export interface PrintDayColumn {
    dayIndex: number;
    value: number;
    label: string;
    isStartFriday: boolean;
    isEndFriday: boolean;
    dateStr: string;
    isoDate: string;
  }

  type PrintSlot = (Course | YlaTeacherWeekSlot | SeminarTeacherWeekSlot) & {
    dayIndex?: number;
    isEndFriday?: boolean;
    isYla?: boolean;
    isSeminarSlot?: boolean;
  };

  interface Props {
    open: boolean;
    weekCode: string;
    weekNumber: number;
    dateRangeLabel: string;
    days: PrintDayColumn[];
    courses: Course[];
    endFridayCourses: Course[];
    teachers: Teacher[];
    rooms: Room[];
    registeredSeminars: Seminar[];
    initialTeacherId?: string;
    initialRoomId?: string;
    isAdmin?: boolean;
    isWeekApproved?: boolean;
    isNextWeekApproved?: boolean;
    getTeacherDisplayName: (courseTeacherId: string | null | undefined, courseTeacherName?: string | null) => string;
    isTeacherVisibleForCourse: (course: any, targetTeacherId: string) => boolean;
    getCourseColor: (course: any) => { bg: string; border: string };
    onClose: () => void;
  }

  let {
    open = false,
    weekCode,
    weekNumber,
    dateRangeLabel,
    days,
    courses,
    endFridayCourses,
    teachers,
    rooms,
    registeredSeminars,
    initialTeacherId = '',
    initialRoomId = 'all',
    isAdmin = false,
    isWeekApproved = true,
    isNextWeekApproved = true,
    getTeacherDisplayName,
    isTeacherVisibleForCourse,
    getCourseColor,
    onClose
  }: Props = $props();

  let printMode = $state<'full' | 'person'>('full');
  let selectedPersonId = $state<string>('');
  let selectedRoomId = $state<string>('all');
  let personLayout = $state<'grid' | 'list'>('grid');
  let showContextInPersonGrid = $state<boolean>(false);
  let isPrintActive = $state<boolean>(false);

  // Sync defaults whenever the modal opens, clean up print state when it closes
  $effect(() => {
    if (open) {
      if (initialTeacherId && initialTeacherId !== 'all') {
        printMode = 'person';
        selectedPersonId = initialTeacherId;
      } else {
        printMode = 'full';
        selectedPersonId = '';
      }
      selectedRoomId = initialRoomId || 'all';
      showContextInPersonGrid = false;
    } else {
      cleanupPrintMode();
    }
  });

  // Grouped teachers for dropdown
  let sevakaTeachers = $derived(teachers.filter(t => t.roleType === 'sevaka'));
  let karmaTeachers = $derived(
    teachers.filter(t => t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate)
  );
  let externalTeachers = $derived(
    teachers.filter(t => t.roleType !== 'sevaka' && t.roleType !== 'karma_yogi' && t.roleType !== 'guest_teacher' && !t.stayStartDate && !t.stayEndDate)
  );

  let selectedPerson = $derived<Teacher | null>(
    selectedPersonId ? (teachers.find(t => t.id === selectedPersonId) || null) : null
  );

  let selectedRoomObj = $derived<Room | null>(
    selectedRoomId && selectedRoomId !== 'all' ? (rooms.find(r => r.id === selectedRoomId) || null) : null
  );

  function isBuffetSlot(course: any): boolean {
    if (!course) return false;
    const name = (course.name || '').toLowerCase();
    const style = (course.style || '').toLowerCase();
    return name.includes('vollwert-buffet') || name.includes('vollwertbuffet') || style === 'buffet';
  }

  function isSchulungSlot(course: any): boolean {
    if (!course || course.isYla || course.isSeminarSlot) return false;
    const name = (course.name || '').toLowerCase();
    const style = (course.style || '').toLowerCase();
    return name.includes('schulung') || style.includes('schulung');
  }

  function getRoomShortName(course: any): string {
    if (course.isYla) return course.roomName || 'Sivananda Saal (YLA)';
    if (course.isSeminarSlot) return course.roomName || 'Seminarraum';
    const r = rooms.find(rm => rm.id === course.roomId);
    if (!r) return course.roomId || '';
    return r.name;
  }

  function getRoomVeryShortName(course: any): string {
    if (course.isYla) return 'YLA';
    if (course.isSeminarSlot) return course.roomName || 'Seminar';
    const r = rooms.find(rm => rm.id === course.roomId);
    if (!r) return course.roomId || '';
    return r.name.split(' ')[0];
  }

  function getSlotTitle(course: any): string {
    if (course.isYla) return (course.name || '').replace('4-Wochen YLA: ', '');
    if (course.isSeminarSlot) return course.slotTitle || course.name || 'Seminar';
    return course.name || '';
  }

  function getSlotHour(course: any): number {
    const raw = (course.startTime || '09:00').split(':')[0];
    const h = parseInt(raw, 10);
    return isNaN(h) ? 9 : h;
  }

  // Personal slots for selectedPerson
  let personYlaSlots = $derived.by<YlaTeacherWeekSlot[]>(() => {
    if (!selectedPerson || !weekCode) return [];
    return getYlaSlotsForTeacherAndWeek(selectedPerson.name, weekCode, selectedPerson.id);
  });

  let personSeminarSlots = $derived.by<SeminarTeacherWeekSlot[]>(() => {
    if (!selectedPerson || !weekCode) return [];
    return getSeminarSlotsForTeacherAndWeek(
      selectedPerson.name,
      weekCode,
      selectedPerson.id,
      registeredSeminars
    );
  });

  let personRegularSlots = $derived.by<PrintSlot[]>(() => {
    if (!selectedPerson) return [];
    const mainMatches: PrintSlot[] = courses
      .filter(c => isTeacherVisibleForCourse(c, selectedPerson!.id))
      .map(c => ({
        ...c,
        dayIndex: days.find(d => !d.isEndFriday && d.value === c.dayOfWeek)?.dayIndex ?? 0,
        isEndFriday: false
      }));
    const endMatches: PrintSlot[] = endFridayCourses
      .filter(c => isTeacherVisibleForCourse(c, selectedPerson!.id))
      .map(c => ({
        ...c,
        id: `${c.id}-endfr`,
        dayIndex: 7,
        isEndFriday: true
      }));
    return [...mainMatches, ...endMatches];
  });

  let personAllSlots = $derived<PrintSlot[]>([
    ...personRegularSlots,
    ...personSeminarSlots.map(s => ({ ...s, isSeminarSlot: true })),
    ...personYlaSlots.map(s => ({ ...s, isYla: true }))
  ]);

  let personSlotsByDay = $derived.by(() => {
    if (!selectedPerson) return [];
    return days
      .map(day => {
        const slots = personAllSlots
          .filter(s => {
            if (s.dayIndex !== undefined) return s.dayIndex === day.dayIndex;
            return !day.isEndFriday && s.dayOfWeek === day.value;
          })
          .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
        return { day, slots };
      })
      .filter(g => g.slots.length > 0);
  });

  // Full week courses (optionally filtered by room)
  let fullMainCourses = $derived<Course[]>(
    selectedRoomId && selectedRoomId !== 'all'
      ? courses.filter(c => c.roomId === selectedRoomId)
      : courses
  );
  let fullEndFridayCourses = $derived<Course[]>(
    selectedRoomId && selectedRoomId !== 'all'
      ? endFridayCourses.filter(c => c.roomId === selectedRoomId)
      : endFridayCourses
  );

  function getPrintGridSlotsForDayAndHour(day: PrintDayColumn, hour: number): PrintSlot[] {
    if (printMode === 'person' && selectedPerson) {
      if (showContextInPersonGrid) {
        const regularSource = day.isEndFriday
          ? endFridayCourses
          : courses.filter(c => c.dayOfWeek === day.value);
        const regular = regularSource.filter(c => getSlotHour(c) === hour);
        const sem = personSeminarSlots
          .filter(s => (s.dayIndex !== undefined ? s.dayIndex === day.dayIndex : (!day.isEndFriday && s.dayOfWeek === day.value)))
          .filter(s => getSlotHour(s) === hour);
        const yla = personYlaSlots
          .filter(s => (s.dayIndex !== undefined ? s.dayIndex === day.dayIndex : (!day.isEndFriday && s.dayOfWeek === day.value)))
          .filter(s => getSlotHour(s) === hour);
        return [...regular, ...sem, ...yla].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      }
      return personAllSlots
        .filter(s => {
          const matchesDay = s.dayIndex !== undefined
            ? s.dayIndex === day.dayIndex
            : (!day.isEndFriday && s.dayOfWeek === day.value);
          return matchesDay && getSlotHour(s) === hour;
        })
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    }

    // Full week plan
    const regularSource = day.isEndFriday
      ? fullEndFridayCourses
      : fullMainCourses.filter(c => c.dayOfWeek === day.value);
    return regularSource
      .filter(c => getSlotHour(c) === hour)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }

  let printGridHours = $derived.by<number[]>(() => {
    const defaultHours = [6, 7, 9, 16, 19, 20, 21];
    const activeHours = new Set<number>();

    if (printMode === 'person' && selectedPerson && !showContextInPersonGrid) {
      personAllSlots.forEach(s => activeHours.add(getSlotHour(s)));
      if (activeHours.size > 0) {
        return Array.from(activeHours).sort((a, b) => a - b);
      }
      return defaultHours;
    }

    const allSource: PrintSlot[] = printMode === 'person' && selectedPerson
      ? [...courses, ...endFridayCourses, ...personSeminarSlots, ...personYlaSlots]
      : [...fullMainCourses, ...fullEndFridayCourses];

    allSource.forEach(s => activeHours.add(getSlotHour(s)));
    return Array.from(new Set([...defaultHours, ...activeHours])).sort((a, b) => a - b);
  });

  let canPrint = $derived.by(() => {
    if (printMode === 'person') {
      return !!selectedPerson;
    }
    if (!isAdmin && !isWeekApproved) {
      return false;
    }
    return true;
  });

  let dynamicStyleEl: HTMLStyleElement | null = null;
  let afterPrintCleanup: (() => void) | null = null;

  function cleanupPrintMode() {
    if (typeof document !== 'undefined') {
      document.body.classList.remove('rapla-custom-print-active');
    }
    if (dynamicStyleEl && dynamicStyleEl.parentNode) {
      dynamicStyleEl.parentNode.removeChild(dynamicStyleEl);
      dynamicStyleEl = null;
    }
    if (afterPrintCleanup && typeof window !== 'undefined') {
      window.removeEventListener('afterprint', afterPrintCleanup);
      afterPrintCleanup = null;
    }
    isPrintActive = false;
  }

  onDestroy(() => {
    cleanupPrintMode();
  });

  function portalToBody(node: HTMLElement) {
    if (typeof document !== 'undefined') {
      document.body.appendChild(node);
    }
    return {
      destroy() {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      }
    };
  }

  async function triggerPrint() {
    if (!canPrint || typeof window === 'undefined') return;

    cleanupPrintMode();
    isPrintActive = true;

    const orientation = (printMode === 'person' && personLayout === 'list') ? 'portrait' : 'landscape';
    const margin = orientation === 'portrait' ? '10mm' : '5mm';

    dynamicStyleEl = document.createElement('style');
    dynamicStyleEl.id = 'rapla-dynamic-print-page';
    dynamicStyleEl.textContent = `@media print { @page { size: A4 ${orientation}; margin: ${margin}; } }`;
    document.head.appendChild(dynamicStyleEl);

    document.body.classList.add('rapla-custom-print-active');

    await tick();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    const handleAfterPrint = () => {
      cleanupPrintMode();
    };
    afterPrintCleanup = handleAfterPrint;
    window.addEventListener('afterprint', handleAfterPrint, { once: true });

    window.print();
  }

  function handleKeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  }

  let printedAtLabel = $derived.by(() => {
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}, ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} Uhr`;
  });
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="print-modal-backdrop" onclick={onClose}>
    <div class="print-modal-dialog" onclick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="print-modal-title" tabindex="-1">
      <div class="print-modal-header">
        <div>
          <h2 id="print-modal-title">🖨️ Wochenplan drucken</h2>
          <p class="print-modal-subtitle">
            KW {weekNumber} · {dateRangeLabel} ({weekCode})
          </p>
        </div>
        <button type="button" class="print-modal-close" onclick={onClose} aria-label="Fenster schließen">✕</button>
      </div>

      <div class="print-modal-body">
        <div class="print-section-label">Was möchtest du drucken?</div>

        <div class="print-mode-cards">
          <button
            type="button"
            class="print-mode-card"
            class:active={printMode === 'full'}
            onclick={() => (printMode = 'full')}
          >
            <div class="mode-card-icon">📅</div>
            <div class="mode-card-content">
              <div class="mode-card-title">Gesamter Wochenplan</div>
              <div class="mode-card-desc">
                Kompletter Plan für KW {weekNumber} (Fr – Fr) im A4-Querformat
              </div>
            </div>
            <div class="mode-radio-dot" class:checked={printMode === 'full'}></div>
          </button>

          <button
            type="button"
            class="print-mode-card"
            class:active={printMode === 'person'}
            onclick={() => (printMode = 'person')}
          >
            <div class="mode-card-icon">👤</div>
            <div class="mode-card-content">
              <div class="mode-card-title">Abgestimmt auf eine Person</div>
              <div class="mode-card-desc">
                Nur die Stunden, Seminare &amp; YLA-Slots einer bestimmten Person
              </div>
            </div>
            <div class="mode-radio-dot" class:checked={printMode === 'person'}></div>
          </button>
        </div>

        {#if printMode === 'full'}
          {#if !isAdmin && !isWeekApproved}
            <div class="print-warning-box">
              🔒 Der Wochenplan für KW {weekNumber} ist noch nicht für das Team freigegeben. Wähle eine freigegebene Woche oder drucke einen persönlichen Plan (falls Seminar-/YLA-Termine vorliegen).
            </div>
          {:else}
            <div class="print-options-panel">
              <div class="print-field-row">
                <label for="print-room-filter">Raumfilter (optional):</label>
                <select id="print-room-filter" class="print-select" bind:value={selectedRoomId}>
                  <option value="all">🏛️ Alle Räume (Standard)</option>
                  {#each rooms as r (r.id)}
                    <option value={r.id}>{r.name}</option>
                  {/each}
                </select>
              </div>
              <div class="print-summary-pill">
                ✅ <strong>{fullMainCourses.length + fullEndFridayCourses.length} Einträge</strong> bereit zum Drucken (A4 Querformat, 8 Tage: Fr – Fr)
                {#if selectedRoomObj}
                  · Gefiltert auf <strong>{selectedRoomObj.name}</strong>
                {/if}
              </div>
            </div>
          {/if}
        {:else}
          <div class="print-options-panel">
            <div class="print-field-row">
              <label for="print-person-select">Person auswählen:</label>
              <select id="print-person-select" class="print-select" bind:value={selectedPersonId}>
                <option value="">— Bitte Person auswählen —</option>
                {#if sevakaTeachers.length > 0}
                  <optgroup label="Sevakas (Kernteam)">
                    {#each sevakaTeachers as t (t.id)}
                      <option value={t.id}>🧘 {t.name}</option>
                    {/each}
                  </optgroup>
                {/if}
                {#if karmaTeachers.length > 0}
                  <optgroup label="Karma-Yogis &amp; Gast-Seminarleiter">
                    {#each karmaTeachers as t (t.id)}
                      <option value={t.id}>✨ {t.name} ({t.roleType === 'guest_teacher' ? 'Gast-SL' : 'Karma-Yogi'})</option>
                    {/each}
                  </optgroup>
                {/if}
                {#if externalTeachers.length > 0}
                  <optgroup label="Externe Seminarleiter &amp; Unterrichtende">
                    {#each externalTeachers as t (t.id)}
                      <option value={t.id}>👤 {t.name}</option>
                    {/each}
                  </optgroup>
                {/if}
              </select>
            </div>

            {#if selectedPerson}
              <div class="print-person-summary" class:empty={personAllSlots.length === 0}>
                <div class="person-summary-top">
                  <span class="person-avatar-mini" style="background-color: {selectedPerson.avatarColor || '#960040'};">
                    {selectedPerson.name.charAt(0)}
                  </span>
                  <div>
                    <div class="person-summary-name">{selectedPerson.name}</div>
                    <div class="person-summary-counts">
                      {#if personAllSlots.length === 0}
                        Keine Einteilungen in KW {weekNumber} gefunden.
                      {:else}
                        <strong>{personAllSlots.length} {personAllSlots.length === 1 ? 'Einteilung' : 'Einteilungen'}</strong> in KW {weekNumber}
                        {#if personSeminarSlots.length > 0}
                          · davon {personSeminarSlots.length}× Seminar
                        {/if}
                        {#if personYlaSlots.length > 0}
                          · davon {personYlaSlots.length}× YLA
                        {/if}
                      {/if}
                    </div>
                  </div>
                </div>

                {#if personSlotsByDay.length > 0}
                  <div class="person-preview-days">
                    {#each personSlotsByDay as grp (grp.day.dayIndex)}
                      <div class="preview-day-chip">
                        <strong>{grp.day.label.substring(0, 2)} {grp.day.dateStr}:</strong>
                        <span>{grp.slots.map(s => `${s.startTime} ${getSlotTitle(s)}`).join(' · ')}</span>
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>

              <div class="print-layout-section">
                <div class="print-field-sublabel">Druckformat wählen:</div>
                <div class="layout-toggle-group">
                  <button
                    type="button"
                    class="layout-toggle-btn"
                    class:active={personLayout === 'grid'}
                    onclick={() => (personLayout = 'grid')}
                  >
                    <span>🗓️ Wochenraster</span>
                    <small>A4 Querformat (Fr – Fr)</small>
                  </button>
                  <button
                    type="button"
                    class="layout-toggle-btn"
                    class:active={personLayout === 'list'}
                    onclick={() => (personLayout = 'list')}
                  >
                    <span>📋 Kompakte Tagesliste</span>
                    <small>A4 Hochformat (chronologisch)</small>
                  </button>
                </div>

                {#if personLayout === 'grid'}
                  <label class="context-checkbox-row">
                    <input type="checkbox" bind:checked={showContextInPersonGrid} />
                    <span>Übrigen Wochenplan dezent im Hintergrund mitdrucken (eigene Stunden hervorgehoben)</span>
                  </label>
                {/if}
              </div>
            {:else}
              <div class="print-hint-box">
                ℹ️ Wähle oben eine Person aus, um ihren persönlichen Wochenplan für KW {weekNumber} auszudrucken.
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <div class="print-modal-footer">
        <button type="button" class="btn btn-secondary" onclick={onClose}>
          Abbrechen
        </button>
        <button
          type="button"
          class="btn btn-primary print-confirm-btn"
          disabled={!canPrint}
          onclick={triggerPrint}
        >
          🖨️ Jetzt drucken
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Dedicated Printable Sheet (portaled directly to document.body, hidden on screen, sole content on print) -->
<div id="rapla-print-sheet" class="rapla-print-sheet" use:portalToBody aria-hidden={!isPrintActive}>
  <div class="rps-header">
    <div class="rps-brand">
      <div class="rps-org">YOGA VIDYA NORDSEE</div>
      <h1 class="rps-title">
        {#if printMode === 'person' && selectedPerson}
          Persönlicher Wochenplan: {selectedPerson.name}
        {:else}
          Wochenplan · KW {weekNumber}
        {/if}
      </h1>
      <div class="rps-subtitle">
        KW {weekNumber} · {dateRangeLabel} ({weekCode})
        {#if printMode === 'full' && selectedRoomObj}
          · Raum: {selectedRoomObj.name}
        {/if}
        {#if printMode === 'person' && selectedPerson}
          · {personAllSlots.length} {personAllSlots.length === 1 ? 'Einteilung' : 'Einteilungen'}
          {#if personSeminarSlots.length > 0}(inkl. {personSeminarSlots.length}× Seminar){/if}
          {#if personYlaSlots.length > 0}(inkl. {personYlaSlots.length}× YLA){/if}
        {/if}
      </div>
    </div>
    <div class="rps-meta">
      <div>Stand: {printedAtLabel}</div>
      {#if isAdmin && !isWeekApproved}
        <div class="rps-draft-badge">Entwurf (Admin)</div>
      {/if}
    </div>
  </div>

  {#if printMode === 'person' && selectedPerson && personLayout === 'list'}
    <!-- Compact Day-by-Day Personal List (A4 Portrait) -->
    {#if personSlotsByDay.length === 0}
      <div class="rps-empty-box">
        Für <strong>{selectedPerson.name}</strong> sind in KW {weekNumber} ({dateRangeLabel}) keine Stunden eingetragen.
      </div>
    {:else}
      <div class="rps-list-container">
        {#each personSlotsByDay as group (group.day.dayIndex)}
          <div class="rps-day-section">
            <div class="rps-day-section-header">
              <span class="rps-day-title">
                {group.day.label}, {group.day.dateStr}
                {#if group.day.isStartFriday}
                  <span class="rps-cycle-tag">Start</span>
                {:else if group.day.isEndFriday}
                  <span class="rps-cycle-tag">Abschluss</span>
                {/if}
              </span>
              <span class="rps-day-count">{group.slots.length} {group.slots.length === 1 ? 'Termin' : 'Termine'}</span>
            </div>
            <table class="rps-day-table">
              <thead>
                <tr>
                  <th style="width: 110px;">Uhrzeit</th>
                  <th>Kurs / Angebot</th>
                  <th style="width: 190px;">Raum / Ort</th>
                  <th style="width: 110px;">Bereich</th>
                </tr>
              </thead>
              <tbody>
                {#each group.slots as slot}
                  {@const isYla = slot.isYla === true}
                  {@const isSem = slot.isSeminarSlot === true}
                  {@const isSchulung = isSchulungSlot(slot)}
                  {@const colors = getCourseColor(slot)}
                  <tr>
                    <td class="rps-td-time">{slot.startTime} – {slot.endTime}</td>
                    <td class="rps-td-title">
                      <span class="rps-color-dot" style="background-color: {isYla ? '#9333ea' : isSem ? ((slot as any).seminarColor || '#ea580c') : colors.border};"></span>
                      <strong>{getSlotTitle(slot)}</strong>
                      {#if isSem && (slot as any).seminarTitle}
                        <div class="rps-td-sub">Seminar: {(slot as any).seminarTitle}</div>
                      {:else if isYla && (slot as any).badge}
                        <div class="rps-td-sub">4-Wochen YLA · {(slot as any).badge}</div>
                      {/if}
                    </td>
                    <td class="rps-td-room">{getRoomShortName(slot)}</td>
                    <td class="rps-td-type">
                      {#if isYla}
                        <span class="rps-type-pill yla">YLA</span>
                      {:else if isSem}
                        <span class="rps-type-pill sem">Seminar</span>
                      {:else if isSchulung}
                        <span class="rps-type-pill schulung">YL-Schulung</span>
                      {:else}
                        <span class="rps-type-pill regular">Wochenplan</span>
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/each}
      </div>
    {/if}
  {:else}
    <!-- 8-Day Calendar Grid (A4 Landscape) -->
    <div class="rps-grid">
      <div class="rps-grid-header rps-time-header">ZEIT</div>
      {#each days as day (day.dayIndex)}
        {@const isYlaWednesday = day.value === 3 && isDateInYlaRange(day.isoDate)}
        <div class="rps-grid-header" class:rps-header-end={day.isEndFriday}>
          <div class="rps-day-name">{day.label.substring(0, 2)}</div>
          <div class="rps-day-date">{day.dateStr}</div>
          {#if day.isStartFriday}
            <div class="rps-day-pill start">Start</div>
          {:else if day.isEndFriday}
            <div class="rps-day-pill end">Abschluss</div>
          {/if}
          {#if isYlaWednesday}
            <div class="rps-day-pill quiet">Schweigetag</div>
          {/if}
        </div>
      {/each}

      {#each printGridHours as hour, idx}
        {@const prevHour = idx > 0 ? printGridHours[idx - 1] : null}
        {@const isMiddayGap = prevHour !== null && prevHour <= 10 && hour >= 12}

        {#if isMiddayGap}
          <div class="rps-midday-gap"></div>
        {/if}

        <div class="rps-time-cell">{String(hour).padStart(2, '0')}:00</div>

        {#each days as day (day.dayIndex)}
          {@const cellSlots = getPrintGridSlotsForDayAndHour(day, hour)}
          <div class="rps-cell" class:rps-cell-end={day.isEndFriday}>
            {#each cellSlots as slot}
              {@const isYla = slot.isYla === true}
              {@const isSem = slot.isSeminarSlot === true}
              {@const isBuffet = !isYla && !isSem && isBuffetSlot(slot)}
              {@const isSchulung = isSchulungSlot(slot)}
              {@const colors = getCourseColor(slot)}
              {@const isPersonMatch = printMode === 'person' && selectedPerson
                ? (isYla || isSem || isTeacherVisibleForCourse(slot, selectedPerson.id))
                : false}
              {@const isDimmed = printMode === 'person' && showContextInPersonGrid && !isPersonMatch}
              {@const teacherLabel = isYla || isSem
                ? ((slot as any).teacherName || selectedPerson?.name || '')
                : getTeacherDisplayName((slot as Course).teacherId, (slot as Course).teacherName)}
              <div
                class="rps-card"
                class:rps-card-highlighted={printMode === 'person' && showContextInPersonGrid && isPersonMatch}
                class:rps-card-dimmed={isDimmed}
                style="background-color: {isYla ? '#faf5ff' : isSem ? '#fff7ed' : colors.bg}; border-left: 3px solid {isYla ? '#9333ea' : isSem ? ((slot as any).seminarColor || '#ea580c') : isSchulung ? '#4338ca' : colors.border};"
              >
                <div class="rps-card-top">
                  <span class="rps-card-time">{slot.startTime}–{slot.endTime}</span>
                  <span class="rps-card-room">{getRoomVeryShortName(slot)}</span>
                </div>
                <div class="rps-card-title">
                  {#if isYla}
                    <span class="rps-mini-tag yla">YLA</span>
                  {:else if isSem}
                    <span class="rps-mini-tag sem">{(slot as any).seminarShortTitle || 'Seminar'}</span>
                  {:else if isSchulung}
                    <span class="rps-mini-tag schulung">YL</span>
                  {/if}
                  {getSlotTitle(slot)}
                </div>
                <div class="rps-card-teacher">
                  {#if isBuffet}
                    Speisesaal
                  {:else}
                    {teacherLabel}
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/each}
      {/each}
    </div>
    {#if printMode === 'person' && selectedPerson && personAllSlots.length === 0 && !showContextInPersonGrid}
      <div class="rps-empty-box" style="margin-top: 10px;">
        Für <strong>{selectedPerson.name}</strong> sind in KW {weekNumber} ({dateRangeLabel}) keine Einteilungen hinterlegt.
      </div>
    {/if}
  {/if}

  <div class="rps-footer">
    Yoga Vidya Nordsee · Wochenplan KW {weekNumber} ({dateRangeLabel})
    {#if !isAdmin && !isNextWeekApproved && isWeekApproved}
      · Hinweis: Folge-Freitag noch in Vorbereitung
    {/if}
  </div>
</div>

<style>
  /* Screen Modal Styles */
  .print-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.55);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    z-index: 100000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }

  .print-modal-dialog {
    background: #ffffff;
    border-radius: 18px;
    width: 100%;
    max-width: 580px;
    max-height: 92vh;
    overflow-y: auto;
    box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35);
    border: 1px solid #fed7aa;
    display: flex;
    flex-direction: column;
    font-family: 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif;
  }

  .print-modal-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.25rem 1.5rem 1rem;
    border-bottom: 1px solid #f1f5f9;
    background: linear-gradient(135deg, #fffdf8 0%, #fff7ed 100%);
    border-radius: 18px 18px 0 0;
  }

  .print-modal-header h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    color: #2a1b1b;
    font-family: 'Playfair Display', Georgia, serif;
  }

  .print-modal-subtitle {
    margin: 0.25rem 0 0;
    font-size: 0.85rem;
    color: #9a3412;
    font-weight: 600;
  }

  .print-modal-close {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    color: #64748b;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    font-size: 1rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.15s;
  }

  .print-modal-close:hover {
    background: #fee2e2;
    border-color: #fca5a5;
    color: #dc2626;
  }

  .print-modal-body {
    padding: 1.25rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .print-section-label {
    font-size: 0.82rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #64748b;
  }

  .print-mode-cards {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }

  .print-mode-card {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    padding: 0.9rem;
    border-radius: 12px;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    transition: all 0.18s ease;
    position: relative;
  }

  .print-mode-card:hover {
    border-color: #fdba74;
    background: #fffbf7;
  }

  .print-mode-card.active {
    border-color: #960040;
    background: #fff5f8;
    box-shadow: 0 4px 12px rgba(150, 0, 64, 0.12);
  }

  .mode-card-icon {
    font-size: 1.4rem;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .mode-card-content {
    flex: 1;
    min-width: 0;
  }

  .mode-card-title {
    font-weight: 700;
    font-size: 0.92rem;
    color: #1e293b;
    margin-bottom: 0.2rem;
  }

  .print-mode-card.active .mode-card-title {
    color: #960040;
  }

  .mode-card-desc {
    font-size: 0.76rem;
    color: #64748b;
    line-height: 1.35;
  }

  .mode-radio-dot {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid #cbd5e1;
    flex-shrink: 0;
    margin-top: 2px;
    position: relative;
  }

  .mode-radio-dot.checked {
    border-color: #960040;
  }

  .mode-radio-dot.checked::after {
    content: '';
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    background: #960040;
  }

  .print-options-panel {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .print-field-row {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .print-field-row label,
  .print-field-sublabel {
    font-size: 0.82rem;
    font-weight: 700;
    color: #334155;
  }

  .print-select {
    width: 100%;
    padding: 0.6rem 0.85rem;
    border-radius: 9px;
    border: 1.5px solid #cbd5e1;
    background: #ffffff;
    font-family: inherit;
    font-size: 0.92rem;
    font-weight: 600;
    color: #1e293b;
    cursor: pointer;
  }

  .print-select:focus {
    outline: none;
    border-color: #960040;
    box-shadow: 0 0 0 3px rgba(150, 0, 64, 0.12);
  }

  .print-summary-pill {
    font-size: 0.82rem;
    color: #065f46;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    padding: 0.55rem 0.8rem;
    border-radius: 8px;
  }

  .print-warning-box {
    font-size: 0.85rem;
    color: #9a3412;
    background: #fff7ed;
    border: 1px solid #fdba74;
    padding: 0.85rem 1rem;
    border-radius: 10px;
    line-height: 1.4;
  }

  .print-hint-box {
    font-size: 0.84rem;
    color: #475569;
    background: #ffffff;
    border: 1px dashed #cbd5e1;
    padding: 0.75rem 0.9rem;
    border-radius: 8px;
  }

  .print-person-summary {
    background: #ffffff;
    border: 1px solid #fed7aa;
    border-radius: 10px;
    padding: 0.75rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .print-person-summary.empty {
    border-color: #e2e8f0;
  }

  .person-summary-top {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }

  .person-avatar-mini {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: #ffffff;
    font-weight: 800;
    font-size: 1rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .person-summary-name {
    font-weight: 700;
    font-size: 0.95rem;
    color: #1e293b;
  }

  .person-summary-counts {
    font-size: 0.8rem;
    color: #64748b;
  }

  .person-preview-days {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    max-height: 130px;
    overflow-y: auto;
    padding-top: 0.4rem;
    border-top: 1px dashed #fed7aa;
  }

  .preview-day-chip {
    font-size: 0.76rem;
    color: #334155;
    line-height: 1.35;
  }

  .preview-day-chip strong {
    color: #960040;
    margin-right: 0.3rem;
  }

  .print-layout-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .layout-toggle-group {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
  }

  .layout-toggle-btn {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    padding: 0.65rem 0.8rem;
    border-radius: 9px;
    border: 1.5px solid #cbd5e1;
    background: #ffffff;
    cursor: pointer;
    font-family: inherit;
    text-align: left;
    transition: all 0.15s;
  }

  .layout-toggle-btn span {
    font-size: 0.85rem;
    font-weight: 700;
    color: #1e293b;
  }

  .layout-toggle-btn small {
    font-size: 0.72rem;
    color: #64748b;
  }

  .layout-toggle-btn.active {
    border-color: #ea580c;
    background: #fff7ed;
  }

  .layout-toggle-btn.active span {
    color: #9a3412;
  }

  .context-checkbox-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
    color: #475569;
    cursor: pointer;
    margin-top: 0.15rem;
  }

  .context-checkbox-row input {
    accent-color: #960040;
    width: 15px;
    height: 15px;
    cursor: pointer;
  }

  .print-modal-footer {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.75rem;
    padding: 1rem 1.5rem;
    border-top: 1px solid #f1f5f9;
    background: #fafafa;
    border-radius: 0 0 18px 18px;
  }

  .print-confirm-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    transform: none !important;
  }

  @media (max-width: 560px) {
    .print-mode-cards,
    .layout-toggle-group {
      grid-template-columns: 1fr;
    }
  }

  /* =========================================================
     PRINTABLE SHEET (Hidden on screen, visible only in print)
     ========================================================= */
  .rapla-print-sheet {
    display: none;
  }

  @media print {
    .print-modal-backdrop {
      display: none !important;
    }

    :global(body.rapla-custom-print-active) {
      background: #ffffff !important;
      margin: 0 !important;
      padding: 0 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    :global(body.rapla-custom-print-active > *:not(#rapla-print-sheet)) {
      display: none !important;
    }

    :global(body.rapla-custom-print-active > #rapla-print-sheet) {
      display: block !important;
      width: 100% !important;
      background: #ffffff !important;
      color: #1e293b !important;
      font-family: 'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
      padding: 0 !important;
      margin: 0 !important;
    }

    .rps-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #960040;
      padding-bottom: 5px;
      margin-bottom: 7px;
    }

    .rps-org {
      font-size: 7.5pt;
      font-weight: 800;
      letter-spacing: 0.12em;
      color: #960040;
      text-transform: uppercase;
    }

    .rps-title {
      font-size: 13pt;
      font-weight: 800;
      color: #1e293b;
      margin: 1px 0 0;
      line-height: 1.15;
    }

    .rps-subtitle {
      font-size: 8.5pt;
      font-weight: 600;
      color: #475569;
      margin-top: 2px;
    }

    .rps-meta {
      text-align: right;
      font-size: 7.5pt;
      color: #64748b;
    }

    .rps-draft-badge {
      display: inline-block;
      margin-top: 2px;
      padding: 1px 6px;
      border-radius: 4px;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      font-weight: 700;
      font-size: 7pt;
    }

    /* 8-Day Grid Print Layout */
    .rps-grid {
      display: grid;
      grid-template-columns: 38px repeat(8, minmax(0, 1fr));
      gap: 1px;
      background: #cbd5e1;
      border: 1px solid #94a3b8;
      width: 100%;
    }

    .rps-grid-header {
      background: #f8fafc;
      padding: 3px 2px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1px;
    }

    .rps-grid-header.rps-header-end {
      background: #fffbeb;
    }

    .rps-time-header {
      font-size: 6.5pt;
      font-weight: 800;
      color: #475569;
    }

    .rps-day-name {
      font-size: 8pt;
      font-weight: 800;
      color: #0f172a;
    }

    .rps-day-date {
      font-size: 7pt;
      color: #475569;
      font-weight: 600;
    }

    .rps-day-pill {
      font-size: 5.5pt;
      font-weight: 800;
      padding: 0.5px 4px;
      border-radius: 4px;
      text-transform: uppercase;
    }

    .rps-day-pill.start {
      background: #ffedd5;
      color: #c2410c;
    }

    .rps-day-pill.end {
      background: #fef3c7;
      color: #92400e;
    }

    .rps-day-pill.quiet {
      background: #ede9fe;
      color: #5b21b6;
    }

    .rps-midday-gap {
      grid-column: 1 / -1;
      height: 3px;
      background: #e2e8f0;
    }

    .rps-time-cell {
      background: #f8fafc;
      font-size: 6.8pt;
      font-weight: 700;
      color: #334155;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 3px 2px;
    }

    .rps-cell {
      background: #ffffff;
      padding: 2px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-height: 22px;
    }

    .rps-cell.rps-cell-end {
      background: #fffdf7;
    }

    .rps-card {
      padding: 2px 3px;
      border-radius: 3px;
      display: flex;
      flex-direction: column;
      gap: 1px;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .rps-card-highlighted {
      outline: 1.5px solid #ea580c;
    }

    .rps-card-dimmed {
      opacity: 0.28;
    }

    .rps-card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 2px;
      font-size: 5.5pt;
      color: #475569;
      font-weight: 600;
    }

    .rps-card-room {
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 55%;
    }

    .rps-card-title {
      font-size: 6.5pt;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.15;
    }

    .rps-card-teacher {
      font-size: 5.8pt;
      color: #334155;
      font-weight: 600;
      line-height: 1.1;
    }

    .rps-mini-tag {
      display: inline-block;
      font-size: 5pt;
      font-weight: 800;
      padding: 0 3px;
      border-radius: 3px;
      margin-right: 2px;
      color: #ffffff;
      vertical-align: middle;
    }

    .rps-mini-tag.yla {
      background: #9333ea;
    }

    .rps-mini-tag.sem {
      background: #ea580c;
    }

    .rps-mini-tag.schulung {
      background: #4338ca;
    }

    /* Personal Compact List Print Layout (A4 Portrait) */
    .rps-list-container {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rps-day-section {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .rps-day-section-header {
      background: #fff7ed;
      border-bottom: 1px solid #fed7aa;
      padding: 5px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .rps-day-title {
      font-size: 10pt;
      font-weight: 800;
      color: #960040;
    }

    .rps-cycle-tag {
      font-size: 7pt;
      font-weight: 700;
      background: #ffedd5;
      color: #9a3412;
      padding: 1px 5px;
      border-radius: 4px;
      margin-left: 5px;
    }

    .rps-day-count {
      font-size: 8pt;
      font-weight: 700;
      color: #64748b;
    }

    .rps-day-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9pt;
    }

    .rps-day-table th {
      text-align: left;
      font-size: 7.5pt;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      background: #f8fafc;
      padding: 4px 10px;
      border-bottom: 1px solid #e2e8f0;
    }

    .rps-day-table td {
      padding: 6px 10px;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: top;
    }

    .rps-day-table tr:last-child td {
      border-bottom: none;
    }

    .rps-td-time {
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
    }

    .rps-color-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-right: 6px;
      vertical-align: middle;
    }

    .rps-td-sub {
      font-size: 7.8pt;
      color: #64748b;
      margin-top: 2px;
      padding-left: 14px;
    }

    .rps-td-room {
      color: #334155;
      font-weight: 600;
    }

    .rps-type-pill {
      display: inline-block;
      font-size: 7pt;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 999px;
    }

    .rps-type-pill.regular {
      background: #f1f5f9;
      color: #334155;
    }

    .rps-type-pill.sem {
      background: #ffedd5;
      color: #c2410c;
    }

    .rps-type-pill.yla {
      background: #f3e8ff;
      color: #7e22ce;
    }

    .rps-type-pill.schulung {
      background: #e0e7ff;
      color: #3730a3;
    }

    .rps-empty-box {
      padding: 16px;
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      text-align: center;
      font-size: 9.5pt;
      color: #475569;
    }

    .rps-footer {
      margin-top: 6px;
      padding-top: 4px;
      border-top: 1px solid #e2e8f0;
      font-size: 7pt;
      color: #64748b;
      text-align: center;
    }
  }
</style>
