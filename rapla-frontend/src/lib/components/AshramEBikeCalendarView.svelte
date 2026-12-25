<script lang="ts">
  import { onMount } from 'svelte';
  import {
    db,
    generateEBikeReservationId,
    type EBikeReservation,
    type Teacher
  } from '$lib/db';

  interface Props {
    isAdmin?: boolean;
    initialView?: 'week' | 'month' | 'year';
    defaultDriverName?: string;
    teachers?: Teacher[];
    onClose?: () => void;
  }

  let {
    isAdmin = false,
    initialView = 'week',
    defaultDriverName = '',
    teachers = [],
    onClose
  }: Props = $props();

  const MONTH_NAMES = [
    'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
    'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
  ];

  const MONTH_SHORT = [
    'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
    'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'
  ];

  const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

  // Hourly grid in Week View (07:00 to 21:00)
  const GRID_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const GRID_START_HOUR = GRID_HOURS[0];
  const GRID_END_HOUR = GRID_HOURS[GRID_HOURS.length - 1] + 1;
  const GRID_START_MIN = GRID_START_HOUR * 60;
  const GRID_END_MIN = GRID_END_HOUR * 60;

  // Einheitliche feste Farbe für alle Ashram E-Bike Reservierungen (Smaragd-Grün)
  const EBIKE_ENTRY_COLOR = '#059669';

  function toIsoLocal(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseIsoLocal(iso: string): Date {
    const [y, m, d] = (iso || '').split('-').map(Number);
    return new Date(y || 2026, (m || 1) - 1, d || 1);
  }

  function addDaysIso(iso: string, deltaDays: number): string {
    const d = parseIsoLocal(iso);
    d.setDate(d.getDate() + deltaDays);
    return toIsoLocal(d);
  }

  function formatDateDe(iso?: string, withYear = true): string {
    if (!iso) return '–';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return withYear ? `${parts[2]}.${parts[1]}.${parts[0]}` : `${parts[2]}.${parts[1]}.`;
  }

  function formatWeekdayDateDe(iso?: string): string {
    if (!iso) return '–';
    const d = parseIsoLocal(iso);
    const wdIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
    return `${WEEKDAYS_SHORT[wdIdx]}, ${formatDateDe(iso, true)}`;
  }

  function getMondayOfDate(d: Date): Date {
    const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = copy.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
    const diff = day === 0 ? -6 : 1 - day;
    copy.setDate(copy.getDate() + diff);
    return copy;
  }

  function getIsoWeekNumber(d: Date): { year: number; week: number } {
    const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return { year: utc.getUTCFullYear(), week };
  }

  function timeToMin(timeStr: string): number {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function minToTime(totalMin: number): string {
    const clamped = Math.max(0, Math.min(24 * 60, totalMin));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function getEffectiveEndDate(res: EBikeReservation): string {
    return res.endDate && res.endDate >= res.date ? res.endDate : res.date;
  }

  function getEffectiveStartMin(res: EBikeReservation, dateIso: string): number {
    if (res.isFullDay) return GRID_START_MIN;
    return res.date < dateIso ? GRID_START_MIN : timeToMin(res.startTime);
  }

  function getEffectiveEndMin(res: EBikeReservation, dateIso: string): number {
    if (res.isFullDay) return GRID_END_MIN;
    const endIso = getEffectiveEndDate(res);
    return endIso > dateIso ? GRID_END_MIN : timeToMin(res.endTime);
  }

  function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
    return aStart <= bEnd && aEnd >= bStart;
  }

  function isReservationOnDate(res: EBikeReservation, dateIso: string): boolean {
    const endIso = getEffectiveEndDate(res);
    return dateIso >= res.date && dateIso <= endIso;
  }

  // Check if two reservations overlap in date and time
  function reservationsConflict(
    candidate: { id?: string; date: string; endDate?: string; startTime: string; endTime: string; isFullDay?: boolean },
    existing: EBikeReservation
  ): boolean {
    if (candidate.id && candidate.id === existing.id) return false;
    const candEnd = candidate.endDate && candidate.endDate >= candidate.date ? candidate.endDate : candidate.date;
    const exEnd = getEffectiveEndDate(existing);

    if (!rangesOverlap(candidate.date, candEnd, existing.date, exEnd)) {
      return false;
    }

    // If either is multi-day or full-day, any overlapping day is a conflict on that day
    if (candidate.isFullDay || existing.isFullDay) {
      return true;
    }

    const candMulti = candEnd > candidate.date;
    const exMulti = exEnd > existing.date;
    if (!candMulti && !exMulti) {
      // Same single day: compare startTime and endTime
      const cStart = timeToMin(candidate.startTime);
      const cEnd = timeToMin(candidate.endTime);
      const eStart = timeToMin(existing.startTime);
      const eEnd = timeToMin(existing.endTime);
      return cStart < eEnd && cEnd > eStart;
    }

    // Multi-day overlap check day-by-day
    const overlapStart = candidate.date > existing.date ? candidate.date : existing.date;
    const overlapEnd = candEnd < exEnd ? candEnd : exEnd;
    let cur = overlapStart;
    while (cur <= overlapEnd) {
      const cStart = cur === candidate.date ? timeToMin(candidate.startTime) : 0;
      const cEnd = cur === candEnd ? timeToMin(candidate.endTime) : 24 * 60;
      const eStart = cur === existing.date ? timeToMin(existing.startTime) : 0;
      const eEnd = cur === exEnd ? timeToMin(existing.endTime) : 24 * 60;
      if (cStart < eEnd && cEnd > eStart) return true;
      cur = addDaysIso(cur, 1);
    }
    return false;
  }

  const now = new Date();
  let todayIso = $state(toIsoLocal(now));
  let nowTimeStr = $state(
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  );

  // View state: 'week' | 'month' | 'year'
  let viewMode = $state<'week' | 'month' | 'year'>('week');
  $effect(() => {
    if (initialView && initialView !== 'week' && viewMode === 'week') {
      viewMode = initialView;
    }
  });

  // Navigation anchor states
  // E-Bike Orga dynamischer Jahresbereich:
  // Immer nur das aktuelle Jahr und die zukünftigen zwei Jahre anzeigen.
  // Ab jeweils März des Folgejahres kann das Vorjahr herausgenommen werden
  // (im Januar & Februar bleibt das Vorjahr für die Übergangszeit noch sichtbar).
  let availableYears = $derived.by(() => {
    const curYear = now.getFullYear();
    const curMonth = now.getMonth(); // 0 = Jan, 1 = Feb, 2 = Mär ...
    const years: number[] = [];
    if (curMonth < 2) {
      years.push(curYear - 1);
    }
    years.push(curYear, curYear + 1, curYear + 2);
    return years;
  });

  let minAvailableYear = $derived(availableYears[0]);
  let maxAvailableYear = $derived(availableYears[availableYears.length - 1]);

  let selectedYear = $state(now.getFullYear());
  let selectedMonth = $state(now.getMonth()); // 0..11
  let selectedWeekMondayIso = $state(toIsoLocal(getMondayOfDate(now)));
  let quickJumpDateIso = $state(toIsoLocal(now));

  $effect(() => {
    if (selectedYear < minAvailableYear) {
      selectedYear = minAvailableYear;
    } else if (selectedYear > maxAvailableYear) {
      selectedYear = maxAvailableYear;
    }
  });

  // Data & Filters
  let reservations = $state<EBikeReservation[]>([]);
  let liveTeachers = $state<Teacher[]>([]);
  let showYearList = $state(true);

  // Dynamische Liste aller hinterlegten Sevakas (alphabetisch sortiert & dedupliziert)
  let sevakaMembers = $derived.by<string[]>(() => {
    const source = liveTeachers.length > 0 ? liveTeachers : teachers;
    const seen = new Set<string>();
    const names: string[] = [];
    for (const t of source) {
      if (t && t.roleType === 'sevaka' && t.name && t.name.trim()) {
        const clean = t.name.trim();
        const key = clean.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          names.push(clean);
        }
      }
    }
    return names.sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }));
  });

  // Fullscreen & Toast
  let wrapperEl = $state<HTMLElement | null>(null);
  let isFullscreen = $state(false);
  let toastMessage = $state<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Modal State
  let isModalOpen = $state(false);
  let editingReservation = $state<EBikeReservation | null>(null);
  let isSaving = $state(false);

  // Form Fields
  let formReservedBy = $state('');
  let formTeacherSelect = $state('');
  let formDestination = $state('');
  let formDate = $state('');
  let formIsFullDay = $state(false);
  let formStartTime = $state('10:00');
  let formEndTime = $state('12:00');
  let formNotes = $state('');
  let formError = $state<string | null>(null);

  // Selected day inspector in Year view
  let inspectedDateIso = $state<string | null>(null);


  function showToast(msg: string) {
    toastMessage = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMessage = null;
    }, 4500);
  }

  function loadReservations() {
    reservations = db.getEBikeReservations();
    const fromDb = db.getTeachers();
    liveTeachers = fromDb.length > 0 ? fromDb : teachers;
    const current = new Date();
    todayIso = toIsoLocal(current);
    nowTimeStr = `${String(current.getHours()).padStart(2, '0')}:${String(current.getMinutes()).padStart(2, '0')}`;
  }

  let retrySyncTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleSyncRetry() {
    if (retrySyncTimer) clearTimeout(retrySyncTimer);
    retrySyncTimer = setTimeout(() => {
      retrySyncTimer = null;
      db.refreshEBikeReservations().then(() => {
        loadReservations();
      }).catch(() => {});
    }, 3000);
  }

  onMount(() => {
    loadReservations();

    let isRefreshing = false;
    let lastFallbackCheckAt = 0;

    const refreshFromServer = () => {
      if (isRefreshing || isSaving) return;
      isRefreshing = true;
      lastFallbackCheckAt = Date.now();
      db.refreshEBikeReservations()
        .then(() => {
          loadReservations();
        })
        .catch(() => {})
        .finally(() => {
          isRefreshing = false;
        });
    };

    // Immediately pull freshest E-Bike reservations and establish live SSE stream when E-Bike Orga opens
    refreshFromServer();

    const handleSync = () => {
      loadReservations();
    };
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshFromServer();
      }
    };
    const handleOnline = () => {
      refreshFromServer();
    };
    const handlePageShow = () => {
      refreshFromServer();
    };
    const handleFsChange = () => {
      isFullscreen = !!document.fullscreenElement;
    };

    // Fast safety heartbeat: 2.5s if live SSE stream isn't active, 4s backup if SSE is active
    const liveFallbackTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const intervalMs = db.isRealtimeActive() ? 4000 : 2500;
      if (Date.now() - lastFallbackCheckAt >= intervalMs) {
        refreshFromServer();
      }
    }, 2000);

    window.addEventListener('storage', handleSync);
    window.addEventListener('rapla-data-synced', handleSync);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('fullscreenchange', handleFsChange);

    return () => {
      clearInterval(liveFallbackTimer);
      if (retrySyncTimer) clearTimeout(retrySyncTimer);
      if (toastTimer) clearTimeout(toastTimer);
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('rapla-data-synced', handleSync);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  });

  function toggleFullscreen() {
    if (!wrapperEl) return;
    if (!isFullscreen) {
      if (wrapperEl.requestFullscreen) {
        wrapperEl.requestFullscreen().catch(() => {});
      }
      isFullscreen = true;
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      isFullscreen = false;
    }
  }

  function getReservationTemporalState(res: EBikeReservation, refDateIso: string, refTimeStr: string): 'active' | 'upcoming' | 'past' {
    const endIso = getEffectiveEndDate(res);
    if (endIso < refDateIso) return 'past';
    if (res.date > refDateIso) return 'upcoming';
    if (res.isFullDay) return 'active';
    const nowMin = timeToMin(refTimeStr);
    const sMin = res.date === refDateIso ? timeToMin(res.startTime) : 0;
    const eMin = endIso === refDateIso ? timeToMin(res.endTime) : 24 * 60;
    if (nowMin >= eMin) return 'past';
    if (nowMin < sMin) return 'upcoming';
    return 'active';
  }

  // Filtered reservations
  let filteredReservations = $derived(reservations);

  // KPI calculations
  let todayReservations = $derived(
    reservations.filter(r => isReservationOnDate(r, todayIso))
  );
  let activeRightNowReservation = $derived(
    todayReservations.find(r => getReservationTemporalState(r, todayIso, nowTimeStr) === 'active') || null
  );
  let upcomingReservations = $derived(
    reservations
      .filter(r => getReservationTemporalState(r, todayIso, nowTimeStr) !== 'past')
      .sort((a, b) => {
        const dCmp = a.date.localeCompare(b.date);
        if (dCmp !== 0) return dCmp;
        return a.startTime.localeCompare(b.startTime);
      })
  );

  // Current period boundaries based on viewMode
  let currentPeriodRange = $derived.by(() => {
    if (viewMode === 'week') {
      const start = selectedWeekMondayIso;
      const end = addDaysIso(start, 6);
      const { year, week } = getIsoWeekNumber(parseIsoLocal(start));
      return {
        start,
        end,
        label: `KW ${week} · ${formatDateDe(start, false)} – ${formatDateDe(end, true)}`,
        shortLabel: `KW ${week} (${year})`
      };
    } else if (viewMode === 'month') {
      const daysCount = new Date(selectedYear, selectedMonth + 1, 0).getDate();
      const mStr = String(selectedMonth + 1).padStart(2, '0');
      const start = `${selectedYear}-${mStr}-01`;
      const end = `${selectedYear}-${mStr}-${String(daysCount).padStart(2, '0')}`;
      return {
        start,
        end,
        label: `${MONTH_NAMES[selectedMonth]} ${selectedYear}`,
        shortLabel: `${MONTH_SHORT[selectedMonth]} ${selectedYear}`
      };
    } else {
      const start = `${selectedYear}-01-01`;
      const end = `${selectedYear}-12-31`;
      return {
        start,
        end,
        label: `Jahresübersicht ${selectedYear}`,
        shortLabel: `${selectedYear}`
      };
    }
  });

  let reservationsInCurrentPeriod = $derived(
    filteredReservations.filter(r =>
      rangesOverlap(r.date, getEffectiveEndDate(r), currentPeriodRange.start, currentPeriodRange.end)
    )
  );

  // Navigation actions
  function navigatePrev() {
    if (viewMode === 'week') {
      selectedWeekMondayIso = addDaysIso(selectedWeekMondayIso, -7);
      const d = parseIsoLocal(selectedWeekMondayIso);
      selectedYear = d.getFullYear();
      selectedMonth = d.getMonth();
    } else if (viewMode === 'month') {
      if (selectedMonth === 0) {
        if (selectedYear > minAvailableYear) {
          selectedMonth = 11;
          selectedYear -= 1;
          selectedWeekMondayIso = toIsoLocal(getMondayOfDate(new Date(selectedYear, selectedMonth, 1)));
        }
      } else {
        selectedMonth -= 1;
        selectedWeekMondayIso = toIsoLocal(getMondayOfDate(new Date(selectedYear, selectedMonth, 1)));
      }
    } else {
      if (selectedYear > minAvailableYear) {
        selectedYear -= 1;
      }
    }
  }

  function navigateNext() {
    if (viewMode === 'week') {
      selectedWeekMondayIso = addDaysIso(selectedWeekMondayIso, 7);
      const d = parseIsoLocal(selectedWeekMondayIso);
      selectedYear = d.getFullYear();
      selectedMonth = d.getMonth();
    } else if (viewMode === 'month') {
      if (selectedMonth === 11) {
        if (selectedYear < maxAvailableYear) {
          selectedMonth = 0;
          selectedYear += 1;
          selectedWeekMondayIso = toIsoLocal(getMondayOfDate(new Date(selectedYear, selectedMonth, 1)));
        }
      } else {
        selectedMonth += 1;
        selectedWeekMondayIso = toIsoLocal(getMondayOfDate(new Date(selectedYear, selectedMonth, 1)));
      }
    } else {
      if (selectedYear < maxAvailableYear) {
        selectedYear += 1;
      }
    }
  }

  function jumpToToday() {
    const t = new Date();
    todayIso = toIsoLocal(t);
    selectedYear = t.getFullYear();
    selectedMonth = t.getMonth();
    selectedWeekMondayIso = toIsoLocal(getMondayOfDate(t));
    quickJumpDateIso = todayIso;
  }

  function jumpToMonth(monthIdx: number, yearVal = selectedYear) {
    selectedYear = yearVal;
    selectedMonth = monthIdx;
    const firstOfMonth = new Date(yearVal, monthIdx, 1);
    selectedWeekMondayIso = toIsoLocal(getMondayOfDate(firstOfMonth));
    viewMode = 'month';
  }

  function jumpToWeekOfDate(iso: string) {
    if (!iso) return;
    const d = parseIsoLocal(iso);
    selectedYear = d.getFullYear();
    selectedMonth = d.getMonth();
    selectedWeekMondayIso = toIsoLocal(getMondayOfDate(d));
    quickJumpDateIso = iso;
    viewMode = 'week';
  }

  function handleQuickDateChange(newIso: string) {
    if (!newIso) return;
    quickJumpDateIso = newIso;
    const d = parseIsoLocal(newIso);
    selectedYear = d.getFullYear();
    selectedMonth = d.getMonth();
    selectedWeekMondayIso = toIsoLocal(getMondayOfDate(d));
  }

  // Week View Days (Mo..So)
  let weekDays = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(selectedWeekMondayIso, i);
      return {
        index: i,
        iso,
        short: WEEKDAYS_SHORT[i],
        long: WEEKDAYS_LONG[i],
        dateLabel: formatDateDe(iso, false),
        isToday: iso === todayIso,
        isWeekend: i >= 5
      };
    })
  );

  // Precomputed hourly slots per day for Week View (supports continuous multi-hour blocks + partial-hour continuation arrows)
  interface WeekGridSlot {
    hour: number;
    hourIdx: number;
    isCovered: boolean;
    rowSpan: number;
    starting: EBikeReservation[];
    ongoing: EBikeReservation[];
    spanningResId: string | null;
    isFree: boolean;
    leadingFreeStartTime: string | null;
    leadingFreeEndTime: string | null;
    trailingFreeFromTime: string | null;
  }

  function buildDayWeekSlots(dateIso: string): WeekGridSlot[] {
    const dayRes = filteredReservations.filter(r => isReservationOnDate(r, dateIso));

    const startingByIdx: EBikeReservation[][] = GRID_HOURS.map(hour => {
      const hStart = hour * 60;
      const hEnd = (hour + 1) * 60;
      return dayRes
        .filter(r => {
          if (r.isFullDay) return hour === GRID_START_HOUR;
          const effStart = getEffectiveStartMin(r, dateIso);
          if (effStart < GRID_START_MIN && hour === GRID_START_HOUR) return true;
          return effStart >= hStart && effStart < hEnd;
        })
        .sort((a, b) => getEffectiveStartMin(a, dateIso) - getEffectiveStartMin(b, dateIso));
    });

    const ongoingByIdx: EBikeReservation[][] = GRID_HOURS.map((hour, idx) => {
      const hStart = hour * 60;
      const startingIds = new Set(startingByIdx[idx].map(s => s.id));
      return dayRes.filter(r => {
        if (startingIds.has(r.id)) return false;
        if (r.isFullDay) return true;
        const effStart = getEffectiveStartMin(r, dateIso);
        const effEnd = getEffectiveEndMin(r, dateIso);
        return effStart < hStart && effEnd > hStart;
      });
    });

    const covered = new Array<boolean>(GRID_HOURS.length).fill(false);
    const slots: WeekGridSlot[] = [];

    for (let idx = 0; idx < GRID_HOURS.length; idx++) {
      const hour = GRID_HOURS[idx];
      if (covered[idx]) {
        slots.push({
          hour,
          hourIdx: idx,
          isCovered: true,
          rowSpan: 0,
          starting: [],
          ongoing: [],
          spanningResId: null,
          isFree: false,
          leadingFreeStartTime: null,
          leadingFreeEndTime: null,
          trailingFreeFromTime: null
        });
        continue;
      }

      const starting = startingByIdx[idx];
      const ongoing = ongoingByIdx[idx];

      // Full subsequent hours covered by a reservation starting here are merged into one continuous block.
      // Partial trailing hours (e.g. ending at 11:30 in the 11:00-12:00 slot) stay separate so they show the arrow + free-from time.
      let rowSpan = 1;
      let spanningResId: string | null = null;

      for (const res of starting) {
        let desiredLastIdx = idx;
        if (res.isFullDay) {
          desiredLastIdx = GRID_HOURS.length - 1;
        } else {
          const effEnd = Math.min(GRID_END_MIN, getEffectiveEndMin(res, dateIso));
          if (effEnd >= (hour + 2) * 60) {
            const lastFullHour = Math.min(GRID_END_HOUR - 1, Math.floor(effEnd / 60) - 1);
            desiredLastIdx = Math.max(idx, lastFullHour - GRID_START_HOUR);
          }
        }

        let actualLastIdx = idx;
        for (let nextIdx = idx + 1; nextIdx <= desiredLastIdx; nextIdx++) {
          if (startingByIdx[nextIdx].length > 0) break;
          actualLastIdx = nextIdx;
        }

        const span = actualLastIdx - idx + 1;
        if (span > rowSpan) {
          rowSpan = span;
          spanningResId = res.id;
        }
      }

      if (!spanningResId && starting.length > 0) {
        const lastStarting = starting[starting.length - 1];
        if (getEffectiveEndMin(lastStarting, dateIso) >= (hour + 1) * 60) {
          spanningResId = lastStarting.id;
        }
      }

      for (let k = idx + 1; k < idx + rowSpan; k++) {
        covered[k] = true;
      }

      const cellStartMin = hour * 60;
      const cellEndMin = (hour + rowSpan) * 60;
      const isFree = starting.length === 0 && ongoing.length === 0;

      let leadingFreeStartTime: string | null = null;
      let leadingFreeEndTime: string | null = null;
      if (!isFree && ongoing.length === 0 && starting.length > 0) {
        const firstStartMin = Math.min(...starting.map(r => getEffectiveStartMin(r, dateIso)));
        if (firstStartMin > cellStartMin) {
          leadingFreeStartTime = minToTime(cellStartMin);
          leadingFreeEndTime = minToTime(firstStartMin);
        }
      }

      let trailingFreeFromTime: string | null = null;
      if (!isFree) {
        const allInCell = [...ongoing, ...starting];
        const maxEndMin = Math.max(...allInCell.map(r => getEffectiveEndMin(r, dateIso)));
        if (maxEndMin < cellEndMin) {
          trailingFreeFromTime = minToTime(Math.max(cellStartMin, maxEndMin));
        }
      }

      slots.push({
        hour,
        hourIdx: idx,
        isCovered: false,
        rowSpan,
        starting,
        ongoing,
        spanningResId,
        isFree,
        leadingFreeStartTime,
        leadingFreeEndTime,
        trailingFreeFromTime
      });
    }

    return slots;
  }

  let weekDaySlots = $derived(
    weekDays.map(wd => buildDayWeekSlots(wd.iso))
  );

  // Month View Grid
  interface MonthCell {
    day: number;
    iso: string;
    isCurrentMonth: boolean;
    isToday: boolean;
    isWeekend: boolean;
    weekNumber?: number;
    reservationsOnDay: EBikeReservation[];
  }

  let monthGridCells = $derived.by<MonthCell[]>(() => {
    const firstDay = new Date(selectedYear, selectedMonth, 1);
    const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

    const gridStart = new Date(selectedYear, selectedMonth, 1 - startOffset);
    const cells: MonthCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const iso = toIsoLocal(d);
      const col = i % 7;
      const reservationsOnDay = filteredReservations
        .filter(r => isReservationOnDate(r, iso))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      cells.push({
        day: d.getDate(),
        iso,
        isCurrentMonth: d.getMonth() === selectedMonth && d.getFullYear() === selectedYear,
        isToday: iso === todayIso,
        isWeekend: col >= 5,
        weekNumber: col === 0 ? getIsoWeekNumber(d).week : undefined,
        reservationsOnDay
      });
    }
    return cells;
  });

  // Year View: 12 mini-months
  interface MiniMonthDay {
    day: number;
    iso: string;
    inMonth: boolean;
    isToday: boolean;
    isWeekend: boolean;
    reservationsOnDay: EBikeReservation[];
  }

  interface YearMonthData {
    monthIndex: number;
    name: string;
    short: string;
    cells: MiniMonthDay[];
    monthReservations: EBikeReservation[];
  }

  let yearMonthsData = $derived.by<YearMonthData[]>(() => {
    return MONTH_NAMES.map((name, mIdx) => {
      const firstDay = new Date(selectedYear, mIdx, 1);
      const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
      const daysInMonth = new Date(selectedYear, mIdx + 1, 0).getDate();
      const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
      const mStr = String(mIdx + 1).padStart(2, '0');
      const monthStartIso = `${selectedYear}-${mStr}-01`;
      const monthEndIso = `${selectedYear}-${mStr}-${String(daysInMonth).padStart(2, '0')}`;

      const monthReservations = filteredReservations.filter(r =>
        rangesOverlap(r.date, getEffectiveEndDate(r), monthStartIso, monthEndIso)
      );

      const gridStart = new Date(selectedYear, mIdx, 1 - startOffset);
      const cells: MiniMonthDay[] = [];
      for (let i = 0; i < totalCells; i++) {
        const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
        const inMonth = d.getMonth() === mIdx && d.getFullYear() === selectedYear;
        const iso = toIsoLocal(d);
        const reservationsOnDay = inMonth
          ? monthReservations.filter(r => isReservationOnDate(r, iso))
          : [];
        cells.push({
          day: d.getDate(),
          iso,
          inMonth,
          isToday: iso === todayIso,
          isWeekend: (i % 7) >= 5,
          reservationsOnDay
        });
      }

      return {
        monthIndex: mIdx,
        name,
        short: MONTH_SHORT[mIdx],
        cells,
        monthReservations
      };
    });
  });

  let inspectedDayReservations = $derived(
    inspectedDateIso
      ? filteredReservations.filter(r => isReservationOnDate(r, inspectedDateIso!))
      : []
  );

  // Live conflict check for modal form
  let liveModalConflicts = $derived.by<EBikeReservation[]>(() => {
    if (!isModalOpen || !formDate) return [];
    const candidate = {
      id: editingReservation?.id,
      date: formDate,
      endDate: formDate,
      startTime: formIsFullDay ? '06:00' : formStartTime,
      endTime: formIsFullDay ? '22:00' : formEndTime,
      isFullDay: formIsFullDay
    };
    return reservations.filter(existing => reservationsConflict(candidate, existing));
  });

  // Modal Open / Edit / Save / Delete
  function openAddModal(prefillDateIso?: string, prefillStart?: number | string, prefillEnd?: string) {
    editingReservation = null;
    const targetDate = prefillDateIso || (viewMode === 'week' ? selectedWeekMondayIso : todayIso);
    formDate = targetDate;
    formIsFullDay = false;

    if (typeof prefillStart === 'number' || (typeof prefillStart === 'string' && prefillStart.trim())) {
      const startMin = typeof prefillStart === 'number' ? prefillStart * 60 : timeToMin(prefillStart);
      formStartTime = minToTime(startMin);

      if (prefillEnd && timeToMin(prefillEnd) > startMin) {
        formEndTime = prefillEnd;
      } else {
        let defaultEndMin = Math.min(22 * 60, startMin + 120);
        // Clamp default end time to the next existing reservation on the same day to avoid unnecessary conflicts
        const nextResStart = reservations
          .filter(r => isReservationOnDate(r, targetDate) && !r.isFullDay)
          .map(r => getEffectiveStartMin(r, targetDate))
          .filter(s => s > startMin)
          .sort((a, b) => a - b)[0];

        if (nextResStart !== undefined && nextResStart < defaultEndMin) {
          defaultEndMin = nextResStart;
        }
        if (defaultEndMin <= startMin) {
          defaultEndMin = Math.min(23 * 60 + 59, startMin + 60);
        }
        formEndTime = minToTime(defaultEndMin);
      }
    } else {
      formStartTime = '10:00';
      formEndTime = '12:00';
    }

    formReservedBy = defaultDriverName || '';
    const matchedMember = sevakaMembers.find(
      m => m.trim().toLowerCase() === formReservedBy.trim().toLowerCase()
    );
    formTeacherSelect = matchedMember || '';

    formDestination = '';
    formNotes = '';
    formError = null;
    isModalOpen = true;
  }

  function openEditModal(res: EBikeReservation) {
    editingReservation = res;
    formReservedBy = res.reservedBy || '';
    const matchedMember = sevakaMembers.find(
      m => m.trim().toLowerCase() === formReservedBy.trim().toLowerCase()
    );
    formTeacherSelect = matchedMember || '';

    formDestination = res.destination || '';
    formDate = res.date;
    formIsFullDay = !!res.isFullDay;
    formStartTime = res.startTime || '10:00';
    formEndTime = res.endTime || '12:00';
    formNotes = res.notes || '';
    formError = null;
    isModalOpen = true;
  }

  async function handleSaveReservation(e: SubmitEvent) {
    e.preventDefault();
    formError = null;

    if (!formReservedBy.trim()) {
      formError = 'Bitte gib deinen Namen an (Für wen ist das Ashram E-Bike reserviert?).';
      return;
    }
    if (!formDate) {
      formError = 'Bitte ein Datum auswählen.';
      return;
    }

    const effectiveEnd = formDate;

    const finalStartTime = formIsFullDay ? '07:00' : formStartTime;
    const finalEndTime = formIsFullDay ? '21:00' : formEndTime;

    if (!formIsFullDay) {
      if (!finalStartTime || !finalEndTime || timeToMin(finalEndTime) <= timeToMin(finalStartTime)) {
        formError = 'Die Endzeit muss nach der Startzeit liegen.';
        return;
      }
    }

    if (liveModalConflicts.length > 0) {
      const c = liveModalConflicts[0];
      formError = `Das Ashram E-Bike ist in diesem Zeitraum bereits für ${c.reservedBy} (${formatDateDe(c.date)}, ${c.isFullDay ? 'Ganztägig' : `${c.startTime}–${c.endTime} Uhr`}${c.purpose ? `: ${c.purpose}` : ''}) reserviert.`;
      return;
    }

    isSaving = true;
    try {
      const entry: EBikeReservation = {
        id: editingReservation?.id || generateEBikeReservationId(formReservedBy),
        date: formDate,
        endDate: effectiveEnd,
        startTime: finalStartTime,
        endTime: finalEndTime,
        isFullDay: formIsFullDay,
        reservedBy: formReservedBy.trim(),
        purpose: editingReservation?.purpose || '',
        destination: formDestination.trim() || undefined,
        passengers: editingReservation?.passengers,
        notes: formNotes.trim() || undefined,
        color: EBIKE_ENTRY_COLOR,
        createdAt: editingReservation?.createdAt
      };

      const synced = await db.upsertEBikeReservation(entry);
      loadReservations();
      isModalOpen = false;
      if (!synced) {
        scheduleSyncRetry();
        showToast(
          `⚠️ Lokal gespeichert – Verbindung kurz unterbrochen, Synchronisierung auf alle Geräte läuft automatisch weiter.`
        );
      } else {
        showToast(
          editingReservation
            ? `✅ E-Bike-Reservierung für ${entry.reservedBy} (${formatDateDe(entry.date)}, ${entry.isFullDay ? 'Ganztägig' : `${entry.startTime}–${entry.endTime} Uhr`}) direkt auf allen Geräten aktualisiert.`
            : `🚲 Ashram E-Bike für ${entry.reservedBy} am ${formatDateDe(entry.date)}${entry.endDate && entry.endDate > entry.date ? ' – ' + formatDateDe(entry.endDate) : ''} (${entry.isFullDay ? 'Ganztägig' : `${entry.startTime}–${entry.endTime} Uhr`}) reserviert – sofort auf allen Geräten sichtbar!`
        );
      }
    } finally {
      isSaving = false;
    }
  }

  async function handleDeleteReservation(res: EBikeReservation) {
    if (
      !confirm(
        `Möchtest du die E-Bike-Reservierung von „${res.reservedBy}“ am ${formatDateDe(res.date)} (${res.isFullDay ? 'Ganztägig' : `${res.startTime}–${res.endTime} Uhr`}${res.purpose ? ` – ${res.purpose}` : ''}) wirklich stornieren / löschen?`
      )
    ) {
      return;
    }
    const synced = await db.deleteEBikeReservation(res.id);
    loadReservations();
    isModalOpen = false;
    if (!synced) {
      scheduleSyncRetry();
      showToast(
        `⚠️ Stornierung lokal vorgemerkt – Abgleich auf alle Geräte erfolgt automatisch, sobald die Verbindung steht.`
      );
    } else {
      showToast(`🗑️ E-Bike-Reservierung von ${res.reservedBy} (${formatDateDe(res.date)}) direkt auf allen Geräten storniert.`);
    }
  }
