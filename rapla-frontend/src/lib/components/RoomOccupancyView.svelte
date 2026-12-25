<script lang="ts">
  import { onMount } from 'svelte';
  import { getLocalDateForDay, getLocalDateForDayIndex } from '$lib/planningEngine';
  import { db, type Course, type Teacher, type Room, type WeekPlan, type RoomReservation } from '$lib/db';
  import {
    parseSeminarReservationId,
    getSeminarRoomDisplayName,
    isIndoorSeminarRoomSlot,
    type Seminar,
    type SeminarSlot
  } from '$lib/seminarData';

  interface Props {
    courses: Course[];
    rooms: Room[];
    teachers: Teacher[];
    currentPlan: WeekPlan | null;
    currentWeekCode: string;
    isAdmin?: boolean;
    onEditCourse?: (course: Course) => void;
    onAddCourseInRoom?: (roomId: string, dayOfWeek: number, startTime?: string, endTime?: string) => void;
    onNavigateWeek?: (delta: number) => void;
    onGoToCurrentWeek?: () => void;
    onClose?: () => void;
    initialRoomId?: string;
  }

  let {
    courses = [],
    rooms = [],
    teachers = [],
    currentPlan = null,
    currentWeekCode = '',
    isAdmin = false,
    onEditCourse,
    onAddCourseInRoom,
    onNavigateWeek,
    onGoToCurrentWeek,
    onClose,
    initialRoomId = 'room-2'
  }: Props = $props();

  // Primary ashram rooms ordered for occupancy view: Radakrishna (room-2), Sitaram (room-4), Hanuman (room-3), Tripura (room-5), Devi (room-1)
  const OCCUPANCY_ROOM_ORDER = ['room-2', 'room-4', 'room-3', 'room-5', 'room-1'];
  const EXCLUDED_ROOM_IDS = ['room-6', 'room-7'];

  // 8-Day Schedule Cycle: Friday to Friday
  const DAYS = [
    { dayIndex: 0, value: 5, label: 'Freitag', short: 'Fr', isStartFriday: true },
    { dayIndex: 1, value: 6, label: 'Samstag', short: 'Sa' },
    { dayIndex: 2, value: 0, label: 'Sonntag', short: 'So' },
    { dayIndex: 3, value: 1, label: 'Montag', short: 'Mo' },
    { dayIndex: 4, value: 2, label: 'Dienstag', short: 'Di' },
    { dayIndex: 5, value: 3, label: 'Mittwoch', short: 'Mi' },
    { dayIndex: 6, value: 4, label: 'Donnerstag', short: 'Do' },
    { dayIndex: 7, value: 5, label: 'Freitag', short: 'Fr', isEndFriday: true }
  ];

  // Active view states
  let selectedRoomId = $state<string>('room-2');
  $effect(() => {
    if (initialRoomId) {
      if (EXCLUDED_ROOM_IDS.includes(initialRoomId)) {
        selectedRoomId = 'room-2';
      } else {
        selectedRoomId = initialRoomId;
      }
    }
  });

  // Wochenraster has primary priority
  let activeViewMode = $state<'grid' | 'matrix'>('grid');
  let matrixSelectedDayIndex = $state<number>(0);

  // Room reservations state
  let reservations = $state<RoomReservation[]>([]);
  let liveTeachers = $state<Teacher[]>([]);
  let occupancyFeedback = $state<{ message: string; targetRoomId?: string } | null>(null);
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  function showOccupancyFeedback(message: string, targetRoomId?: string) {
    occupancyFeedback = { message, targetRoomId };
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      occupancyFeedback = null;
    }, 6000);
  }

  function loadReservations() {
    reservations = db.getRoomReservations(currentWeekCode);
    liveTeachers = db.getTeachers();
  }

  // Filter out former team members who are no longer part of the team
  const REMOVED_TEAM_NAMES = ['harishakti', 'ulrich', 'adam'];
  function isActivePerson(t: Teacher): boolean {
    const n = (t.name || '').trim().toLowerCase();
    if (!n || n.startsWith('!')) return false;
    return !REMOVED_TEAM_NAMES.some(ex => n === ex || n.startsWith(ex + ' '));
  }

  let effectiveTeachers = $derived(liveTeachers.length > 0 ? liveTeachers : teachers);
  let selectableTeachers = $derived(effectiveTeachers.filter(isActivePerson));
  let sevakaTeachers = $derived.by<Teacher[]>(() => {
    const seen = new Set<string>();
    return selectableTeachers
      .filter(t => t.roleType === 'sevaka')
      .filter(t => {
        const key = t.name.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
  });
  let karmaAndGuestTeachers = $derived(
    selectableTeachers
      .filter(t => t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate)
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }))
  );
  let externalTeachers = $derived(
    selectableTeachers
      .filter(t => t.roleType !== 'sevaka' && t.roleType !== 'karma_yogi' && t.roleType !== 'guest_teacher' && !t.stayStartDate && !t.stayEndDate)
      .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }))
  );

  let retrySyncTimer: ReturnType<typeof setTimeout> | null = null;
  let isSavingReservation = $state(false);

  function scheduleSyncRetry() {
    if (retrySyncTimer) clearTimeout(retrySyncTimer);
    retrySyncTimer = setTimeout(() => {
      retrySyncTimer = null;
      db.refreshRoomReservations()
        .then(() => {
          loadReservations();
        })
        .catch(() => {});
    }, 3000);
  }

  onMount(() => {
    loadReservations();

    let isRefreshing = false;
    let lastFallbackCheckAt = 0;

    const refreshFromServer = () => {
      if (isRefreshing || isSavingReservation) return;
      isRefreshing = true;
      lastFallbackCheckAt = Date.now();
      db.refreshRoomReservations()
        .then((changed) => {
          if (changed) {
            loadReservations();
          }
        })
        .catch(() => {})
        .finally(() => {
          isRefreshing = false;
        });
    };

    // Immediately pull freshest room reservations and ensure live SSE stream is active
    refreshFromServer();

    const handleDataSynced = () => loadReservations();
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshFromServer();
      }
    };
    const handleOnline = () => {
      refreshFromServer();
    };

    // Lightweight safety heartbeat: 3s if live SSE stream isn't active, 12s backup if SSE is active
    const liveFallbackTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const intervalMs = db.isRealtimeActive() ? 12000 : 3000;
      if (Date.now() - lastFallbackCheckAt >= intervalMs) {
        refreshFromServer();
      }
    }, 3000);

    window.addEventListener('rapla-data-synced', handleDataSynced);
    window.addEventListener('storage', handleDataSynced);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      clearInterval(liveFallbackTimer);
      if (retrySyncTimer) clearTimeout(retrySyncTimer);
      if (feedbackTimer) clearTimeout(feedbackTimer);
      window.removeEventListener('rapla-data-synced', handleDataSynced);
      window.removeEventListener('storage', handleDataSynced);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
    };
  });

  $effect(() => {
    const _ = currentWeekCode;
    loadReservations();
  });

  // Room display helpers (Radakrishna & Sitaram zusammengeschrieben, ohne Kaminzimmer & Eingangsbereich)
  function getRoomDisplayName(room: Room | undefined | null, fallbackId: string = ''): string {
    if (!room) {
      if (fallbackId === 'room-2') return 'Radakrishna-Raum';
      if (fallbackId === 'room-4') return 'Sitaram-Raum';
      if (fallbackId === 'room-3') return 'Hanuman-Raum';
      if (fallbackId === 'room-5') return 'Tripura-Raum';
      if (fallbackId === 'room-1') return 'Devi-Raum';
      return fallbackId || 'Unbekannter Raum';
    }
    const name = room.name.toLowerCase().replace(/[^a-z]/g, '');
    if (name.includes('radha') || name.includes('radakrishna') || room.id === 'room-2') return 'Radakrishna-Raum';
    if (name.includes('sita') || room.id === 'room-4') return 'Sitaram-Raum';
    if (name.includes('hanuman') || room.id === 'room-3') return 'Hanuman-Raum';
    if (name.includes('tripura') || room.id === 'room-5') return 'Tripura-Raum';
    if (name.includes('devi') || room.id === 'room-1') return 'Devi-Raum';
    return room.name.includes('Raum') ? room.name : `${room.name}-Raum`;
  }

  function getRoomIcon(roomId: string): string {
    switch (roomId) {
      case 'room-2': return '🟠';
      case 'room-4': return '🔵';
      case 'room-3': return '🟢';
      case 'room-5': return '🟣';
      case 'room-1': return '🔴';
      default: return '🏛️';
    }
  }

  // Sorted room list for occupancy view: Excludes Eingangsbereich & Kaminzimmer
  let sortedRooms = $derived.by<Room[]>(() => {
    return rooms
      .filter(r => !EXCLUDED_ROOM_IDS.includes(r.id) && !r.name.toLowerCase().includes('kamin') && !r.name.toLowerCase().includes('eingang'))
      .sort((a, b) => {
        const idxA = OCCUPANCY_ROOM_ORDER.indexOf(a.id);
        const idxB = OCCUPANCY_ROOM_ORDER.indexOf(b.id);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.name.localeCompare(b.name);
      });
  });

  let currentRoom = $derived(
    sortedRooms.find(r => r.id === selectedRoomId) || 
    sortedRooms.find(r => r.id === 'room-2') || 
    sortedRooms[0] || 
    { id: selectedRoomId, name: 'Radakrishna', color: '#f57c00' }
  );

  // Time conversion helpers
  function timeToMin(timeStr: string): number {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function getTeacherName(teacherId: string | null | undefined, courseTeacherName?: string): string {
    if (courseTeacherName) return courseTeacherName;
    if (!teacherId) return 'Offen';
    const t = teachers.find(teach => teach.id === teacherId);
    return t ? t.name : teacherId;
  }

  function isCourseInRoom(course: Course, roomId: string): boolean {
    if (!course.roomId) return false;
    if (course.roomId === roomId) return true;
    const r = rooms.find(rm => rm.id === roomId);
    if (r) {
      const c = course.roomId.toLowerCase().replace(/[^a-z]/g, '');
      const rmName = r.name.toLowerCase().replace(/[^a-z]/g, '');
      if (c === rmName) return true;
      if (roomId === 'room-2' && (c.includes('radha') || c.includes('radakrishna'))) return true;
      if (roomId === 'room-4' && c.includes('sita')) return true;
      if (roomId === 'room-3' && c.includes('hanuman')) return true;
      if (roomId === 'room-5' && c.includes('tripura')) return true;
      if (roomId === 'room-1' && c.includes('devi')) return true;
    }
    return false;
  }

  // Displayed hours in the week grid (05:00 to 22:00)
  const GRID_HOURS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

  // Helper to inspect exact occupancy for a room, day and hour (8-day cycle)
  function getSlotInfo(roomId: string, day: typeof DAYS[0], hour: number) {
    const dateStr = getLocalDateForDayIndex(currentWeekCode, day.dayIndex);
    const hStart = hour * 60;
    const hEnd = (hour + 1) * 60;

    // Courses in this room & day
    const dayCourses = courses.filter(c => {
      if (!isCourseInRoom(c, roomId)) return false;
      if (c.dayIndex !== undefined) return c.dayIndex === day.dayIndex;
      if (day.isStartFriday) return c.dayOfWeek === 5 && !c.isEndFriday;
      if (day.isEndFriday) return !!c.isEndFriday;
      return c.dayOfWeek === day.value;
    });

    const coursesStarting = dayCourses.filter(c => {
      const s = timeToMin(c.startTime);
      return s >= hStart && s < hEnd;
    }).sort((a, b) => a.startTime.localeCompare(b.startTime));

    const coursesOngoing = dayCourses.filter(c => {
      const s = timeToMin(c.startTime);
      const e = timeToMin(c.endTime);
      return s < hStart && e > hStart;
    });

    // Reservations in this room & day
    const dayReservations = reservations.filter(r => {
      if (r.roomId !== roomId) return false;
      if (r.date) return r.date === dateStr;
      if (r.dayIndex !== undefined) return r.dayIndex === day.dayIndex;
      if (day.isStartFriday) return r.dayOfWeek === 5 && !r.isEndFriday;
      if (day.isEndFriday) return r.dayOfWeek === 5 && r.isEndFriday;
      return r.dayOfWeek === day.value;
    });

    const reservationsStarting = dayReservations.filter(r => {
      const s = timeToMin(r.startTime);
      return s >= hStart && s < hEnd;
    }).sort((a, b) => a.startTime.localeCompare(b.startTime));

    const reservationsOngoing = dayReservations.filter(r => {
      const s = timeToMin(r.startTime);
      const e = timeToMin(r.endTime);
      return s < hStart && e > hStart;
    });

    const isOccupied = coursesStarting.length > 0 || reservationsStarting.length > 0 || coursesOngoing.length > 0 || reservationsOngoing.length > 0;

    return {
      coursesStarting,
      coursesOngoing,
      reservationsStarting,
      reservationsOngoing,
      isOccupied,
      isFree: !isOccupied
    };
  }

  // Week number display
  let weekNumber = $derived(
    currentPlan?.targetWeekCode ? parseInt(currentPlan.targetWeekCode.split('-W')[1], 10) : 
    currentWeekCode ? parseInt(currentWeekCode.split('-W')[1] || '0', 10) : 0
  );

  function formatDateBadge(dateStr: string): string {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.`;
    }
    return dateStr;
  }

  // --- ROOM RESERVATION MODAL STATE & ACTIONS ---
  let isReservationModalOpen = $state(false);
  let editingReservationId = $state<string | null>(null);
  let editingLinkedSeminar = $state<{ seminar: Seminar; slot: SeminarSlot } | null>(null);
  let resEditScope = $state<'single' | 'all'>('single');
  let formRoomId = $state('room-2');
  let formDayIndex = $state(0);
  let formStartTime = $state('14:00');
  let formEndTime = $state('15:00');
  let formTitle = $state('');
  let formReservedBy = $state('');
  let formTeacherSelect = $state('');
  let formError = $state<string | null>(null);

  function openAddReservation(roomId?: string, dayIndex?: number, hour?: number) {
    liveTeachers = db.getTeachers();
    editingReservationId = null;
    editingLinkedSeminar = null;
    resEditScope = 'single';
    formRoomId = roomId || selectedRoomId || 'room-2';
    formDayIndex = typeof dayIndex === 'number' ? dayIndex : 0;
    if (typeof hour === 'number') {
      formStartTime = `${hour.toString().padStart(2, '0')}:00`;
      formEndTime = `${(hour + 1).toString().padStart(2, '0')}:00`;
    } else {
      formStartTime = '14:00';
      formEndTime = '15:30';
    }
    formTitle = '';
    formReservedBy = '';
    formTeacherSelect = '';
    formError = null;
    isReservationModalOpen = true;
  }

  function openEditReservation(res: RoomReservation) {
    liveTeachers = db.getTeachers();
    editingReservationId = res.id;
    const linked = res.id.startsWith('res-seminar-')
      ? parseSeminarReservationId(res.id, db.getSeminars())
      : null;
    editingLinkedSeminar = linked;
    resEditScope = 'single';

    formRoomId = res.roomId;
    if (res.dayIndex !== undefined) {
      formDayIndex = res.dayIndex;
    } else if (res.date) {
      const idx = DAYS.findIndex(d => getLocalDateForDayIndex(currentWeekCode, d.dayIndex) === res.date);
      formDayIndex = idx !== -1 ? idx : (res.dayOfWeek === 5 && res.isEndFriday ? 7 : DAYS.findIndex(d => d.value === res.dayOfWeek));
    } else {
      formDayIndex = res.dayOfWeek === 5 && res.isEndFriday ? 7 : DAYS.findIndex(d => d.value === res.dayOfWeek);
    }
    if (formDayIndex === -1) formDayIndex = 0;
    formStartTime = res.startTime;
    formEndTime = res.endTime;
    formTitle = res.title;
    formReservedBy = res.reservedBy || (linked?.seminar.leader ?? '');
    const lookupList = linked ? selectableTeachers : sevakaTeachers;
    const matchedTeacher = lookupList.find(
      t => t.name.trim().toLowerCase() === formReservedBy.trim().toLowerCase()
    );
    formTeacherSelect = matchedTeacher ? matchedTeacher.name : '';
    formError = null;
    isReservationModalOpen = true;
  }

  function closeReservationModal() {
    isReservationModalOpen = false;
    editingReservationId = null;
    editingLinkedSeminar = null;
    resEditScope = 'single';
    formError = null;
  }

  async function handleSaveReservation() {
    if (isSavingReservation) return;
    if (editingLinkedSeminar && !isAdmin) {
      closeReservationModal();
      return;
    }

    if (isAdmin && editingLinkedSeminar && resEditScope === 'all') {
      const sem = editingLinkedSeminar.seminar;
      const finalLeader = formReservedBy.trim() || sem.leader;
      const updated = db.updateSeminarGlobal(sem.id, {
        roomId: formRoomId,
        leader: finalLeader,
        applyRoomToAllSlots: true,
        applyLeaderToAllSlots: true
      });
      loadReservations();
      const targetRoomName = getSeminarRoomDisplayName(formRoomId, updated?.roomName);
      showOccupancyFeedback(
        `✓ Alle festen Slots von „${sem.shortTitle}“ wurden auf ${targetRoomName} (Leitung: ${finalLeader}) umgestellt.`,
        formRoomId !== selectedRoomId ? formRoomId : undefined
      );
      closeReservationModal();
      return;
    }

    if (!formTitle.trim()) {
      formError = 'Bitte einen Anlass oder Zweck für die Reservierung angeben.';
      return;
    }
    if (!formStartTime || !formEndTime) {
      formError = 'Bitte Start- und Endzeit angeben.';
      return;
    }
    if (timeToMin(formEndTime) <= timeToMin(formStartTime)) {
      formError = 'Die Endzeit muss nach der Startzeit liegen.';
      return;
    }
    if (!formReservedBy.trim()) {
      formError = 'Bitte eine Person auswählen oder einen Namen eintragen.';
      return;
    }

    const selectedDay = DAYS[formDayIndex] || DAYS[0];
    const dateStr = getLocalDateForDayIndex(currentWeekCode, selectedDay.dayIndex);
    const reservationToSave: RoomReservation = {
      id: editingReservationId || `res-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      roomId: formRoomId,
      weekCode: currentWeekCode,
      dayOfWeek: selectedDay.value,
      dayIndex: selectedDay.dayIndex,
      isEndFriday: selectedDay.isEndFriday,
      date: dateStr,
      startTime: formStartTime,
      endTime: formEndTime,
      title: formTitle.trim(),
      reservedBy: formReservedBy.trim(),
      createdAt: new Date().toISOString()
    };

    isSavingReservation = true;
    try {
      const synced = await db.saveRoomReservation(reservationToSave);
      loadReservations();
      const targetRoomName = getSeminarRoomDisplayName(formRoomId);
      if (!synced) {
        scheduleSyncRetry();
        showOccupancyFeedback(
          `⚠️ Raumbelegung lokal gespeichert – Verbindung kurz unterbrochen, Abgleich auf alle Geräte läuft automatisch weiter.`
        );
      } else if (editingLinkedSeminar) {
        showOccupancyFeedback(
          `✓ Einzel-Termin am ${selectedDay.label} (${formatDateBadge(dateStr)}) auf ${targetRoomName} direkt auf allen Geräten angepasst.`,
          formRoomId !== selectedRoomId ? formRoomId : undefined
        );
      } else {
        showOccupancyFeedback(
          `✓ ${targetRoomName} am ${selectedDay.label} (${formatDateBadge(dateStr)}, ${formStartTime}–${formEndTime} Uhr) direkt auf allen Geräten reserviert!`,
          formRoomId !== selectedRoomId ? formRoomId : undefined
        );
      }
      closeReservationModal();
    } finally {
      isSavingReservation = false;
    }
  }

  async function handleDeleteReservation() {
    if (isSavingReservation || !editingReservationId) return;
    if (editingLinkedSeminar && !isAdmin) return;
    const msg = editingLinkedSeminar
      ? 'Möchtest du die feste Raumbelegung für diesen einzelnen Seminar-Slot wirklich aufheben?'
      : 'Möchtest du diese Raumreservierung wirklich aufheben?';
    if (!confirm(msg)) return;

    isSavingReservation = true;
    try {
      const synced = await db.deleteRoomReservation(editingReservationId);
      loadReservations();
      if (!synced) {
        scheduleSyncRetry();
        showOccupancyFeedback(
          `⚠️ Aufhebung lokal vorgemerkt – Abgleich auf alle Geräte erfolgt automatisch, sobald die Verbindung steht.`
        );
      } else {
        showOccupancyFeedback(`🗑️ Raumreservierung direkt auf allen Geräten aufgehoben.`);
      }
      closeReservationModal();
    } finally {
      isSavingReservation = false;
    }
  }