</script>

<div bind:this={wrapperEl} class="car-calendar-root animate-fade-in" class:is-fullscreen={isFullscreen}>
  {#if toastMessage}
    <div class="car-toast">
      <span>{toastMessage}</span>
      <button type="button" class="car-toast-close" onclick={() => (toastMessage = null)}>✕</button>
    </div>
  {/if}

  <!-- Top Header Banner -->
  <div class="car-header-card">
    <div class="car-header-left">
      <h2 class="car-title">Ashram E-Bike reservieren</h2>
    </div>

    <div class="car-header-actions">
      <button type="button" class="car-btn car-btn-primary" onclick={() => openAddModal()}>
        <span class="car-btn-plus" aria-hidden="true">+</span> Ashram E-Bike reservieren
      </button>
      <button
        type="button"
        class="car-btn car-btn-secondary"
        onclick={toggleFullscreen}
        title="Vollbildmodus umschalten"
      >
        {isFullscreen ? '🗗 Normal' : '🖥️ Vollbild'}
      </button>

    </div>
  </div>


  <!-- Main Toolbar: 3-Way View Switcher (Woche / Monat / Jahr) + Navigation + Search -->
  <div class="car-toolbar">
    <div class="car-view-switcher" role="tablist" aria-label="Ansicht wählen">
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'week'}
        class="car-switch-btn"
        class:active={viewMode === 'week'}
        onclick={() => (viewMode = 'week')}
      >
        <span class="car-switch-label">Wochenansicht</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'month'}
        class="car-switch-btn"
        class:active={viewMode === 'month'}
        onclick={() => (viewMode = 'month')}
      >
        <span class="car-switch-label">Monatsansicht</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'year'}
        class="car-switch-btn"
        class:active={viewMode === 'year'}
        onclick={() => (viewMode = 'year')}
      >
        <span class="car-switch-label">Jahresansicht</span>
      </button>
    </div>
    <button type="button" class="car-btn-today" onclick={jumpToToday}>Heute</button>
  </div>

  <!-- ======================================================================= -->
  <!-- VIEW 1: WOCHENANSICHT (Stundenraster Mo–So + Wochenliste)               -->
  <!-- ======================================================================= -->
  {#if viewMode === 'week'}
    <div class="car-week-section">
      <!-- Week Header Card in its own field -->
      <div class="car-view-header-card">
        <h3 class="car-section-title">Wochenplan</h3>

        <!-- Week Switcher -->
        <div class="car-period-nav">
          <button
            type="button"
            class="car-nav-arrow"
            onclick={navigatePrev}
            title="Vorherige Woche"
          >◀</button>
          <span class="car-period-title">{currentPeriodRange.label}</span>
          <button
            type="button"
            class="car-nav-arrow"
            onclick={navigateNext}
            title="Nächste Woche"
          >▶</button>
        </div>

        <p class="car-section-sub">
          Klicke auf ein beliebiges freies Zeitfenster im Raster, um das Ashram E-Bike direkt für diese Uhrzeit zu reservieren, oder klicke auf eine bestehende Reservierung zum Bearbeiten.
        </p>
      </div>

      <div class="car-card">
        <!-- 7-Day Hourly Roster Grid -->
        <div class="car-week-grid-scroll">
          <div
            class="car-week-grid"
            style="grid-template-rows: auto repeat({GRID_HOURS.length}, minmax(52px, auto));"
          >
            <!-- Top-left corner -->
            <div class="car-grid-corner" style="grid-column: 1; grid-row: 1;">
              <span class="corner-kw">{currentPeriodRange.shortLabel}</span>
              <span class="corner-sub">Uhrzeit</span>
            </div>

            <!-- 7 Day Headers (Mo - So) -->
            {#each weekDays as wd, dayIdx}
              <div
                class="car-grid-day-head"
                class:is-today={wd.isToday}
                class:is-weekend={wd.isWeekend}
                style="grid-column: {dayIdx + 2}; grid-row: 1;"
              >
                <div class="day-head-top">
                  <span class="day-head-name">{wd.long}</span>
                  {#if wd.isToday}
                    <span class="day-today-pill">Heute</span>
                  {/if}
                </div>
                <div class="day-head-bottom">
                  <span class="day-head-date">{wd.dateLabel}{selectedYear}</span>
                </div>
              </div>
            {/each}

            <!-- Hourly Rows (07:00 to 21:00) -->
            {#each GRID_HOURS as hour, hourIdx}
              <div
                class="car-grid-time-cell"
                style="grid-column: 1; grid-row: {hourIdx + 2};"
              >
                <span>{String(hour).padStart(2, '0')}:00</span>
              </div>

              {#each weekDays as wd, dayIdx}
                {@const slot = weekDaySlots[dayIdx][hourIdx]}
                {#if !slot.isCovered}
                  <div
                    class="car-grid-cell"
                    class:is-today={wd.isToday}
                    class:is-spanning-cell={slot.rowSpan > 1}
                    style="grid-column: {dayIdx + 2}; grid-row: {hourIdx + 2} / span {slot.rowSpan};"
                  >
                    <!-- Partial Ongoing Reservations from earlier hour (e.g. ending at 11:30 in the 11:00–12:00 slot) -->
                    {#each slot.ongoing as res (res.id)}
                      <button
                        type="button"
                        class="car-res-ongoing"
                        style="border-left: 3px solid {EBIKE_ENTRY_COLOR}; background: {EBIKE_ENTRY_COLOR}0d;"
                        onclick={() => openEditModal(res)}
                        title="Fortlaufend reserviert ({res.isFullDay ? 'Ganztägig' : `${res.startTime}–${res.endTime}`}): {res.reservedBy}{res.destination ? ` (${res.destination})` : res.purpose ? ` (${res.purpose})` : ''} – Klicken zum Bearbeiten"
                      >
                        <span class="ongoing-arrow">↳</span>
                        <span class="ongoing-time">{res.isFullDay ? 'Ganztägig' : `bis ${res.endTime}`}</span>
                        <span class="ongoing-name">{res.reservedBy}{res.destination ? ` (${res.destination})` : res.purpose ? ` (${res.purpose})` : ''}</span>
                      </button>
                    {/each}

                    <!-- Free Gap before a mid-hour starting reservation (e.g. 09:00–09:30 before a 09:30 booking) -->
                    {#if slot.leadingFreeStartTime && slot.leadingFreeEndTime}
                      <button
                        type="button"
                        class="car-free-slot is-partial is-leading"
                        onclick={() => openAddModal(wd.iso, slot.leadingFreeStartTime!, slot.leadingFreeEndTime!)}
                        title="Ashram E-Bike frei bis {slot.leadingFreeEndTime} – Klicken zum Reservieren ({slot.leadingFreeStartTime}–{slot.leadingFreeEndTime} Uhr)"
                      >
                        <span class="free-dot">●</span>
                        <span class="free-text">Frei bis {slot.leadingFreeEndTime}</span>
                        <span class="free-hover-cta">+ {slot.leadingFreeStartTime}–{slot.leadingFreeEndTime}</span>
                      </button>
                    {/if}

                    <!-- Starting Reservations in this hour (spans continuously across all full covered hours) -->
                    {#each slot.starting as res (res.id)}
                      <button
                        type="button"
                        class="car-res-block"
                        class:is-spanning={slot.spanningResId === res.id}
                        style="border-left: 4px solid {EBIKE_ENTRY_COLOR}; background: {EBIKE_ENTRY_COLOR}14;"
                        onclick={() => openEditModal(res)}
                        title="{res.isFullDay ? 'Ganztägig' : `${res.startTime} – ${res.endTime}`}: {res.reservedBy}{res.destination ? ' · Ziel: ' + res.destination : res.purpose ? ' · ' + res.purpose : ''} – Klicken zum Bearbeiten / Stornieren"
                      >
                        <div class="res-block-top">
                          <span class="res-block-time">
                            {res.isFullDay ? '🌟 Ganztägig' : `⏰ ${res.startTime}–${res.endTime}`}
                          </span>
                          <span class="res-block-badge" style="background: {EBIKE_ENTRY_COLOR};">Reserviert</span>
                        </div>
                        {#if res.purpose}
                          <div class="res-block-purpose">{res.purpose}</div>
                        {/if}
                        <div class="res-block-driver">👤 {res.reservedBy}</div>
                        {#if res.destination}
                          <div class="res-block-dest">📍 {res.destination}</div>
                        {/if}
                      </button>
                    {/each}

                    <!-- Free Gap after a partial ongoing or short reservation (e.g. frei ab 11:30 im 11:00-Slot) -->
                    {#if slot.trailingFreeFromTime}
                      <button
                        type="button"
                        class="car-free-slot is-partial"
                        onclick={() => openAddModal(wd.iso, slot.trailingFreeFromTime!)}
                        title="Ashram E-Bike frei ab {slot.trailingFreeFromTime} – Klicken zum Reservieren am {formatDateDe(wd.iso)} ab {slot.trailingFreeFromTime} Uhr"
                      >
                        <span class="free-dot">●</span>
                        <span class="free-text">Frei ab {slot.trailingFreeFromTime}</span>
                        <span class="free-hover-cta">+ {slot.trailingFreeFromTime} reservieren</span>
                      </button>
                    {/if}

                    <!-- Completely Free Slot -->
                    {#if slot.isFree}
                      <button
                        type="button"
                        class="car-free-slot"
                        onclick={() => openAddModal(wd.iso, hour)}
                        title="Ashram E-Bike frei – Klicken zum Reservieren am {formatDateDe(wd.iso)} ab {String(hour).padStart(2, '0')}:00 Uhr"
                      >
                        <span class="free-dot">●</span>
                        <span class="free-text">Frei</span>
                        <span class="free-hover-cta">+ {String(hour).padStart(2, '0')}:00 reservieren</span>
                      </button>
                    {/if}
                  </div>
                {/if}
              {/each}
            {/each}
          </div>
        </div>
      </div>


    </div>

  <!-- ======================================================================= -->
  <!-- VIEW 2: MONATSANSICHT (Monatskalender + Schnellwahl Jan–Dez & Jahr)     -->
  <!-- ======================================================================= -->
  {:else if viewMode === 'month'}
    <div class="car-month-section">
      <!-- Month Header Card in its own field -->
      <div class="car-view-header-card">
        <h3 class="car-section-title">Monatskalender {MONTH_NAMES[selectedMonth]} {selectedYear}</h3>

        <!-- Year + 12-Month Jump Strip -->
        <div class="car-month-strip-bar">
          <div class="car-year-mini-Select">
            <button
              type="button"
              class="car-year-step-btn"
              disabled={selectedYear <= minAvailableYear}
              onclick={() => {
                if (selectedYear > minAvailableYear) selectedYear -= 1;
              }}
              title="Vorheriges Jahr"
            >◀</button>
            <span class="car-year-badge">{selectedYear}</span>
            <button
              type="button"
              class="car-year-step-btn"
              disabled={selectedYear >= maxAvailableYear}
              onclick={() => {
                if (selectedYear < maxAvailableYear) selectedYear += 1;
              }}
              title="Nächstes Jahr"
            >▶</button>
          </div>

          <div class="car-month-pills-bar">
            {#each MONTH_SHORT as mShort, idx}
              <button
                type="button"
                class="car-month-jump-pill"
                class:active={selectedMonth === idx}
                onclick={() => (selectedMonth = idx)}
              >
                <span>{mShort}</span>
              </button>
            {/each}
          </div>
        </div>

        <p class="car-section-sub">
          Klicke bei einem beliebigen Tag auf "+", um das Ashram E-Bike zu buchen.
        </p>
      </div>

      <!-- Full Month Calendar Grid -->
      <div class="car-card car-month-calendar-card">

        <div class="car-month-grid-header">
          {#each WEEKDAYS_LONG as wd}
            <div class="car-month-wd-head">{wd}</div>
          {/each}
        </div>

        <div class="car-month-grid-body">
          {#each monthGridCells as cell}
            <div
              class="car-month-cell"
              class:outside-month={!cell.isCurrentMonth}
              class:today-cell={cell.isToday}
              class:weekend-cell={cell.isWeekend}
            >
              <div class="car-month-cell-top">
                <div class="car-month-day-left">
                  {#if cell.weekNumber !== undefined}
                    <button
                      type="button"
                      class="car-kw-badge"
                      onclick={() => jumpToWeekOfDate(cell.iso)}
                      title="Zur Wochenansicht KW {cell.weekNumber} wechseln"
                    >
                      KW {cell.weekNumber}
                    </button>
                  {/if}
                  <span class="car-month-day-num" class:today-num={cell.isToday}>
                    {cell.day}
                  </span>
                </div>

                <button
                  type="button"
                  class="car-cell-add-btn"
                  onclick={() => openAddModal(cell.iso)}
                  title="Ashram E-Bike am {formatDateDe(cell.iso)} reservieren"
                >
                  +
                </button>
              </div>

              <div class="car-month-cell-list">
                {#each cell.reservationsOnDay as res (res.id)}
                  <button
                    type="button"
                    class="car-month-res-bar"
                    style="background: {EBIKE_ENTRY_COLOR}18; border-left: 3.5px solid {EBIKE_ENTRY_COLOR};"
                    onclick={() => openEditModal(res)}
                    title="{res.isFullDay ? 'Ganztägig' : `${res.startTime}–${res.endTime}`} · {res.reservedBy}{res.destination ? ' (' + res.destination + ')' : res.purpose ? ' (' + res.purpose + ')' : ''}"
                  >
                    <span class="car-bar-time">{res.isFullDay ? 'Ganztägig' : `${res.startTime}–${res.endTime}`}</span>
                    <span class="car-bar-text"><strong>{res.reservedBy}</strong>{res.destination ? ` · ${res.destination}` : res.purpose ? ` · ${res.purpose}` : ''}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      </div>

    </div>

  <!-- ======================================================================= -->
  <!-- VIEW 3: JAHRESANSICHT (12 Monate im Überblick + Langzeit-Reservierung)  -->
  <!-- ======================================================================= -->
  {:else}
    <div class="car-year-section">
      <!-- Year Switcher Bar -->
      <div class="car-view-header-card">
        <h3 class="car-section-title">Jahreskalender</h3>
        <div class="car-year-pills">
          {#each availableYears as yr}
            <button
              type="button"
              class="car-year-pill-btn"
              class:active={selectedYear === yr}
              onclick={() => (selectedYear = yr)}
            >
              Jahr {yr}
            </button>
          {/each}
        </div>
        <p class="car-section-sub">
          Klicke auf einen beliebigen Tag in den zwölf Monatskarten, um das Ashram E-Bike zu reservieren.
        </p>
      </div>

      <!-- Day Inspector Banner when a day is clicked in Year view -->
      {#if inspectedDateIso}
        <div class="car-day-inspector animate-fade-in">
          <div class="car-day-inspector-head">
            <div>
              <strong>📅 {formatWeekdayDateDe(inspectedDateIso)}:</strong>
              {#if inspectedDayReservations.length === 0}
                <span class="car-muted">Das Ashram E-Bike ist an diesem Tag noch komplett frei.</span>
              {:else}
                <span>{inspectedDayReservations.length} {inspectedDayReservations.length === 1 ? 'Reservierung' : 'Reservierungen'} an diesem Tag</span>
              {/if}
            </div>
            <div class="car-day-inspector-btns">
              <button
                type="button"
                class="car-btn car-btn-small car-btn-secondary"
                onclick={() => jumpToWeekOfDate(inspectedDateIso!)}
              >
                Wochenansicht öffnen
              </button>
              <button
                type="button"
                class="car-btn car-btn-small car-btn-primary"
                onclick={() => openAddModal(inspectedDateIso!)}
              >
                <span class="car-btn-plus" aria-hidden="true">+</span> Am {formatDateDe(inspectedDateIso, false)} reservieren
              </button>
              <button
                type="button"
                class="car-toast-close"
                style="color: #475569;"
                onclick={() => (inspectedDateIso = null)}
              >
                ✕
              </button>
            </div>
          </div>

          {#if inspectedDayReservations.length > 0}
            <div class="car-inspector-chips">
              {#each inspectedDayReservations as r}
                <button
                  type="button"
                  class="car-inspector-chip"
                  style="border-left: 4px solid {EBIKE_ENTRY_COLOR};"
                  onclick={() => openEditModal(r)}
                >
                  <strong>{r.isFullDay ? 'Ganztägig' : `${r.startTime}–${r.endTime} Uhr`}</strong>
                  <span>· 👤 {r.reservedBy}</span>
                  {#if r.purpose}
                    <span>· {r.purpose}</span>
                  {/if}
                  {#if r.destination}
                    <span class="car-chip-dest">({r.destination})</span>
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <!-- 12-Month Calendar Grid -->
      <div class="car-year-grid">
        {#each yearMonthsData as mData}
          {@const isCurMonth = selectedYear === now.getFullYear() && mData.monthIndex === now.getMonth()}
          <div class="car-mini-month-card" class:current-month-card={isCurMonth}>
            <div class="car-mini-month-header">
              <button
                type="button"
                class="car-mini-month-title-btn"
                onclick={() => jumpToMonth(mData.monthIndex, selectedYear)}
                title="Monatsansicht {mData.name} {selectedYear} öffnen"
              >
                <span>{mData.name} {selectedYear}</span>
                <span class="car-open-month-hint">↗</span>
              </button>
            </div>

            <div class="car-mini-weekdays">
              {#each WEEKDAYS_SHORT as wd}
                <span>{wd}</span>
              {/each}
            </div>

            <div class="car-mini-days-grid">
              {#each mData.cells as cell}
                {#if !cell.inMonth}
                  <div class="car-mini-day outside"></div>
                {:else}
                  {@const count = cell.reservationsOnDay.length}
                  <button
                    type="button"
                    class="car-mini-day"
                    class:is-today={cell.isToday}
                    class:is-weekend={cell.isWeekend}
                    class:has-res={count > 0}
                    class:is-inspected={inspectedDateIso === cell.iso}
                    style={count > 0
                      ? `background: ${EBIKE_ENTRY_COLOR}22; border-color: ${EBIKE_ENTRY_COLOR}88;`
                      : ''}
                    onclick={() => {
                      if (count > 0) {
                        inspectedDateIso = inspectedDateIso === cell.iso ? null : cell.iso;
                      } else {
                        openAddModal(cell.iso);
                      }
                    }}
                    title={count > 0
                      ? `${formatDateDe(cell.iso)}: ${cell.reservationsOnDay.map(r => `${r.isFullDay ? 'Ganztägig' : r.startTime + '–' + r.endTime} ${r.reservedBy}${r.destination ? ` (${r.destination})` : r.purpose ? ` (${r.purpose})` : ''}`).join(' | ')}`
                      : `${formatDateDe(cell.iso)} – Frei (Klicken zum Reservieren)`}
                  >
                    <span class="car-mini-day-num">{cell.day}</span>
                    {#if count > 0}
                      <span class="car-mini-dots">
                        {#each cell.reservationsOnDay.slice(0, 3) as r}
                          <span class="car-mini-dot" style="background: {EBIKE_ENTRY_COLOR};"></span>
                        {/each}
                      </span>
                    {/if}
                  </button>
                {/if}
              {/each}
            </div>
          </div>
        {/each}
      </div>


    </div>
  {/if}
</div>

<!-- ======================================================================= -->
<!-- MODAL: ASHRAM E-BIKE RESERVIEREN / BEARBEITEN (FÜR ALLE TEAM-MITGLIEDER) -->
<!-- ======================================================================= -->
{#if isModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="car-modal-backdrop" onclick={() => (isModalOpen = false)}>
    <div class="car-modal-card" onclick={(e) => e.stopPropagation()}>
      <div class="car-modal-header" style="border-top: 5px solid {EBIKE_ENTRY_COLOR};">
        <div>
          <h3>
            {#if editingReservation}
              ✏️ E-Bike-Reservierung bearbeiten
            {:else}
              🚲 Ashram E-Bike reservieren
            {/if}
          </h3>
          <p class="car-modal-sub">
            Für alle Teammitglieder sofort im Kalender sichtbar & synchronisiert.
          </p>
        </div>
        <button type="button" class="car-modal-close" onclick={() => (isModalOpen = false)}>✕</button>
      </div>

      <form onsubmit={handleSaveReservation}>
        <div class="car-modal-body">
          {#if formError}
            <div class="car-form-error">
              <span>⚠️ {formError}</span>
            </div>
          {/if}

          {#if liveModalConflicts.length > 0}
            <div class="car-conflict-warning">
              <strong>⚠️ Zeit-Überschneidung erkannt:</strong>
              {#each liveModalConflicts as conf}
                <div>
                  Das Ashram E-Bike ist am <strong>{formatDateDe(conf.date)}</strong> ({conf.isFullDay ? 'Ganztägig' : `${conf.startTime}–${conf.endTime} Uhr`}) bereits für <strong>{conf.reservedBy}</strong>{conf.destination ? ` (${conf.destination})` : conf.purpose ? ` (${conf.purpose})` : ''} reserviert.
                </div>
              {/each}
            </div>
          {/if}

          <!-- Person Selection (Sevaka Dropdown + Free Text) -->
          <div class="car-form-group">
            <label for="ebike-reserved-by">Für wen ist das Ashram E-Bike reserviert? *</label>
            <div class="car-person-select-row">
              <select
                class="car-input car-person-dropdown"
                value={formTeacherSelect}
                onchange={(e) => {
                  const val = e.currentTarget.value;
                  formTeacherSelect = val;
                  if (val) formReservedBy = val;
                }}
                aria-label="Sevaka auswählen"
              >
                <option value="">👤 Aus Sevaka-Liste wählen...</option>
                {#each sevakaMembers as name}
                  <option value={name}>{name}</option>
                {/each}
              </select>
              <input
                id="ebike-reserved-by"
                type="text"
                class="car-input"
                placeholder="Oder beliebigen Namen eingeben..."
                bind:value={formReservedBy}
                oninput={() => {
                  const matched = sevakaMembers.find(
                    m => m.trim().toLowerCase() === formReservedBy.trim().toLowerCase()
                  );
                  formTeacherSelect = matched || '';
                }}
                required
              />
            </div>
          </div>


          <!-- Date -->
          <div class="car-form-group">
            <label for="ebike-date">Datum *</label>
            <input
              id="ebike-date"
              type="date"
              class="car-input"
              bind:value={formDate}
              required
            />
          </div>

          <!-- Time Selection -->
          {#if !formIsFullDay}
            <div class="car-form-row">
              <div class="car-form-group">
                <label for="ebike-start-time">Von (Uhrzeit) *</label>
                <input
                  id="ebike-start-time"
                  type="time"
                  class="car-input"
                  bind:value={formStartTime}
                  required
                />
              </div>
              <div class="car-form-group">
                <label for="ebike-end-time">Bis (Uhrzeit) *</label>
                <input
                  id="ebike-end-time"
                  type="time"
                  class="car-input"
                  bind:value={formEndTime}
                  required
                />
              </div>
            </div>
          {/if}

          <div class="car-toggles-row">
            <label class="car-checkbox-label">
              <input type="checkbox" bind:checked={formIsFullDay} />
              <span>Ganztägige Reservierung (07:00 – 21:00 Uhr)</span>
            </label>
          </div>

          <!-- Destination -->
          <div class="car-form-group">
            <label for="ebike-dest">Zielort / Strecke</label>
            <input
              id="ebike-dest"
              type="text"
              class="car-input"
              list="ebike-dest-suggestions"
              placeholder="z. B. Horumersiel, Hooksiel, Hohenkirchen, Strand..."
              bind:value={formDestination}
            />
            <datalist id="ebike-dest-suggestions">
              <option value="Horumersiel"></option>
              <option value="Hooksiel"></option>
              <option value="Hohenkirchen"></option>
              <option value="Schillig"></option>
            </datalist>
          </div>

          <!-- Notes -->
          <div class="car-form-group">
            <label for="ebike-notes">Hinweise / Notizen</label>
            <textarea
              id="ebike-notes"
              class="car-textarea"
              rows="2"
              placeholder="z. B. Besorgung, Ausflug, Akku nach Rückkehr laden..."
              bind:value={formNotes}
            ></textarea>
          </div>
        </div>

        <div class="car-modal-footer">
          {#if editingReservation}
            <button
              type="button"
              class="car-btn car-btn-danger"
              onclick={() => editingReservation && handleDeleteReservation(editingReservation)}
            >
              🗑️ Stornieren / Löschen
            </button>
          {/if}
          <div class="car-modal-footer-right">
            <button type="button" class="car-btn car-btn-secondary" onclick={() => (isModalOpen = false)}>
              Abbrechen
            </button>
            <button
              type="submit"
              class="car-btn car-btn-primary"
              disabled={isSaving || liveModalConflicts.length > 0}
            >
              {isSaving ? 'Speichere...' : editingReservation ? '💾 Änderungen speichern' : '🚲 Reservieren'}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .car-calendar-root {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    font-family: 'Outfit', 'Inter', sans-serif;
    color: #1e293b;
  }

  .car-calendar-root.is-fullscreen {
    position: fixed;
    inset: 0;
    z-index: 99999;
    background: #f8fafc;
    padding: 1.25rem 1.75rem;
    overflow-y: auto;
  }

  .car-toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1.15rem;
    border-radius: 12px;
    background: #ecfdf5;
    border: 1px solid #6ee7b7;
    color: #065f46;
    font-weight: 600;
    font-size: 0.9rem;
    box-shadow: 0 4px 12px rgba(5, 150, 105, 0.12);
  }

  .car-toast-close {
    background: none;
    border: none;
    color: inherit;
    font-size: 1rem;
    cursor: pointer;
    padding: 0.2rem 0.4rem;
  }

  /* Header Card */
  .car-header-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1.25rem;
    flex-wrap: wrap;
    padding: 1.3rem 1.5rem;
    background: linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 55%, #ffffff 100%);
    border: 1px solid #a7f3d0;
    border-radius: 18px;
    box-shadow: 0 4px 16px rgba(5, 150, 105, 0.07);
  }


  .car-title {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 800;
    color: #065f46;
    letter-spacing: -0.01em;
  }

  .car-subtitle {
    margin: 0.3rem 0 0;
    font-size: 0.9rem;
    color: #475569;
    max-width: 740px;
    line-height: 1.45;
  }

  .car-header-actions {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  /* Buttons */
  .car-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.6rem 1.1rem;
    border-radius: 11px;
    font-family: inherit;
    font-size: 0.88rem;
    font-weight: 700;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all 0.18s ease;
  }

  .car-btn-small {
    padding: 0.42rem 0.85rem;
    font-size: 0.8rem;
    border-radius: 9px;
  }

  .car-btn-primary {
    background: linear-gradient(135deg, #059669 0%, #047857 100%);
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(5, 150, 105, 0.25);
  }

  .car-btn-primary:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 6px 16px rgba(5, 150, 105, 0.35);
  }

  .car-btn-primary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .car-btn-plus {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    font-size: 1.25rem;
    font-weight: 800;
    line-height: 1;
  }

  .car-btn-small .car-btn-plus {
    font-size: 1.05rem;
  }

  .car-btn-secondary {
    background: #ffffff;
    color: #334155;
    border-color: #cbd5e1;
  }

  .car-btn-secondary:hover {
    background: #f8fafc;
    border-color: #94a3b8;
  }

  .car-btn-danger {
    background: #fef2f2;
    color: #b91c1c;
    border-color: #fecaca;
  }

  .car-btn-danger:hover {
    background: #fee2e2;
  }

  /* KPI Strip */
  .car-kpi-row {
    display: grid;
    grid-template-columns: 1fr 1fr 1.25fr;
    gap: 0.9rem;
  }

  .car-kpi-card {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
    padding: 0.95rem 1.1rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
  }

  .car-kpi-card.kpi-free {
    border-left: 4px solid #10b981;
  }

  .car-kpi-card.kpi-busy {
    border-left: 4px solid #ef4444;
  }

  .car-kpi-card.kpi-advance {
    border-left: 4px solid #059669;
    background: linear-gradient(135deg, #f8fafc 0%, #ecfdf5 100%);
  }

  .car-kpi-icon {
    font-size: 1.35rem;
    line-height: 1;
    margin-top: 0.1rem;
  }

  .car-kpi-body {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
    flex: 1;
  }

  .car-kpi-top {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .car-kpi-status {
    font-size: 1.05rem;
    font-weight: 800;
    color: #0f172a;
  }

  .car-kpi-num {
    font-size: 1.3rem;
    font-weight: 800;
    color: #0f172a;
    line-height: 1;
  }

  .car-kpi-label {
    font-size: 0.8rem;
    font-weight: 700;
    color: #475569;
  }

  .car-kpi-sub {
    font-size: 0.78rem;
    color: #64748b;
  }

  .car-kpi-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .car-mini-chip {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 0.15rem 0.5rem;
    font-size: 0.74rem;
    font-weight: 700;
    color: #1e293b;
    cursor: pointer;
    font-family: inherit;
  }

  .car-advance-jump-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    margin-top: 0.15rem;
  }

  .car-jump-date-input {
    padding: 0.36rem 0.6rem;
    border-radius: 8px;
    border: 1px solid #cbd5e1;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    color: #0f172a;
    background: #ffffff;
  }

  /* Toolbar */
  .car-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    flex-wrap: wrap;
    padding: 0.75rem 1rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
  }

  .car-view-switcher {
    display: inline-flex;
    background: #f1f5f9;
    padding: 0.35rem;
    border-radius: 13px;
    gap: 0.35rem;
    border: 1px solid #e2e8f0;
  }

  .car-switch-btn {
    border: none;
    background: transparent;
    padding: 0.65rem 1.25rem;
    border-radius: 10px;
    font-family: inherit;
    font-size: 1.05rem;
    font-weight: 700;
    color: #475569;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    line-height: 1.3;
    transition: all 0.18s ease;
  }

  .car-switch-btn:hover {
    color: #0f172a;
    background: rgba(255, 255, 255, 0.65);
  }

  .car-switch-btn.active {
    background: #ffffff;
    color: #059669;
    font-weight: 800;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
  }

  .car-switch-label {
    display: inline-block;
    white-space: nowrap;
    overflow: visible;
  }

  .car-period-nav {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }

  .car-nav-arrow {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-size: 0.8rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .car-nav-arrow:hover {
    background: #f8fafc;
    border-color: #94a3b8;
  }

  .car-nav-arrow:disabled {
    opacity: 0.35;
    cursor: not-allowed;
    pointer-events: none;
  }

  .car-period-title {
    font-size: 0.96rem;
    font-weight: 800;
    color: #0f172a;
    min-width: 190px;
    text-align: center;
  }

  .car-btn-today {
    padding: 0.5rem 0.95rem;
    border-radius: 9px;
    border: 1px solid #a7f3d0;
    background: #ecfdf5;
    color: #047857;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .car-btn-today:hover {
    background: #d1fae5;
    border-color: #7dd3fc;
    color: #059669;
  }



  /* Common Cards */
  .car-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 1.15rem 1.25rem;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.03);
  }

  .car-section-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.9rem;
  }

  .car-section-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
    color: #0f172a;
    letter-spacing: -0.01em;
  }

  .car-section-sub {
    margin: 0.35rem 0 0;
    font-size: 0.92rem;
    line-height: 1.45;
    color: #1e293b;
  }

  .car-section-actions {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  /* ======================================================================= */
  /* WEEK VIEW: 7-Day Hourly Grid                                            */
  /* ======================================================================= */
  .car-week-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .car-week-grid-scroll {
    overflow-x: auto;
    border: 1px solid #cbd5e1;
    border-radius: 12px;
    background: #f8fafc;
  }

  .car-week-grid {
    display: grid;
    grid-template-columns: 74px repeat(7, minmax(135px, 1fr));
    min-width: 980px;
  }

  .car-grid-corner {
    background: #f1f5f9;
    border-bottom: 2px solid #cbd5e1;
    border-right: 1px solid #cbd5e1;
    padding: 0.6rem 0.4rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }

  .corner-kw {
    font-size: 0.78rem;
    font-weight: 800;
    color: #059669;
  }

  .corner-sub {
    font-size: 0.68rem;
    color: #64748b;
    font-weight: 600;
  }

  .car-grid-day-head {
    background: #f8fafc;
    border-bottom: 2px solid #cbd5e1;
    border-right: 1px solid #e2e8f0;
    padding: 0.55rem 0.6rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .car-grid-day-head.is-today {
    background: #ecfdf5;
    border-bottom-color: #059669;
  }

  .car-grid-day-head.is-weekend {
    background: #fcfaf8;
  }

  .day-head-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem;
  }

  .day-head-name {
    font-size: 0.84rem;
    font-weight: 800;
    color: #0f172a;
  }

  .day-today-pill {
    font-size: 0.64rem;
    font-weight: 800;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: #059669;
    color: #ffffff;
  }

  .day-head-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem;
  }

  .day-head-date {
    font-size: 0.74rem;
    font-weight: 600;
    color: #64748b;
  }

  .car-grid-time-cell {
    background: #f8fafc;
    border-right: 1px solid #cbd5e1;
    border-bottom: 1px solid #e2e8f0;
    min-height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.76rem;
    font-weight: 700;
    color: #475569;
    padding: 0.35rem;
  }

  .car-grid-cell {
    background: #ffffff;
    border-right: 1px solid #e2e8f0;
    border-bottom: 1px solid #e2e8f0;
    min-height: 52px;
    padding: 0.22rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .car-grid-cell.is-today {
    background: #fafdff;
  }

  .car-res-block {
    width: 100%;
    text-align: left;
    border: 1px solid #a7f3d0;
    border-radius: 8px;
    padding: 0.35rem 0.45rem;
    cursor: pointer;
    font-family: inherit;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 0.12rem;
    transition: transform 0.12s ease, box-shadow 0.12s ease;
  }

  .car-res-block.is-spanning {
    flex: 1 1 auto;
  }

  .car-res-block:hover {
    transform: translateY(-1px);
    box-shadow: 0 3px 10px rgba(5, 150, 105, 0.14);
  }

  .res-block-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
  }

  .res-block-time {
    font-size: 0.68rem;
    font-weight: 800;
    color: #0f172a;
  }

  .res-block-badge {
    font-size: 0.58rem;
    font-weight: 800;
    color: #ffffff;
    padding: 0.05rem 0.32rem;
    border-radius: 999px;
  }

  .res-block-purpose {
    font-size: 0.76rem;
    font-weight: 800;
    color: #0f172a;
    line-height: 1.2;
  }

  .res-block-driver {
    font-size: 0.72rem;
    font-weight: 700;
    color: #334155;
  }

  .res-block-dest {
    font-size: 0.68rem;
    color: #475569;
  }

  .car-res-ongoing {
    width: 100%;
    text-align: left;
    border: 1px dashed #cbd5e1;
    border-radius: 6px;
    padding: 0.25rem 0.4rem;
    font-family: inherit;
    font-size: 0.7rem;
    color: #334155;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    overflow: hidden;
  }

  .ongoing-arrow {
    font-weight: 800;
    color: #059669;
  }

  .ongoing-time {
    font-weight: 700;
    white-space: nowrap;
  }

  .ongoing-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .car-free-slot {
    width: 100%;
    flex: 1 1 auto;
    min-height: 38px;
    border: 1px dashed transparent;
    border-radius: 6px;
    background: transparent;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    cursor: pointer;
    font-family: inherit;
    color: #94a3b8;
    font-size: 0.7rem;
    transition: all 0.14s ease;
  }

  .car-free-slot.is-partial {
    min-height: 24px;
    padding: 0.14rem 0.3rem;
    font-size: 0.67rem;
    border-color: #e2e8f0;
    background: #f8fafc;
  }

  .car-free-slot.is-leading {
    flex: 0 0 auto;
  }

  .car-free-slot .free-dot {
    color: #10b981;
    font-size: 0.6rem;
    opacity: 0.65;
  }

  .car-free-slot .free-hover-cta {
    display: none;
    font-weight: 700;
    color: #059669;
  }

  .car-free-slot:hover {
    background: #ecfdf5;
    border-color: #7dd3fc;
  }

  .car-free-slot:hover .free-dot,
  .car-free-slot:hover .free-text {
    display: none;
  }

  .car-free-slot:hover .free-hover-cta {
    display: inline;
  }

  /* ======================================================================= */
  /* MONTH VIEW                                                              */
  /* ======================================================================= */
  .car-month-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .car-month-strip-bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    width: 100%;
  }

  .car-year-mini-Select {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    padding: 0.3rem 0.5rem;
    border-radius: 10px;
  }

  .car-year-step-btn {
    border: none;
    background: #f1f5f9;
    color: #334155;
    width: 26px;
    height: 26px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.75rem;
  }

  .car-year-step-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
    pointer-events: none;
  }

  .car-year-badge {
    font-size: 0.88rem;
    font-weight: 800;
    color: #0f172a;
    padding: 0 0.3rem;
  }

  .car-month-pills-bar {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 0.35rem;
    flex: 1;
  }

  .car-month-jump-pill {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    padding: 0.45rem 0.3rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    font-family: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    color: #475569;
    cursor: pointer;
  }

  .car-month-jump-pill.active {
    background: #059669;
    border-color: #059669;
    color: #ffffff;
  }


  .car-month-grid-header {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.35rem;
    margin-bottom: 0.35rem;
  }

  .car-month-wd-head {
    text-align: center;
    font-size: 0.76rem;
    font-weight: 800;
    color: #475569;
    padding: 0.35rem;
    background: #f8fafc;
    border-radius: 8px;
  }

  .car-month-grid-body {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .car-month-cell {
    min-height: 112px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 11px;
    padding: 0.4rem;
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }

  .car-month-cell.outside-month {
    background: #f8fafc;
    opacity: 0.55;
  }

  .car-month-cell.today-cell {
    border: 2px solid #059669;
    background: #ecfdf5;
  }

  .car-month-cell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .car-month-day-left {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .car-kw-badge {
    font-size: 0.62rem;
    font-weight: 800;
    padding: 0.1rem 0.35rem;
    border-radius: 5px;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    color: #475569;
    cursor: pointer;
    font-family: inherit;
  }

  .car-month-day-num {
    font-size: 0.82rem;
    font-weight: 800;
    color: #1e293b;
  }

  .car-month-day-num.today-num {
    background: #059669;
    color: #ffffff;
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
  }

  .car-cell-add-btn {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 1px solid #a7f3d0;
    background: #ecfdf5;
    color: #059669;
    font-weight: 800;
    font-size: 0.85rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .car-cell-add-btn:hover {
    background: #059669;
    color: #ffffff;
  }

  .car-month-cell-list {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .car-month-res-bar {
    width: 100%;
    text-align: left;
    padding: 0.22rem 0.4rem;
    border-radius: 6px;
    border: none;
    font-family: inherit;
    font-size: 0.7rem;
    color: #0f172a;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.05rem;
  }

  .car-bar-time {
    font-size: 0.64rem;
    font-weight: 800;
    color: #047857;
  }

  .car-bar-text {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ======================================================================= */
  /* YEAR VIEW                                                               */
  /* ======================================================================= */
  .car-year-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .car-view-header-card,
  .car-year-top-bar {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.65rem;
    padding: 0.95rem 1.25rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
  }

  .car-year-pills {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .car-year-pill-btn {
    padding: 0.4rem 0.85rem;
    border-radius: 999px;
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    color: #334155;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }

  .car-year-pill-btn.active {
    background: #059669;
    border-color: #059669;
    color: #ffffff;
  }

  .car-day-inspector {
    background: #ecfdf5;
    border: 1px solid #7dd3fc;
    border-radius: 14px;
    padding: 0.9rem 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .car-day-inspector-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .car-day-inspector-btns {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .car-inspector-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .car-inspector-chip {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 0.35rem 0.65rem;
    font-family: inherit;
    font-size: 0.78rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .car-year-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.9rem;
  }

  .car-mini-month-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.03);
  }

  .car-mini-month-card.current-month-card {
    border-color: #34d399;
    box-shadow: 0 4px 14px rgba(5, 150, 105, 0.1);
  }

  .car-mini-month-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .car-mini-month-title-btn {
    background: none;
    border: none;
    padding: 0;
    font-family: inherit;
    font-size: 0.92rem;
    font-weight: 800;
    color: #0f172a;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .car-mini-month-title-btn:hover {
    color: #059669;
  }

  .car-open-month-hint {
    font-size: 0.75rem;
    color: #64748b;
  }

  .car-mini-weekdays {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    text-align: center;
    font-size: 0.65rem;
    font-weight: 700;
    color: #94a3b8;
  }

  .car-mini-days-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 3px;
  }

  .car-mini-day {
    aspect-ratio: 1;
    border-radius: 6px;
    border: 1px solid transparent;
    background: #f8fafc;
    font-family: inherit;
    font-size: 0.7rem;
    font-weight: 600;
    color: #334155;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0;
    position: relative;
  }

  .car-mini-day.outside {
    background: transparent;
    cursor: default;
  }

  .car-mini-day.is-today {
    border-color: #059669;
    font-weight: 800;
    color: #059669;
  }

  .car-mini-day:not(.outside):hover {
    border-color: #059669;
    background: #d1fae5;
  }

  .car-mini-dots {
    display: flex;
    gap: 2px;
    margin-top: 1px;
  }

  .car-mini-dot {
    width: 4px;
    height: 4px;
    border-radius: 50%;
  }

  .car-mini-month-footer {
    margin-top: auto;
    padding-top: 0.45rem;
    border-top: 1px solid #f1f5f9;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .car-mini-res-pill {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 0.22rem 0.4rem;
    font-family: inherit;
    font-size: 0.68rem;
    text-align: left;
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    gap: 0.3rem;
  }

  .car-mini-res-date {
    font-weight: 800;
    color: #047857;
    white-space: nowrap;
  }

  .car-mini-res-who {
    color: #334155;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .car-mini-more-btn {
    background: none;
    border: none;
    color: #059669;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
    text-align: left;
    padding: 0.1rem 0;
  }

  .car-mini-empty-text {
    font-size: 0.68rem;
    color: #94a3b8;
    font-style: italic;
  }



  .car-muted {
    color: #64748b;
    font-size: 0.85rem;
  }

  /* Modal */
  .car-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100000;
    background: rgba(15, 23, 42, 0.55);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }

  .car-modal-card {
    width: 100%;
    max-width: 600px;
    max-height: 92vh;
    overflow-y: auto;
    background: #ffffff;
    border-radius: 18px;
    box-shadow: 0 20px 45px rgba(15, 23, 42, 0.25);
  }

  .car-modal-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    padding: 1.15rem 1.35rem;
    border-bottom: 1px solid #e2e8f0;
  }

  .car-modal-header h3 {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 800;
    color: #0f172a;
  }

  .car-modal-sub {
    margin: 0.2rem 0 0;
    font-size: 0.8rem;
    color: #64748b;
  }

  .car-modal-close {
    background: #f1f5f9;
    border: none;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 0.95rem;
    color: #475569;
  }

  .car-modal-body {
    padding: 1.15rem 1.35rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .car-form-error,
  .car-conflict-warning {
    padding: 0.7rem 0.9rem;
    border-radius: 10px;
    background: #fef2f2;
    border: 1px solid #fca5a5;
    color: #991b1b;
    font-size: 0.82rem;
    font-weight: 600;
  }

  .car-form-group {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    flex: 1;
  }

  .car-form-group label,
  .car-label-span {
    font-size: 0.8rem;
    font-weight: 700;
    color: #334155;
  }

  .car-person-select-row {
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    gap: 0.5rem;
  }

  .car-form-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }

  .car-input,
  .car-textarea {
    padding: 0.55rem 0.75rem;
    border-radius: 9px;
    border: 1px solid #cbd5e1;
    font-family: inherit;
    font-size: 0.86rem;
    color: #0f172a;
    background: #ffffff;
  }

  .car-toggles-row {
    display: flex;
    align-items: center;
    padding: 0.55rem 0.75rem;
    background: #ffffff;
    border-radius: 9px;
    border: 1px solid #cbd5e1;
    transition: border-color 0.15s ease;
  }

  .car-toggles-row:hover {
    border-color: #94a3b8;
  }

  .car-checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.86rem;
    font-weight: 600;
    color: #1e293b;
    cursor: pointer;
    width: 100%;
    user-select: none;
  }

  .car-modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.95rem 1.35rem;
    border-top: 1px solid #e2e8f0;
    background: #f8fafc;
  }

  .car-modal-footer-right {
    display: flex;
    gap: 0.5rem;
    margin-left: auto;
  }

  @media (max-width: 1100px) {
    .car-kpi-row {
      grid-template-columns: 1fr;
    }
    .car-year-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .car-month-pills-bar {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  @media (max-width: 1024px) {
    .car-switch-btn {
      padding: 0.55rem 0.9rem;
      font-size: 0.95rem;
    }
  }

  @media (max-width: 768px) {
    .car-header-card {
      padding: 0.9rem 1rem;
      gap: 0.75rem;
    }
    .car-header-left {
      width: 100%;
    }
    .car-title {
      font-size: 1.28rem;
    }
    .car-header-actions {
      width: 100%;
      display: flex;
      gap: 0.5rem;
    }
    .car-header-actions .car-btn-primary {
      flex: 1;
      justify-content: center;
      padding: 0.55rem 0.85rem;
      font-size: 0.84rem;
    }
    .car-header-actions .car-btn-secondary {
      flex: 0 0 auto;
      padding: 0.55rem 0.75rem;
      font-size: 0.84rem;
    }

    .car-toolbar {
      flex-direction: column;
      align-items: stretch;
      gap: 0.5rem;
      padding: 0.5rem 0.55rem;
      border-radius: 12px;
    }

    .car-view-switcher {
      width: 100%;
      display: flex;
      padding: 0.25rem;
      gap: 0.25rem;
      border-radius: 10px;
      box-sizing: border-box;
    }

    .car-switch-btn {
      flex: 1 1 0;
      min-width: 0;
      justify-content: center;
      text-align: center;
      padding: 0.52rem 0.15rem;
      font-size: clamp(0.72rem, 2.55vw, 0.84rem);
      letter-spacing: -0.015em;
      white-space: nowrap;
      line-height: 1.2;
      border-radius: 8px;
    }

    .car-btn-today {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 0.52rem 0.75rem;
      font-size: 0.85rem;
      border-radius: 8px;
    }

    .car-view-header-card,
    .car-year-top-bar {
      padding: 0.75rem 0.85rem;
      gap: 0.5rem;
      border-radius: 12px;
    }

    .car-section-title {
      font-size: 1.12rem;
    }

    .car-period-nav {
      width: 100%;
      justify-content: space-between;
    }

    .car-period-title {
      min-width: 0;
      flex: 1;
      font-size: 0.88rem;
    }

    .car-card {
      padding: 0.85rem 0.75rem;
      border-radius: 12px;
    }

    .car-month-strip-bar {
      flex-direction: column;
      align-items: stretch;
      gap: 0.5rem;
    }

    .car-year-mini-Select {
      justify-content: center;
      width: 100%;
    }

    .car-month-pills-bar {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 0.25rem;
    }

    .car-month-jump-pill {
      padding: 0.4rem 0.15rem;
      font-size: 0.74rem;
    }

    .car-year-grid {
      grid-template-columns: 1fr;
    }

    .car-person-select-row,
    .car-form-row {
      grid-template-columns: 1fr;
    }

    .car-month-grid-body {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .car-month-grid-header {
      display: none;
    }

    .car-modal-backdrop {
      padding: 0.5rem;
    }

    .car-modal-card {
      max-height: 94vh;
      border-radius: 14px;
    }

    .car-modal-header {
      padding: 0.85rem 1rem;
    }

    .car-modal-body {
      padding: 0.85rem 1rem;
      gap: 0.75rem;
    }

    .car-modal-footer {
      padding: 0.75rem 1rem;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .car-modal-footer-right {
      width: 100%;
      justify-content: flex-end;
    }
  }

  @media (max-width: 440px) {
    .car-month-grid-body {
      grid-template-columns: 1fr;
    }
    .car-switch-btn {
      font-size: clamp(0.7rem, 2.5vw, 0.8rem);
      padding: 0.48rem 0.1rem;
      letter-spacing: -0.02em;
    }
  }

  @media (max-width: 360px) {
    .car-toolbar {
      padding: 0.35rem 0.4rem;
      gap: 0.4rem;
    }
    .car-view-switcher {
      padding: 0.15rem;
      gap: 0.15rem;
    }
    .car-switch-btn {
      padding: 0.45rem 0.05rem;
      font-size: 0.68rem;
      letter-spacing: -0.025em;
    }
    .car-btn-today {
      padding: 0.45rem 0.5rem;
      font-size: 0.8rem;
    }
  }
</style>