</script>

<div class="occupancy-page-wrapper animate-fade-in">
  {#if occupancyFeedback}
    <div class="occupancy-feedback-banner animate-fade-in">
      <span>{occupancyFeedback.message}</span>
      <div class="occupancy-feedback-actions">
        {#if occupancyFeedback.targetRoomId && occupancyFeedback.targetRoomId !== selectedRoomId}
          <button
            type="button"
            class="btn btn-small btn-switch-room"
            onclick={() => {
              if (occupancyFeedback?.targetRoomId) {
                selectedRoomId = occupancyFeedback.targetRoomId;
                activeViewMode = 'grid';
              }
              occupancyFeedback = null;
            }}
          >
            Zum {getSeminarRoomDisplayName(occupancyFeedback.targetRoomId)} wechseln →
          </button>
        {/if}
        <button type="button" class="btn-dismiss-feedback" onclick={() => (occupancyFeedback = null)} title="Schließen">✕</button>
      </div>
    </div>
  {/if}

  <!-- Top Navigation & Controls Bar (matching Wochenplan aesthetics) -->
  <div class="grid-controls-row glass-card">
    <div class="navigation-group">
      {#if onGoToCurrentWeek}
        <button type="button" class="btn btn-current-week btn-small" onclick={onGoToCurrentWeek}>
          Aktuelle Woche
        </button>
      {/if}
      {#if onNavigateWeek}
        <button type="button" class="btn btn-secondary btn-small" onclick={() => onNavigateWeek(-1)} title="Vorherige Woche">
          ◀ Letzte Woche
        </button>
      {/if}
      <span class="week-title-badge">
        KW {weekNumber} ({currentWeekCode || 'Aktuelle Woche'})
      </span>
      {#if onNavigateWeek}
        <button type="button" class="btn btn-secondary btn-small" onclick={() => onNavigateWeek(1)} title="Nächste Woche">
          Nächste Woche ▶
        </button>
      {/if}
    </div>

    <div class="actions-group">
      <!-- Button to Reserve a Room -->
      <button 
        type="button" 
        class="btn btn-primary btn-small btn-reserve-action"
        onclick={() => openAddReservation(selectedRoomId)}
        title="Diesen Raum zu einem beliebigen Zeitpunkt reservieren"
      >
        <span>📅</span> Raum reservieren
      </button>
    </div>
  </div>

  <!-- Room Selector Tabs (Simple, prominent, Rapla-style) -->
  <div class="room-selector-strip glass-card">
    <div class="room-selector-scroll">
      {#each sortedRooms as room}
        {@const isSelected = selectedRoomId === room.id && activeViewMode !== 'matrix'}
        <button 
          type="button" 
          class="room-nav-btn" 
          class:active={isSelected}
          style="--room-color: {room.color};"
          onclick={() => {
            selectedRoomId = room.id;
            activeViewMode = 'grid';
          }}
        >
          <span class="room-icon">{getRoomIcon(room.id)}</span>
          <span class="room-title">{getRoomDisplayName(room, room.id)}</span>
        </button>
      {/each}

      <!-- Multi-room comparison tab -->
      <button 
        type="button" 
        class="room-nav-btn matrix-btn" 
        class:active={activeViewMode === 'matrix'}
        onclick={() => activeViewMode = 'matrix'}
      >
        <span class="room-icon">🏢</span>
        <span class="room-title">Alle Räume im Vergleich</span>
      </button>
    </div>

    <!-- Simple Two-Distinction Status Legend -->
    <div class="simple-status-legend">
      <div class="legend-chip free">
        <span class="dot">●</span>
        <span>Frei</span>
      </div>
      <div class="legend-chip seminar">
        <span class="dot">●</span>
        <span>Belegt (Seminarbetrieb)</span>
      </div>
      <div class="legend-chip reservation">
        <span class="dot">●</span>
        <span>Belegt (Reserviert)</span>
      </div>
    </div>
  </div>

  <!-- VIEW 1: WEEKLY GRID (Wochenraster - PRIORITY VIEW) -->
  {#if activeViewMode === 'grid'}
    <div class="calendar-grid-container animate-fade-in">
      <div class="calendar-grid">
        <!-- Top Left Corner Cell -->
        <div class="grid-header-cell week-header">
          <div class="week-corner-title">KW {weekNumber}</div>
          <div class="week-corner-room" style="color: {currentRoom.color};">
            {getRoomDisplayName(currentRoom, selectedRoomId)}
          </div>
        </div>

        <!-- 8 Day Column Headers (Freitag bis Freitag) -->
        {#each DAYS as day}
          {@const isToday = new Date().getDay() === day.value && !day.isEndFriday}
          {@const rawDateStr = getLocalDateForDayIndex(currentWeekCode, day.dayIndex)}
          <div 
            class="grid-header-cell day-header" 
            class:header-today={isToday}
            class:start-friday-header={day.isStartFriday}
            class:end-friday-header={day.isEndFriday}
            style="border-top-color: {currentRoom.color};"
          >
            <span class="day-label-short">{day.label}</span>
            <span class="day-date">{formatDateBadge(rawDateStr)}</span>
            {#if day.isStartFriday}
              <span class="day-badge-pill start">Start</span>
            {:else if day.isEndFriday}
              <span class="day-badge-pill end">Abschluss</span>
            {/if}
          </div>
        {/each}

        <!-- Hourly Rows (05:00 to 22:00) -->
        {#each GRID_HOURS as hour}
          <div class="grid-time-cell">
            <span>{hour.toString().padStart(2, '0')}:00</span>
          </div>

          {#each DAYS as day}
            {@const isToday = new Date().getDay() === day.value && !day.isEndFriday}
            {@const slot = getSlotInfo(selectedRoomId, day, hour)}

            <div class="grid-content-cell" class:cell-today={isToday}>
              <!-- 1. Belegt durch Seminarbetrieb (Kurse, die in dieser Stunde beginnen) -->
              {#each slot.coursesStarting as course}
                {@const teacherDisplay = getTeacherName(course.teacherId, course.teacherName)}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="course-card-rapla occupancy-course-card"
                  class:clickable={isAdmin && !!onEditCourse}
                  style="border-left: 4px solid {currentRoom.color};"
                  onclick={() => { if (isAdmin && onEditCourse) onEditCourse(course); }}
                  title="{course.startTime} - {course.endTime}: {course.name} ({teacherDisplay}) - Belegt durch Seminarbetrieb"
                >
                  <div class="card-top-line">
                    <span class="card-time">{course.startTime} - {course.endTime}</span>
                    <span class="status-pill seminar-pill">Seminarbetrieb</span>
                  </div>
                  <div class="card-title-line">
                    {course.name}
                  </div>
                  <div class="card-teacher-line">
                    👤 {teacherDisplay}
                  </div>
                </div>
              {/each}

              <!-- 2. Belegt durch Reservierung (Reservierungen, die in dieser Stunde beginnen) -->
              {#each slot.reservationsStarting as res}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="course-card-rapla occupancy-reservation-card"
                  onclick={() => openEditReservation(res)}
                  title="{res.startTime} - {res.endTime}: {res.title} {res.reservedBy ? '(' + res.reservedBy + ')' : ''} - Klicken zum Bearbeiten / Löschen"
                >
                  <div class="card-top-line">
                    <span class="card-time">{res.startTime} - {res.endTime}</span>
                    <span class="status-pill reservation-pill">{res.id.startsWith('res-seminar-') ? 'Feste Belegung' : 'Reserviert'}</span>
                  </div>
                  <div class="card-title-line res-title">
                    {res.title}
                  </div>
                  {#if res.reservedBy}
                    <div class="card-teacher-line res-by">
                      👤 {res.reservedBy}
                    </div>
                  {/if}
                </div>
              {/each}

              <!-- 3. Fortlaufende Kurs-Belegung aus früherer Stunde -->
              {#each slot.coursesOngoing as course}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="ongoing-slot-bar seminar" 
                  style="border-left: 3px solid {currentRoom.color};"
                  onclick={() => { if (isAdmin && onEditCourse) onEditCourse(course); }}
                  title="Fortlaufend: {course.startTime} - {course.endTime} {course.name}"
                >
                  <span class="ongoing-arrow">↳</span>
                  <span class="ongoing-time">{course.startTime}–{course.endTime}</span>
                  <span class="ongoing-text">{course.name}</span>
                  <span class="ongoing-tag seminar">Seminarbetrieb</span>
                </div>
              {/each}

              <!-- 4. Fortlaufende Reservierung aus früherer Stunde -->
              {#each slot.reservationsOngoing as res}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="ongoing-slot-bar reservation" 
                  onclick={() => openEditReservation(res)}
                  title="Fortlaufend reserviert: {res.startTime} - {res.endTime} {res.title}"
                >
                  <span class="ongoing-arrow">↳</span>
                  <span class="ongoing-time">{res.startTime}–{res.endTime}</span>
                  <span class="ongoing-text">{res.title}</span>
                  <span class="ongoing-tag reservation">Reserviert</span>
                </div>
              {/each}

              <!-- 5. Frei (Unbelegt) -->
              {#if slot.isFree}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="cell-free-block"
                  onclick={() => openAddReservation(selectedRoomId, day.dayIndex, hour)}
                  title="Raum ist frei. Klicken zum Reservieren von {hour.toString().padStart(2, '0')}:00 bis {(hour + 1).toString().padStart(2, '0')}:00 Uhr"
                >
                  <div class="free-indicator">
                    <span class="free-dot">●</span>
                    <span class="free-text">Frei</span>
                  </div>
                  <button 
                    type="button" 
                    class="btn-cell-reserve" 
                    onclick={(e) => { e.stopPropagation(); openAddReservation(selectedRoomId, day.dayIndex, hour); }}
                    title="Raum für diese Zeit reservieren"
                  >
                    + Belegen
                  </button>
                </div>
              {/if}
            </div>
          {/each}
        {/each}
      </div>
    </div>

  <!-- VIEW 2: MULTI-ROOM MATRIX ("Alle Räume im Vergleich") -->
  {:else if activeViewMode === 'matrix'}
    <div class="matrix-view-container animate-fade-in">
      <!-- Day selector strip for matrix view -->
      <div class="matrix-day-bar glass-card">
        <span class="matrix-day-caption">Wochentag wählen (8 Tage: Fr – Fr):</span>
        <div class="matrix-day-pills">
          {#each DAYS as day}
            {@const isDayToday = new Date().getDay() === day.value && !day.isEndFriday}
            {@const rawDateStr = getLocalDateForDayIndex(currentWeekCode, day.dayIndex)}
            <button 
              type="button" 
              class="matrix-day-btn" 
              class:active={matrixSelectedDayIndex === day.dayIndex}
              onclick={() => matrixSelectedDayIndex = day.dayIndex}
            >
              <span class="day-label">{day.label}</span>
              <span class="day-date-sub">{formatDateBadge(rawDateStr)}</span>
              {#if day.isStartFriday}
                <span class="day-badge-pill start">Start</span>
              {:else if day.isEndFriday}
                <span class="day-badge-pill end">Abschluss</span>
              {/if}
              {#if isDayToday}
                <span class="today-marker">●</span>
              {/if}
            </button>
          {/each}
        </div>
      </div>

      <!-- Matrix Comparison Table -->
      <div class="calendar-grid-container">
        <div class="matrix-grid" style="grid-template-columns: 80px repeat({sortedRooms.length}, minmax(130px, 1fr));">
          <!-- Header: Time and All Rooms -->
          <div class="grid-header-cell week-header">
            <span class="week-corner-title">Uhrzeit</span>
          </div>

          {#each sortedRooms as room}
            <div class="grid-header-cell room-header" style="border-top: 3px solid {room.color};">
              <span class="matrix-room-icon">{getRoomIcon(room.id)}</span>
              <span class="matrix-room-title">{getRoomDisplayName(room, room.id)}</span>
            </div>
          {/each}

          <!-- Matrix Hourly Rows -->
          {#each GRID_HOURS as hour}
            <div class="grid-time-cell">
              <span>{hour.toString().padStart(2, '0')}:00</span>
            </div>

            {#each sortedRooms as room}
              {@const currentMatrixDay = DAYS[matrixSelectedDayIndex] || DAYS[0]}
              {@const slot = getSlotInfo(room.id, currentMatrixDay, hour)}

              <div class="grid-content-cell">
                {#each slot.coursesStarting as course}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div 
                    class="course-card-rapla occupancy-course-card"
                    style="border-left: 4px solid {room.color};"
                    onclick={() => { if (isAdmin && onEditCourse) onEditCourse(course); }}
                  >
                    <div class="card-top-line">
                      <span class="card-time">{course.startTime} - {course.endTime}</span>
                      <span class="status-pill seminar-pill">Seminar</span>
                    </div>
                    <div class="card-title-line">{course.name}</div>
                    <div class="card-teacher-line">👤 {getTeacherName(course.teacherId, course.teacherName)}</div>
                  </div>
                {/each}

                {#each slot.reservationsStarting as res}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div 
                    class="course-card-rapla occupancy-reservation-card"
                    onclick={() => openEditReservation(res)}
                  >
                    <div class="card-top-line">
                      <span class="card-time">{res.startTime} - {res.endTime}</span>
                      <span class="status-pill reservation-pill">Reserviert</span>
                    </div>
                    <div class="card-title-line res-title">{res.title}</div>
                    {#if res.reservedBy}
                      <div class="card-teacher-line res-by">👤 {res.reservedBy}</div>
                    {/if}
                  </div>
                {/each}

                {#each slot.coursesOngoing as course}
                  <div class="ongoing-slot-bar seminar" style="border-left: 3px solid {room.color};">
                    <span class="ongoing-arrow">↳</span>
                    <span class="ongoing-text">{course.name} (Seminar)</span>
                  </div>
                {/each}

                {#each slot.reservationsOngoing as res}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div class="ongoing-slot-bar reservation" onclick={() => openEditReservation(res)}>
                    <span class="ongoing-arrow">↳</span>
                    <span class="ongoing-text">{res.title} (Reserviert)</span>
                  </div>
                {/each}

                {#if slot.isFree}
                  <!-- svelte-ignore a11y_click_events_have_key_events -->
                  <!-- svelte-ignore a11y_no_static_element_interactions -->
                  <div 
                    class="cell-free-block"
                    onclick={() => openAddReservation(room.id, matrixSelectedDayIndex, hour)}
                  >
                    <div class="free-indicator">
                      <span class="free-dot">●</span>
                      <span class="free-text">Frei</span>
                    </div>
                    <button 
                      type="button" 
                      class="btn-cell-reserve"
                      onclick={(e) => { e.stopPropagation(); openAddReservation(room.id, matrixSelectedDayIndex, hour); }}
                    >
                      + Belegen
                    </button>
                  </div>
                {/if}
              </div>
            {/each}
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>

<!-- ROOM RESERVATION MODAL -->
{#if isReservationModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="res-modal-backdrop" onclick={closeReservationModal}>
    <div class="res-modal-card glass-card animate-scale-in" onclick={(e) => e.stopPropagation()}>
      <div class="res-modal-header">
        <div class="header-title-box">
          <span class="modal-badge-icon">{editingLinkedSeminar ? '🧘‍♀️' : '📅'}</span>
          <div>
            <h3>
              {#if editingLinkedSeminar}
                {isAdmin ? 'Feste Seminar-Raumbelegung anpassen' : 'Feste Seminar-Raumbelegung'}
              {:else}
                {editingReservationId ? 'Raumreservierung anpassen' : 'Raum reservieren'}
              {/if}
            </h3>
            <p class="modal-subtext">
              {#if editingLinkedSeminar}
                {isAdmin
                  ? 'Einzelnen Termin anpassen oder Raum & Leitung für alle Slots dieses Seminars übernehmen.'
                  : 'Feste Raumbelegung im Rahmen des Wochenseminars / der Ferienwoche.'}
              {:else}
                Reservierte Räume werden im Wochenraster als „Belegt (Reserviert)“ markiert.
              {/if}
            </p>
          </div>
        </div>
        <button type="button" class="btn-close-modal" onclick={closeReservationModal} title="Schließen">✕</button>
      </div>

      {#if formError}
        <div class="modal-alert-error">
          ⚠️ {formError}
        </div>
      {/if}

      {#if editingLinkedSeminar && !isAdmin}
        <div class="res-modal-body">
          <div class="linked-seminar-banner" style="--sem-accent: {editingLinkedSeminar.seminar.color};">
            <div class="linked-sem-title">{editingLinkedSeminar.seminar.title}</div>
            <div class="linked-sem-meta">
              <span>👤 Leitung: <strong>{formReservedBy || editingLinkedSeminar.seminar.leader}</strong></span>
              <span>🏛️ Raum: <strong>{getSeminarRoomDisplayName(formRoomId)}</strong></span>
              <span>🕒 {formStartTime} – {formEndTime} Uhr</span>
            </div>
          </div>
          <p class="readonly-hint-box">
            ℹ️ Diese feste Seminar-Raumbelegung wird über die Admin-Ansicht verwaltet.
          </p>
        </div>
        <div class="res-modal-footer">
          <div class="footer-action-right">
            <button type="button" class="btn btn-primary btn-small" onclick={closeReservationModal}>
              Schließen
            </button>
          </div>
        </div>
      {:else}
        <div class="res-modal-body">
          {#if isAdmin && editingLinkedSeminar}
            {@const indoorCount = editingLinkedSeminar.seminar.slots.filter(isIndoorSeminarRoomSlot).length}
            <div class="linked-seminar-banner" style="--sem-accent: {editingLinkedSeminar.seminar.color};">
              <div class="linked-sem-title">{editingLinkedSeminar.seminar.title}</div>
              <div class="linked-sem-meta">
                <span>Hauptraum: <strong>{getSeminarRoomDisplayName(editingLinkedSeminar.seminar.roomId, editingLinkedSeminar.seminar.roomName)}</strong></span>
                <span>• {indoorCount} feste Raum-Slots</span>
              </div>
            </div>

            <!-- 2-Way Scope Selector: Individual Day/Slot vs. All Slots of Seminar -->
            <div class="scope-selector-group">
              <span class="form-label">Wie soll die Änderung gelten?</span>
              <div class="scope-toggle-grid">
                <button
                  type="button"
                  class="scope-toggle-btn"
                  class:active={resEditScope === 'single'}
                  onclick={() => {
                    resEditScope = 'single';
                  }}
                >
                  <span class="scope-btn-title">📅 Nur dieser Termin</span>
                  <span class="scope-btn-sub">Individuell an diesem Tag anpassen</span>
                </button>
                <button
                  type="button"
                  class="scope-toggle-btn global"
                  class:active={resEditScope === 'all'}
                  onclick={() => {
                    resEditScope = 'all';
                    if (!formReservedBy.trim() && editingLinkedSeminar) {
                      formReservedBy = editingLinkedSeminar.seminar.leader;
                    }
                  }}
                >
                  <span class="scope-btn-title">🗓️ Für ALLE Slots zusammen</span>
                  <span class="scope-btn-sub">Alle {indoorCount} festen Termine umstellen</span>
                </button>
              </div>
            </div>
          {/if}

          <!-- Room Selector -->
          <div class="form-group">
            <label class="form-label" for="modal-room-select">
              {editingLinkedSeminar && resEditScope === 'all' ? 'Neuer Raum (für ALLE festen Slots des Seminars):' : 'Raum:'}
            </label>
            <select id="modal-room-select" class="form-select" bind:value={formRoomId}>
              {#each sortedRooms as room}
                <option value={room.id}>{getRoomIcon(room.id)} {getRoomDisplayName(room, room.id)}</option>
              {/each}
            </select>
          </div>

          {#if editingLinkedSeminar && resEditScope === 'all'}
            <div class="global-scope-notice">
              🔄 Sobald du speicherst, werden automatisch <strong>alle festen Raum-Slots an allen Tagen</strong> von „{editingLinkedSeminar.seminar.shortTitle}“ auf <strong>{getSeminarRoomDisplayName(formRoomId)}</strong> umgestellt (sowohl hier in der Raumbelegung als auch in der Ansicht „Seminare“).
            </div>
          {:else}
            <!-- Day Selector -->
            <div class="form-group">
              <label class="form-label" for="modal-day-select">Tag der Woche:</label>
              <select id="modal-day-select" class="form-select" bind:value={formDayIndex}>
                {#each DAYS as day}
                  {@const dateStr = getLocalDateForDayIndex(currentWeekCode, day.dayIndex)}
                  <option value={day.dayIndex}>
                    {day.label} ({formatDateBadge(dateStr)}) {day.isStartFriday ? '– Start' : day.isEndFriday ? '– Abschluss' : ''}
                  </option>
                {/each}
              </select>
            </div>

            <!-- Times: Start & End -->
            <div class="form-row-times">
              <div class="form-group">
                <label class="form-label" for="modal-start-time">Von (Uhrzeit):</label>
                <input type="time" id="modal-start-time" class="form-input" bind:value={formStartTime} required />
              </div>
              <div class="form-group">
                <label class="form-label" for="modal-end-time">Bis (Uhrzeit):</label>
                <input type="time" id="modal-end-time" class="form-input" bind:value={formEndTime} required />
              </div>
            </div>

            <!-- Reservation Purpose / Reason -->
            <div class="form-group">
              <label class="form-label" for="modal-res-title">
                Anlass / Grund der Reservierung: <span class="required-star">*</span>
              </label>
              <input 
                type="text" 
                id="modal-res-title" 
                class="form-input" 
                bind:value={formTitle} 
                placeholder="z. B. Vorbereitung Workshop, Interview, Teamtreffen..." 
                required 
              />
            </div>
          {/if}

          <!-- Reserved By / Seminar Leader (Dropdown + Free Text, Required) -->
          <div class="form-group">
            <label class="form-label" for="modal-res-by">
              {#if editingLinkedSeminar}
                {resEditScope === 'all' ? 'Seminarleitung (Auswahl oder frei eintragen):' : 'Leitung / Referent für diesen Termin:'} <span class="required-star">*</span>
              {:else}
                Reserviert von (Sevaka auswählen oder Namen frei eintragen): <span class="required-star">*</span>
              {/if}
            </label>
            {#if editingLinkedSeminar}
              {#if selectableTeachers.length > 0}
                <select
                  class="form-select teacher-quick-select"
                  value={formTeacherSelect}
                  onchange={(e) => {
                    const val = (e.currentTarget as HTMLSelectElement).value;
                    formTeacherSelect = val;
                    if (val) {
                      formReservedBy = val;
                      formError = null;
                    }
                  }}
                >
                  <option value="">— Aus Liste auswählen oder unten frei eintippen —</option>
                  {#if sevakaTeachers.length > 0}
                    <optgroup label="Sevakas (Haus-Team)">
                      {#each sevakaTeachers as t}
                        <option value={t.name}>{t.name}</option>
                      {/each}
                    </optgroup>
                  {/if}
                  {#if karmaAndGuestTeachers.length > 0}
                    <optgroup label="Karma-Yogis & Gast-Seminarleiter">
                      {#each karmaAndGuestTeachers as t}
                        <option value={t.name}>{t.name}</option>
                      {/each}
                    </optgroup>
                  {/if}
                  {#if externalTeachers.length > 0}
                    <optgroup label="Weitere Unterrichtende / Seminarleiter">
                      {#each externalTeachers as t}
                        <option value={t.name}>{t.name}</option>
                      {/each}
                    </optgroup>
                  {/if}
                </select>
              {/if}
            {:else if sevakaTeachers.length > 0}
              <select
                id="modal-res-sevaka-select"
                class="form-select teacher-quick-select"
                value={formTeacherSelect}
                onchange={(e) => {
                  const val = (e.currentTarget as HTMLSelectElement).value;
                  formTeacherSelect = val;
                  if (val) {
                    formReservedBy = val;
                    formError = null;
                  }
                }}
                aria-label="Sevaka aus der aktuellen Liste auswählen"
              >
                <option value="">— Sevaka auswählen oder unten Namen frei eintragen —</option>
                {#each sevakaTeachers as t}
                  <option value={t.name}>{t.name}</option>
                {/each}
              </select>
            {/if}
            <input 
              type="text" 
              id="modal-res-by" 
              class="form-input" 
              bind:value={formReservedBy}
              oninput={() => {
                const lookupList = editingLinkedSeminar ? selectableTeachers : sevakaTeachers;
                const match = lookupList.find(
                  t => t.name.trim().toLowerCase() === formReservedBy.trim().toLowerCase()
                );
                formTeacherSelect = match ? match.name : '';
                if (formError && formReservedBy.trim()) formError = null;
              }}
              placeholder={editingLinkedSeminar ? 'Beliebigen Namen eingeben (z. B. Narayani Kedenburg)...' : 'Oder Namen / Gruppe frei eintragen...'}
              required
            />
          </div>
        </div>

        <div class="res-modal-footer">
          {#if editingReservationId && !(editingLinkedSeminar && resEditScope === 'all')}
            <button type="button" class="btn btn-danger btn-small" disabled={isSavingReservation} onclick={handleDeleteReservation}>
              🗑️ {editingLinkedSeminar ? 'Diesen Raum-Slot freigeben' : 'Reservierung löschen'}
            </button>
          {:else if !editingReservationId && isAdmin && onAddCourseInRoom}
            <button 
              type="button" 
              class="btn btn-secondary btn-small" 
              disabled={isSavingReservation}
              onclick={() => {
                const rId = formRoomId;
                const dVal = formDayIndex;
                const sT = formStartTime;
                const eT = formEndTime;
                closeReservationModal();
                onAddCourseInRoom(rId, dVal, sT, eT);
              }}
              title="Stattdessen eine reguläre Seminarstunde einplanen"
            >
              ➕ Stattdessen Kurs einbuchen
            </button>
          {/if}

          <div class="footer-action-right">
            <button type="button" class="btn btn-secondary btn-small" disabled={isSavingReservation} onclick={closeReservationModal}>
              Abbrechen
            </button>
            <button type="button" class="btn btn-primary btn-small" disabled={isSavingReservation} onclick={handleSaveReservation}>
              💾 {isSavingReservation ? 'Speichere...' : (editingLinkedSeminar && resEditScope === 'all' ? 'Für alle Slots speichern' : 'Speichern')}
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .occupancy-page-wrapper {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 0.25rem;
  }

  /* Grid Controls Row (Identical to Rapla Wochenplan) */
  .grid-controls-row {
    background: #ffffff;
    border-radius: 8px;
    border: 1px solid #c8c8c8;
    padding: 0.6rem 0.9rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  }

  .navigation-group {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .actions-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .week-title-badge {
    font-weight: 700;
    font-size: 0.88rem;
    color: #1e293b;
    background: #f1f5f9;
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
    letter-spacing: 0.01em;
  }

  .btn {
    padding: 0.4rem 0.8rem;
    border-radius: 6px;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    font-family: inherit;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    transition: all 0.15s ease;
    border: 1px solid transparent;
  }

  .btn-small {
    padding: 0.35rem 0.7rem;
    font-size: 0.8rem;
  }

  .btn-primary {
    background: var(--primary, #960040);
    color: #ffffff;
    border-color: var(--primary, #960040);
  }

  .btn-primary:hover {
    background: var(--primary-hover, #7d0034);
    box-shadow: 0 2px 6px rgba(150, 0, 64, 0.2);
  }

  .btn-secondary {
    background: #f8fafc;
    color: #334155;
    border-color: #cbd5e1;
  }

  .btn-secondary:hover {
    background: #f1f5f9;
    border-color: #94a3b8;
  }

  .btn-current-week {
    background: #eff6ff;
    color: #1d4ed8;
    border-color: #bfdbfe;
    font-weight: 700;
  }

  .btn-current-week:hover {
    background: #dbeafe;
  }

  .btn-danger {
    background: #fef2f2;
    color: #b91c1c;
    border-color: #fca5a5;
  }

  .btn-danger:hover {
    background: #fee2e2;
  }

  .btn-reserve-action {
    font-weight: 700;
  }

  /* Room Selector Strip */
  .room-selector-strip {
    background: #ffffff;
    border-radius: 8px;
    border: 1px solid #c8c8c8;
    padding: 0.5rem 0.8rem;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
  }

  .room-selector-scroll {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .room-nav-btn {
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    padding: 0.35rem 0.7rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 600;
    color: #475569;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    transition: all 0.15s ease;
    font-family: inherit;
  }

  .room-nav-btn:hover {
    background: #f1f5f9;
    color: #1e293b;
    border-color: #cbd5e1;
  }

  .room-nav-btn.active {
    background: #ffffff;
    color: #0f172a;
    font-weight: 800;
    border: 2px solid var(--room-color, #960040);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.08);
  }

  .room-nav-btn.matrix-btn.active {
    border-color: #475569;
  }

  .room-icon {
    font-size: 0.85rem;
  }

  .room-title {
    white-space: nowrap;
  }

  /* Simple 2-Distinction Legend */
  .simple-status-legend {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    font-size: 0.75rem;
    font-weight: 600;
    flex-wrap: wrap;
  }

  .legend-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
    border: 1px solid transparent;
  }

  .legend-chip.free {
    background: #f0fdf4;
    color: #15803d;
    border-color: #bbf7d0;
  }

  .legend-chip.seminar {
    background: #fffbeb;
    color: #92400e;
    border-color: #fde68a;
  }

  .legend-chip.reservation {
    background: #f5f3ff;
    color: #6d28d9;
    border-color: #ddd6fe;
  }

  .legend-chip .dot {
    font-size: 0.65rem;
  }

  /* Wochenraster Grid (Rapla Look & Feel) */
  .calendar-grid-container {
    width: 100%;
    overflow-x: auto;
    border-radius: 8px;
    border: 1px solid #c8c8c8;
    background: #eef2f5;
    padding: 2px;
    margin-bottom: 2rem;
  }

  .calendar-grid {
    display: grid;
    grid-template-columns: 80px repeat(8, minmax(130px, 1fr));
    grid-auto-rows: auto;
    background-color: #c8c8c8; /* border between cells */
    gap: 1px;
    width: 100%;
    min-width: 1120px;
  }

  .day-badge-pill {
    display: inline-block;
    font-size: 0.62rem;
    font-weight: 700;
    padding: 0.08rem 0.35rem;
    border-radius: 9999px;
    margin-top: 2px;
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }

  .day-badge-pill.start {
    background: #e0f2fe;
    color: #0369a1;
    border: 1px solid #bae6fd;
  }

  .day-badge-pill.end {
    background: #fae8ff;
    color: #a21caf;
    border: 1px solid #f5d0fe;
  }

  .matrix-grid {
    display: grid;
    grid-auto-rows: auto;
    background-color: #c8c8c8;
    gap: 1px;
    width: 100%;
    min-width: 960px;
  }

  .grid-header-cell {
    background: #f5f5f5;
    padding: 6px 4px;
    text-align: center;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    min-height: 48px;
    font-family: inherit;
    border-top: 3px solid #8fd1f2;
    box-sizing: border-box;
  }

  .grid-header-cell.week-header {
    background: #eaeaea;
    border-top: 3px solid #666;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .week-corner-title {
    font-weight: 800;
    font-size: 0.82rem;
    color: #334155;
  }

  .week-corner-room {
    font-size: 0.65rem;
    font-weight: 700;
    max-width: 76px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .day-header {
    color: #333;
  }

  .day-header.header-today {
    background: #eef9ff;
    border-top: 3px solid var(--primary, #960040) !important;
  }

  .day-label-short {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .day-date {
    font-size: 0.78rem;
    color: #555;
  }

  .room-header {
    background: #f8fafc;
    gap: 2px;
  }

  .matrix-room-icon {
    font-size: 0.95rem;
  }

  .matrix-room-title {
    font-size: 0.75rem;
    font-weight: 700;
    color: #1e293b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 95%;
  }

  .grid-time-cell {
    background: #f0f0f0;
    padding: 6px;
    font-size: 0.8rem;
    font-weight: 700;
    color: #555;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    min-height: 65px;
    box-sizing: border-box;
  }

  .grid-content-cell {
    background: #ffffff;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-height: 65px;
    box-sizing: border-box;
    position: relative;
  }

  .grid-content-cell.cell-today {
    background: #fcfffe;
  }

  /* Rapla Course Card (Seminarbetrieb) */
  .course-card-rapla {
    padding: 5px 7px;
    border-radius: 4px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    cursor: default;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 2px;
    transition: transform 0.1s ease, box-shadow 0.1s ease;
    flex-shrink: 0;
  }

  .course-card-rapla.clickable {
    cursor: pointer;
  }

  .course-card-rapla.clickable:hover,
  .occupancy-reservation-card:hover {
    transform: translateY(-1px);
    box-shadow: 0 3px 6px rgba(0, 0, 0, 0.12);
  }

  .occupancy-course-card {
    background: #fffdf7;
    border: 1px solid #fed7aa;
  }

  .occupancy-reservation-card {
    background: #faf5ff;
    border: 1px solid #ddd6fe;
    border-left: 4px solid #8b5cf6 !important;
    cursor: pointer;
  }

  .card-top-line {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.68rem;
    font-weight: 700;
    color: #555;
    gap: 0.25rem;
  }

  .card-time {
    white-space: nowrap;
    font-size: 0.67rem;
    font-weight: 800;
    color: #334155;
  }

  .status-pill {
    font-size: 0.6rem;
    font-weight: 800;
    padding: 1px 4px;
    border-radius: 3px;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  .status-pill.seminar-pill {
    background: #fef3c7;
    color: #92400e;
    border: 1px solid #fde68a;
  }

  .status-pill.reservation-pill {
    background: #ede9fe;
    color: #6d28d9;
    border: 1px solid #ddd6fe;
  }

  .card-title-line {
    font-size: 0.8rem;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-title-line.res-title {
    color: #4c1d95;
  }

  .card-teacher-line {
    font-size: 0.7rem;
    font-weight: 600;
    color: #64748b;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-teacher-line.res-by {
    color: #7c3aed;
  }

  /* Ongoing slot indicators (Spanning multiple hours) */
  .ongoing-slot-bar {
    padding: 3px 6px;
    border-radius: 3px;
    font-size: 0.68rem;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    cursor: default;
    background: #fafaf9;
    border: 1px solid #e7e5e4;
  }

  .ongoing-slot-bar.seminar {
    background: #fffdf5;
    border-color: #fed7aa;
  }

  .ongoing-slot-bar.reservation {
    background: #faf5ff;
    border-color: #ddd6fe;
    border-left: 3px solid #8b5cf6 !important;
    cursor: pointer;
  }

  .ongoing-arrow {
    font-size: 0.75rem;
    color: #78716c;
  }

  .ongoing-time {
    font-size: 0.65rem;
    font-weight: 700;
    color: #57534e;
    white-space: nowrap;
  }

  .ongoing-text {
    font-weight: 700;
    color: #1c1917;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
    min-width: 0;
  }

  .ongoing-tag {
    font-size: 0.58rem;
    font-weight: 800;
    padding: 0 3px;
    border-radius: 2px;
    text-transform: uppercase;
  }

  .ongoing-tag.seminar {
    background: #fef3c7;
    color: #92400e;
  }

  .ongoing-tag.reservation {
    background: #ede9fe;
    color: #6d28d9;
  }

  /* Free Cell Container */
  .cell-free-block {
    height: 100%;
    min-height: 52px;
    border-radius: 4px;
    background: rgba(16, 185, 129, 0.04);
    border: 1px dashed rgba(16, 185, 129, 0.25);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.3rem 0.45rem;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .cell-free-block:hover {
    background: rgba(16, 185, 129, 0.12);
    border-color: rgba(16, 185, 129, 0.5);
  }

  .free-indicator {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    color: #15803d;
    font-size: 0.72rem;
    font-weight: 700;
  }

  .free-dot {
    font-size: 0.6rem;
    color: #10b981;
  }

  .free-text {
    letter-spacing: 0.01em;
  }

  .btn-cell-reserve {
    background: #ffffff;
    border: 1px solid #10b981;
    color: #059669;
    font-size: 0.68rem;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    cursor: pointer;
    font-family: inherit;
    transition: all 0.15s ease;
    opacity: 0.85;
  }

  .btn-cell-reserve:hover {
    background: #10b981;
    color: #ffffff;
    opacity: 1;
    transform: scale(1.03);
  }

  /* Matrix Day Selector Strip */
  .matrix-day-bar {
    background: #ffffff;
    border-radius: 8px;
    border: 1px solid #c8c8c8;
    padding: 0.5rem 0.8rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.75rem;
  }

  .matrix-day-caption {
    font-size: 0.82rem;
    font-weight: 700;
    color: #475569;
  }

  .matrix-day-pills {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .matrix-day-btn {
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    padding: 0.35rem 0.65rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 600;
    color: #334155;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    transition: all 0.15s ease;
    font-family: inherit;
  }

  .matrix-day-btn:hover {
    background: #f1f5f9;
  }

  .matrix-day-btn.active {
    background: #0284c7;
    color: #ffffff;
    border-color: #0369a1;
    font-weight: 800;
  }

  .matrix-day-btn.active .day-date-sub {
    color: rgba(255, 255, 255, 0.85);
  }

  .day-date-sub {
    font-size: 0.7rem;
    color: #64748b;
  }

  .today-marker {
    color: #f59e0b;
    font-size: 0.65rem;
  }

  /* MODAL STYLES */
  .res-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 9999;
    padding: 1rem;
  }

  .res-modal-card {
    background: #ffffff;
    border-radius: 12px;
    max-width: 500px;
    width: 100%;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid #e2e8f0;
  }

  .res-modal-header {
    padding: 1rem 1.25rem;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
  }

  .header-title-box {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
  }

  .modal-badge-icon {
    font-size: 1.5rem;
    line-height: 1;
  }

  .res-modal-header h3 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 800;
    color: #0f172a;
  }

  .modal-subtext {
    margin: 0.2rem 0 0 0;
    font-size: 0.78rem;
    color: #64748b;
  }

  .btn-close-modal {
    border: none;
    background: none;
    font-size: 1.2rem;
    color: #64748b;
    cursor: pointer;
    line-height: 1;
    padding: 0.2rem;
    border-radius: 4px;
    transition: color 0.15s ease;
  }

  .btn-close-modal:hover {
    color: #0f172a;
  }

  .modal-alert-error {
    background: #fef2f2;
    border-left: 4px solid #ef4444;
    color: #991b1b;
    padding: 0.6rem 1rem;
    font-size: 0.8rem;
    font-weight: 600;
  }

  .res-modal-body {
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    max-height: 70vh;
    overflow-y: auto;
  }

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .form-row-times {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }

  .form-label {
    font-size: 0.82rem;
    font-weight: 700;
    color: #334155;
  }

  .required-star {
    color: #dc2626;
  }

  .form-select,
  .form-input {
    width: 100%;
    padding: 0.5rem 0.75rem;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
    font-size: 0.85rem;
    font-family: inherit;
    color: #1e293b;
    background: #ffffff;
    box-sizing: border-box;
    transition: border-color 0.15s ease;
  }

  .form-select:focus,
  .form-input:focus {
    outline: none;
    border-color: var(--primary, #960040);
    box-shadow: 0 0 0 2px rgba(150, 0, 64, 0.1);
  }

  .res-modal-footer {
    padding: 0.85rem 1.25rem;
    background: #f8fafc;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .footer-action-right {
    display: flex;
    gap: 0.5rem;
    margin-left: auto;
  }

  /* Feedback Toast & Seminar Global/Individual Scope Controls */
  .occupancy-feedback-banner {
    background: #ecfdf5;
    border: 1px solid #6ee7b7;
    color: #065f46;
    border-radius: 8px;
    padding: 0.65rem 1rem;
    font-size: 0.85rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    box-shadow: 0 2px 6px rgba(16, 185, 129, 0.1);
  }

  .occupancy-feedback-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .btn-switch-room {
    background: #059669;
    color: #ffffff;
    border-color: #047857;
    font-weight: 700;
  }

  .btn-switch-room:hover {
    background: #047857;
  }

  .btn-dismiss-feedback {
    background: none;
    border: none;
    color: #065f46;
    font-size: 1rem;
    cursor: pointer;
    padding: 0.15rem 0.35rem;
    border-radius: 4px;
  }

  .linked-seminar-banner {
    background: #fff7ed;
    border: 1px solid #fed7aa;
    border-left: 4px solid var(--sem-accent, #ea580c);
    border-radius: 8px;
    padding: 0.65rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .linked-sem-title {
    font-size: 0.88rem;
    font-weight: 800;
    color: #0f172a;
  }

  .linked-sem-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.65rem;
    font-size: 0.78rem;
    color: #475569;
  }

  .scope-selector-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .scope-toggle-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }

  .scope-toggle-btn {
    border: 1.5px solid #cbd5e1;
    background: #f8fafc;
    border-radius: 8px;
    padding: 0.55rem 0.65rem;
    cursor: pointer;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-family: inherit;
    transition: all 0.15s ease;
  }

  .scope-toggle-btn:hover {
    border-color: #94a3b8;
    background: #f1f5f9;
  }

  .scope-toggle-btn.active {
    border-color: #0284c7;
    background: #f0f9ff;
    box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.12);
  }

  .scope-toggle-btn.global.active {
    border-color: #ea580c;
    background: #fff7ed;
    box-shadow: 0 0 0 2px rgba(234, 88, 12, 0.14);
  }

  .scope-btn-title {
    font-size: 0.8rem;
    font-weight: 800;
    color: #0f172a;
  }

  .scope-btn-sub {
    font-size: 0.71rem;
    color: #64748b;
    line-height: 1.25;
  }

  .global-scope-notice {
    background: #fffbeb;
    border: 1px solid #fde68a;
    color: #92400e;
    border-radius: 8px;
    padding: 0.65rem 0.85rem;
    font-size: 0.8rem;
    line-height: 1.4;
  }

  .teacher-quick-select {
    margin-bottom: 0.35rem;
    background: #f8fafc;
  }

  .readonly-hint-box {
    margin: 0;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    color: #475569;
    border-radius: 8px;
    padding: 0.65rem 0.85rem;
    font-size: 0.8rem;
  }

  @media (max-width: 520px) {
    .scope-toggle-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
