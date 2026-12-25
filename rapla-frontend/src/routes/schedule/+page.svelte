<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { appPath } from '$lib/paths';
  import { db, generateTeacherId, getNextWeekCode, SPECIAL_SCHULUNG_COURSES, OPEN_DAY_2026_W44_SATURDAY_COURSES, type Course, type Teacher, type Room, type WeekPlan } from '$lib/db';
  import { validateAssignment, validateRoomRules, adjustRoomsForRules, rankTeachersForCourse, type ConflictMessage, type TeacherRecommendation, getLocalDateForDay } from '$lib/planningEngine';
  import { EXCEL_ABSENCES } from '$lib/excel_absences';
  import { isDateInYlaRange } from '$lib/ylaData';
  import {
    detectDeviationsForPlan,
    buildManualEditProposals,
    syncCanonicalFixedSlotsToPlan,
    buildWhatsAppDeepLink,
    markTeacherDeviationNotified,
    propagateFixedAgreementAcrossPlans,
    sendWhatsAppViaServerApi,
    getWhatsAppGatewayConfig,
    resolveAssignedTeachersForCourse,
    type TeacherDeviation
  } from '$lib/whatsappNotifier';
  import sivanandaImg from '$lib/assets/sivananda.png';
  import RoomOccupancyView from '$lib/components/RoomOccupancyView.svelte';
  import SeminarScheduleView from '$lib/components/SeminarScheduleView.svelte';
  import AshramCarCalendarView from '$lib/components/AshramCarCalendarView.svelte';
  import AshramEBikeCalendarView from '$lib/components/AshramEBikeCalendarView.svelte';
  import WochenplanPrintModal, { type PrintDayColumn } from '$lib/components/WochenplanPrintModal.svelte';
  import { getStoredUserRole } from '$lib/authRole';
  import { SEMINAR_ROOMS, getSeminarsForWeek, getSeminarTransitionType, getSeminarSlotsForTeacherAndWeek, getSeminarConflictForTeacher, doesSeminarPersonMatchTeacher, type SeminarTeacherWeekSlot } from '$lib/seminarData';
  import {
    getLocalTodayIso,
    getNextStartingSeminars,
    getDaysUntilSeminarStart,
    getRaplaMondayForIsoDate,
    getIsoWeekNumberForRaplaDate,
    getDeletedUpcomingSeminarIds,
    getUpcomingSeminarOverrides,
    getEffectiveNordseeSeminars,
    deleteUpcomingSeminar,
    restoreUpcomingSeminar,
    updateUpcomingSeminarItem,
    type UpcomingSeminarItem
  } from '$lib/upcomingSeminarsData';
  import { page } from '$app/state';
  import { goto, afterNavigate } from '$app/navigation';

  type AdminDisplaySlot = Course | SeminarTeacherWeekSlot;

  export function isSivanandaPujaSlot(course: AdminDisplaySlot): boolean {
    if (!course || (course as any).isSeminarSlot) return false;
    const name = (course.name || '').toLowerCase();
    const id = (course.id || '').toLowerCase();
    const isSivananda = name.includes('sivananda') || name.includes('shivananda');
    const isPuja = name.includes('puja') || course.style === 'Puja';
    return (isSivananda && isPuja) || id.includes('puja-sivananda');
  }

  export function isBuffetSlot(course: AdminDisplaySlot): boolean {
    if (!course || (course as any).isSeminarSlot) return false;
    const name = (course.name || '').toLowerCase();
    const style = (course.style || '').toLowerCase();
    return name.includes('vollwert-buffet') || name.includes('vollwertbuffet') || style === 'buffet';
  }

  export function isOpenDayCourse(course: AdminDisplaySlot): boolean {
    if (!course || (course as any).isSeminarSlot) return false;
    const id = (course.id || '').toLowerCase();
    return id.includes('-tdot-');
  }

  export function isNormalOpenDaySlot(course: AdminDisplaySlot): boolean {
    if (!course) return false;
    if (!isOpenDayCourse(course)) return true;
    const id = (course.id || '').toLowerCase();
    const name = (course.name || '').toLowerCase();
    if (
      id === 'course-2026-w44-tdot-gefuehrte-meditation' ||
      id === 'course-2026-w44-tdot-satsang-morgen' ||
      id === 'course-2026-w44-tdot-gemeinsame-stunde' ||
      id === 'course-2026-w44-tdot-satsang'
    ) {
      return true;
    }
    if (course.startTime === '07:00' && (name.includes('geführte meditation') || name.includes('satsang'))) return true;
    if (course.startTime === '09:15' && name.includes('gemeinsame stunde')) return true;
    if (course.startTime === '20:00' && name.includes('satsang')) return true;
    return false;
  }

  // Collapse/expand states for Tag der offenen Tür (Saturday 24.10.2026)
  let isTdotAllExpanded = $state(false);
  let expandedTdotGroups = $state<Record<string, boolean>>({});
  let expandedTdotSlotIds = $state<Record<string, boolean>>({});

  function toggleTdotAll() {
    isTdotAllExpanded = !isTdotAllExpanded;
    expandedTdotGroups = {
      'tdot-hour-9': isTdotAllExpanded,
      'tdot-hour-15': isTdotAllExpanded,
      'tdot-hour-16': isTdotAllExpanded,
      'tdot-hour-19': isTdotAllExpanded
    };
  }

  function toggleTdotGroup(groupKey: string, e?: MouseEvent) {
    if (e) e.stopPropagation();
    const nextVal = !expandedTdotGroups[groupKey];
    expandedTdotGroups = {
      ...expandedTdotGroups,
      [groupKey]: nextVal
    };
    isTdotAllExpanded = Object.values(expandedTdotGroups).some(Boolean);
  }

  function toggleTdotSlotDetail(courseId: string, e: MouseEvent) {
    e.stopPropagation();
    expandedTdotSlotIds = {
      ...expandedTdotSlotIds,
      [courseId]: !expandedTdotSlotIds[courseId]
    };
  }

  let courses = $state<Course[]>([]);
  let endFridayCourses = $state<Course[]>([]);
  let teachers = $state<Teacher[]>([]);
  let rooms = $state<Room[]>([]);
  let weekPlans = $state<WeekPlan[]>([]);
  let currentPlan = $state<WeekPlan | null>(null);
  let nextPlan = $state<WeekPlan | null>(null);
  let currentWeekOffset = $state(0);

  let nowTick = $state(Date.now());
  let todayIso = $derived(getLocalTodayIso(new Date(nowTick)));
  let upcomingPreviewLimit = $state<6 | 8>(6);
  let deletedUpcomingIds = $state<string[]>(getDeletedUpcomingSeminarIds());
  let upcomingOverrides = $state(getUpcomingSeminarOverrides());
  let effectiveNordseeSeminars = $derived<UpcomingSeminarItem[]>(
    getEffectiveNordseeSeminars({
      includeDeleted: false,
      deletedIds: deletedUpcomingIds,
      overrides: upcomingOverrides
    })
  );
  let deletedUpcomingSeminars = $derived<UpcomingSeminarItem[]>(
    getEffectiveNordseeSeminars({
      includeDeleted: true,
      deletedIds: deletedUpcomingIds,
      overrides: upcomingOverrides
    }).filter((s) => s.isManuallyCancelled)
  );
  let nextEightSeminars = $derived<UpcomingSeminarItem[]>(
    getNextStartingSeminars(todayIso, upcomingPreviewLimit, effectiveNordseeSeminars)
  );
  let isUpcomingEightExpanded = $state(false);
  let showDeletedUpcomingPanel = $state(false);
  let lastDeletedUpcomingSem = $state<UpcomingSeminarItem | null>(null);
  let editingUpcomingSemId = $state<string | null>(null);
  let editUpcomingZahlend = $state(0);
  let editUpcomingNichtZahlend = $state(0);
  let editUpcomingMaxTN = $state(10);
  let editUpcomingLeader = $state('');
  let editUpcomingRoomId = $state('');

  function refreshUpcomingSeminarsState() {
    deletedUpcomingIds = getDeletedUpcomingSeminarIds();
    upcomingOverrides = getUpcomingSeminarOverrides();
    registeredSeminars = db.getSeminars();
  }

  function handleDeleteUpcomingCard(sem: UpcomingSeminarItem) {
    lastDeletedUpcomingSem = sem;
    deleteUpcomingSeminar(sem.id);
    refreshUpcomingSeminarsState();
    registeredSeminars = db.getSeminars();
  }

  function handleRestoreUpcomingCard(semId: string) {
    restoreUpcomingSeminar(semId);
    if (lastDeletedUpcomingSem?.id === semId) {
      lastDeletedUpcomingSem = null;
    }
    refreshUpcomingSeminarsState();
    registeredSeminars = db.getSeminars();
  }

  function openEditUpcomingCard(sem: UpcomingSeminarItem) {
    editingUpcomingSemId = sem.id;
    editUpcomingZahlend = sem.currentTN;
    editUpcomingNichtZahlend = sem.extraStat ?? 0;
    editUpcomingMaxTN = sem.maxTN;
    editUpcomingLeader = sem.leader;
    editUpcomingRoomId = sem.roomId || '';
  }

  function saveEditUpcomingCard(semId: string) {
    updateUpcomingSeminarItem(semId, {
      currentTN: Math.max(0, Number(editUpcomingZahlend) || 0),
      extraStat: Math.max(0, Number(editUpcomingNichtZahlend) || 0),
      maxTN: Math.max(0, Number(editUpcomingMaxTN) || 0),
      leader: editUpcomingLeader.trim(),
      roomId: editUpcomingRoomId
    });
    editingUpcomingSemId = null;
    refreshUpcomingSeminarsState();
    loadData();
  }

  afterNavigate(({ to }) => {
    const tabParam = to?.url.searchParams.get('tab') || '';
    if (tabParam === '' || tabParam === 'calendar' || tabParam === 'wochenplan') {
      nowTick = Date.now();
    }
    const jumpDateParam = to?.url.searchParams.get('jumpDate');
    if (jumpDateParam) {
      jumpToSeminarWeek(jumpDateParam);
    }
  });

  function getWeekCode(date: Date): string {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${isoYear}-W${week.toString().padStart(2, '0')}`;
  }

  // Deriving active plan ID from URL query param
  let planId = $derived(page.url.searchParams.get('planId') || '');

  // Current user role (admin | viewer | team)
  let userRole = $state<string>(
    typeof window !== 'undefined' ? (getStoredUserRole() || '') : ''
  );

  // Tab switcher state: 'calendar' (Wochenplan) | 'occupancy' (Raumbelegung) | 'seminare' | 'autoorga' | 'ebikeorga'
  let scheduleTabParam = $derived(page.url.searchParams.get('tab') || '');
  let activeScheduleTab = $state<'calendar' | 'occupancy' | 'seminare' | 'autoorga' | 'ebikeorga'>(
    (typeof window !== 'undefined' &&
      (page.url.searchParams.get('tab') === 'ebikeorga' || page.url.searchParams.get('tab') === 'ebike' || page.url.searchParams.get('tab') === 'ebike-orga' || page.url.searchParams.get('tab') === 'e-bike' || page.url.searchParams.get('tab') === 'ashram-ebike'))
      ? 'ebikeorga'
      : (typeof window !== 'undefined' &&
          (page.url.searchParams.get('tab') === 'autoorga' || page.url.searchParams.get('tab') === 'auto' || page.url.searchParams.get('tab') === 'ashram-auto'))
        ? 'autoorga'
        : (typeof window !== 'undefined' && (page.url.searchParams.get('tab') === 'seminare' || page.url.searchParams.get('tab') === 'seminar' || page.url.searchParams.get('tab') === 'seminarplan'))
          ? 'seminare'
          : (typeof window !== 'undefined' && (page.url.searchParams.get('tab') === 'occupancy' || page.url.searchParams.get('tab') === 'rooms' || page.url.searchParams.get('tab') === 'raumbelegung'))
            ? 'occupancy'
            : 'calendar'
  );
  let selectedOccupancyRoomId = $state<string>(
    (typeof window !== 'undefined' && page.url.searchParams.get('room')) ? page.url.searchParams.get('room')! : 'room-2'
  );
  let isOrgaOpen = $state(false);
  let orgaDropdownRef: HTMLDivElement | null = $state(null);
  let seminarScheduleViewRef = $state<{ openAddSlotModal: (prefill?: { dayIndex?: number; hour?: number; seminarId?: string }) => void } | null>(null);

  $effect(() => {
    if (scheduleTabParam === 'ebikeorga' || scheduleTabParam === 'ebike' || scheduleTabParam === 'ebike-orga' || scheduleTabParam === 'e-bike' || scheduleTabParam === 'ashram-ebike') {
      if (activeScheduleTab !== 'ebikeorga') activeScheduleTab = 'ebikeorga';
    } else if (scheduleTabParam === 'autoorga' || scheduleTabParam === 'auto' || scheduleTabParam === 'ashram-auto') {
      if (activeScheduleTab !== 'autoorga') activeScheduleTab = 'autoorga';
    } else if (scheduleTabParam === 'seminare' || scheduleTabParam === 'seminar' || scheduleTabParam === 'seminarplan') {
      if (activeScheduleTab !== 'seminare') activeScheduleTab = 'seminare';
    } else if (scheduleTabParam === 'occupancy' || scheduleTabParam === 'rooms' || scheduleTabParam === 'raumbelegung') {
      if (activeScheduleTab !== 'occupancy') activeScheduleTab = 'occupancy';
    } else if (scheduleTabParam === '' || scheduleTabParam === 'calendar' || scheduleTabParam === 'wochenplan') {
      if (activeScheduleTab !== 'calendar') {
        activeScheduleTab = 'calendar';
      }
    }
    const rParam = page.url.searchParams.get('room');
    if (rParam && rParam !== selectedOccupancyRoomId) {
      selectedOccupancyRoomId = rParam;
    }
  });

  function switchScheduleTab(tab: 'calendar' | 'occupancy' | 'seminare' | 'autoorga' | 'ebikeorga', roomId?: string) {
    activeScheduleTab = tab;
    if (roomId) selectedOccupancyRoomId = roomId;
    if (tab === 'calendar') {
      nowTick = Date.now();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('open-upcoming-seminars-popup'));
      }
    }
    const params = new URLSearchParams(page.url.searchParams);
    if (tab === 'occupancy') {
      params.set('tab', 'occupancy');
      if (roomId) params.set('room', roomId);
    } else if (tab === 'seminare') {
      params.set('tab', 'seminare');
      params.delete('room');
    } else if (tab === 'autoorga') {
      params.set('tab', 'autoorga');
      params.delete('room');
    } else if (tab === 'ebikeorga') {
      params.set('tab', 'ebikeorga');
      params.delete('room');
    } else {
      params.delete('tab');
      params.delete('room');
    }
    goto(`?${params.toString()}`, { replaceState: true, noScroll: true, keepFocus: true });
  }

  let occupancyCourses = $derived<Course[]>([
    ...courses.filter(c => !c.isEndFriday && c.dayIndex !== 7),
    ...endFridayCourses.map(c => ({ ...c, dayIndex: 7, isEndFriday: true }))
  ]);

  // Filter states
  let selectedRoomFilter = $state('all');
  let selectedTeacherFilter = $state('all');
  let showOnlyAgreedSlots = $state(false);

  const YOGA_CLASS_START_TIMES = new Set(['09:15', '9:15', '16:15', '16:30']);

  function isYogaClassSlot(course: Course): boolean {
    if (!course || isBuffetSlot(course)) return false;
    const start = (course.startTime || '').trim();
    return YOGA_CLASS_START_TIMES.has(start);
  }

  let sevakaYogaCounts = $derived.by<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    for (const t of teachers) {
      if (t.roleType === 'sevaka') {
        counts[t.id] = 0;
      }
    }
    for (const course of courses) {
      if (!isYogaClassSlot(course)) continue;
      const assignedTeachers = resolveAssignedTeachersForCourse(course, teachers);
      for (const assigned of assignedTeachers) {
        if (assigned.roleType === 'sevaka') {
          counts[assigned.id] = (counts[assigned.id] || 0) + 1;
        }
      }
    }
    return counts;
  });

  // Modal states
  let isModalOpen = $state(false);
  let editingCourse = $state<Course | null>(null);
  let editingCourseIsEndFriday = $state(false);
  let isFullscreen = $state(false);
  let isPrintModalOpen = $state(false);

  // Quick Note Modal states for Agreed Slot
  let isQuickNoteModalOpen = $state(false);
  let quickNoteCourse = $state<Course | null>(null);
  let quickNoteIsEndFriday = $state(false);
  let quickNoteText = $state('');

  // Form fields
  let formName = $state('');
  let formStyle = $state('Hatha');
  let formDayIndex = $state(3); // 3 = Montag in 8-day week (0=Start-Fr .. 7=End-Fr)
  let formStartTime = $state('09:00');
  let formEndTime = $state('10:30');
  let formRoomId = $state('');
  let formTeacherId = $state<string | null>(null);
  let formCustomTeacherName = $state('');
  let formIsFixedAgreement = $state(false);
  let formAgreedTeacherId = $state<string | null>(null);
  let formAgreementNotes = $state('');

  // WhatsApp Deviation Confirmation Modal ("Bestätigungsfenster") states
  let isWhatsAppModalOpen = $state(false);
  let whatsappModalTrigger = $state<'approval' | 'edit_on_approved' | 'manual'>('manual');
  let whatsappModalItems = $state<TeacherDeviation[]>([]);
  let whatsappSelectedIds = $state<string[]>([]);
  let whatsappMessageDrafts = $state<Record<string, string>>({});
  let whatsappPhoneDrafts = $state<Record<string, string>>({});
  let whatsappExpandedIds = $state<Record<string, boolean>>({});
  let whatsappSendingIds = $state<Record<string, boolean>>({});
  let whatsappBatchSending = $state(false);
  let whatsappFeedback = $state<Record<string, { type: 'ok' | 'err'; text: string }>>({});

  let planDeviations = $derived<TeacherDeviation[]>(
    detectDeviationsForPlan(currentPlan, teachers, rooms, weekPlans)
  );
  let unnotifiedDeviations = $derived<TeacherDeviation[]>(
    planDeviations.filter(d => !d.alreadyNotified)
  );
  let activeWhatsAppItems = $derived<TeacherDeviation[]>(
    whatsappModalTrigger === 'edit_on_approved' ? whatsappModalItems : planDeviations
  );

  // Active validation conflicts for the selected teacher in the form
  let activeConflicts = $state<ConflictMessage[]>([]);

  // Suggestion panel UI toggle states
  let showAllSuggestions = $state(false);
  let showUnavailableSuggestions = $state(false);

  // Ranked teacher recommendations (Sevakas, Karma-Yogis, Langzeit-Mithelfer) for the currently edited/open slot
  let rankedTeacherSuggestions = $derived.by<TeacherRecommendation[]>(() => {
    if (!isModalOpen) return [];
    const styleLower = (formStyle || '').toLowerCase();
    const nameLower = (formName || '').toLowerCase();
    if (styleLower === 'buffet' || nameLower.includes('vollwert-buffet') || nameLower.includes('vollwertbuffet')) {
      return [];
    }
    if (!formStartTime || !formEndTime || !formStartTime.includes(':') || !formEndTime.includes(':')) {
      return [];
    }
    void registeredSeminars;
    void upcomingOverrides;

    const tempCourse: Course = {
      id: editingCourse?.id || 'temp',
      name: formName || 'Yogastunde',
      style: formStyle || 'Hatha',
      dayOfWeek: Number(formDayOfWeek),
      startTime: formStartTime,
      endTime: formEndTime,
      roomId: formRoomId,
      teacherId: null,
      isAiPlanned: false,
      status: editingCourse?.status || 'draft',
      isFixedAgreement: formIsFixedAgreement,
      agreedTeacherId: formAgreedTeacherId || editingCourse?.agreedTeacherId || null,
      agreedTeacherName: editingCourse?.agreedTeacherName
    };

    const targetCourses = (formIsEndFriday && nextPlan) ? (nextPlan.courses || endFridayCourses) : courses;
    const targetSeminarLeaders = (formIsEndFriday && nextPlan) ? (nextPlan.seminarLeaderIds || []) : (currentPlan?.seminarLeaderIds || []);
    const targetWeekCode = (formIsEndFriday && nextPlan) ? nextPlan.targetWeekCode : currentPlan?.targetWeekCode;

    return rankTeachersForCourse(
      tempCourse,
      targetCourses,
      teachers,
      targetSeminarLeaders,
      targetWeekCode,
      cachedAbsences
    );
  });

  let bestSuggestions = $derived<TeacherRecommendation[]>(
    rankedTeacherSuggestions.filter(r => r.tier === 'ideal' || r.tier === 'good')
  );
  let conditionalSuggestions = $derived<TeacherRecommendation[]>(
    rankedTeacherSuggestions.filter(r => r.tier === 'conditional')
  );
  let unavailableSuggestions = $derived<TeacherRecommendation[]>(
    rankedTeacherSuggestions.filter(r => r.tier === 'unavailable')
  );
  let visiblePrimarySuggestions = $derived.by<TeacherRecommendation[]>(() => {
    const combined = [...bestSuggestions, ...conditionalSuggestions];
    return showAllSuggestions ? combined : combined.slice(0, 5);
  });
  let totalActionableSuggestionsCount = $derived(bestSuggestions.length + conditionalSuggestions.length);

  let otherSelectableTeachers = $derived.by<Teacher[]>(() => {
    const rankedIds = new Set(rankedTeacherSuggestions.map(r => r.teacher.id));
    return teachers.filter(t => !rankedIds.has(t.id));
  });

  function selectSuggestedTeacher(rec: TeacherRecommendation) {
    formTeacherId = rec.teacher.id;
    formCustomTeacherName = rec.teacher.name;
    if (formIsFixedAgreement && !formAgreedTeacherId) {
      formAgreedTeacherId = rec.teacher.id;
    }
  }

  function formatRecommendationOptionLabel(rec: TeacherRecommendation): string {
    const prefix = rec.rank === 1 && (rec.tier === 'ideal' || rec.tier === 'good')
      ? '⭐ 1.'
      : rec.tier === 'unavailable'
        ? '✕'
        : `${rec.rank}.`;
    const loadPart = rec.stats.categoryMax !== null
      ? `${rec.stats.categoryCount}/${rec.stats.categoryMax} ${rec.stats.categoryLabel}`
      : `${rec.stats.weeklyHours} Std.`;
    if (rec.tier === 'unavailable') {
      const reason = rec.blockers[0] || 'Nicht verfügbar';
      return `${prefix} ${rec.teacher.name} (${rec.roleLabel} · ${reason})`;
    }
    const fitShort = rec.isPrimaryForSlot
      ? '1. Wahl'
      : rec.tier === 'ideal'
        ? 'Sehr gut'
        : rec.tier === 'good'
          ? 'Gut geeignet'
          : rec.tierLabel;
    return `${prefix} ${rec.teacher.name} (${rec.roleLabel} · ${fitShort} · ${loadPart})`;
  }

  const DAYS = [
    { dayIndex: 0, value: 5, label: 'Freitag', isStartFriday: true, isEndFriday: false },
    { dayIndex: 1, value: 6, label: 'Samstag', isStartFriday: false, isEndFriday: false },
    { dayIndex: 2, value: 0, label: 'Sonntag', isStartFriday: false, isEndFriday: false },
    { dayIndex: 3, value: 1, label: 'Montag', isStartFriday: false, isEndFriday: false },
    { dayIndex: 4, value: 2, label: 'Dienstag', isStartFriday: false, isEndFriday: false },
    { dayIndex: 5, value: 3, label: 'Mittwoch', isStartFriday: false, isEndFriday: false },
    { dayIndex: 6, value: 4, label: 'Donnerstag', isStartFriday: false, isEndFriday: false },
    { dayIndex: 7, value: 5, label: 'Freitag', isStartFriday: false, isEndFriday: true }
  ];

  let formDayOfWeek = $derived(DAYS[formDayIndex]?.value ?? 1);
  let formIsEndFriday = $derived(DAYS[formDayIndex]?.isEndFriday ?? false);

  let activeWeekCodeForPrint = $derived(
    currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek())
  );
  let activeWeekNumberForPrint = $derived(
    currentPlan?.targetWeekCode
      ? parseInt(currentPlan.targetWeekCode.split('-W')[1], 10)
      : getWeekNumber(getMondayOfCurrentWeek())
  );
  let printDayColumns = $derived<PrintDayColumn[]>(
    DAYS.map(day => ({
      ...day,
      dateStr: getDayDateString(day.value, day.isEndFriday),
      isoDate: getLocalDateForDay(activeWeekCodeForPrint, day.value, day.isEndFriday)
    }))
  );

  const YOGA_STYLES = ['Hatha', 'Vinyasa', 'Yin', 'Meditation', 'Entspannung', 'Power Yoga', 'Kundalini', 'Sonstiges', 'Buffet', 'Schulung', 'Puja'];

  onMount(() => {
    loadData();
    db.syncWithServerAndCloud({ force: false }).then(() => {
      refreshUpcomingSeminarsState();
      loadData();
    });

    const refreshClock = () => {
      nowTick = Date.now();
    };
    const clockInterval = setInterval(refreshClock, 60000);

    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        toggleFullscreen();
      }
    };

    const handleFullscreenChange = () => {
      isFullscreen = !!document.fullscreenElement;
    };

    const handleYlaChange = () => {
      refreshUpcomingSeminarsState();
      loadData();
    };

    const handleJumpSeminarWeek = (e: Event) => {
      const startDate = (e as CustomEvent)?.detail?.startDate;
      if (startDate) {
        jumpToSeminarWeek(startDate);
      }
    };

    const initialJumpDate = page.url.searchParams.get('jumpDate');
    if (initialJumpDate) {
      jumpToSeminarWeek(initialJumpDate);
    }

    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('storage', handleYlaChange);
    window.addEventListener('yla-assignment-changed', handleYlaChange);
    window.addEventListener('rapla-data-synced', handleYlaChange);
    window.addEventListener('upcoming-seminars-updated', refreshUpcomingSeminarsState);
    window.addEventListener('rapla-jump-seminar-week', handleJumpSeminarWeek);
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      clearInterval(clockInterval);
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('storage', handleYlaChange);
      window.removeEventListener('yla-assignment-changed', handleYlaChange);
      window.removeEventListener('rapla-data-synced', handleYlaChange);
      window.removeEventListener('upcoming-seminars-updated', refreshUpcomingSeminarsState);
      window.removeEventListener('rapla-jump-seminar-week', handleJumpSeminarWeek);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  });

  function toggleFullscreen() {
    const container = document.querySelector('.calendar-grid-container');
    if (!container) return;

    if (!document.fullscreenElement && !isFullscreen) {
      if (container.requestFullscreen) {
        container.requestFullscreen().catch(() => {
          isFullscreen = true;
        });
      } else {
        isFullscreen = true;
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {
          isFullscreen = false;
        });
      } else {
        isFullscreen = false;
      }
    }
  }

  // Helper to find the Monday of the current week (Friday-Thursday cycle)
  function getMondayOfCurrentWeek(): Date {
    const today = new Date();
    const currentDay = today.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    let daysToMonday = 0;
    if (currentDay === 5) daysToMonday = 3; // Friday -> upcoming Monday (+3)
    else if (currentDay === 6) daysToMonday = 2; // Saturday -> upcoming Monday (+2)
    else if (currentDay === 0) daysToMonday = 1; // Sunday -> tomorrow Monday (+1)
    else if (currentDay === 1) daysToMonday = 0; // Monday -> today (0)
    else if (currentDay === 2) daysToMonday = -1; // Tuesday -> past Monday (-1)
    else if (currentDay === 3) daysToMonday = -2; // Wednesday -> past Monday (-2)
    else if (currentDay === 4) daysToMonday = -3; // Thursday -> past Monday (-3)
    
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    monday.setDate(today.getDate() + daysToMonday + (currentWeekOffset * 7));
    return monday;
  }

  // ISO-8601 week number
  function getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  }

  // Helper to calculate date of current week's 8 days (Start-Freitag through End-Freitag)
  function getDayDateString(dayValue: number, isEndFriday: boolean = false): string {
    if (currentPlan?.targetWeekCode) {
      const dateStr = getLocalDateForDay(currentPlan.targetWeekCode, dayValue, isEndFriday);
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return `${parts[2]}.${parts[1]}.`;
      }
    }
    const monday = getMondayOfCurrentWeek();
    let offset = 0;
    if (dayValue === 5) offset = isEndFriday ? 4 : -3;
    else if (dayValue === 6) offset = -2;
    else if (dayValue === 0) offset = -1;
    else if (dayValue === 1) offset = 0;
    else if (dayValue === 2) offset = 1;
    else if (dayValue === 3) offset = 2;
    else if (dayValue === 4) offset = 3;
    
    const targetDate = new Date(monday.getTime());
    targetDate.setDate(monday.getDate() + offset);
    return targetDate.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  }

  function navigateWeek(direction: number) {
    currentWeekOffset += direction;
    if (planId) {
      goto(appPath('/schedule'));
    } else {
      loadData();
    }
  }

  function goToCurrentWeek() {
    currentWeekOffset = 0;
    if (planId) {
      goto(appPath('/schedule'));
    } else {
      loadData();
    }
  }

  function jumpToSeminarWeek(seminarStartIso: string) {
    const targetMonday = getRaplaMondayForIsoDate(seminarStartIso);
    const baseMonday = getRaplaMondayForIsoDate(todayIso);
    if (!targetMonday || !baseMonday) return;
    targetMonday.setHours(12, 0, 0, 0);
    baseMonday.setHours(12, 0, 0, 0);
    const weekDiff = Math.round((targetMonday.getTime() - baseMonday.getTime()) / (7 * 86400000));
    currentWeekOffset = weekDiff;
    if (planId) {
      goto(appPath('/schedule'));
    } else {
      loadData();
    }
  }

  // Get color based on course name or style to match the image theme
  function getCourseColor(course: AdminDisplaySlot): { bg: string; border: string } {
    if ((course as any).isSeminarSlot === true) {
      return {
        bg: '#fff7ed',
        border: (course as any).seminarColor || '#ea580c'
      };
    }

    if (isSivanandaPujaSlot(course)) {
      return {
        bg: '#fffbeb', // radiant golden cream
        border: '#d97706' // deep golden saffron
      };
    }

    if (isBuffetSlot(course)) {
      return {
        bg: '#ecfccb', // fresh lime green for Vollwert-Buffet
        border: '#65a30d'
      };
    }

    const nameLower = course.name.toLowerCase();
    const styleLower = course.style.toLowerCase();
    
    if (nameLower.includes('schulung') || styleLower.includes('schulung')) {
      return {
        bg: '#e0e7ff', // soft indigo
        border: '#4338ca' // deep indigo
      };
    }

    const hasValidTeacherName = !!(course.teacherName && course.teacherName.trim() && course.teacherName !== '! YL #' && course.teacherName !== 'Offen' && course.teacherName !== 'Unbesetzt');
    const isUnassigned = (!course.teacherId || course.teacherId === 'teacher-gen-yl') && !hasValidTeacherName && !(course as Course).isFixedAgreement;
    if (isUnassigned) {
      return {
        bg: '#fee2e2', // light red/rose
        border: '#ef4444' // red
      };
    }
    
    if (
      nameLower.includes('hausführung') ||
      nameLower.includes('rezeption') ||
      nameLower.includes('infopoint') ||
      nameLower.includes('yoga-shop') ||
      nameLower.includes('begrüßung') ||
      nameLower.includes('ausbildung')
    ) {
      return {
        bg: '#e0f2fe',
        border: '#38bdf8'
      };
    }

    if (nameLower.includes('entspannung') || nameLower.includes('klangreise') || nameLower.includes('yogageschichten') || nameLower.includes('peziebälle') || nameLower.includes('fantasiereise') || nameLower.includes('spaziergang') || styleLower.includes('entspannung')) {
      return {
        bg: '#ffb347',
        border: '#e69900'
      };
    }

    const isYellow = 
      (nameLower.includes('meditation') || 
       nameLower.includes('satsang') || 
       nameLower.includes('om namo') || 
       nameLower.includes('ankommen') ||
       styleLower.includes('meditation')) &&
      !nameLower.includes('ankommensstunde');
    
    if (isYellow) {
      if ((course as Course).isFixedAgreement) {
        return {
          bg: '#fef08a', // warm golden yellow (subtle distinction in yellow family)
          border: '#eab308'
        };
      }
      return {
        bg: '#ffffcc', // bright light yellow
        border: '#dddd66'
      };
    } else {
      if ((course as Course).isFixedAgreement) {
        return {
          bg: '#fecdd3', // warm reddish-rose tone (same rosa family, but distinct nuance for agreed slots)
          border: '#f43f5e' // deeper rose-red border
        };
      }
      return {
        bg: '#ffcce6', // bright light pink
        border: '#ff99cc'
      };
    }
  }

  function getEffectiveGridHour(course: AdminDisplaySlot): number {
    const h = parseInt(course.startTime.split(':')[0], 10);
    if ((course as any).isSeminarSlot === true) return h;
    if (isOpenDayCourse(course)) {
      if (h >= 9 && h <= 14) return 9;
      if (h === 15) return 15;
      if (h >= 16 && h <= 18) return 16;
    }
    return h;
  }

  // Retrieve displaying hours dynamically to hide empty hours but show scheduled and core ones
  function getDisplayedHours(currentCourses: AdminDisplaySlot[]): number[] {
    const defaultHours = [6, 7, 9, 16, 19, 20, 21];
    const activeHours = new Set<number>();
    currentCourses.forEach(c => {
      const h = getEffectiveGridHour(c);
      if (!isNaN(h)) {
        activeHours.add(h);
      }
    });
    const combined = new Set([...defaultHours, ...activeHours]);
    return Array.from(combined).sort((a, b) => a - b);
  }

  let cachedAbsences = $state<any[]>([]);
  let registeredSeminars = $state(db.getSeminars());

  let allFilterableTeachers = $derived.by<Teacher[]>(() => {
    const list: Teacher[] = [...teachers];
    for (const sem of registeredSeminars) {
      if (sem.isCancelled || sem.isHiddenFromTeam) continue;
      const rawPersons = [
        sem.leader,
        ...sem.slots.filter(sl => sl.isOrange && sl.teacher).map(sl => sl.teacher!)
      ].filter(Boolean);
      for (const rawPerson of rawPersons) {
        if (!rawPerson || rawPerson === 'Offen') continue;
        const leaderParts = rawPerson.split(/[,+/&]+|\bund\b/i).map((p: string) => p.trim()).filter(Boolean);
        for (const part of leaderParts) {
          if (!part || part === 'Offen' || part.toLowerCase() === 'team' || part.toLowerCase().includes('yoga vidya')) continue;
          const alreadyExists = list.some(t => doesSeminarPersonMatchTeacher(part, t.name, t.id));
          if (!alreadyExists) {
            const slug = part
              .toLowerCase()
              .replace(/[ä]/g, 'ae')
              .replace(/[ö]/g, 'oe')
              .replace(/[ü]/g, 'ue')
              .replace(/[ß]/g, 'ss')
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '');
            list.push({
              id: `teacher-sem-${slug}`,
              name: part,
              email: '',
              phone: '',
              avatarColor: sem.color || '#ea580c',
              specialties: [sem.shortTitle || sem.title],
              isYogaTeacher: true,
              availabilityMode: 'seminar_only',
              roleType: 'external',
              rules: { preferredRooms: [], preferredDays: [], availability: [] }
            });
          }
        }
      }
    }
    return list;
  });

  let selectedFilterTeacherObj = $derived(
    selectedTeacherFilter !== 'all'
      ? (allFilterableTeachers.find(t => t.id === selectedTeacherFilter) || null)
      : null
  );

  let selectedTeacherSeminarSlots = $derived<SeminarTeacherWeekSlot[]>(
    selectedFilterTeacherObj
      ? getSeminarSlotsForTeacherAndWeek(
          selectedFilterTeacherObj.name,
          currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek()),
          selectedFilterTeacherObj.id,
          registeredSeminars
        )
      : []
  );

  let allDisplayCourses = $derived<AdminDisplaySlot[]>(
    selectedFilterTeacherObj
      ? [...courses, ...endFridayCourses, ...selectedTeacherSeminarSlots]
      : [...courses, ...endFridayCourses]
  );

  function isTeacherAssigned(courseTeacherId: string | null | undefined, targetTeacherId: string): boolean {
    if (!courseTeacherId) return false;
    const ids = courseTeacherId.split(',').map(s => s.trim());
    if (ids.includes(targetTeacherId)) return true;
    if ((targetTeacherId === 'teacher-karma-gopala' || targetTeacherId.includes('gopala')) && ids.some(id => id === 'teacher-guest-1789207307944' || id.includes('gopala'))) return true;
    if (targetTeacherId === 'teacher-guest-1790942126763' && ids.includes('teacher-guest-1790942064335')) return true;
    if (ids.includes('teacher-gen-mouniir-christopher') && (targetTeacherId === 'teacher-gen-mounir' || targetTeacherId === 'teacher-gen-christopher')) return true;
    if (ids.includes('teacher-gen-burnie-narayani') && (targetTeacherId === 'teacher-gen-burnie' || targetTeacherId === 'teacher-gen-narayani')) return true;
    if (ids.includes('teacher-gen-adam-anjali') && (targetTeacherId === 'teacher-gen-adam' || targetTeacherId === 'teacher-gen-anjali')) return true;
    return false;
  }

  function isTeacherVisibleForCourse(course: AdminDisplaySlot, targetTeacherId: string): boolean {
    if (!course) return false;
    if ((course as any).isSeminarSlot === true) return course.teacherId === targetTeacherId;
    if (course.teacherId && isTeacherAssigned(course.teacherId, targetTeacherId)) return true;
    if ((course as Course).additionalVisibilityTeacherIds?.includes(targetTeacherId)) return true;
    if (course.teacherName && course.teacherName.trim()) {
      const targetTeacher = allFilterableTeachers.find(t => t.id === targetTeacherId);
      if (targetTeacher) {
        if (doesSeminarPersonMatchTeacher(course.teacherName, targetTeacher.name, targetTeacher.id)) return true;
        const targetNameLower = targetTeacher.name.trim().toLowerCase();
        const nameParts = course.teacherName.split(/[,+/&]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
        if (nameParts.some(p => p === targetNameLower)) return true;
        if (targetTeacherId === 'teacher-guest-1790942126763' && nameParts.some(p => p.includes('sathyam') || p.includes('meinberg'))) return true;
      }
    }
    return false;
  }

  function getTeacherDisplayName(courseTeacherId: string | null | undefined, courseTeacherName?: string | null): string {
    if (courseTeacherName && courseTeacherName.trim() && courseTeacherName !== '! YL #' && courseTeacherName !== 'Unbesetzt' && courseTeacherName !== 'Offen') {
      return courseTeacherName.trim();
    }
    if (!courseTeacherId || courseTeacherId === 'teacher-gen-yl') return 'Offen';
    const ids = courseTeacherId.split(',').map(s => s.trim());
    const names = ids.map(id => {
      if (id === 'teacher-gen-mouniir-christopher') return 'Mounir, Christopher';
      if (id === 'teacher-gen-burnie-narayani') return 'burnie, Narayani';
      if (id === 'teacher-gen-adam-anjali') return 'Adam, Anjali';
      if (id === 'teacher-gen-ulrich-nebel') return 'Ulrich';
      if (id === 'teacher-gen-harishakti') return 'Harishakti';
      if (id === 'teacher-guest-1790942064335' || id === 'teacher-guest-1790942126763') return 'Sathyam Bad Meinberg';
      const found = teachers.find(t => 
        t.id === id || 
        (id.includes('tanja') && (t.id.includes('tanja') || t.name.toLowerCase().includes('tanja'))) || 
        (id.includes('swantje') && (t.id.includes('swantje') || t.name.toLowerCase().includes('swantje'))) || 
        (id.includes('gopala') && (t.id.includes('gopala') || t.name.toLowerCase().includes('gopala'))) || 
        ((id.includes('krishnajyoti') || id === 'teacher-guest-1791727410561') && (t.id.includes('krishnajyoti') || t.name.toLowerCase().includes('krishnajyoti'))) ||
        id === 'teacher-guest-1789207307944'
      );
      if (found) return found.name;
      if (id.toLowerCase().includes('tanja')) return 'Tanja';
      if (id.toLowerCase().includes('swantje')) return 'Swantje';
      if (id.toLowerCase().includes('gopala') || id === 'teacher-guest-1789207307944') return 'Gopala';
      if (id.toLowerCase().includes('krishnajyoti') || id === 'teacher-guest-1791727410561') return 'Krishnajyoti';
      
      if (id.startsWith('teacher-')) {
        let readableName = id.replace('teacher-custom-', '').replace('teacher-gen-', '').replace('teacher-guest-', '').replace('teacher-karma-', '').replace('teacher-', '');
        readableName = readableName.replace(/-?\d+$/, '');
        if (!readableName.trim()) {
          const matchCourse = courses.find(c => c.teacherId === id && (c as any).teacherName);
          if (matchCourse && (matchCourse as any).teacherName) return (matchCourse as any).teacherName;
          return 'Gast Lehrer';
        }
        return readableName.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
      }
      return id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    });
    return names.join(', ');
  }

  // Get filtered courses for a specific day column (Start-Freitag .. End-Freitag) and hour
  function getFilteredCoursesForDayAndHour(
    day: { dayIndex: number; value: number; isEndFriday: boolean },
    hour: number
  ): AdminDisplaySlot[] {
    const regularSource = day.isEndFriday ? endFridayCourses : courses.filter(c => c.dayOfWeek === day.value);
    const seminarSource = selectedFilterTeacherObj
      ? selectedTeacherSeminarSlots.filter(s =>
          day.isEndFriday
            ? s.isEndFriday === true
            : (!s.isEndFriday && s.dayOfWeek === day.value)
        )
      : [];

    return [...regularSource, ...seminarSource]
      .filter(c => {
        const startHour = getEffectiveGridHour(c);
        return startHour === hour;
      })
      .filter(c => selectedRoomFilter === 'all' || c.roomId === selectedRoomFilter)
      .filter(c => selectedTeacherFilter === 'all' || isTeacherVisibleForCourse(c, selectedTeacherFilter))
      .filter(c => !showOnlyAgreedSlots || ((c as any).isSeminarSlot !== true && (c as Course).isFixedAgreement))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  // Keep state updated on planId transitions
  $effect(() => {
    const _ = planId;
    untrack(() => {
      loadData();
    });
  });

  function resolveOrBuildPlanForWeekCode(weekCode: string): WeekPlan | null {
    if (!weekCode) return null;
    let foundPlan = weekPlans.find(p => p.targetWeekCode === weekCode && p.status === 'approved')
                 || weekPlans.find(p => p.targetWeekCode === weekCode);

    if (!foundPlan) {
      const template = weekPlans.find(p => p.id === 'plan-template-1') || weekPlans[0];
      foundPlan = {
        ...template,
        id: `plan-blank-${weekCode}`,
        targetWeekCode: weekCode,
        courses: template ? template.courses
          .filter(c => {
            if (weekCode === '2026-W44' && c.dayOfWeek === 6) return false;
            const isPranayama = c.name.toLowerCase().includes('pranayama') || c.style.toLowerCase().includes('pranayama');
            if (isPranayama) {
              const courseDate = getLocalDateForDay(weekCode, c.dayOfWeek);
              if (isDateInYlaRange(courseDate)) return false;
            }
            return true;
          })
          .map((c, idx) => {
            const courseDate = getLocalDateForDay(weekCode, c.dayOfWeek);
            const inYla = isDateInYlaRange(courseDate);
            const nameLower = c.name.toLowerCase();
            let roomId = c.roomId;
            if (inYla) {
              const isAfterYlaEnd = courseDate === '2026-09-27' && c.startTime >= '16:30';
              if (!isAfterYlaEnd) {
                if (nameLower.includes('anfänger')) roomId = 'room-4';
                else if (nameLower.includes('mittelstufe')) roomId = 'room-3';
              }
            }
            const courseId = c.id.includes(weekCode) ? c.id : `course-${weekCode}-${c.id || idx}`;
            return { ...c, id: courseId, roomId, teacherId: null, isAiPlanned: false, status: 'draft' };
          }) : []
      };

      if (weekCode === '2026-W44') {
        for (const openDayCourse of OPEN_DAY_2026_W44_SATURDAY_COURSES) {
          foundPlan.courses.push({ ...openDayCourse });
        }
      }

      const schulungenForWeek = SPECIAL_SCHULUNG_COURSES.filter(s => s.targetWeekCode === weekCode);
      for (const s of schulungenForWeek) {
        foundPlan.courses.push({
          id: `course-${s.targetWeekCode}-schulung-${s.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          name: s.name,
          style: s.style,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          roomId: s.roomId,
          teacherId: null,
          isAiPlanned: false,
          status: 'draft'
        });
      }
      foundPlan.courses.sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        return a.startTime.localeCompare(b.startTime);
      });
      // Automatically adapt rooms of newly built blank week plans to active seminars (including rooms set in Kommende Seminare)
      adjustRoomsForRules(foundPlan.courses, teachers, weekCode);
    }

    const syncedFixed = syncCanonicalFixedSlotsToPlan(foundPlan, weekPlans);
    if (syncedFixed && db.getWeekPlan(foundPlan.id)) {
      db.updateWeekPlan(foundPlan);
    }
    return foundPlan;
  }

  function filterPlanCoursesForDisplay(planCourses: Course[], weekCode: string): Course[] {
    return planCourses.filter(c => {
      if (c.isManuallyEdited) return true;
      const isPranayama = c.name.toLowerCase().includes('pranayama') || c.style.toLowerCase().includes('pranayama');
      if (isPranayama) {
        const courseDate = getLocalDateForDay(weekCode, c.dayOfWeek);
        if (isDateInYlaRange(courseDate)) return false;
      }
      return true;
    });
  }

  function loadData() {
    weekPlans = db.getWeekPlans();
    teachers = db.getTeachers();
    rooms = db.getRooms();
    registeredSeminars = db.getSeminars();
    cachedAbsences = [...db.getSevafrei(), ...EXCEL_ABSENCES];
    
    if (planId) {
      const explicitPlan = db.getWeekPlan(planId) || null;
      if (explicitPlan) {
        const syncedFixed = syncCanonicalFixedSlotsToPlan(explicitPlan, weekPlans);
        if (syncedFixed) db.updateWeekPlan(explicitPlan);
      }
      currentPlan = explicitPlan;
    } else {
      const monday = getMondayOfCurrentWeek();
      const weekCode = getWeekCode(monday);
      currentPlan = resolveOrBuildPlanForWeekCode(weekCode);
    }
    
    if (currentPlan) {
      const weekCode = currentPlan.targetWeekCode || getWeekCode(getMondayOfCurrentWeek());
      courses = filterPlanCoursesForDisplay(currentPlan.courses, weekCode);

      if (currentPlan.targetWeekCode) {
        const followingWeekCode = getNextWeekCode(currentPlan.targetWeekCode);
        nextPlan = resolveOrBuildPlanForWeekCode(followingWeekCode);
        endFridayCourses = nextPlan
          ? filterPlanCoursesForDisplay(nextPlan.courses, followingWeekCode).filter(c => c.dayOfWeek === 5)
          : [];
      } else {
        nextPlan = null;
        endFridayCourses = courses.filter(c => c.dayOfWeek === 5);
      }
    } else {
      courses = [];
      nextPlan = null;
      endFridayCourses = [];
    }
    
    // Set default room for form
    if (rooms.length > 0 && !formRoomId) {
      formRoomId = rooms[0].id;
    }
  }

  function createBlankWeek() {
    const name = prompt('Name für die neue Blankowoche (z. B. Blankowoche Sommer 2026):');
    if (!name) return;
    
    const newPlan: WeekPlan = {
      id: 'plan-' + Date.now(),
      name,
      status: 'blanko',
      courses: db.getCourses('plan-template-1').map(c => ({
        ...c,
        id: 'course-' + Math.random().toString(36).substr(2, 9),
        teacherId: null,
        isAiPlanned: false,
        status: 'draft'
      })),
      createdAt: new Date().toISOString()
    };
    
    db.addWeekPlan(newPlan);
    loadData();
    
    goto(appPath(`/ai-planning?planId=${newPlan.id}`));
  }

  function selectPlan(plan: WeekPlan) {
    if (plan.status === 'approved') {
      goto(appPath(`/schedule?planId=${plan.id}`));
    } else {
      goto(appPath(`/ai-planning?planId=${plan.id}`));
    }
  }

  // Check conflicts for a course displayed in the list (supports both main week and End-Freitag,
  // including room & Seminarleiter conflicts from Kommende Seminare even on unassigned or custom-teacher slots)
  function getCourseConflicts(course: Course, isEndFriday: boolean = false): ConflictMessage[] {
    // Subscribe reactively to seminar changes & upcoming overrides
    const currentSeminars = registeredSeminars;
    void upcomingOverrides;

    const targetCourses = (isEndFriday && nextPlan) ? (nextPlan.courses || endFridayCourses) : courses;
    const targetSeminarLeaders = (isEndFriday && nextPlan) ? (nextPlan.seminarLeaderIds || []) : (currentPlan?.seminarLeaderIds || []);
    const targetWeekCode = (isEndFriday && nextPlan) ? nextPlan.targetWeekCode : currentPlan?.targetWeekCode;

    const teacher = course.teacherId ? teachers.find(t => t.id === course.teacherId) : undefined;
    if (teacher) {
      return validateAssignment(teacher, course, targetCourses, targetSeminarLeaders, targetWeekCode, teachers, cachedAbsences);
    }

    const conflicts: ConflictMessage[] = validateRoomRules(course, targetCourses, teachers, targetWeekCode);
    const customName = (course.teacherName || '').trim();
    if (
      customName &&
      customName !== '! YL #' &&
      customName !== 'Offen' &&
      customName !== 'Unbesetzt' &&
      targetWeekCode
    ) {
      const semConflict = getSeminarConflictForTeacher(
        customName,
        course.dayOfWeek,
        course.startTime,
        course.endTime,
        targetWeekCode,
        course.name,
        course.teacherId || undefined,
        false,
        currentSeminars
      );
      if (semConflict) {
        conflicts.push({
          type: 'hard',
          message: `${customName} ist zeitgleich im Seminar „${semConflict.seminarShortTitle}“ („${semConflict.slotTitle}“ von ${semConflict.timeRange}) eingeteilt und steht im Wochenplan nicht zur Verfügung.`
        });
      }
    }
    return conflicts;
  }

  interface WeekSeminarConflictEntry {
    course: Course;
    isEndFriday: boolean;
    dayLabel: string;
    message: string;
    isRoomConflict: boolean;
  }

  let weekSeminarConflicts = $derived.by<WeekSeminarConflictEntry[]>(() => {
    void registeredSeminars;
    void upcomingOverrides;
    const items: WeekSeminarConflictEntry[] = [];
    const dowLabels: Record<number, string> = { 0: 'So.', 1: 'Mo.', 2: 'Di.', 3: 'Mi.', 4: 'Do.', 5: 'Fr.', 6: 'Sa.' };

    const inspectList = (list: Course[], isEndFr: boolean) => {
      for (const c of list) {
        if (isBuffetSlot(c)) continue;
        const hardSemConflicts = getCourseConflicts(c, isEndFr).filter(
          (msg) => msg.type === 'hard' && msg.message.toLowerCase().includes('seminar')
        );
        for (const hc of hardSemConflicts) {
          items.push({
            course: c,
            isEndFriday: isEndFr,
            dayLabel: isEndFr ? 'End-Fr.' : (dowLabels[c.dayOfWeek] || ''),
            message: hc.message,
            isRoomConflict: hc.message.toLowerCase().includes('raumkonflikt')
          });
        }
      }
    };

    inspectList(courses, false);
    inspectList(endFridayCourses, true);
    return items;
  });

  function autoResolveSeminarRoomConflicts() {
    let adjustedCount = 0;

    const adjustPlan = (plan: WeekPlan | null) => {
      if (!plan || !plan.targetWeekCode) return;
      const cloned: WeekPlan = JSON.parse(JSON.stringify(plan));
      const beforeRooms = new Map(cloned.courses.map((c) => [c.id, c.roomId]));
      adjustRoomsForRules(cloned.courses, teachers, cloned.targetWeekCode);
      let planChanged = false;
      for (const c of cloned.courses) {
        if (beforeRooms.get(c.id) !== c.roomId) {
          c.isManuallyEdited = true;
          c.lastEditedAt = new Date().toISOString();
          adjustedCount++;
          planChanged = true;
        }
      }
      if (planChanged) {
        cloned.hasManualEdits = true;
        cloned.lastEditedAt = new Date().toISOString();
        if (db.getWeekPlan(cloned.id)) {
          db.updateWeekPlan(cloned);
        } else {
          db.addWeekPlan(cloned);
        }
      }
    };

    if (weekSeminarConflicts.some((item) => item.isRoomConflict && !item.isEndFriday)) {
      adjustPlan(currentPlan);
    }
    if (weekSeminarConflicts.some((item) => item.isRoomConflict && item.isEndFriday)) {
      adjustPlan(nextPlan);
    }

    loadData();
    if (adjustedCount > 0) {
      syncFeedback = `✅ ${adjustedCount} ${adjustedCount === 1 ? 'Kursraum wurde' : 'Kursräume wurden'} automatisch auf freie Ausweichräume ohne Seminar-Überschneidung umgestellt.`;
      setTimeout(() => { syncFeedback = null; }, 5000);
    } else {
      syncFeedback = 'ℹ️ Für die verbleibenden Raumkonflikte wurde kein freier Ausweichraum gefunden — bitte Raum manuell prüfen.';
      setTimeout(() => { syncFeedback = null; }, 5000);
    }
  }

  // Reactively validate the form selection (both teacher & seminar room conflicts)
  $effect(() => {
    const currentSeminars = registeredSeminars;
    void upcomingOverrides;

    // Create a temporary mock course matching form inputs to validate
    const tempCourse: Course = {
      id: editingCourse?.id || 'temp',
      name: formName,
      style: formStyle,
      dayOfWeek: Number(formDayOfWeek),
      startTime: formStartTime,
      endTime: formEndTime,
      roomId: formRoomId,
      teacherId: formTeacherId,
      teacherName: formCustomTeacherName.trim() || undefined,
      isAiPlanned: false,
      status: 'draft'
    };

    const targetCourses = (formIsEndFriday && nextPlan) ? (nextPlan.courses || endFridayCourses) : courses;
    const targetSeminarLeaders = (formIsEndFriday && nextPlan) ? (nextPlan.seminarLeaderIds || []) : (currentPlan?.seminarLeaderIds || []);
    const targetWeekCode = (formIsEndFriday && nextPlan) ? nextPlan.targetWeekCode : currentPlan?.targetWeekCode;

    const selectedTeacher = formTeacherId ? teachers.find(t => t.id === formTeacherId) : undefined;
    if (selectedTeacher) {
      activeConflicts = validateAssignment(selectedTeacher, tempCourse, targetCourses, targetSeminarLeaders, targetWeekCode, teachers, cachedAbsences);
      return;
    }

    const combined: ConflictMessage[] = validateRoomRules(tempCourse, targetCourses, teachers, targetWeekCode);
    const customTrimmed = formCustomTeacherName.trim();
    if (
      customTrimmed &&
      customTrimmed !== '! YL #' &&
      customTrimmed !== 'Offen' &&
      customTrimmed !== 'Unbesetzt' &&
      targetWeekCode
    ) {
      const semConflict = getSeminarConflictForTeacher(
        customTrimmed,
        tempCourse.dayOfWeek,
        tempCourse.startTime,
        tempCourse.endTime,
        targetWeekCode,
        tempCourse.name,
        undefined,
        false,
        currentSeminars
      );
      if (semConflict) {
        combined.push({
          type: 'hard',
          message: `${customTrimmed} ist zeitgleich im Seminar „${semConflict.seminarShortTitle}“ („${semConflict.slotTitle}“ von ${semConflict.timeRange}) eingeteilt und steht im Wochenplan nicht zur Verfügung.`
        });
      }
    }
    activeConflicts = combined;
  });

  function toggleSeminarLeader(teacherId: string) {
    if (!currentPlan) return;
    const latestPlan = db.getWeekPlan(currentPlan.id) || currentPlan;
    const currentLeaders = latestPlan.seminarLeaderIds || [];
    if (currentLeaders.includes(teacherId)) {
      latestPlan.seminarLeaderIds = currentLeaders.filter(id => id !== teacherId);
    } else {
      latestPlan.seminarLeaderIds = [...currentLeaders, teacherId];
    }
    latestPlan.hasManualEdits = true;
    latestPlan.lastEditedAt = new Date().toISOString();
    db.updateWeekPlan(latestPlan);
    loadData();
  }

  function getDefaultCourseTimesForHour(hour?: number): { start: string; end: string } {
    if (hour === undefined || Number.isNaN(hour)) {
      return { start: '09:00', end: '10:30' };
    }
    const clampedHour = Math.max(0, Math.min(23, Math.floor(hour)));
    const start = `${String(clampedHour).padStart(2, '0')}:00`;
    if (clampedHour >= 23) {
      return { start, end: '23:45' };
    }
    if (clampedHour === 6 || clampedHour === 7 || clampedHour === 20 || clampedHour === 21 || clampedHour === 22) {
      return { start, end: `${String(clampedHour + 1).padStart(2, '0')}:00` };
    }
    return { start, end: `${String(clampedHour + 1).padStart(2, '0')}:30` };
  }

  function openAddModal(prefill?: { dayIndex?: number; hour?: number }) {
    editingCourse = null;
    editingCourseIsEndFriday = false;
    const times = getDefaultCourseTimesForHour(prefill?.hour);
    formName = '';
    formStyle = 'Hatha';
    formDayIndex = prefill?.dayIndex ?? 3; // Default: Montag
    formStartTime = times.start;
    formEndTime = times.end;
    formRoomId = (selectedRoomFilter !== 'all' && rooms.some(r => r.id === selectedRoomFilter))
      ? selectedRoomFilter
      : (rooms[0]?.id || '');
    formTeacherId = null;
    formCustomTeacherName = '';
    formIsFixedAgreement = false;
    formAgreedTeacherId = null;
    formAgreementNotes = '';
    showAllSuggestions = false;
    showUnavailableSuggestions = false;
    isModalOpen = true;
  }

  function openEditModal(course: Course, isEndFriday: boolean = false) {
    editingCourse = course;
    editingCourseIsEndFriday = isEndFriday;
    formName = course.name;
    formStyle = YOGA_STYLES.includes(course.style) ? course.style : 'Sonstiges';
    formDayIndex = isEndFriday
      ? 7
      : (DAYS.find(d => !d.isEndFriday && d.value === course.dayOfWeek)?.dayIndex ?? 0);
    formStartTime = course.startTime;
    formEndTime = course.endTime;
    const validRoom = rooms.find(r => r.id === course.roomId || r.name.toLowerCase() === (course.roomId || '').toLowerCase());
    formRoomId = validRoom ? validRoom.id : (course.roomId || rooms[0]?.id || 'room-2');
    const isPlaceholderTeacher =
      course.teacherId === 'teacher-gen-yl' &&
      (!course.teacherName || course.teacherName === '! YL #' || course.teacherName === 'Offen' || course.teacherName === 'Unbesetzt');
    formTeacherId = isPlaceholderTeacher ? null : course.teacherId;
    const foundT = formTeacherId ? teachers.find(t => t.id === formTeacherId) : null;
    formCustomTeacherName = isPlaceholderTeacher
      ? ''
      : ((course.teacherName && course.teacherName !== '! YL #' && course.teacherName !== 'Offen' && course.teacherName !== 'Unbesetzt')
          ? course.teacherName
          : (foundT ? foundT.name : (formTeacherId ? getTeacherDisplayName(formTeacherId, course.teacherName) : '')));
    formIsFixedAgreement = course.isFixedAgreement || false;
    formAgreedTeacherId = course.isFixedAgreement
      ? (course.agreedTeacherId || formTeacherId || null)
      : (formTeacherId || null);
    formAgreementNotes = course.agreementNotes || '';
    showAllSuggestions = false;
    showUnavailableSuggestions = false;
    isModalOpen = true;
  }

  function saveCourseDirectly(courseData: Course, isEndFriday: boolean = false) {
    const targetPlan = (isEndFriday && nextPlan) ? nextPlan : currentPlan;
    const sourceCourses = (isEndFriday && nextPlan) ? endFridayCourses : courses;
    const existingInPlan = sourceCourses.find(c => c.id === courseData.id);
    const prevSnapshot: Course | null = existingInPlan ? { ...existingInPlan } : null;
    const nowIso = new Date().toISOString();
    const agreedId = courseData.isFixedAgreement
      ? (courseData.agreedTeacherId || courseData.teacherId || null)
      : null;
    const agreedTeacher = agreedId ? teachers.find(t => t.id === agreedId) : null;
    const stampedCourse: Course = {
      ...courseData,
      agreedTeacherId: agreedId,
      agreedTeacherName: courseData.isFixedAgreement ? (agreedTeacher?.name || courseData.agreedTeacherName || courseData.teacherName) : undefined,
      isManuallyEdited: true,
      isAiPlanned: false,
      lastEditedAt: nowIso
    };
    const wasPlanApproved = isPlanApproved(targetPlan);
    if (targetPlan) {
      db.upsertCourseInWeekPlan(targetPlan.targetWeekCode || targetPlan.id, stampedCourse, targetPlan);
      propagateFixedAgreementAcrossPlans(stampedCourse, targetPlan.id);
    } else {
      db.updateCourse(stampedCourse);
    }
    loadData();
    if (wasPlanApproved && targetPlan) {
      const editProposals = buildManualEditProposals(targetPlan, prevSnapshot, stampedCourse, teachers, rooms);
      if (editProposals.length > 0) {
        openWhatsAppModalWithItems(editProposals, 'edit_on_approved');
      }
    }
  }

  function toggleFixedAgreement(course: Course, e: MouseEvent, isEndFriday: boolean = false) {
    e.stopPropagation();
    const nextFixed = !course.isFixedAgreement;
    const agreedId = nextFixed ? (course.agreedTeacherId || course.teacherId || null) : null;
    const agreedTeacher = agreedId ? teachers.find(t => t.id === agreedId) : null;
    const updatedCourse: Course = {
      ...course,
      isFixedAgreement: nextFixed,
      fixedAgreementRemoved: !nextFixed,
      agreedTeacherId: agreedId,
      agreedTeacherName: nextFixed ? (agreedTeacher?.name || course.agreedTeacherName || course.teacherName) : undefined,
      isManuallyEdited: true
    };
    saveCourseDirectly(updatedCourse, isEndFriday);
  }

  function openQuickNoteModal(course: Course, e: MouseEvent, isEndFriday: boolean = false) {
    e.stopPropagation();
    quickNoteCourse = course;
    quickNoteIsEndFriday = isEndFriday;
    quickNoteText = course.agreementNotes || '';
    isQuickNoteModalOpen = true;
  }

  function saveQuickNote() {
    if (!quickNoteCourse) return;
    const agreedId = quickNoteCourse.agreedTeacherId || quickNoteCourse.teacherId || null;
    const agreedTeacher = agreedId ? teachers.find(t => t.id === agreedId) : null;
    const updatedCourse: Course = {
      ...quickNoteCourse,
      isFixedAgreement: true,
      fixedAgreementRemoved: false,
      agreedTeacherId: agreedId,
      agreedTeacherName: agreedTeacher?.name || quickNoteCourse.agreedTeacherName || quickNoteCourse.teacherName,
      agreementNotes: quickNoteText.trim() ? quickNoteText.trim() : undefined,
      isManuallyEdited: true
    };
    saveCourseDirectly(updatedCourse, quickNoteIsEndFriday);
    isQuickNoteModalOpen = false;
    quickNoteCourse = null;
  }

  function handleSave() {
    formName = formName.trim();
    if (!formName) return alert('Bitte Kursnamen eingeben');
    if (!formRoomId) {
      formRoomId = editingCourse?.roomId || rooms[0]?.id || 'room-2';
    }
    if (formStartTime >= formEndTime) return alert('Endzeit muss nach Startzeit liegen');

    // Prompt for hard conflicts when assigning/changing teacher, room, day, or time
    const teacherRoomOrTimeChanged =
      !editingCourse ||
      formTeacherId !== editingCourse.teacherId ||
      formCustomTeacherName.trim() !== (editingCourse.teacherName || '').trim() ||
      formRoomId !== editingCourse.roomId ||
      Number(formDayOfWeek) !== editingCourse.dayOfWeek ||
      formIsEndFriday !== editingCourseIsEndFriday ||
      formStartTime !== editingCourse.startTime ||
      formEndTime !== editingCourse.endTime;

    const hardConflicts = activeConflicts.filter(c => c.type === 'hard');
    if (hardConflicts.length > 0 && teacherRoomOrTimeChanged) {
      const reasons = hardConflicts.map(c => '- ' + c.message).join('\n');
      const proceed = confirm(
        'Achtung: Es gibt harte Konflikte bei dieser Zuweisung:\n' +
        reasons + '\n\n' +
        'Möchtest du diese Änderung trotzdem speichern?'
      );
      if (!proceed) return;
    }

    const isBuffetForm = formStyle.toLowerCase() === 'buffet' || formName.toLowerCase().includes('vollwert-buffet') || formName.toLowerCase().includes('vollwertbuffet');
    const customNameTrimmed = formCustomTeacherName.trim();
    const isValidCustomName = customNameTrimmed && customNameTrimmed !== '! YL #' && customNameTrimmed !== 'Offen' && customNameTrimmed !== 'Unbesetzt';

    let finalTeacherId: string | null = isBuffetForm ? null : (formTeacherId === 'teacher-gen-yl' ? null : formTeacherId);
    const selectedTeacher = finalTeacherId ? teachers.find(t => t.id === finalTeacherId) : null;

    if (!isBuffetForm) {
      if (isValidCustomName) {
        const matchedExact = teachers.find(t => t.name.trim().toLowerCase() === customNameTrimmed.toLowerCase());
        if (matchedExact) {
          finalTeacherId = matchedExact.id;
        } else if (customNameTrimmed.includes(',')) {
          const parts = customNameTrimmed.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
          const matchedFirst = teachers.find(t => parts.includes(t.name.trim().toLowerCase()));
          finalTeacherId = matchedFirst ? matchedFirst.id : `teacher-custom-${customNameTrimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        } else if (!selectedTeacher || selectedTeacher.name.trim().toLowerCase() !== customNameTrimmed.toLowerCase()) {
          finalTeacherId = `teacher-custom-${customNameTrimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        }
      } else if (!selectedTeacher) {
        finalTeacherId = null;
      }
    }

    const finalTeacherName: string | undefined = isBuffetForm
      ? undefined
      : (isValidCustomName ? customNameTrimmed : (selectedTeacher ? selectedTeacher.name : undefined));

    const effectiveAgreedId = formIsFixedAgreement
      ? (formAgreedTeacherId || editingCourse?.agreedTeacherId || finalTeacherId || null)
      : null;
    const agreedTeacherObj = effectiveAgreedId ? teachers.find(t => t.id === effectiveAgreedId) : null;

    const targetPlan = (formIsEndFriday && nextPlan) ? nextPlan : currentPlan;
    const originPlan = (editingCourseIsEndFriday && nextPlan) ? nextPlan : currentPlan;
    const prevSnapshot: Course | null = editingCourse ? { ...editingCourse } : null;
    const nowIso = new Date().toISOString();
    const wasPlanApproved = isPlanApproved(targetPlan);
    const courseData: Course = {
      id: editingCourse?.id || 'course-' + Date.now(),
      name: formName,
      style: formStyle,
      dayOfWeek: Number(formDayOfWeek),
      startTime: formStartTime,
      endTime: formEndTime,
      roomId: formRoomId,
      teacherId: finalTeacherId,
      teacherName: finalTeacherName,
      isAiPlanned: false,
      isManuallyEdited: true,
      lastEditedAt: nowIso,
      status: wasPlanApproved ? 'approved' : (editingCourse?.status || 'draft'),
      isFixedAgreement: formIsFixedAgreement,
      fixedAgreementRemoved: formIsFixedAgreement
        ? false
        : (editingCourse?.isFixedAgreement ? true : editingCourse?.fixedAgreementRemoved),
      agreedTeacherId: effectiveAgreedId,
      agreedTeacherName: formIsFixedAgreement
        ? (agreedTeacherObj?.name || editingCourse?.agreedTeacherName || finalTeacherName)
        : undefined,
      agreementNotes: formAgreementNotes ? formAgreementNotes.trim() : undefined
    };

    if (editingCourse && originPlan && targetPlan && originPlan.id !== targetPlan.id) {
      db.removeCourseFromWeekPlan(originPlan.targetWeekCode || originPlan.id, editingCourse.id, originPlan);
    }

    if (targetPlan) {
      db.upsertCourseInWeekPlan(targetPlan.targetWeekCode || targetPlan.id, courseData, targetPlan);
      if (courseData.isFixedAgreement || editingCourse?.isFixedAgreement) {
        propagateFixedAgreementAcrossPlans(courseData, targetPlan.id);
      }
    } else {
      if (editingCourse) {
        db.updateCourse(courseData);
      } else {
        db.addCourse(courseData);
      }
    }

    isModalOpen = false;
    loadData();
    if (wasPlanApproved && targetPlan) {
      const editProposals = buildManualEditProposals(targetPlan, prevSnapshot, courseData, teachers, rooms);
      if (editProposals.length > 0) {
        openWhatsAppModalWithItems(editProposals, 'edit_on_approved');
      }
    }
  }

  function handleDelete(id: string) {
    if (confirm('Möchten Sie diesen Kurs wirklich löschen?')) {
      const targetPlan = (editingCourseIsEndFriday && nextPlan) ? nextPlan : currentPlan;
      const sourceCourses = (editingCourseIsEndFriday && nextPlan) ? endFridayCourses : courses;
      const existingToDelete = sourceCourses.find(c => c.id === id);
      const deletedSnapshot: Course | null = existingToDelete ? { ...existingToDelete } : null;
      const wasPlanApproved = isPlanApproved(targetPlan);
      if (targetPlan) {
        db.removeCourseFromWeekPlan(targetPlan.targetWeekCode || targetPlan.id, id, targetPlan);
      } else {
        db.deleteCourse(id);
      }
      isModalOpen = false;
      loadData();
      if (wasPlanApproved && targetPlan && deletedSnapshot) {
        const editProposals = buildManualEditProposals(targetPlan, deletedSnapshot, null, teachers, rooms);
        if (editProposals.length > 0) {
          openWhatsAppModalWithItems(editProposals, 'edit_on_approved');
        }
      }
    }
  }

  // Get courses filtered by selections
  function getFilteredCourses(day: number, isEndFriday: boolean = false): Course[] {
    const source = isEndFriday ? endFridayCourses : courses.filter(c => c.dayOfWeek === day);
    return source
      .filter(c => selectedRoomFilter === 'all' || c.roomId === selectedRoomFilter)
      .filter(c => selectedTeacherFilter === 'all' || isTeacherVisibleForCourse(c, selectedTeacherFilter))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }
  function getCourseDateForForm(): string {
    const weekCode = currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek());
    return getLocalDateForDay(weekCode, Number(formDayOfWeek), formIsEndFriday);
  }

  function formatStayLabel(t: Teacher): string {
    if (!t.stayStartDate && !t.stayEndDate) return 'Im Haus';
    if (t.stayStartDate && t.stayEndDate) {
      const s = t.stayStartDate.split('-');
      const e = t.stayEndDate.split('-');
      return `${s[2]}.${s[1]}. - ${e[2]}.${e[1]}.`;
    }
    if (t.stayEndDate) {
      const e = t.stayEndDate.split('-');
      return `bis ${e[2]}.${e[1]}.`;
    }
    return '';
  }

  function isTeacherInHouseForCourse(t: Teacher): boolean {
    if (t.roleType === 'sevaka') return true;
    const courseDate = getCourseDateForForm();
    if (t.stayStartDate && courseDate < t.stayStartDate) return false;
    if (t.stayEndDate && courseDate > t.stayEndDate) return false;
    return true;
  }

  function getActiveKarmaInHouseForCourse(): Teacher[] {
    return teachers.filter(t => (t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate) && isTeacherInHouseForCourse(t));
  }

  function getOtherKarmaGuestsForCourse(): Teacher[] {
    return teachers.filter(t => (t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate) && !isTeacherInHouseForCourse(t));
  }

  function openWhatsAppModalWithItems(
    items: TeacherDeviation[],
    trigger: 'approval' | 'edit_on_approved' | 'manual'
  ) {
    whatsappModalTrigger = trigger;
    whatsappModalItems = items;
    const msgDrafts: Record<string, string> = {};
    const phoneDrafts: Record<string, string> = {};
    const expanded: Record<string, boolean> = {};
    const selected: string[] = [];

    for (const d of items) {
      msgDrafts[d.teacher.id] = d.messageText;
      phoneDrafts[d.teacher.id] = d.teacher.phone || '';
      expanded[d.teacher.id] = true;
      // On initial week approval ("approval") or single manual edit ("edit_on_approved"), select all proposed persons directly
      if (trigger === 'approval' || trigger === 'edit_on_approved' || !d.alreadyNotified) {
        selected.push(d.teacher.id);
      }
    }
    if (selected.length === 0 && items.length > 0) {
      selected.push(...items.map(d => d.teacher.id));
    }

    whatsappMessageDrafts = msgDrafts;
    whatsappPhoneDrafts = phoneDrafts;
    whatsappExpandedIds = expanded;
    whatsappSelectedIds = selected;
    whatsappFeedback = {};
    isWhatsAppModalOpen = true;
  }

  function openWhatsAppModal(trigger: 'approval' | 'edit_on_approved' | 'manual' = 'manual') {
    const devs = detectDeviationsForPlan(currentPlan, teachers, rooms, weekPlans);
    openWhatsAppModalWithItems(devs, trigger);
  }

  async function ensureTeacherPhoneSaved(teacherId: string): Promise<string> {
    const draftPhone = (whatsappPhoneDrafts[teacherId] || '').trim();
    const found = teachers.find(t => t.id === teacherId);
    if (found && draftPhone && draftPhone !== (found.phone || '').trim()) {
      const updatedTeacher: Teacher = { ...found, phone: draftPhone };
      await db.updateTeacherAsync(updatedTeacher);
      teachers = db.getTeachers();
    }
    return draftPhone || found?.phone || '';
  }

  function markItemDoneInModalState(teacherId: string) {
    whatsappModalItems = whatsappModalItems.map(item =>
      item.teacher.id === teacherId ? { ...item, alreadyNotified: true } : item
    );
  }

  async function handleWhatsAppLinkSend(dev: TeacherDeviation) {
    const phone = await ensureTeacherPhoneSaved(dev.teacher.id);
    const text = whatsappMessageDrafts[dev.teacher.id] || dev.messageText;
    const url = buildWhatsAppDeepLink(phone, text);
    window.open(url, '_blank', 'noopener,noreferrer');

    if (currentPlan) {
      markTeacherDeviationNotified(currentPlan.id, dev.teacher.id, dev.signature);
      loadData();
    }
    markItemDoneInModalState(dev.teacher.id);
    whatsappFeedback = {
      ...whatsappFeedback,
      [dev.teacher.id]: { type: 'ok', text: 'WhatsApp geöffnet & als benachrichtigt markiert' }
    };
  }

  async function handleWhatsAppApiSend(dev: TeacherDeviation): Promise<boolean> {
    const phone = await ensureTeacherPhoneSaved(dev.teacher.id);
    const text = whatsappMessageDrafts[dev.teacher.id] || dev.messageText;
    whatsappSendingIds = { ...whatsappSendingIds, [dev.teacher.id]: true };
    try {
      const result = await sendWhatsAppViaServerApi(phone, text);
      if (result.success) {
        if (currentPlan) {
          markTeacherDeviationNotified(currentPlan.id, dev.teacher.id, dev.signature);
          loadData();
        }
        markItemDoneInModalState(dev.teacher.id);
        whatsappFeedback = {
          ...whatsappFeedback,
          [dev.teacher.id]: { type: 'ok', text: 'Erfolgreich automatisch per WhatsApp-API gesendet!' }
        };
        return true;
      } else {
        whatsappFeedback = {
          ...whatsappFeedback,
          [dev.teacher.id]: { type: 'err', text: result.error || 'Fehler beim API-Versand' }
        };
        return false;
      }
    } finally {
      whatsappSendingIds = { ...whatsappSendingIds, [dev.teacher.id]: false };
    }
  }

  async function handleWhatsAppBatchApiSend() {
    if (whatsappBatchSending) return;
    whatsappBatchSending = true;
    try {
      for (const dev of activeWhatsAppItems) {
        if (whatsappSelectedIds.includes(dev.teacher.id)) {
          await handleWhatsAppApiSend(dev);
        }
      }
    } finally {
      whatsappBatchSending = false;
    }
  }

  function handleMarkDeviationDone(dev: TeacherDeviation) {
    if (!currentPlan) return;
    markTeacherDeviationNotified(currentPlan.id, dev.teacher.id, dev.signature);
    loadData();
    markItemDoneInModalState(dev.teacher.id);
    whatsappFeedback = {
      ...whatsappFeedback,
      [dev.teacher.id]: { type: 'ok', text: 'Als bereits informiert markiert' }
    };
  }

  function handleMarkAllDeviationsDone() {
    if (!currentPlan) return;
    for (const dev of activeWhatsAppItems) {
      markTeacherDeviationNotified(currentPlan.id, dev.teacher.id, dev.signature);
    }
    loadData();
    isWhatsAppModalOpen = false;
  }

  async function copyWhatsAppMessage(teacherId: string, fallbackText: string) {
    const text = whatsappMessageDrafts[teacherId] || fallbackText;
    try {
      await navigator.clipboard.writeText(text);
      whatsappFeedback = {
        ...whatsappFeedback,
        [teacherId]: { type: 'ok', text: 'Nachrichtentext in die Zwischenablage kopiert!' }
      };
    } catch {
      // ignore
    }
  }

  function toggleWhatsAppSelection(teacherId: string) {
    if (whatsappSelectedIds.includes(teacherId)) {
      whatsappSelectedIds = whatsappSelectedIds.filter(id => id !== teacherId);
    } else {
      whatsappSelectedIds = [...whatsappSelectedIds, teacherId];
    }
  }

  function toggleWhatsAppPreviewExpand(teacherId: string) {
    whatsappExpandedIds = {
      ...whatsappExpandedIds,
      [teacherId]: !whatsappExpandedIds[teacherId]
    };
  }

  function isPlanApproved(plan: WeekPlan | null | undefined): boolean {
    if (!plan) return false;
    if (plan.isApproved === false || plan.status === 'draft' || (plan as any).manuallyUnapproved) return false;
    return plan.isApproved === true || plan.status === 'approved';
  }

  function togglePublishPlan(approved: boolean) {
    if (!currentPlan) return;
    const latestPlan = db.getWeekPlan(currentPlan.id) || currentPlan;
    const nowIso = new Date().toISOString();
    
    latestPlan.isApproved = approved;
    latestPlan.status = approved ? 'approved' : 'draft';
    latestPlan.manuallyUnapproved = !approved;
    latestPlan.manuallyApprovedByUser = approved;
    latestPlan.hasManualEdits = true;
    latestPlan.lastEditedAt = nowIso;
    
    if (approved) {
      syncCanonicalFixedSlotsToPlan(latestPlan, weekPlans);
      latestPlan.courses = latestPlan.courses.map(c => ({ ...c, status: 'approved', lastEditedAt: c.lastEditedAt || nowIso }));
    } else {
      latestPlan.courses = latestPlan.courses.map(c => ({ ...c, status: 'draft', lastEditedAt: c.lastEditedAt || nowIso }));
    }
    
    if (!db.getWeekPlan(latestPlan.id)) {
      db.addWeekPlan(latestPlan);
    } else {
      db.updateWeekPlan(latestPlan);
    }
    
    currentPlan = latestPlan;
    window.dispatchEvent(new CustomEvent('rapla-data-synced'));
    loadData();
    if (approved) {
      const approvalDevs = detectDeviationsForPlan(currentPlan, teachers, rooms, weekPlans);
      if (approvalDevs.length > 0) {
        openWhatsAppModalWithItems(approvalDevs, 'approval');
      }
    }
  }

  let isSyncing = $state(false);
  let syncFeedback = $state<string | null>(null);

  async function handleSync() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      const res = await db.syncWithServerAndCloud({ force: true });
      loadData();
      if (res.success) {
        syncFeedback = '✅ Daten erfolgreich synchronisiert! Alle manuellen Änderungen bleiben erhalten.';
        setTimeout(() => { syncFeedback = null; }, 3500);
      } else {
        syncFeedback = '⚠️ ' + (res.message || 'Synchronisation fehlgeschlagen');
        setTimeout(() => { syncFeedback = null; }, 6000);
      }
    } catch (e: any) {
      syncFeedback = '❌ Fehler beim Synchronisieren: ' + (e?.message || '');
      setTimeout(() => { syncFeedback = null; }, 4000);
    } finally {
      isSyncing = false;
    }
  }

  // Quick Add Person / Karma-Yogi Modal state
  let isQuickPersonModalOpen = $state(false);
  let isSavingQuickPerson = $state(false);
  let assignToCurrentCourseOnSave = $state(false);
  let quickName = $state('');
  let quickRole = $state<'karma_yogi' | 'guest_teacher' | 'external'>('karma_yogi');
  let quickStartDate = $state('');
  let quickEndDate = $state('');
  let quickIsYogaTeacher = $state(true);
  let quickCanLeadMeditation = $state(true);
  let quickCanLeadSatsang = $state(false);
  let quickNotes = $state('');

  function openQuickAddPersonModal(forCurrentCourse = false) {
    assignToCurrentCourseOnSave = forCurrentCourse;
    quickName = '';
    quickRole = 'karma_yogi';
    
    // Default dates to the current plan week
    const weekCode = currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek());
    const fridayDate = getLocalDateForDay(weekCode, 5); // Friday of week
    quickStartDate = fridayDate;
    
    // Default to 14 days later
    const sDate = new Date(fridayDate);
    const eDate = new Date(sDate.getTime());
    eDate.setDate(sDate.getDate() + 14);
    quickEndDate = eDate.toISOString().split('T')[0];
    
    quickIsYogaTeacher = true;
    quickCanLeadMeditation = true;
    quickCanLeadSatsang = false;
    quickNotes = '';
    isQuickPersonModalOpen = true;
  }

  async function handleQuickPersonSave() {
    if (!quickName.trim()) {
      alert('Bitte einen Namen eingeben.');
      return;
    }
    if (quickStartDate && quickEndDate && quickStartDate > quickEndDate) {
      alert('Das Enddatum darf nicht vor dem Startdatum liegen.');
      return;
    }

    isSavingQuickPerson = true;
    try {
      const colors = [
        'from-emerald-400 to-teal-600',
        'from-amber-400 to-orange-500',
        'from-pink-500 to-rose-500',
        'from-blue-500 to-indigo-500',
        'from-purple-500 to-indigo-600',
        'from-cyan-400 to-blue-500'
      ];
      const avatarColor = colors[Math.floor(Math.random() * colors.length)];
      
      const newTeacher: Teacher = {
        id: generateTeacherId(quickName, quickRole),
        name: quickName.trim(),
        email: '',
        phone: '',
        avatarColor,
        specialties: quickIsYogaTeacher ? ['Hatha', 'Meditation'] : ['Meditation'],
        isYogaTeacher: quickIsYogaTeacher,
        availabilityMode: 'always',
        roleType: quickRole,
        stayStartDate: quickStartDate || undefined,
        stayEndDate: quickEndDate || undefined,
        stayNotes: quickNotes.trim() || undefined,
        customWishes: quickNotes.trim() || undefined,
        rules: {
          preferredRooms: [],
          preferredDays: [],
          canLeadMeditation: quickCanLeadMeditation,
          canLeadSatsang: quickCanLeadSatsang,
          canLeadPranayama: false,
          canLeadOnn: true,
          availability: [
            { day: 1, start: '06:30', end: '22:00' },
            { day: 2, start: '06:30', end: '22:00' },
            { day: 3, start: '06:30', end: '22:00' },
            { day: 4, start: '06:30', end: '22:00' },
            { day: 5, start: '06:30', end: '22:00' },
            { day: 6, start: '06:30', end: '22:00' },
            { day: 0, start: '06:30', end: '22:00' }
          ]
        }
      };

      await db.addTeacherAsync(newTeacher);
      teachers = db.getTeachers();

      if (assignToCurrentCourseOnSave) {
        formTeacherId = newTeacher.id;
        formCustomTeacherName = newTeacher.name;
        syncFeedback = `✅ Person "${newTeacher.name}" erfolgreich in der Cloud gespeichert und dem aktuellen Kurs zugewiesen!`;
      } else {
        syncFeedback = `✅ Person "${newTeacher.name}" erfolgreich in der Cloud gespeichert und einsatzbereit!`;
      }
      setTimeout(() => { syncFeedback = null; }, 4500);

      isQuickPersonModalOpen = false;
    } catch (err: any) {
      alert('Fehler beim Speichern der Person: ' + (err?.message || err));
    } finally {
      isSavingQuickPerson = false;
    }
  }
</script>

<svelte:window 
  onclick={(e) => {
    if (isOrgaOpen && orgaDropdownRef && !orgaDropdownRef.contains(e.target as Node)) {
      isOrgaOpen = false;
    }
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape' && isOrgaOpen) {
      isOrgaOpen = false;
    }
  }}
/>

{#if activeScheduleTab === 'calendar' && (nextEightSeminars.length > 0 || deletedUpcomingSeminars.length > 0)}
  <section class="upcoming-eight-showcase" aria-label="Die nächsten {upcomingPreviewLimit} kommenden Seminare">
    <div class="u8-header">
      <div class="u8-header-left">
        <div class="u8-eyebrow-row">
          <span class="u8-eyebrow-badge">🪷 NÄCHSTE {upcomingPreviewLimit} SEMINARE · VORSCHAU</span>
          <span class="u8-auto-rule-pill">⏱️ Auto-Wechsel spätestens 1 Tag nach Seminarbeginn</span>
          <span class="u8-auto-rule-pill">🗑️ Stornierte Seminare manuell löschbar (Nachrück-Automatik)</span>
        </div>
        <h2 class="u8-section-title">Kommende {upcomingPreviewLimit} Seminare im Überblick</h2>
      </div>
      <div class="u8-header-actions">
        <div class="u8-limit-switcher" title="Anzahl der angezeigten kommenden Seminare wählen">
          <button
            type="button"
            class="u8-limit-btn"
            class:active={upcomingPreviewLimit === 6}
            onclick={() => (upcomingPreviewLimit = 6)}
          >
            6 Seminare
          </button>
          <button
            type="button"
            class="u8-limit-btn"
            class:active={upcomingPreviewLimit === 8}
            onclick={() => (upcomingPreviewLimit = 8)}
          >
            8 Seminare
          </button>
        </div>
        {#if deletedUpcomingSeminars.length > 0}
          <button
            type="button"
            class="u8-deleted-toggle-btn"
            class:active={showDeletedUpcomingPanel}
            onclick={() => (showDeletedUpcomingPanel = !showDeletedUpcomingPanel)}
            title="Manuell gelöschte / stornierte Seminare anzeigen oder wiederherstellen"
          >
            🚫 Storniert ({deletedUpcomingSeminars.length})
          </button>
        {/if}
        <a href={appPath('/')} class="u8-all-seminars-link" title="Alle kommenden Seminare anzeigen">
          Alle kommenden Seminare →
        </a>
        <button
          type="button"
          class="u8-collapse-btn"
          onclick={() => (isUpcomingEightExpanded = !isUpcomingEightExpanded)}
          aria-expanded={isUpcomingEightExpanded}
        >
          {isUpcomingEightExpanded ? '▲ Einklappen' : `▼ Alle ${nextEightSeminars.length} anzeigen`}
        </button>
      </div>
    </div>

    {#if lastDeletedUpcomingSem}
      <div class="u8-undo-toast">
        <span>
          🗑️ Seminar <strong>„{lastDeletedUpcomingSem.title}“</strong> ({lastDeletedUpcomingSem.date}) als storniert aus der Vorschau entfernt — das nächste Seminar ist nachgerückt.
        </span>
        <div class="u8-undo-actions">
          <button
            type="button"
            class="u8-undo-btn"
            onclick={() => lastDeletedUpcomingSem && handleRestoreUpcomingCard(lastDeletedUpcomingSem.id)}
          >
            ↩️ Rückgängig
          </button>
          <button
            type="button"
            class="u8-undo-dismiss"
            onclick={() => (lastDeletedUpcomingSem = null)}
            aria-label="Hinweis schließen"
          >
            ✕
          </button>
        </div>
      </div>
    {/if}

    {#if showDeletedUpcomingPanel && deletedUpcomingSeminars.length > 0}
      <div class="u8-deleted-panel">
        <div class="u8-deleted-panel-header">
          <strong>🚫 Manuell stornierte / gelöschte Seminare ({deletedUpcomingSeminars.length})</strong>
          <span>Klicke auf „Wiederherstellen“, falls ein storniertes Seminar wieder eingeblendet werden soll:</span>
        </div>
        <div class="u8-deleted-list">
          {#each deletedUpcomingSeminars as delSem (delSem.id)}
            <div class="u8-deleted-item">
              <div class="u8-deleted-info">
                <span class="u8-deleted-date">📅 {delSem.date}</span>
                <strong>{delSem.title}</strong>
                {#if delSem.leader}
                  <span class="u8-deleted-leader">· 🧘 {delSem.leader}</span>
                {/if}
              </div>
              <button
                type="button"
                class="u8-restore-btn"
                onclick={() => handleRestoreUpcomingCard(delSem.id)}
              >
                ↩️ Wiederherstellen
              </button>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if isUpcomingEightExpanded}
      <div class="u8-cards-grid" class:u8-grid-six={upcomingPreviewLimit === 6}>
        {#each nextEightSeminars as sem, idx (sem.id)}
          {@const daysUntil = getDaysUntilSeminarStart(sem.startDate, todayIso)}
          {@const semKw = getIsoWeekNumberForRaplaDate(sem.startDate)}
          <article
            class="u8-seminar-card"
            class:u8-unassigned={sem.leader === ''}
            class:u8-starts-today={daysUntil === 0}
            class:u8-strikethrough={sem.isStrikethrough}
          >
            <div class="u8-card-top">
              <div class="u8-date-group">
                <span class="u8-rank-badge">#{idx + 1}</span>
                <span class="u8-date-text">📅 {sem.date}</span>
                {#if sem.isWE}
                  <span class="u8-we-tag">WE</span>
                {/if}
              </div>
              <div class="u8-top-right-group">
                {#if daysUntil === 0}
                  <span class="u8-countdown-pill today">🟢 Startet heute</span>
                {:else if daysUntil === 1}
                  <span class="u8-countdown-pill tomorrow">🟠 Morgen</span>
                {:else if daysUntil <= 7}
                  <span class="u8-countdown-pill soon">In {daysUntil} Tg.</span>
                {:else}
                  <span class="u8-countdown-pill future">In {daysUntil} Tg.</span>
                {/if}
                <button
                  type="button"
                  class="u8-card-icon-btn edit"
                  onclick={() => (editingUpcomingSemId === sem.id ? (editingUpcomingSemId = null) : openEditUpcomingCard(sem))}
                  title="Anmeldezahlen (Zahlend / Nicht zahlend), Seminarleitung oder Raum bearbeiten"
                >
                  ✏️
                </button>
                <button
                  type="button"
                  class="u8-card-icon-btn delete"
                  onclick={() => handleDeleteUpcomingCard(sem)}
                  title="Seminar intern stornieren / manuell aus der Vorschau löschen"
                >
                  🗑️
                </button>
              </div>
            </div>

            <div class="u8-card-body">
              {#if sem.isStrikethrough}
                <span class="u8-strike-badge" title={sem.note || ''}>🚫 Durchgestrichen</span>
              {/if}
              <h3 class="u8-card-title">
                {#if sem.isStrikethrough}
                  <del>{sem.title}</del>
                {:else}
                  {sem.title}
                {/if}
              </h3>

              {#if sem.leader !== ''}
                <div class="u8-leader-row">
                  <span class="u8-leader-icon">🧘</span>
                  {#if sem.leaderPrefixBadge}
                    <span class="u8-leader-green-badge" title={sem.note || ''}>{sem.leaderPrefixBadge}</span>
                  {/if}
                  <span class="u8-leader-name">{sem.leader}</span>
                </div>
              {:else}
                <div class="u8-leader-row u8-leader-open">
                  <span>⚠️ Leitung offen</span>
                </div>
              {/if}

              {#if sem.roomName}
                <div class="u8-room-row" title="Zugewiesener Seminarraum (wird bei der Wochenplanung beachtet)">
                  <span>🏛️</span>
                  <span>{sem.roomName}</span>
                </div>
              {/if}

              {#if editingUpcomingSemId === sem.id}
                <div class="u8-inline-edit-box">
                  <div class="u8-inline-edit-grid">
                    <label>
                      <span>Zahlend</span>
                      <input type="number" min="0" bind:value={editUpcomingZahlend} />
                    </label>
                    <label>
                      <span>Nicht zahlend</span>
                      <input type="number" min="0" bind:value={editUpcomingNichtZahlend} />
                    </label>
                    <label>
                      <span>Max. TN</span>
                      <input type="number" min="0" bind:value={editUpcomingMaxTN} />
                    </label>
                  </div>
                  <label class="u8-inline-leader-field">
                    <span>Seminarleitung</span>
                    <input type="text" placeholder="Name der Seminarleitung (leer = offen)" bind:value={editUpcomingLeader} />
                  </label>
                  <label class="u8-inline-leader-field">
                    <span>Raum</span>
                    <select bind:value={editUpcomingRoomId}>
                      <option value="">-- Kein Raum festgelegt --</option>
                      {#each SEMINAR_ROOMS as rm (rm.id)}
                        <option value={rm.id}>{rm.icon} {rm.name}</option>
                      {/each}
                    </select>
                  </label>
                  <div class="u8-inline-edit-actions">
                    <button type="button" class="u8-save-edit-btn" onclick={() => saveEditUpcomingCard(sem.id)}>
                      ✓ Speichern
                    </button>
                    <button type="button" class="u8-cancel-edit-btn" onclick={() => (editingUpcomingSemId = null)}>
                      Abbrechen
                    </button>
                  </div>
                </div>
              {/if}
            </div>

            <div class="u8-card-footer">
              <div
                class="u8-stats-pill"
                class:u8-overbooked={sem.maxTN > 0 && sem.currentTN > sem.maxTN}
                title="Zahlende Gäste: {sem.currentTN}{sem.maxTN > 0 ? ` (Max. ${sem.maxTN})` : ''} · Nicht zahlende Gäste: {sem.extraStat ?? 0}"
              >
                <span class="u8-stat-paying">👥 Zahlend: <strong>{sem.currentTN}</strong>{sem.maxTN > 0 ? ` / ${sem.maxTN}` : ''}</span>
                <span class="u8-extra-stat">· Nicht zahlend: <strong>{sem.extraStat ?? 0}</strong></span>
              </div>
              {#if semKw}
                <button
                  type="button"
                  class="u8-jump-kw-btn"
                  onclick={() => jumpToSeminarWeek(sem.startDate)}
                  title="Wochenplan direkt zu KW {semKw} öffnen"
                >
                  KW {semKw} ➔
                </button>
              {/if}
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </section>
{/if}

<div class="page-header">
  <div class="title-section">
    <span class="badge badge-primary">Terminkalender (Admin-Ansicht)</span>
    <h1 style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
      <span>Wochenplan</span>
      <span style="font-size: 1.2rem; font-weight: 500; color: var(--text-secondary);">({currentPlan?.name || 'Aktiv'}) {currentPlan?.isManualOnly ? '🔒' : ''}</span>
      {#if isPlanApproved(currentPlan)}
        <span class="approval-status-pill approved" title="Diese Woche ist genehmigt und in der Team-Ansicht sichtbar">
          ✅ Genehmigt & Freigegeben
        </span>
      {:else}
        <span class="approval-status-pill draft" title="Diese Woche ist ein Entwurf und im Team-Plan noch verborgen">
          ⏳ Entwurf (Nur Admin)
        </span>
      {/if}
    </h1>
  </div>
  <div style="display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap;">
    {#if currentPlan}
      <label class="manual-lock-label" style="display: flex; align-items: center; gap: 0.5rem; font-weight: 500; color: {currentPlan.isManualOnly ? '#ea580c' : 'var(--text-secondary)'}; background: {currentPlan.isManualOnly ? '#ffedd5' : 'var(--bg-secondary)'}; padding: 0.5rem 1rem; border-radius: 6px; cursor: pointer; border: 1px solid {currentPlan.isManualOnly ? '#fdba74' : 'transparent'}; transition: all 0.2s;">
        <input 
          type="checkbox" 
          checked={currentPlan.isManualOnly || false} 
          onchange={(e) => {
            if(currentPlan) {
              const latestPlan = db.getWeekPlan(currentPlan.id) || currentPlan;
              latestPlan.isManualOnly = e.currentTarget.checked;
              latestPlan.hasManualEdits = true;
              latestPlan.lastEditedAt = new Date().toISOString();
              db.updateWeekPlan(latestPlan);
              loadData();
            }
          }}
          style="accent-color: #ea580c;"
        />
        <span>{currentPlan.isManualOnly ? '🔒 Manuell (Geschützt)' : '🔓 Auto-Updates erlaubt'}</span>
      </label>
    {/if}
    <button class="btn btn-secondary" onclick={handleSync} disabled={isSyncing} title="Lädt den neuesten Stand aus dem System">
      <span class:icon-spin={isSyncing}>🔄</span> {isSyncing ? 'Synchronisiere...' : 'Synchronisieren'}
    </button>
    <button class="btn btn-secondary" onclick={() => openQuickAddPersonModal(false)} title="Schnell einen neuen Karma-Yogi oder Gast anlegen">
      <span>✨</span> Person erfassen
    </button>
    {#if activeScheduleTab === 'seminare'}
      <button class="btn btn-primary" onclick={() => seminarScheduleViewRef?.openAddSlotModal()}>
        <span>➕</span> Slot hinzufügen
      </button>
    {:else}
      <button class="btn btn-primary" onclick={() => openAddModal()}>
        <span>➕</span> Kurs hinzufügen
      </button>
    {/if}
  </div>
</div>

<!-- Main Navigation Tabs: Wochenplan, Seminare & Orga -->
<div class="schedule-view-tabs-container">
  <div class="schedule-view-tabs-nav">
    <button 
      type="button" 
      class="schedule-view-tab-btn" 
      class:active={activeScheduleTab === 'calendar'}
      onclick={() => { switchScheduleTab('calendar'); isOrgaOpen = false; }}
    >
      <span class="tab-icon">📅</span>
      <span class="tab-label">Wochenplan</span>
    </button>
    <button 
      type="button" 
      class="schedule-view-tab-btn seminar-tab-btn" 
      class:active={activeScheduleTab === 'seminare'}
      onclick={() => { switchScheduleTab('seminare'); isOrgaOpen = false; }}
      title="Zur Seminarplanung & Ferienwochen dieser Woche"
    >
      <span class="tab-icon">🧘‍♀️</span>
      <span class="tab-label">Seminare</span>
      {#if getSeminarsForWeek(currentPlan?.targetWeekCode || '2026-W45', registeredSeminars).length > 0}
        {@const activeSemCode = currentPlan?.targetWeekCode || '2026-W45'}
        {@const activeSemList = getSeminarsForWeek(activeSemCode, registeredSeminars)}
        {@const coreCount = activeSemList.filter(s => getSeminarTransitionType(s, activeSemCode) === null).length}
        <span class="tab-badge seminar-badge" style="background: #ea580c; color: #fff; padding: 0.1rem 0.45rem; border-radius: 9999px; font-size: 0.72rem; margin-left: 0.35rem;">
          {coreCount || activeSemList.length}
        </span>
      {/if}
    </button>

    <!-- Orga Dropdown Tab -->
    <div class="tab-dropdown-container" bind:this={orgaDropdownRef}>
      <button 
        type="button" 
        class="schedule-view-tab-btn orga-tab-btn" 
        class:active={activeScheduleTab === 'occupancy' || activeScheduleTab === 'autoorga' || activeScheduleTab === 'ebikeorga'}
        onclick={(e) => { e.stopPropagation(); isOrgaOpen = !isOrgaOpen; }}
        aria-haspopup="true"
        aria-expanded={isOrgaOpen}
        title="Organisatorische Übersichten: Raumbelegung, Autoorga, E-Bike Orga"
      >
        <span class="tab-icon">📋</span>
        <span class="tab-label">Orga</span>
        {#if activeScheduleTab === 'occupancy'}
          <span class="active-sub-indicator">Raum</span>
        {:else if activeScheduleTab === 'autoorga'}
          <span class="active-sub-indicator">Auto</span>
        {:else if activeScheduleTab === 'ebikeorga'}
          <span class="active-sub-indicator">E-Bike</span>
        {/if}
        <span class="tab-dropdown-chevron" class:open={isOrgaOpen}>▾</span>
      </button>

      {#if isOrgaOpen}
        <div class="tab-dropdown-menu" role="menu">
          <button 
            type="button" 
            role="menuitem"
            class="tab-dropdown-item" 
            class:item-active={activeScheduleTab === 'occupancy'}
            onclick={() => { switchScheduleTab('occupancy'); isOrgaOpen = false; }}
          >
            <span class="dropdown-item-icon">🏛️</span>
            <span class="dropdown-item-label">Raumbelegung</span>
            {#if activeScheduleTab === 'occupancy'}
              <span class="dropdown-item-check">✓</span>
            {/if}
          </button>

          <button 
            type="button" 
            role="menuitem"
            class="tab-dropdown-item" 
            class:item-active={activeScheduleTab === 'autoorga'}
            onclick={() => { switchScheduleTab('autoorga'); isOrgaOpen = false; }}
            title="Ashram-Auto reservieren (Wochen-, Monats- und Jahresansicht)"
          >
            <span class="dropdown-item-icon">🚗</span>
            <span class="dropdown-item-label">Autoorga</span>
            {#if activeScheduleTab === 'autoorga'}
              <span class="dropdown-item-check">✓</span>
            {/if}
          </button>

          <button 
            type="button" 
            role="menuitem"
            class="tab-dropdown-item" 
            class:item-active={activeScheduleTab === 'ebikeorga'}
            onclick={() => { switchScheduleTab('ebikeorga'); isOrgaOpen = false; }}
            title="Ashram E-Bike reservieren (Wochen-, Monats- und Jahresansicht)"
          >
            <span class="dropdown-item-icon">🚲</span>
            <span class="dropdown-item-label">E-Bike Orga</span>
            {#if activeScheduleTab === 'ebikeorga'}
              <span class="dropdown-item-check">✓</span>
            {/if}
          </button>
        </div>
      {/if}
    </div>
  </div>
</div>

{#if syncFeedback}
  <div class="sync-toast-alert" style="margin-bottom: 1rem; padding: 0.75rem 1.25rem; background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; border-radius: 8px; font-weight: 500; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 2px 4px rgba(0,0,0,0.05); animation: fadeIn 0.3s ease;">
    <span>{syncFeedback}</span>
    <button type="button" onclick={() => { syncFeedback = null; }} style="background: none; border: none; font-size: 1.1rem; cursor: pointer; color: #065f46;">✕</button>
  </div>
{/if}

{#if activeScheduleTab === 'calendar' && weekSeminarConflicts.length > 0}
  {@const hasRoomSemConflicts = weekSeminarConflicts.some((item) => item.isRoomConflict)}
  <div class="week-seminar-conflict-banner">
    <div class="wsc-header">
      <div class="wsc-title-group">
        <span class="wsc-icon">🚨</span>
        <strong>
          {weekSeminarConflicts.length} {weekSeminarConflicts.length === 1 ? 'Seminar-Überschneidung' : 'Seminar-Überschneidungen'} in dieser Woche (Raum / Seminarleitung)
        </strong>
      </div>
      {#if hasRoomSemConflicts}
        <button
          type="button"
          class="wsc-auto-fix-btn"
          onclick={autoResolveSeminarRoomConflicts}
          title="Verlegt Kurse mit Seminar-Raumkonflikt automatisch auf freie Ausweichräume"
        >
          🔄 Räume automatisch an Seminare anpassen
        </button>
      {/if}
    </div>
    <ul class="wsc-list">
      {#each weekSeminarConflicts.slice(0, 6) as item}
        <li>
          <button
            type="button"
            class="wsc-item-btn"
            onclick={() => openEditModal(item.course, item.isEndFriday)}
          >
            <strong>{item.dayLabel} {item.course.startTime} {item.course.name}</strong>: {item.message}
          </button>
        </li>
      {/each}
      {#if weekSeminarConflicts.length > 6}
        <li class="wsc-more">… und {weekSeminarConflicts.length - 6} weitere Überschneidungen (rot markierte Karten im Plan).</li>
      {/if}
    </ul>
  </div>
{/if}

{#if activeScheduleTab === 'occupancy'}
  <RoomOccupancyView
    courses={occupancyCourses}
    {rooms}
    {teachers}
    {currentPlan}
    currentWeekCode={currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek())}
    isAdmin={true}
    initialRoomId={selectedOccupancyRoomId}
    onNavigateWeek={navigateWeek}
    onGoToCurrentWeek={goToCurrentWeek}
    onEditCourse={(c) => openEditModal(c, !!c.isEndFriday || c.dayIndex === 7)}
    onAddCourseInRoom={(rId, dayVal, startT, endT) => {
      const dIndex = typeof dayVal === 'number' && dayVal >= 0 && dayVal <= 7
        ? dayVal
        : (typeof dayVal === 'number' ? (DAYS.findIndex(d => d.value === dayVal) !== -1 ? DAYS.findIndex(d => d.value === dayVal) : 0) : 0);
      openAddModal({ dayIndex: dIndex });
      formRoomId = rId;
      formDayIndex = dIndex;
      if (startT) formStartTime = startT;
      if (endT) formEndTime = endT;
    }}
    onClose={() => switchScheduleTab('calendar')}
  />
{:else if activeScheduleTab === 'seminare'}
  <div style="padding: 0.5rem 0;">
    <SeminarScheduleView
      bind:this={seminarScheduleViewRef}
      currentWeekCode={currentPlan?.targetWeekCode || '2026-W45'}
      onNavigateWeek={(delta) => navigateWeek(delta)}
      onGoToCurrentWeek={goToCurrentWeek}
      onSwitchToOccupancy={(roomId) => switchScheduleTab('occupancy', roomId)}
      onClose={() => switchScheduleTab('calendar')}
      isAdmin={true}
    />
  </div>
{:else if activeScheduleTab === 'autoorga'}
  <div style="padding: 0.5rem 0;">
    <AshramCarCalendarView
      isAdmin={userRole === 'admin'}
      {teachers}
      onClose={() => switchScheduleTab('calendar')}
    />
  </div>
{:else if activeScheduleTab === 'ebikeorga'}
  <div style="padding: 0.5rem 0;">
    <AshramEBikeCalendarView
      isAdmin={userRole === 'admin'}
      {teachers}
      onClose={() => switchScheduleTab('calendar')}
    />
  </div>
{:else}
<!-- Filters Toolbar on top of Calendar -->
<div class="filters-bar glass-card">
  <div class="filter-group">
    <label class="form-label" for="filter-room">Raum filtern:</label>
    <div style="display: flex; gap: 0.4rem; align-items: center;">
      <select id="filter-room" class="form-select filter-select" bind:value={selectedRoomFilter}>
        <option value="all">Alle Räume</option>
        {#each rooms as r}
          <option value={r.id}>{r.name}</option>
        {/each}
      </select>
      <button 
        type="button" 
        class="btn btn-secondary btn-small"
        style="padding: 0.45rem 0.75rem; white-space: nowrap; font-size: 0.82rem; font-weight: 700; display: inline-flex; align-items: center; gap: 0.35rem;"
        title="Detaillierte Raumbelegung und freie Zeiten für diesen Raum ansehen"
        onclick={() => switchScheduleTab('occupancy', selectedRoomFilter !== 'all' ? selectedRoomFilter : 'room-2')}
      >
        <span>🏛️</span> Raumbelegung
      </button>
    </div>
  </div>

  <div class="filter-group">
    <label class="form-label" for="filter-teacher">Lehrer filtern:</label>
    <select id="filter-teacher" class="form-select filter-select" bind:value={selectedTeacherFilter}>
      <option value="all">Alle Unterrichtenden</option>
      <optgroup label="Sevakas (Kernteam)">
        {#each allFilterableTeachers.filter(t => t.roleType === 'sevaka') as t (t.id)}
          <option value={t.id}>🧘 {t.name} ({sevakaYogaCounts[t.id] ?? 0})</option>
        {/each}
      </optgroup>
      <optgroup label="Karma-Yogis & externe Seminarleiter">
        {#each allFilterableTeachers.filter(t => t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate) as t (t.id)}
          <option value={t.id}>✨ {t.name} ({t.roleType === 'guest_teacher' ? 'Gast-SL' : 'Karma-Yogi'})</option>
        {/each}
      </optgroup>
      <optgroup label="Externe Seminarleiter">
        {#each allFilterableTeachers.filter(t => t.roleType !== 'sevaka' && t.roleType !== 'karma_yogi' && t.roleType !== 'guest_teacher' && !t.stayStartDate && !t.stayEndDate) as t (t.id)}
          <option value={t.id}>👤 {t.name}</option>
        {/each}
      </optgroup>
    </select>
    {#if selectedFilterTeacherObj && selectedTeacherSeminarSlots.length > 0}
      <span style="display: inline-flex; align-items: center; gap: 0.3rem; background: #ffedd5; color: #c2410c; border: 1px solid #fdba74; border-radius: 999px; padding: 0.2rem 0.65rem; font-size: 0.76rem; font-weight: 800; white-space: nowrap;">
        🧘‍♀️ +{selectedTeacherSeminarSlots.length} {selectedTeacherSeminarSlots.length === 1 ? 'interner Seminar-Slot' : 'interne Seminar-Slots'}
      </span>
    {/if}
  </div>

  <div class="filter-group" style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
    <button 
      type="button" 
      class="btn-agreed-filter" 
      class:active={showOnlyAgreedSlots}
      onclick={() => showOnlyAgreedSlots = !showOnlyAgreedSlots}
      title="Nur fest vereinbarte Stunden anzeigen"
    >
      <span>{showOnlyAgreedSlots ? '✓' : '🤝'}</span>
      <span>Fest vereinbart ({courses.filter(c => c.isFixedAgreement).length})</span>
    </button>

    <button
      type="button"
      class="btn-whatsapp-check"
      class:has-pending={unnotifiedDeviations.length > 0 && isPlanApproved(currentPlan)}
      onclick={() => openWhatsAppModal('manual')}
      title="Prüft Abweichungen von fest vereinbarten Slots und öffnet das WhatsApp-Bestätigungsfenster"
    >
      <span>📲</span>
      <span>WhatsApp-Check ({planDeviations.length})</span>
      {#if unnotifiedDeviations.length > 0 && isPlanApproved(currentPlan)}
        <span class="wa-pending-badge">{unnotifiedDeviations.length} offen</span>
      {/if}
    </button>
  </div>

  <!-- Rooms legend -->
  <div class="legend-container">
    {#each rooms as r}
      <button 
        type="button" 
        class="legend-item legend-room-btn" 
        title="Klicken, um Raumbelegung für {r.name} anzuzeigen"
        onclick={() => switchScheduleTab('occupancy', r.id)}
      >
        <span class="legend-color" style="background-color: {r.color}"></span>
        <span>{r.name}</span>
      </button>
    {/each}
  </div>
</div>

<!-- Wochenkursplan (Calendar Weekly Board) -->
<div class="calendar-grid-container animate-fade-in" class:fullscreen-mode={isFullscreen}>
  <div class="grid-controls-row">
    <div class="navigation-group">
      <button type="button" class="btn btn-current-week btn-small" onclick={goToCurrentWeek}>Aktuelle Woche</button>
      <button type="button" class="btn btn-secondary btn-small" onclick={() => navigateWeek(-1)}>◀ Letzte Woche</button>
      <span class="week-title-badge">
        KW {currentPlan?.targetWeekCode ? parseInt(currentPlan.targetWeekCode.split('-W')[1], 10) : getWeekNumber(getMondayOfCurrentWeek())} · {getDayDateString(5, false)} – {getDayDateString(5, true)} ({currentPlan?.targetWeekCode || 'Kein Plan'})
      </span>
      <button type="button" class="btn btn-secondary btn-small" onclick={() => navigateWeek(1)}>Nächste Woche ▶</button>
    </div>

    <!-- Häkchen / Genehmigungs-Tool für die Team-Ansicht -->
    {#if currentPlan}
      <label 
        class="approval-toggle-tool"
        class:is-approved={isPlanApproved(currentPlan)}
        title={isPlanApproved(currentPlan)
          ? 'Diese Woche ist für die Team-Ansicht genehmigt und veröffentlicht. Klicken, um Freigabe aufzuheben.' 
          : 'Diese Woche ist als Entwurf nur in der Admin-Ansicht sichtbar. Häkchen setzen, um sie für das Team freizugeben.'}
      >
        <input 
          type="checkbox" 
          checked={isPlanApproved(currentPlan)} 
          onchange={(e) => togglePublishPlan(e.currentTarget.checked)}
        />
        <span class="approval-label">
          {#if isPlanApproved(currentPlan)}
            <span class="approval-icon">✅</span>
            <span class="approval-text"><strong>Genehmigt & Veröffentlicht</strong> <small>(Team-Ansicht: Sichtbar)</small></span>
          {:else}
            <span class="approval-icon">⏳</span>
            <span class="approval-text"><strong>Entwurf / Vorbereitung</strong> <small>(Team-Ansicht: Verborgen)</small></span>
          {/if}
        </span>
      </label>
    {/if}

    {#if isFullscreen}
      <span class="fullscreen-title">🧘 Wochenplan (Vollbild)</span>
    {/if}
    <div class="action-buttons-group">
      <button
        type="button"
        class="btn btn-secondary btn-small print-trigger-btn"
        onclick={() => (isPrintModalOpen = true)}
        title="Wochenplan oder persönlichen Plan für eine Person drucken"
      >
        🖨️ Drucken
      </button>
      <button type="button" class="btn btn-secondary btn-small fullscreen-toggle-btn" onclick={toggleFullscreen}>
        {isFullscreen ? '✕ Vollbild beenden' : '🖥️ Vollbild'}
      </button>
    </div>
  </div>
  <div class="calendar-grid">
    <!-- Header row -->
    <div class="grid-header-cell week-header" style="display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.25rem;">
      <button 
        type="button" 
        class="week-nav-btn" 
        onclick={() => navigateWeek(-1)}
        title="Vorherige Woche"
      >
        ◀
      </button>
      <div class="week-label" style="font-size: 0.85rem; font-weight: 700; white-space: nowrap;">
        KW {currentPlan?.targetWeekCode ? parseInt(currentPlan.targetWeekCode.split('-W')[1], 10) : getWeekNumber(getMondayOfCurrentWeek())}
      </div>
      <button 
        type="button" 
        class="week-nav-btn" 
        onclick={() => navigateWeek(1)}
        title="Nächste Woche"
      >
        ▶
      </button>
    </div>
    {#each DAYS as day (day.dayIndex)}
      {@const currentWeekCode = currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek())}
      {@const dayDateStr = getLocalDateForDay(currentWeekCode, day.value, day.isEndFriday)}
      {@const isToday = dayDateStr === todayIso}
      {@const isYlaWednesday = day.value === 3 && isDateInYlaRange(dayDateStr)}
      {@const isOpenDaySaturday = day.value === 6 && dayDateStr === '2026-10-24'}
      <div
        class="grid-header-cell day-header"
        class:header-today={isToday}
        class:header-schweigetag={isYlaWednesday}
        class:header-tdot={isOpenDaySaturday}
        class:header-start-friday={day.isStartFriday}
        class:header-end-friday={day.isEndFriday}
      >
        {#if isYlaWednesday}
          <div class="schweigetag-pill" title="Schweigen bis 12 Uhr wegen YLA">
            <div class="schweigetag-pill-title">🤫 Schweigetag</div>
            <div class="schweigetag-pill-sub">Schweigen bis 12 Uhr wegen YLA</div>
          </div>
        {/if}
        {#if isOpenDaySaturday}
          <div class="tdot-header-pill">
            <span class="tdot-header-title">🚪 Tag d. offenen Tür</span>
            <button
              type="button"
              class="tdot-header-toggle-btn"
              onclick={toggleTdotAll}
              title={isTdotAllExpanded ? 'Programm kompakt einklappen' : 'Alle Slots des Tags der offenen Tür aufklappen'}
            >
              {isTdotAllExpanded ? '▴ Kompakt' : '▾ Aufklappen'}
            </button>
          </div>
        {/if}
        <span class="day-label-short">{day.label.substring(0, 2)}</span>
        <span class="day-date">{getDayDateString(day.value, day.isEndFriday)}</span>
        {#if day.isStartFriday}
          <span class="day-cycle-pill start">Start</span>
        {:else if day.isEndFriday}
          <span class="day-cycle-pill end">Abschluss</span>
        {/if}
      </div>
    {/each}

    <!-- Time rows -->
    {#each getDisplayedHours(allDisplayCourses) as hour, idx}
      {@const hoursList = getDisplayedHours(allDisplayCourses)}
      {@const prevHour = idx > 0 ? hoursList[idx - 1] : null}
      {@const isMiddayGap = prevHour !== null && prevHour <= 10 && hour >= 12}

      {#if isMiddayGap}
        <div class="grid-midday-gap" aria-hidden="true"></div>
      {/if}

      <div class="grid-time-cell">
        <span>{hour.toString().padStart(2, '0')}:00</span>
      </div>
      
      {#each DAYS as day (day.dayIndex)}
        {@const currentWeekCode = currentPlan?.targetWeekCode || getWeekCode(getMondayOfCurrentWeek())}
        {@const dayDateStr = getLocalDateForDay(currentWeekCode, day.value, day.isEndFriday)}
        {@const isOpenDaySaturday = day.value === 6 && dayDateStr === '2026-10-24'}
        {@const coursesInSlot = getFilteredCoursesForDayAndHour(day, hour)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="grid-content-cell admin-clickable-cell"
          class:empty-clickable-cell={coursesInSlot.length === 0}
          class:tdot-column-cell={isOpenDaySaturday}
          class:end-friday-column-cell={day.isEndFriday}
          onclick={() => openAddModal({ dayIndex: day.dayIndex, hour })}
          title="Klicken, um für {day.label} ({getDayDateString(day.value, day.isEndFriday)}) um {hour.toString().padStart(2, '0')}:00 Uhr einen neuen Kurs hinzuzufügen"
        >
          {#if isOpenDaySaturday}
            {@const primaryCourses = coursesInSlot.filter(c => {
              if ((c as any).isSeminarSlot === true) return true;
              if (!isOpenDayCourse(c)) return true;
              if (hour === 9) return c.startTime < '10:00' || selectedTeacherFilter !== 'all' || selectedRoomFilter !== 'all';
              if (hour === 15) return selectedTeacherFilter !== 'all' || selectedRoomFilter !== 'all';
              return true;
            })}
            {@const collapsibleCourses = coursesInSlot.filter(c => {
              if ((c as any).isSeminarSlot === true) return false;
              if (!isOpenDayCourse(c)) return false;
              if (hour === 9) return c.startTime >= '10:00' && selectedTeacherFilter === 'all' && selectedRoomFilter === 'all';
              if (hour === 15) return selectedTeacherFilter === 'all' && selectedRoomFilter === 'all';
              return false;
            })}
            {@const groupKey = `tdot-hour-${hour}`}
            {@const isGroupOpen = !!expandedTdotGroups[groupKey]}
            {@const visibleTdotCourses = isGroupOpen ? coursesInSlot : primaryCourses}

            {#each visibleTdotCourses as course}
              {@const isSeminar = (course as any).isSeminarSlot === true}
              {@const cardColors = getCourseColor(course)}
              {@const roomObj = rooms.find(r => r.id === course.roomId)}
              {@const isBuffet = !isSeminar && isBuffetSlot(course)}
              {@const isSlotExpanded = !!expandedTdotSlotIds[course.id]}
              {@const teacherName = isSeminar ? (course as any).teacherName : getTeacherDisplayName(course.teacherId, course.teacherName)}
              {#if isSeminar}
                {@const sem = course as any}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="course-card-rapla"
                  style="background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%); border: 1px solid #fdba74; border-left: 5px solid {sem.seminarColor || '#ea580c'}; box-shadow: 0 3px 8px rgba(234, 88, 12, 0.16);"
                  onclick={(e) => { e.stopPropagation(); switchScheduleTab('seminare'); }}
                  title="{sem.seminarTitle} — {sem.slotTitle} (Klicken, um zum Seminarplan zu wechseln)"
                >
                  <div class="card-top-line">
                    <span class="card-time" style="color: #9a3412; font-weight: 800;">⏰ {sem.startTime} - {sem.endTime}</span>
                    <div style="display: flex; align-items: center; gap: 3px;">
                      <span style="background: #fed7aa; color: #9a3412; font-size: 0.6rem; font-weight: 800; padding: 1px 5px; border-radius: 4px; border: 1px solid #fb923c; white-space: nowrap; max-width: 98px; overflow: hidden; text-overflow: ellipsis;">🧘‍♀️ {sem.seminarShortTitle}</span>
                      <button
                        type="button"
                        style="display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border-radius: 4px; border: 1px solid rgba(220,38,38,0.3); background: #fef2f2; color: #dc2626; font-size: 0.62rem; cursor: pointer;"
                        onclick={(e) => {
                          e.stopPropagation();
                          db.deleteSeminarSlot(sem.seminarId, sem.slotId);
                          registeredSeminars = db.getSeminars();
                        }}
                        title="Diesen Seminar-Slot löschen"
                      >🗑️</button>
                    </div>
                  </div>
                  <div class="card-title-line" style="color: #7c2d12; font-weight: 800;">
                    {sem.slotTitle}
                  </div>
                  <div style="font-size: 0.68rem; color: #c2410c; font-weight: 600;">
                    📍 {sem.roomName}{sem.locationHint && sem.locationHint !== sem.roomName ? ` (${sem.locationHint})` : ''}
                  </div>
                  <div class="card-teacher-line" style="color: #9a3412; font-weight: 700;">
                    👤 {sem.teacherName}
                  </div>
                </div>
              {:else if isNormalOpenDaySlot(course)}
                {@const isSchulung = course.name.toLowerCase().includes('schulung') || (course.style && course.style.toLowerCase().includes('schulung'))}
                {@const isAgreed = (course as Course).isFixedAgreement}
                {@const courseConflicts = getCourseConflicts(course as Course)}
                {@const hasHard = courseConflicts.some(c => c.type === 'hard')}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div 
                  class="course-card-rapla" 
                  class:schulung-card={isSchulung}
                  class:is-agreed-card={isAgreed}
                  class:unassigned-card={(!course.teacherId || course.teacherId === 'teacher-gen-yl') && !isSchulung && !isBuffet}
                  style="background-color: {cardColors.bg}; border: 1px solid {cardColors.border}; border-left: {hasHard ? '5px solid #dc2626' : (isAgreed ? '4px solid #e11d48' : (isSchulung ? '5px solid #4338ca' : '1px solid ' + cardColors.border))};"
                  onclick={(e) => { e.stopPropagation(); openEditModal(course as Course); }}
                  title={isBuffet ? 'Vollwert-Buffet im Speisesaal (Keine Personen-Einteilung)' : (hasHard ? `⚠️ KONFLIKT: ${courseConflicts.find(c => c.type === 'hard')?.message}` : (isAgreed ? ((course as Course).agreementNotes ? `Fest vereinbarte Stunde:\n${(course as Course).agreementNotes}` : 'Fest vereinbarte Stunde (Klicken zum Bearbeiten)') : 'Klicken zum Einteilen / Bearbeiten'))}
                >
                  <!-- Top line: Time and Room -->
                  <div class="card-top-line">
                    <span class="card-time">{course.startTime} - {course.endTime}</span>
                    <span class="card-room" style="color: {roomObj?.color}">{roomObj?.name ? roomObj.name.split(' ')[0] : course.roomId}</span>
                  </div>
                  
                  <!-- Middle line: Course Name -->
                  <div class="card-title-line" class:schulung-title={isSchulung}>
                    {course.name}
                    {#if (course as Course).agreementNotes}
                      <span class="note-indicator-dot" title="Notiz zur Vereinbarung: {(course as Course).agreementNotes}">📝</span>
                    {/if}
                  </div>
                  
                  <!-- Bottom line: Teacher Name -->
                  {#if isBuffet}
                    <div class="card-teacher-line" style="color: #3f6212; font-weight: 600;">
                      🍽️ Speisesaal
                    </div>
                  {:else}
                    <div class="card-teacher-line" class:conflict-text={hasHard} title={hasHard ? courseConflicts.find(c => c.type === 'hard')?.message : ''}>
                      {teacherName}
                    </div>
                  {/if}
                </div>
              {:else}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="tdot-mini-card"
                  class:tdot-unassigned={(!course.teacherId || course.teacherId === 'teacher-gen-yl') && !isBuffet}
                  style="background-color: {cardColors.bg}; border-left: 3.5px solid {cardColors.border};"
                  onclick={(e) => { e.stopPropagation(); openEditModal(course as Course); }}
                  title="{course.startTime} - {course.endTime}: {course.name} — Klicken zum Bearbeiten / Einteilen"
                >
                  <div class="tdot-mini-main">
                    <span class="tdot-mini-time">{course.startTime}</span>
                    <span class="tdot-mini-title">{course.name}</span>
                    <button
                      type="button"
                      class="tdot-mini-expand-btn"
                      onclick={(e) => toggleTdotSlotDetail(course.id, e)}
                      title={isSlotExpanded ? 'Details einklappen' : 'Details aufklappen'}
                    >
                      {isSlotExpanded ? '▴' : '▾'}
                    </button>
                  </div>
                  <div class="tdot-mini-sub">
                    <span class="tdot-mini-room">📍 {roomObj?.name ? roomObj.name.split(' ')[0] : course.roomId}</span>
                    {#if isBuffet}
                      <span class="tdot-mini-teacher" style="color: #3f6212;">🍽️ Buffet</span>
                    {:else}
                      <span class="tdot-mini-teacher">👤 {teacherName}</span>
                    {/if}
                  </div>
                  {#if isSlotExpanded}
                    <div class="tdot-mini-details">
                      <div>⏰ <strong>{course.startTime} – {course.endTime} Uhr</strong></div>
                      <div>📌 <strong>{course.name}</strong></div>
                      <div>📍 Raum: {roomObj?.name || course.roomId}</div>
                      {#if !isBuffet}
                        <div class="tdot-mini-assign-hint">✏️ Klicken zum Bearbeiten ({teacherName})</div>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            {/each}

            {#if collapsibleCourses.length > 0}
              {@const assignedInGroup = collapsibleCourses.filter(c => (c.teacherId && c.teacherId !== 'teacher-gen-yl') || isBuffetSlot(c)).length}
              <button
                type="button"
                class="tdot-group-toggle-btn"
                class:is-open={isGroupOpen}
                onclick={(e) => toggleTdotGroup(groupKey, e)}
              >
                <span class="tdot-group-toggle-left">
                  <span>🚪</span>
                  <span>
                    {#if isGroupOpen}
                      {hour === 9 ? '10:00–15:00 Programm einklappen' : '15:00–16:15 Programm einklappen'}
                    {:else}
                      {hour === 9 ? `+ ${collapsibleCourses.length} Slots (10:00–15:00)` : `+ ${collapsibleCourses.length} Slots (15:00–16:15)`}
                    {/if}
                  </span>
                </span>
                <span class="tdot-group-toggle-right">
                  {#if !isGroupOpen}
                    <span class="tdot-group-count-pill">{assignedInGroup}/{collapsibleCourses.length}</span>
                  {/if}
                  <span class="tdot-group-chevron">{isGroupOpen ? '▴' : '▾'}</span>
                </span>
              </button>
            {/if}
          {:else}
            {#each coursesInSlot as course}
            {@const isSeminar = (course as any).isSeminarSlot === true}
            {@const cardColors = getCourseColor(course)}
            {@const roomObj = rooms.find(r => r.id === course.roomId)}
            {@const teacherObj = teachers.find(t => t.id === course.teacherId)}
            {@const courseConflicts = isSeminar ? [] : getCourseConflicts(course as Course, day.isEndFriday)}
            {@const hasHard = courseConflicts.some(c => c.type === 'hard')}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            {#if isSeminar}
              {@const sem = course as any}
              <div 
                class="course-card-rapla"
                style="background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%); border: 1px solid #fdba74; border-left: 5px solid {sem.seminarColor || '#ea580c'}; box-shadow: 0 3px 8px rgba(234, 88, 12, 0.16);"
                onclick={(e) => { e.stopPropagation(); switchScheduleTab('seminare'); }}
                title="{sem.seminarTitle} — {sem.slotTitle} (Klicken, um zum Seminarplan zu wechseln)"
              >
                <div class="card-top-line">
                  <span class="card-time" style="color: #9a3412; font-weight: 800;">⏰ {sem.startTime} - {sem.endTime}</span>
                  <span style="background: #fed7aa; color: #9a3412; font-size: 0.6rem; font-weight: 800; padding: 1px 5px; border-radius: 4px; border: 1px solid #fb923c; white-space: nowrap; max-width: 115px; overflow: hidden; text-overflow: ellipsis;">🧘‍♀️ {sem.seminarShortTitle}</span>
                </div>
                <div class="card-title-line" style="color: #7c2d12; font-weight: 800;">
                  {sem.slotTitle}
                </div>
                <div style="font-size: 0.68rem; color: #c2410c; font-weight: 600;">
                  📍 {sem.roomName}{sem.locationHint && sem.locationHint !== sem.roomName ? ` (${sem.locationHint})` : ''}
                </div>
                <div class="card-teacher-line" style="color: #9a3412; font-weight: 700;">
                  👤 {sem.teacherName}
                </div>
              </div>
            {:else if isSivanandaPujaSlot(course)}
              <div 
                class="course-card-rapla sivananda-puja-card"
                onclick={(e) => { e.stopPropagation(); openEditModal(course as Course, day.isEndFriday); }}
                title="Swami Sivanandas Geburtstag Puja - Spezielles Festangebot (Klicken zum Bearbeiten)"
              >
                <div class="puja-top-badge-row">
                  <span class="puja-time-badge">⏰ {course.startTime} - {course.endTime}</span>
                  <span class="puja-festive-badge">🪔 Spezielles Angebot</span>
                </div>
                <div class="puja-card-body">
                  <div class="puja-img-wrapper">
                    <img 
                      src={sivanandaImg || appPath('/sivananda.png')} 
                      alt="Swami Sivananda" 
                      class="puja-sivananda-portrait" 
                      loading="eager"
                      decoding="async"
                      onerror={(e) => { (e.currentTarget as HTMLImageElement).src = appPath('/sivananda.png'); }}
                    />
                    <span class="puja-om-sparkle">🕉️</span>
                  </div>
                  <div class="puja-card-info">
                    <div class="puja-title">
                      <span class="puja-title-text">{course.name}</span>
                    </div>
                    <div class="puja-room-label">
                      📍 {roomObj?.name || 'Radha-Krishna-Raum'} • 90 Min.
                    </div>
                    <div class="puja-teacher-line">
                      👤 {getTeacherDisplayName(course.teacherId, course.teacherName) === 'Unbesetzt' ? 'Karuna' : getTeacherDisplayName(course.teacherId, course.teacherName)}
                    </div>
                  </div>
                </div>
                <div class="puja-ornament-footer">
                  <span class="puja-ornament-symbol">✨ 🕉️ 🪔 🕉️ ✨</span>
                </div>
              </div>
            {:else}
              {@const isSchulung = course.name.toLowerCase().includes('schulung') || (course.style && course.style.toLowerCase().includes('schulung'))}
              {@const isBuffet = isBuffetSlot(course)}
              {@const isAgreed = (course as Course).isFixedAgreement}
              {@const courseConflicts = getCourseConflicts(course as Course, day.isEndFriday)}
              {@const hasHard = courseConflicts.some(c => c.type === 'hard')}
              <div 
                class="course-card-rapla" 
                class:schulung-card={isSchulung}
                class:is-agreed-card={isAgreed}
                class:unassigned-card={(!course.teacherId || course.teacherId === 'teacher-gen-yl') && !isSchulung && !isBuffet}
                style="background-color: {cardColors.bg}; border: 1px solid {cardColors.border}; border-left: {hasHard ? '5px solid #dc2626' : (isAgreed ? '4px solid #e11d48' : (isSchulung ? '5px solid #4338ca' : '1px solid ' + cardColors.border))};"
                onclick={(e) => { e.stopPropagation(); openEditModal(course as Course, day.isEndFriday); }}
                title={isBuffet ? 'Vollwert-Buffet im Speisesaal (Keine Personen-Einteilung)' : (hasHard ? `⚠️ KONFLIKT: ${courseConflicts.find(c => c.type === 'hard')?.message}` : (isAgreed ? ((course as Course).agreementNotes ? `Fest vereinbarte Stunde:\n${(course as Course).agreementNotes}` : 'Fest vereinbarte Stunde (Klicken zum Bearbeiten)') : 'Klicken zum Einteilen / Bearbeiten'))}
              >
                <!-- Top line: Time and Room -->
                <div class="card-top-line">
                  <span class="card-time">{course.startTime} - {course.endTime}</span>
                  <span class="card-room" style="color: {roomObj?.color}">{roomObj?.name ? roomObj.name.split(' ')[0] : course.roomId}</span>
                </div>
                
                <!-- Middle line: Course Name -->
                <div class="card-title-line" class:schulung-title={isSchulung}>
                  {course.name}
                  {#if (course as Course).agreementNotes}
                    <span class="note-indicator-dot" title="Notiz zur Vereinbarung: {(course as Course).agreementNotes}">📝</span>
                  {/if}
                </div>
                
                <!-- Bottom line: Teacher Name -->
                {#if isBuffet}
                  <div class="card-teacher-line" style="color: #3f6212; font-weight: 600;">
                    🍽️ Speisesaal
                  </div>
                {:else}
                  <div class="card-teacher-line" class:conflict-text={hasHard} title={hasHard ? courseConflicts.find(c => c.type === 'hard')?.message : ''}>
                    {getTeacherDisplayName(course.teacherId, course.teacherName)}
                  </div>
                {/if}
              </div>
            {/if}
          {/each}
          {/if}
          <div class="cell-add-hint" aria-hidden="true">
            <span>＋ Kurs</span>
          </div>
        </div>
      {/each}
    {/each}
  </div>
</div>

<!-- Plan Management Section Below Calendar -->
<div class="bottom-section-title">
  <h2>📋 Dienstplan-Management & Einstellungen</h2>
  <p>Hier können Sie Dienstpläne auswählen, neue Kopien erstellen oder Arbeitsentwürfe bearbeiten.</p>
</div>

<!-- Externe Seminarleiter dieser Woche Section -->
{#if currentPlan}
  {@const externalTeachers = teachers.filter(t => t.isYogaTeacher !== false && t.availabilityMode === 'seminar_only')}
  {#if externalTeachers.length > 0}
    <div class="dashboard-card glass-card seminar-leaders-card animate-fade-in" style="margin-bottom: 2rem;">
      <div class="card-header-row" style="flex-direction: column; align-items: flex-start; gap: 0.25rem;">
        <h3 style="margin: 0;">⛺ Externe Seminarleiter dieser Woche</h3>
        <span class="subtitle-text">Wähle aus, welche externen Lehrer in dieser Woche ein Seminar leiten, damit die KI sie einplanen kann:</span>
      </div>
      <div class="seminar-leaders-flex">
        {#each externalTeachers as teacher}
          {@const isChecked = currentPlan.seminarLeaderIds?.includes(teacher.id) || false}
          <label class="leader-checkbox-label" class:active-leader={isChecked}>
            <input 
              type="checkbox" 
              checked={isChecked} 
              onclick={() => toggleSeminarLeader(teacher.id)} 
            />
            <span>{teacher.name}</span>
          </label>
        {/each}
      </div>
    </div>
  {/if}
{/if}

<div class="dashboard-grid">
  <!-- Card 1: Blankowochen -->
  <div class="dashboard-card glass-card">
    <div class="card-header-row">
      <h3>⬜ Blankowochen (KI-Vorplanung)</h3>
      <button class="btn btn-secondary btn-small" onclick={createBlankWeek} title="Neue Blankowoche erstellen">
        ➕ Neu
      </button>
    </div>
    <div class="plans-list-horizontal">
      {#each weekPlans.filter(p => p.status === 'blanko') as plan}
        <button 
          type="button"
          class="plan-list-item-horizontal" 
          class:active={currentPlan?.id === plan.id}
          onclick={() => selectPlan(plan)}
        >
          <span class="plan-name-full">{plan.name} {plan.isManualOnly ? '🔒' : ''}</span>
          <span class="plan-date-meta">Erstellt: {new Date(plan.createdAt).toLocaleDateString('de-DE')}</span>
        </button>
      {:else}
        <div class="no-plans-label">Keine Blankowochen vorhanden.</div>
      {/each}
    </div>
  </div>

  <!-- Card 2: Entwürfe -->
  <div class="dashboard-card glass-card">
    <div class="card-header-row">
      <h3>⚡ KI-Entwürfe (Review)</h3>
    </div>
    <div class="plans-list-horizontal">
      {#each weekPlans.filter(p => p.status === 'draft') as plan}
        <button 
          type="button"
          class="plan-list-item-horizontal" 
          class:active={currentPlan?.id === plan.id}
          onclick={() => selectPlan(plan)}
        >
          <span class="plan-name-full">{plan.name} {plan.isManualOnly ? '🔒' : ''}</span>
          <span class="plan-date-meta">Erstellt: {new Date(plan.createdAt).toLocaleDateString('de-DE')}</span>
        </button>
      {:else}
        <div class="no-plans-label">Keine Entwürfe im Review.</div>
      {/each}
    </div>
  </div>

  <!-- Card 3: Genehmigt -->
  <div class="dashboard-card glass-card">
    <div class="card-header-row">
      <h3>✓ Genehmigt & Aktiv</h3>
    </div>
    <div class="plans-list-horizontal">
      {#each weekPlans.filter(p => p.status === 'approved') as plan}
        <button 
          type="button"
          class="plan-list-item-horizontal" 
          class:active={currentPlan?.id === plan.id}
          onclick={() => selectPlan(plan)}
        >
          <span class="plan-name-full">{plan.name} {plan.isManualOnly ? '🔒' : ''}</span>
          <span class="plan-date-meta">Erstellt: {new Date(plan.createdAt).toLocaleDateString('de-DE')}</span>
        </button>
      {:else}
        <div class="no-plans-label">Keine aktiven Dienstpläne.</div>
      {/each}
    </div>
  </div>
</div>
{/if}

<!-- Add/Edit Course Modal -->
{#if isModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" onclick={() => isModalOpen = false}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content glass-card" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header">
        <h2>{editingCourse ? 'Kurs bearbeiten' : 'Neuen Kurs erstellen'}</h2>
        <button class="close-btn" onclick={() => isModalOpen = false}>✕</button>
      </div>

      <div class="modal-body">
        <div class="section-title">Kursdetails</div>
        
        <div class="form-group">
          <label class="form-label" for="course-name">Kursname</label>
          <input
            id="course-name"
            type="text"
            class="form-input"
            placeholder="z. B. Vinyasa Power Flow"
            bind:value={formName}
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSave(); } }}
          />
        </div>

        <div class="grid-cols-2" style="gap: 1rem;">
          <div class="form-group">
            <label class="form-label" for="course-style">Yoga-Stil</label>
            <select id="course-style" class="form-select" bind:value={formStyle}>
              {#each YOGA_STYLES as style}
                <option value={style}>{style}</option>
              {/each}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="course-room">Studio-Raum</label>
            <select id="course-room" class="form-select" bind:value={formRoomId}>
              {#each rooms as r}
                <option value={r.id}>{r.name}</option>
              {/each}
            </select>
          </div>
        </div>

        <div class="grid-cols-3" style="gap: 1rem;">
          <div class="form-group">
            <label class="form-label" for="course-day">Wochentag</label>
            <select id="course-day" class="form-select" bind:value={formDayIndex}>
              {#each DAYS as d (d.dayIndex)}
                <option value={d.dayIndex}>
                  {d.label} ({getDayDateString(d.value, d.isEndFriday)}{d.isStartFriday ? ' · Start' : d.isEndFriday ? ' · Abschluss' : ''})
                </option>
              {/each}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="course-start">Startzeit</label>
            <input id="course-start" type="time" class="form-input" bind:value={formStartTime} />
          </div>
          <div class="form-group">
            <label class="form-label" for="course-end">Endzeit</label>
            <input id="course-end" type="time" class="form-input" bind:value={formEndTime} />
          </div>
        </div>

        <div class="divider"></div>
        {#if formStyle.toLowerCase() === 'buffet' || formName.toLowerCase().includes('vollwert-buffet') || formName.toLowerCase().includes('vollwertbuffet')}
          <div style="background: #f7fee7; border: 1px solid #a3e635; color: #365314; padding: 0.85rem 1rem; border-radius: 8px; font-size: 0.9rem;">
            <strong>🍽️ Vollwert-Buffet (Speisesaal):</strong> Für diesen Slot ist keine Personen-Einteilung vorgesehen.
          </div>
        {:else}
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; flex-wrap: wrap; gap: 0.5rem;">
            <div class="section-title" style="margin-bottom: 0;">👤 Personen- / Yogalehrer-Zuweisung</div>
            <button 
              type="button" 
              class="btn-quick-add-teacher"
              onclick={() => openQuickAddPersonModal(true)}
              title="Neue Person / Karma-Yogi anlegen und direkt diesem Kurs zuweisen"
            >
              <span>➕</span> Neue Person / Karma-Yogi anlegen
            </button>
          </div>

          {#if rankedTeacherSuggestions.length > 0}
            {@const isCurrentlyOpenSlot = !formTeacherId && !formCustomTeacherName.trim()}
            <div class="suggestions-panel" class:is-open-slot={isCurrentlyOpenSlot}>
              <div class="suggestions-header">
                <div class="suggestions-title-group">
                  <span class="suggestions-title">
                    ✨ {isCurrentlyOpenSlot ? 'Direkt-Vorschläge für diese offene Stunde' : 'Passende Vorschläge (abgestuft nach Eignung)'}
                  </span>
                  <span class="suggestions-subtitle">
                    Sortiert nach Verfügbarkeit, Seva-Frei, Tageszeit, Regeln &amp; Wochenauslastung
                  </span>
                </div>
                <span class="suggestions-count-badge">
                  {bestSuggestions.length} {bestSuggestions.length === 1 ? 'Treffer' : 'Treffer'}
                </span>
              </div>

              {#if visiblePrimarySuggestions.length > 0}
                <div class="suggestions-list">
                  {#each visiblePrimarySuggestions as rec (rec.teacher.id)}
                    {@const isSelected = formTeacherId === rec.teacher.id}
                    <button
                      type="button"
                      class="suggestion-row tier-{rec.tier}"
                      class:is-selected={isSelected}
                      class:is-top-rank={rec.rank === 1 && (rec.tier === 'ideal' || rec.tier === 'good')}
                      onclick={() => selectSuggestedTeacher(rec)}
                    >
                      <div class="suggestion-row-main">
                        <span class="suggestion-rank" class:rank-first={rec.rank === 1 && (rec.tier === 'ideal' || rec.tier === 'good')}>
                          {rec.rank === 1 && (rec.tier === 'ideal' || rec.tier === 'good') ? '★ 1' : `#${rec.rank}`}
                        </span>
                        <span class="suggestion-name">{rec.teacher.name}</span>
                        <span class="suggestion-role-badge role-{rec.roleLabel === 'Sevaka' ? 'sevaka' : rec.roleLabel === 'Karma-Yogi' ? 'karma' : rec.roleLabel === 'Langzeit-Mithelfer' ? 'mithelfer' : 'guest'}">
                          {rec.roleLabel}
                        </span>
                        <span class="suggestion-tier-pill tier-pill-{rec.tier}">
                          {rec.tierLabel}
                        </span>
                        {#if isSelected}
                          <span class="suggestion-selected-tag">✓ Gewählt</span>
                        {/if}
                      </div>

                      <div class="suggestion-row-meta">
                        {#if rec.reasons.length > 0}
                          <span class="suggestion-reasons">{rec.reasons.join(' · ')}</span>
                        {/if}
                        {#if rec.warnings.length > 0}
                          <span class="suggestion-warning">⚠️ {rec.warnings[0]}</span>
                        {/if}
                      </div>
                    </button>
                  {/each}
                </div>

                <div class="suggestions-footer-actions">
                  {#if totalActionableSuggestionsCount > 5}
                    <button
                      type="button"
                      class="suggestions-toggle-btn"
                      onclick={() => showAllSuggestions = !showAllSuggestions}
                    >
                      {showAllSuggestions
                        ? '▲ Weniger Vorschläge anzeigen'
                        : `▼ Alle ${totalActionableSuggestionsCount} geeigneten Personen anzeigen`}
                    </button>
                  {/if}
                  {#if unavailableSuggestions.length > 0}
                    <button
                      type="button"
                      class="suggestions-toggle-btn muted"
                      onclick={() => showUnavailableSuggestions = !showUnavailableSuggestions}
                    >
                      {showUnavailableSuggestions
                        ? `▲ Nicht verfügbare ausblenden (${unavailableSuggestions.length})`
                        : `ℹ️ Warum fehlen ${unavailableSuggestions.length} Personen?`}
                    </button>
                  {/if}
                </div>
              {:else}
                <div class="suggestions-empty">
                  Aktuell steht keine Person ohne harte Konflikte zur Verfügung.
                  {#if unavailableSuggestions.length > 0}
                    <button
                      type="button"
                      class="suggestions-toggle-btn muted"
                      style="margin-left: 0.5rem;"
                      onclick={() => showUnavailableSuggestions = !showUnavailableSuggestions}
                    >
                      {showUnavailableSuggestions ? 'Gründe ausblenden' : `Gründe anzeigen (${unavailableSuggestions.length})`}
                    </button>
                  {/if}
                </div>
              {/if}

              {#if showUnavailableSuggestions && unavailableSuggestions.length > 0}
                <div class="suggestions-unavailable-box">
                  {#each unavailableSuggestions as rec (rec.teacher.id)}
                    <button
                      type="button"
                      class="unavailable-chip"
                      onclick={() => selectSuggestedTeacher(rec)}
                      title="Trotz Konflikt manuell auswählen: {rec.blockers.join(' | ')}"
                    >
                      <strong>{rec.teacher.name}</strong>
                      <span class="unavailable-role">({rec.roleLabel})</span>:
                      <span>{rec.blockers[0] || 'Nicht verfügbar'}</span>
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}

          <div class="form-group">
            <label class="form-label" for="assign-teacher">Person aus Liste auswählen (nach Eignung sortiert):</label>
            <select
              id="assign-teacher"
              class="form-select"
              bind:value={formTeacherId}
              onchange={() => {
                const t = teachers.find(item => item.id === formTeacherId);
                formCustomTeacherName = t ? t.name : '';
              }}
            >
              <option value={null}>-- Unbesetzt / Offen --</option>
              {#if bestSuggestions.length > 0}
                <optgroup label="⭐ Empfohlen — beste Passung zuerst">
                  {#each bestSuggestions as rec (rec.teacher.id)}
                    <option value={rec.teacher.id}>{formatRecommendationOptionLabel(rec)}</option>
                  {/each}
                </optgroup>
              {/if}
              {#if conditionalSuggestions.length > 0}
                <optgroup label="⚡ Ausweichoptionen / Bedingt geeignet">
                  {#each conditionalSuggestions as rec (rec.teacher.id)}
                    <option value={rec.teacher.id}>{formatRecommendationOptionLabel(rec)}</option>
                  {/each}
                </optgroup>
              {/if}
              {#if unavailableSuggestions.length > 0}
                <optgroup label="🚫 Aktuell nicht verfügbar (Abwesend / Konflikt)">
                  {#each unavailableSuggestions as rec (rec.teacher.id)}
                    <option value={rec.teacher.id}>{formatRecommendationOptionLabel(rec)}</option>
                  {/each}
                </optgroup>
              {/if}
              {#if otherSelectableTeachers.length > 0}
                {@const otherKarma = otherSelectableTeachers.filter(t => t.roleType === 'karma_yogi' || t.roleType === 'guest_teacher' || t.stayStartDate || t.stayEndDate)}
                {@const otherExternal = otherSelectableTeachers.filter(t => t.roleType !== 'karma_yogi' && t.roleType !== 'guest_teacher' && !t.stayStartDate && !t.stayEndDate)}
                {#if otherKarma.length > 0}
                  <optgroup label="⏳ Weitere Karma-Yogis & Gäste (anderes Zeitfenster / ohne Berechtigung)">
                    {#each otherKarma as t (t.id)}
                      <option value={t.id}>
                        ⏳ {t.name} ({t.roleType === 'guest_teacher' ? 'Gast-SL' : 'Karma-Yogi'}{t.isYogaTeacher === false ? ' · kein Yoga' : ''}{t.stayStartDate || t.stayEndDate ? ` | ${formatStayLabel(t)}` : ''})
                      </option>
                    {/each}
                  </optgroup>
                {/if}
                {#if otherExternal.length > 0}
                  <optgroup label="👤 Weitere Personen / Externe (ohne Berechtigung für diese Stundenart)">
                    {#each otherExternal as t (t.id)}
                      <option value={t.id}>👤 {t.name}{t.roleType === 'sevaka' ? ' (Sevaka)' : ''}</option>
                    {/each}
                  </optgroup>
                {/if}
              {/if}
            </select>
          </div>

          <div class="form-group" style="margin-top: 0.5rem;">
            <label class="form-label" for="assign-teacher-custom">Oder Name(n) direkt eintragen / ergänzen:</label>
            <input
              id="assign-teacher-custom"
              type="text"
              class="form-input"
              placeholder="z. B. Pranava oder mehrere Namen (Komma-getrennt)"
              bind:value={formCustomTeacherName}
              onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSave(); } }}
              oninput={() => {
                const trimmed = formCustomTeacherName.trim();
                if (!trimmed) {
                  formTeacherId = null;
                } else {
                  const matched = teachers.find(t => t.name.trim().toLowerCase() === trimmed.toLowerCase());
                  formTeacherId = matched ? matched.id : null;
                }
              }}
            />
          </div>

          <!-- Live Validation Alert Box -->
          {#if formTeacherId || formCustomTeacherName.trim() || activeConflicts.length > 0}
            <div class="live-validation-box">
              <h4>Planungsprüfung (Lehrer & Seminarraum):</h4>
              {#if activeConflicts.length === 0}
                <div class="validation-status status-ok">
                  <span>✓</span> Zuweisung ist konfliktfrei (keine Raum- oder Seminar-Überschneidungen).
                </div>
              {:else}
                <div class="validation-conflicts-list">
                  {#each activeConflicts as c}
                    <div class="conflict-detail {c.type === 'hard' ? 'c-hard' : 'c-soft'}">
                      <span>{c.type === 'hard' ? '🚨 Hartes Limit:' : '⚠️ Präferenz:'}</span>
                      {c.message}
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
        {/if}

        <div class="divider" style="margin: 1.25rem 0 1rem 0;"></div>
        <div class="section-title">🤝 Feste Vereinbarung & Absprachen</div>

        <div class="agreement-edit-box">
          <label class="agreement-checkbox-label">
            <input 
              type="checkbox" 
              class="agreement-main-checkbox" 
              bind:checked={formIsFixedAgreement}
              onchange={() => {
                if (formIsFixedAgreement && !formAgreedTeacherId && formTeacherId) {
                  formAgreedTeacherId = formTeacherId;
                }
              }}
            />
            <div class="agreement-label-text">
              <span class="agreement-headline">✓ Fest vereinbarte Stunde</span>
              <span class="agreement-subtext">Häkchen setzen, wenn dieser Slot verbindlich und dauerhaft mit der Lehrkraft vereinbart ist. Bei Abweichungen im genehmigten Wochenplan wird automatisch das WhatsApp-Bestätigungsfenster ausgelöst.</span>
            </div>
          </label>

          {#if formIsFixedAgreement}
            <div class="agreement-notes-field" style="display: flex; flex-direction: column; gap: 0.75rem;">
              <div>
                <label class="form-label" for="agreement-owner-select">
                  📌 Fest vereinbart für (Stamm-Person dieses Slots):
                </label>
                <select
                  id="agreement-owner-select"
                  class="form-select"
                  bind:value={formAgreedTeacherId}
                >
                  <option value={null}>-- Wie aktuell zugewiesene Person --</option>
                  <optgroup label="Sevakas (Kernteam)">
                    {#each teachers.filter(t => t.roleType === 'sevaka') as t}
                      <option value={t.id}>🧘 {t.name}</option>
                    {/each}
                  </optgroup>
                  <optgroup label="Weitere Unterrichtende">
                    {#each teachers.filter(t => t.roleType !== 'sevaka') as t}
                      <option value={t.id}>👤 {t.name}</option>
                    {/each}
                  </optgroup>
                </select>
                {#if formAgreedTeacherId && formAgreedTeacherId !== formTeacherId}
                  {@const ownerName = teachers.find(t => t.id === formAgreedTeacherId)?.name || 'Stamm-Person'}
                  {@const currentName = formTeacherId ? (teachers.find(t => t.id === formTeacherId)?.name || formCustomTeacherName) : 'Unbesetzt'}
                  <div style="margin-top: 0.4rem; padding: 0.45rem 0.65rem; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 6px; color: #92400e; font-size: 0.8rem; font-weight: 600;">
                    ⚡ Abweichung vom festen Slot erkannt: Fest vereinbart für <strong>{ownerName}</strong>, in dieser Woche eingeteilt: <strong>{currentName}</strong>.
                  </div>
                {/if}
              </div>

              <div>
                <label class="form-label" for="agreement-notes">
                  📝 Notizen & Kontext zur Vereinbarung:
                </label>
                <textarea 
                  id="agreement-notes" 
                  class="form-textarea" 
                  rows="3" 
                  placeholder="z. B. Jeden Donnerstag vormittags mit Alexander fest vereinbart (Anfänger- oder Mittelstufe-Vertretung)." 
                  bind:value={formAgreementNotes}
                ></textarea>
                <span class="form-hint">Hier können Sie individuelle Notizen und Absprachen zu diesem Slot festhalten.</span>
              </div>
            </div>
          {/if}
        </div>
      </div>

      <div class="modal-footer">
        {#if editingCourse}
          <button class="btn btn-danger" style="margin-right: auto;" onclick={() => editingCourse && handleDelete(editingCourse.id)}>
            🗑️ Löschen
          </button>
        {/if}
        <button class="btn btn-secondary" onclick={() => isModalOpen = false}>Abbrechen</button>
        <button class="btn btn-primary" onclick={handleSave}>Speichern</button>
      </div>
    </div>
  </div>
{/if}

<!-- Quick Add Person / Karma-Yogi Modal -->
{#if isQuickPersonModalOpen}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" style="z-index: 1050;" onclick={() => isQuickPersonModalOpen = false}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content glass-card modal-quick-person" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 1.5rem;">✨</span>
          <h2>Neue Person anlegen (Karma-Yogi / Gast-Seminarleiter)</h2>
        </div>
        <button class="close-btn" onclick={() => isQuickPersonModalOpen = false}>✕</button>
      </div>

      <div class="modal-body">
        <p style="color: var(--text-secondary); margin-bottom: 1rem; font-size: 0.9rem; line-height: 1.45;">
          Legen Sie hier direkt eine neue Unterrichtsperson mit Von-Bis-Zeitfenster an. Die Person wird sofort <strong>dauerhaft in der Cloud gespeichert</strong> und kann danach direkt eingeteilt werden.
        </p>

        <div class="grid-cols-2" style="gap: 1rem; display: grid; grid-template-columns: 1fr 1fr;">
          <div class="form-group">
            <label class="form-label" for="quick-name">Name der Person *</label>
            <input 
              id="quick-name" 
              type="text" 
              class="form-input" 
              placeholder="z. B. Johanna Weber" 
              bind:value={quickName} 
            />
          </div>
          <div class="form-group">
            <label class="form-label" for="quick-role">Status / Rolle</label>
            <select id="quick-role" class="form-select" bind:value={quickRole}>
              <option value="karma_yogi">🧡 Karma-Yogi / Langzeit-Mithelfer</option>
              <option value="guest_teacher">⛺ Externer Gast-Seminarleiter</option>
              <option value="external">👤 Externer Yogalehrer</option>
            </select>
          </div>
        </div>

        <div class="grid-cols-2" style="gap: 1rem; display: grid; grid-template-columns: 1fr 1fr; margin-top: 0.5rem;">
          <div class="form-group">
            <label class="form-label" for="quick-start">Im Haus von (Anreise)</label>
            <input id="quick-start" type="date" class="form-input" bind:value={quickStartDate} />
          </div>
          <div class="form-group">
            <label class="form-label" for="quick-end">Im Haus bis (Abreise)</label>
            <input id="quick-end" type="date" class="form-input" bind:value={quickEndDate} />
          </div>
        </div>

        <div class="divider" style="margin: 1rem 0;"></div>

        <div class="section-title" style="font-size: 0.95rem; margin-bottom: 0.5rem;">Unterrichtsberechtigungen</div>
        <div class="checkbox-box-group">
          <label class="custom-checkbox-row">
            <input type="checkbox" bind:checked={quickIsYogaTeacher} />
            <div class="checkbox-text-meta">
              <strong>🧘 Kann Yogastunden unterrichten</strong>
              <span>Ermöglicht Zuteilung zu Anfänger-, Mittelstufen- und Themenstunden.</span>
            </div>
          </label>
          <label class="custom-checkbox-row">
            <input type="checkbox" bind:checked={quickCanLeadMeditation} />
            <div class="checkbox-text-meta">
              <strong>🪷 Kann geführte Meditationen leiten (07:00 Uhr)</strong>
            </div>
          </label>
          <label class="custom-checkbox-row">
            <input type="checkbox" bind:checked={quickCanLeadSatsang} />
            <div class="checkbox-text-meta">
              <strong>🕉️ Kann Satsangs leiten</strong>
            </div>
          </label>
        </div>

        <div class="form-group" style="margin-top: 0.75rem;">
          <label class="form-label" for="quick-notes">Notiz / Aufgaben (optional)</label>
          <input 
            id="quick-notes" 
            type="text" 
            class="form-input" 
            placeholder="z. B. Gibt gerne Anfänger- und Mittelstufenstunden..." 
            bind:value={quickNotes} 
          />
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" onclick={() => isQuickPersonModalOpen = false} disabled={isSavingQuickPerson}>
          Abbrechen
        </button>
        <button class="btn btn-primary" onclick={handleQuickPersonSave} disabled={isSavingQuickPerson}>
          {isSavingQuickPerson ? '⏳ Speichere in Cloud...' : (assignToCurrentCourseOnSave ? '💾 Speichern & sofort zuweisen' : '💾 Speichern & Aktivieren')}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Quick Note Modal for Agreed Slot -->
{#if isQuickNoteModalOpen && quickNoteCourse}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" style="z-index: 1060;" onclick={() => isQuickNoteModalOpen = false}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content glass-card modal-quick-note" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 1.4rem;">🤝</span>
          <h2>Vereinbarte Stunde: Notiz & Details</h2>
        </div>
        <button class="close-btn" onclick={() => isQuickNoteModalOpen = false}>✕</button>
      </div>

      <div class="modal-body">
        <div class="quick-note-course-meta">
          <div style="font-size: 1rem; font-weight: 700; color: #0f172a;">{quickNoteCourse.name}</div>
          <div style="color: #475569; font-size: 0.85rem; margin-top: 0.25rem;">
            📅 {DAYS.find(d => d.isEndFriday === quickNoteIsEndFriday && d.value === quickNoteCourse?.dayOfWeek)?.label || 'Tag'} ({getDayDateString(quickNoteCourse.dayOfWeek, quickNoteIsEndFriday)}) • ⏰ {quickNoteCourse.startTime} - {quickNoteCourse.endTime} • 📍 {rooms.find(r => r.id === quickNoteCourse?.roomId)?.name || 'Raum'}
          </div>
          <div style="margin-top: 0.35rem; color: #065f46; font-size: 0.85rem; font-weight: 600;">
            👤 Eingeteilte Lehrkraft: {getTeacherDisplayName(quickNoteCourse.teacherId, quickNoteCourse.teacherName)}
          </div>
        </div>

        <div class="form-group" style="margin-top: 1.25rem;">
          <label class="form-label" for="quick-note-textarea">
            📝 Notizen & Kontext zur Vereinbarung:
          </label>
          <textarea 
            id="quick-note-textarea" 
            class="form-textarea" 
            rows="4" 
            placeholder="z. B. Jeden Donnerstag vormittags mit Alexander fest vereinbart (Anfänger- oder Mittelstufe-Vertretung)." 
            bind:value={quickNoteText}
          ></textarea>
          <span class="form-hint" style="display: block; margin-top: 0.35rem; color: #64748b; font-size: 0.8rem;">
            Diese Notiz wird direkt im Slot der Admin-Ansicht angezeigt und bleibt dauerhaft für diesen Kurs gespeichert.
          </span>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-secondary" onclick={() => isQuickNoteModalOpen = false}>
          Abbrechen
        </button>
        <button class="btn btn-primary" onclick={saveQuickNote}>
          💾 Notiz speichern
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- WhatsApp Deviation Confirmation Modal ("Bestätigungsfenster") -->
{#if isWhatsAppModalOpen}
  {@const gatewayConfig = getWhatsAppGatewayConfig()}
  {@const hasServerApi = gatewayConfig.provider !== 'wa_link_only'}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="modal-backdrop" style="z-index: 1080;" onclick={() => isWhatsAppModalOpen = false}>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="modal-content glass-card wa-modal-container" onclick={(e) => e.stopPropagation()}>
      <div class="modal-header wa-modal-header">
        <div style="display: flex; align-items: center; gap: 0.65rem;">
          <span style="font-size: 1.65rem;">📲</span>
          <div>
            <h2 style="margin: 0; font-size: 1.25rem;">
              {#if whatsappModalTrigger === 'edit_on_approved'}
                WhatsApp-Benachrichtigung zur manuellen Änderung
              {:else if whatsappModalTrigger === 'approval'}
                WhatsApp-Benachrichtigung zur Wochenfreigabe
              {:else}
                WhatsApp-Check: Fest vereinbarte Stunden
              {/if}
            </h2>
            <div style="font-size: 0.82rem; color: #475569; margin-top: 0.15rem;">
              {#if whatsappModalTrigger === 'approval'}
                ✅ Woche wurde auf „Genehmigt & Veröffentlicht“ gesetzt – Vorschlag für Sevakas mit Abweichung von festen Stunden:
              {:else if whatsappModalTrigger === 'edit_on_approved'}
                ⚡ Manuelle Anpassung im veröffentlichten Wochenplan – möchtest du diese geänderte Stunde jetzt per WhatsApp mitteilen?
              {:else}
                Übersicht der Abweichungen von „Fest vereinbarten“ Slots ({currentPlan?.name || 'Aktuelle Woche'})
              {/if}
            </div>
          </div>
        </div>
        <button class="close-btn" onclick={() => isWhatsAppModalOpen = false}>✕</button>
      </div>

      <div class="modal-body wa-modal-body">
        {#if !isPlanApproved(currentPlan)}
          <div class="wa-draft-banner">
            <span>⏳</span>
            <div>
              <strong>Hinweis: Dieser Wochenplan ist aktuell noch ein Entwurf.</strong>
              Automatische Benachrichtigungen werden regulär erst ausgelöst, sobald der Plan auf <em>„Genehmigt & Veröffentlicht“</em> steht. Du kannst die Vorschau hier aber bereits prüfen oder vorab senden.
            </div>
          </div>
        {/if}

        {#if activeWhatsAppItems.length === 0}
          <div class="wa-empty-state">
            <div style="font-size: 2.2rem; margin-bottom: 0.5rem;">🎉</div>
            <h3>Keine Abweichungen von festen Slots!</h3>
            <p>
              Alle als <strong>„🤝 Fest vereinbart“</strong> markierten Slots stimmen in dieser Woche exakt mit den eingeteilten Sevakas überein.
            </p>
          </div>
        {:else}
          <div class="wa-list-container">
            {#each activeWhatsAppItems as dev (dev.teacher.id)}
              {@const isSelected = whatsappSelectedIds.includes(dev.teacher.id)}
              {@const isExpanded = !!whatsappExpandedIds[dev.teacher.id]}
              {@const isSending = !!whatsappSendingIds[dev.teacher.id]}
              {@const fb = whatsappFeedback[dev.teacher.id]}
              <div class="wa-deviation-card" class:wa-card-notified={dev.alreadyNotified}>
                <div class="wa-card-top">
                  <label class="wa-person-check">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onchange={() => toggleWhatsAppSelection(dev.teacher.id)}
                    />
                    <span class="wa-person-name">{dev.teacher.name}</span>
                  </label>

                  <div class="wa-status-badges">
                    {#if dev.alreadyNotified}
                      <span class="wa-badge wa-badge-done" title="Für genau diesen Planungsstand wurde bereits benachrichtigt">
                        ✓ Bereits benachrichtigt
                      </span>
                    {:else if dev.mode === 'manual_edit'}
                      <span class="wa-badge wa-badge-new">
                        ⚡ Geänderte Stunde
                      </span>
                    {:else}
                      <span class="wa-badge wa-badge-new">
                        🔔 Abweichung (Fester Slot)
                      </span>
                    {/if}
                  </div>
                </div>

                {#if dev.categoryBreakdown.length > 0}
                  <!-- Soll -> Ist Category Summary Pills (only for fixed-slot check) -->
                  <div class="wa-category-pills">
                    {#each dev.categoryBreakdown as cat}
                      <div
                        class="wa-cat-pill"
                        class:wa-cat-plus={cat.diff > 0}
                        class:wa-cat-minus={cat.diff < 0}
                        class:wa-cat-equal={cat.diff === 0}
                      >
                        <span class="wa-cat-name">{cat.category}:</span>
                        <strong>{cat.soll} → {cat.ist}</strong>
                        {#if cat.diff > 0}
                          <span class="wa-cat-delta">(+{cat.diff})</span>
                        {:else if cat.diff < 0}
                          <span class="wa-cat-delta">({cat.diff})</span>
                        {:else}
                          <span class="wa-cat-delta">(✓)</span>
                        {/if}
                      </div>
                    {/each}
                  </div>
                {/if}

                <!-- Concrete Slot Changes -->
                <div class="wa-changes-list">
                  {#each dev.uiChangeSummaries as summary}
                    <div
                      class="wa-change-item"
                      class:wa-change-missing={summary.kind === 'missing'}
                      class:wa-change-extra={summary.kind === 'added'}
                      class:wa-change-swap={summary.kind === 'swap' || summary.kind === 'modified'}
                    >
                      <span>
                        {#if summary.kind === 'missing'}
                          ❌
                        {:else if summary.kind === 'added'}
                          ➕
                        {:else if summary.kind === 'swap'}
                          🔄
                        {:else}
                          ✏️
                        {/if}
                        <strong>{summary.text}</strong>
                      </span>
                      {#if summary.badge}
                        <span class="wa-sub-tag">{summary.badge}</span>
                      {/if}
                    </div>
                  {/each}
                </div>

                <!-- Phone input + Actions row -->
                <div class="wa-card-controls">
                  <div class="wa-phone-box">
                    <label for="wa-phone-{dev.teacher.id}">📱 WhatsApp-Nr.:</label>
                    <input
                      id="wa-phone-{dev.teacher.id}"
                      type="text"
                      class="form-input wa-phone-input"
                      placeholder="z. B. 0170 1234567"
                      bind:value={whatsappPhoneDrafts[dev.teacher.id]}
                    />
                  </div>

                  <div class="wa-action-buttons">
                    <button
                      type="button"
                      class="btn-wa-preview"
                      onclick={() => toggleWhatsAppPreviewExpand(dev.teacher.id)}
                    >
                      {isExpanded ? '▴ Text ausblenden' : '▾ Nachricht prüfen/bearbeiten'}
                    </button>

                    <button
                      type="button"
                      class="btn-wa-send-direct"
                      onclick={() => handleWhatsAppLinkSend(dev)}
                      title="Öffnet WhatsApp (Web/App) kostenlos mit fertig ausgefüllter Nachricht"
                    >
                      💬 Per WhatsApp senden
                    </button>

                    {#if hasServerApi}
                      <button
                        type="button"
                        class="btn-wa-send-api"
                        onclick={() => handleWhatsAppApiSend(dev)}
                        disabled={isSending}
                        title="Versendet die Nachricht automatisch im Hintergrund über das konfigurierte API-Gateway"
                      >
                        {isSending ? '⏳ Sendet...' : '🚀 Direkt-API'}
                      </button>
                    {/if}

                    {#if !dev.alreadyNotified}
                      <button
                        type="button"
                        class="btn-wa-mark-done"
                        onclick={() => handleMarkDeviationDone(dev)}
                        title="Ohne Senden als bereits informiert markieren"
                      >
                        ✓ Erledigt
                      </button>
                    {/if}
                  </div>
                </div>

                {#if isExpanded}
                  <div class="wa-message-editor">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
                      <span style="font-size: 0.78rem; font-weight: 600; color: #475569;">Vorschau & Bearbeitung des WhatsApp-Textes:</span>
                      <button
                        type="button"
                        class="btn-wa-copy"
                        onclick={() => copyWhatsAppMessage(dev.teacher.id, dev.messageText)}
                      >
                        📋 Text kopieren
                      </button>
                    </div>
                    <textarea
                      class="form-textarea wa-message-textarea"
                      rows="8"
                      bind:value={whatsappMessageDrafts[dev.teacher.id]}
                    ></textarea>
                  </div>
                {/if}

                {#if fb}
                  <div class="wa-feedback-row" class:wa-fb-ok={fb.type === 'ok'} class:wa-fb-err={fb.type === 'err'}>
                    {fb.type === 'ok' ? '✅' : '⚠️'} {fb.text}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <div class="modal-footer wa-modal-footer">
        <a href={appPath('/settings')} class="wa-settings-link" title="Optionales kostenloses Auto-Gateway (Green-API / Meta / Webhook) einrichten">
          ⚙️ Gateway-Einstellungen
        </a>
        <div style="display: flex; gap: 0.6rem; margin-left: auto; flex-wrap: wrap;">
          {#if activeWhatsAppItems.some(d => !d.alreadyNotified)}
            <button type="button" class="btn btn-secondary" onclick={handleMarkAllDeviationsDone}>
              ✓ Alle als informiert markieren
            </button>
          {/if}
          {#if hasServerApi && activeWhatsAppItems.length > 0}
            <button
              type="button"
              class="btn btn-primary"
              style="background: #16a34a; border-color: #15803d;"
              onclick={handleWhatsAppBatchApiSend}
              disabled={whatsappBatchSending || whatsappSelectedIds.length === 0}
            >
              {whatsappBatchSending ? '⏳ Sende Nachrichten...' : `🚀 Ausgewählte (${whatsappSelectedIds.length}) automatisch senden`}
            </button>
          {/if}
          <button type="button" class="btn btn-secondary" onclick={() => isWhatsAppModalOpen = false}>
            Schließen
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<WochenplanPrintModal
  open={isPrintModalOpen}
  weekCode={activeWeekCodeForPrint}
  weekNumber={activeWeekNumberForPrint}
  dateRangeLabel={`${getDayDateString(5, false)} – ${getDayDateString(5, true)}`}
  days={printDayColumns}
  {courses}
  {endFridayCourses}
  teachers={allFilterableTeachers}
  {rooms}
  {registeredSeminars}
  initialTeacherId={selectedTeacherFilter !== 'all' ? selectedTeacherFilter : ''}
  initialRoomId={selectedRoomFilter}
  isAdmin={true}
  isWeekApproved={isPlanApproved(currentPlan)}
  isNextWeekApproved={isPlanApproved(nextPlan)}
  {getTeacherDisplayName}
  {isTeacherVisibleForCourse}
  {getCourseColor}
  onClose={() => (isPrintModalOpen = false)}
/>

<style>
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border-color);
    padding-bottom: 1.5rem;
    margin-bottom: 2rem;
  }

  .title-section h1 {
    font-size: 2rem;
    font-weight: 700;
    margin: 0.25rem 0 0.5rem;
  }

  .title-section p {
    color: var(--text-secondary);
  }

  /* Filters Toolbar */
  .filters-bar {
    display: flex;
    gap: 2rem;
    align-items: center;
    padding: 1rem 1.5rem;
    margin-bottom: 2rem;
    flex-wrap: wrap;
  }

  .filter-group {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .filter-group label {
    margin-bottom: 0;
    white-space: nowrap;
  }

  .filter-select {
    min-width: 225px;
    width: auto;
    padding: 0.5rem 1rem;
  }

  /* Main Tabs Switcher (Wochenplan & Seminare) */
  .schedule-view-tabs-container {
    margin-bottom: 1.25rem;
    padding: 0.5rem;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  }

  .schedule-view-tabs-nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .schedule-view-tab-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.65rem 1.25rem;
    border-radius: 12px;
    border: 1.5px solid #e2e8f0;
    background: #f8fafc;
    color: #475569;
    font-size: 0.95rem;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  }

  .schedule-view-tab-btn:hover {
    background: #f1f5f9;
    border-color: #cbd5e1;
    color: #1e293b;
    transform: translateY(-1px);
  }

  .schedule-view-tab-btn.active {
    background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
    border-color: #c2410c;
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(234, 88, 12, 0.25);
  }

  .schedule-view-tab-btn.orga-tab-btn.active {
    background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
    border-color: #0369a1;
    color: #ffffff;
    box-shadow: 0 4px 14px rgba(2, 132, 199, 0.3);
  }

  .tab-dropdown-container {
    position: relative;
    display: inline-flex;
  }

  .active-sub-indicator {
    font-size: 0.72rem;
    font-weight: 700;
    opacity: 0.95;
    background: rgba(255, 255, 255, 0.25);
    color: #ffffff;
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    margin-left: 0.2rem;
  }

  .schedule-view-tab-btn:not(.active) .active-sub-indicator {
    background: #e2e8f0;
    color: #475569;
  }

  .tab-dropdown-chevron {
    font-size: 0.8rem;
    margin-left: 0.15rem;
    transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    display: inline-block;
  }

  .tab-dropdown-chevron.open {
    transform: rotate(180deg);
  }

  .tab-dropdown-menu {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    min-width: 210px;
    background: #ffffff;
    border: 1.5px solid #e2e8f0;
    border-radius: 14px;
    box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 8px 10px -6px rgba(0, 0, 0, 0.08);
    padding: 0.4rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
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

  .tab-dropdown-item {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.6rem 0.85rem;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: #334155;
    font-size: 0.9rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    text-align: left;
    width: 100%;
    box-sizing: border-box;
    transition: all 0.15s ease;
  }

  .tab-dropdown-item:hover {
    background: #f1f5f9;
    color: #0f172a;
    transform: translateX(2px);
  }

  .tab-dropdown-item.item-active {
    background: #e0f2fe;
    color: #0369a1;
    font-weight: 700;
  }

  .dropdown-item-icon {
    font-size: 1.1rem;
  }

  .dropdown-item-label {
    flex: 1;
  }

  .dropdown-item-check {
    color: #0284c7;
    font-weight: 800;
    font-size: 0.9rem;
    margin-left: 0.35rem;
  }

  .legend-container {
    display: flex;
    gap: 1.25rem;
    margin-left: auto;
    flex-wrap: wrap;
  }

  .legend-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.85rem;
    color: var(--text-secondary);
  }

  .legend-room-btn {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 0.25rem 0.55rem;
    cursor: pointer;
    font-weight: 600;
    transition: all 0.15s ease;
  }

  .legend-room-btn:hover {
    background: #f1f5f9;
    border-color: #cbd5e1;
    color: #0f172a;
    transform: translateY(-1px);
  }

  .legend-color {
    width: 12px;
    height: 12px;
    border-radius: 4px;
  }

  /* Ranked Teacher Suggestions Panel in Slot Modal */
  .suggestions-panel {
    background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 0.75rem 0.85rem;
    margin-bottom: 0.85rem;
  }

  .suggestions-panel.is-open-slot {
    background: linear-gradient(180deg, #f0fdf4 0%, #ecfdf5 100%);
    border: 1.5px solid #86efac;
    box-shadow: 0 2px 10px rgba(16, 185, 129, 0.08);
  }

  .suggestions-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.6rem;
  }

  .suggestions-title-group {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
  }

  .suggestions-title {
    font-size: 0.84rem;
    font-weight: 700;
    color: #0f172a;
  }

  .suggestions-subtitle {
    font-size: 0.72rem;
    color: #475569;
  }

  .suggestions-count-badge {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.18rem 0.5rem;
    border-radius: 9999px;
    background: #dcfce7;
    color: #166534;
    border: 1px solid #86efac;
    white-space: nowrap;
  }

  .suggestions-list {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    max-height: 265px;
    overflow-y: auto;
    padding-right: 2px;
  }

  .suggestion-row {
    width: 100%;
    text-align: left;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 0.5rem 0.65rem;
    cursor: pointer;
    transition: all 0.14s ease;
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .suggestion-row:hover {
    border-color: #10b981;
    background: #f0fdf4;
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(16, 185, 129, 0.12);
  }

  .suggestion-row.is-top-rank {
    border-color: #34d399;
    background: linear-gradient(90deg, #ecfdf5 0%, #ffffff 70%);
  }

  .suggestion-row.tier-conditional {
    border-color: #fde68a;
    background: #fffdf5;
  }

  .suggestion-row.tier-conditional:hover {
    border-color: #f59e0b;
    background: #fffbeb;
  }

  .suggestion-row.is-selected {
    border: 2px solid #059669;
    background: #ecfdf5;
    box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.16);
  }

  .suggestion-row-main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .suggestion-rank {
    font-size: 0.7rem;
    font-weight: 800;
    min-width: 1.7rem;
    text-align: center;
    padding: 0.1rem 0.35rem;
    border-radius: 6px;
    background: #f1f5f9;
    color: #475569;
  }

  .suggestion-rank.rank-first {
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    color: #ffffff;
  }

  .suggestion-name {
    font-size: 0.88rem;
    font-weight: 700;
    color: #0f172a;
  }

  .suggestion-role-badge {
    font-size: 0.67rem;
    font-weight: 700;
    padding: 0.1rem 0.42rem;
    border-radius: 9999px;
    border: 1px solid transparent;
  }

  .suggestion-role-badge.role-sevaka {
    background: #eef2ff;
    color: #3730a3;
    border-color: #c7d2fe;
  }

  .suggestion-role-badge.role-karma {
    background: #ffedd5;
    color: #9a3412;
    border-color: #fdba74;
  }

  .suggestion-role-badge.role-mithelfer {
    background: #fef3c7;
    color: #92400e;
    border-color: #fcd34d;
  }

  .suggestion-role-badge.role-guest {
    background: #f3e8ff;
    color: #6b21a8;
    border-color: #d8b4fe;
  }

  .suggestion-tier-pill {
    margin-left: auto;
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.12rem 0.48rem;
    border-radius: 9999px;
  }

  .tier-pill-ideal {
    background: #dcfce7;
    color: #166534;
  }

  .tier-pill-good {
    background: #e0f2fe;
    color: #075985;
  }

  .tier-pill-conditional {
    background: #fef3c7;
    color: #92400e;
  }

  .suggestion-selected-tag {
    font-size: 0.7rem;
    font-weight: 800;
    color: #047857;
  }

  .suggestion-row-meta {
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    padding-left: 2.1rem;
  }

  .suggestion-reasons {
    font-size: 0.74rem;
    color: #475569;
    line-height: 1.35;
  }

  .suggestion-warning {
    font-size: 0.72rem;
    color: #b45309;
    line-height: 1.3;
  }

  .suggestions-footer-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .suggestions-toggle-btn {
    background: none;
    border: none;
    padding: 0.15rem 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: #047857;
    cursor: pointer;
  }

  .suggestions-toggle-btn:hover {
    text-decoration: underline;
  }

  .suggestions-toggle-btn.muted {
    color: #64748b;
  }

  .suggestions-empty {
    font-size: 0.8rem;
    color: #64748b;
    padding: 0.35rem 0;
  }

  .suggestions-unavailable-box {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px dashed #cbd5e1;
  }

  .unavailable-chip {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 0.25rem 0.5rem;
    font-size: 0.72rem;
    color: #64748b;
    cursor: pointer;
    text-align: left;
  }

  .unavailable-chip:hover {
    border-color: #f87171;
    background: #fef2f2;
    color: #991b1b;
  }

  .unavailable-role {
    color: #94a3b8;
  }

  /* Live Validation Alert Box in Modal */
  .live-validation-box {
    background: #f8fafc;
    border: 1px solid var(--border-color);
    border-radius: 8px;
    padding: 1rem;
    margin-top: 0.5rem;
  }

  .live-validation-box h4 {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text-secondary);
    margin-bottom: 0.5rem;
  }

  .validation-status {
    font-size: 0.85rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem;
    border-radius: 6px;
  }

  .status-ok {
    background: var(--success-glow);
    color: var(--success-hover);
    border: 1px solid rgba(16, 185, 129, 0.2);
  }

  .validation-conflicts-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .conflict-detail {
    font-size: 0.8rem;
    padding: 0.4rem 0.75rem;
    border-radius: 6px;
    border: 1px solid;
    line-height: 1.4;
  }

  .conflict-detail span {
    font-weight: 700;
  }

  .c-hard {
    background: var(--danger-glow);
    color: var(--danger-hover);
    border-color: rgba(239, 68, 68, 0.2);
  }

  .c-soft {
    background: var(--warning-glow);
    color: var(--warning-hover);
    border-color: rgba(245, 158, 11, 0.2);
  }

  /* Modal Styling Extensions */
  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border-color);
    padding-bottom: 1rem;
    margin-bottom: 1.5rem;
  }

  .close-btn {
    background: none;
    border: none;
    color: var(--text-muted);
    font-size: 1.25rem;
    cursor: pointer;
    transition: var(--transition-smooth);
  }

  .close-btn:hover {
    color: var(--text-primary);
  }

  .modal-body {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .section-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--primary-hover);
    margin-bottom: 0.25rem;
  }

  .divider {
    height: 1px;
    background: var(--border-color);
    margin: 0.5rem 0;
  }

  .modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    border-top: 1px solid var(--border-color);
    padding-top: 1rem;
    margin-top: 1.5rem;
  }

  /* Wochenkursplan Calendar Grid Layout (Rapla style) */
  .calendar-grid-container {
    width: 100%;
    overflow-x: auto;
    border-radius: 8px;
    border: 1px solid #c8c8c8;
    background: #eef2f5;
    padding: 2px;
    margin-bottom: 2.5rem;
  }

  .calendar-grid {
    display: grid;
    grid-template-columns: 74px repeat(8, minmax(122px, 1fr));
    grid-auto-rows: auto;
    background-color: #c8c8c8; /* border color between cells */
    gap: 1px; /* grid line gap */
    width: 100%;
    min-width: 1050px; /* prevent squishing for 8-day Friday-to-Friday view */
  }

  .header-start-friday {
    border-top: 3px solid #0284c7 !important;
  }

  .header-end-friday {
    border-top: 3px solid #a21caf !important;
    background: #fdfaff !important;
  }

  .end-friday-column-cell {
    background: #fefcff;
  }

  .day-cycle-pill {
    display: inline-block;
    font-size: 0.6rem;
    font-weight: 700;
    padding: 0.06rem 0.34rem;
    border-radius: 9999px;
    margin-top: 2px;
    text-transform: uppercase;
    letter-spacing: 0.02em;
    line-height: 1.25;
  }

  .day-cycle-pill.start {
    background: #e0f2fe;
    color: #0369a1;
    border: 1px solid #bae6fd;
  }

  .day-cycle-pill.end {
    background: #fae8ff;
    color: #a21caf;
    border: 1px solid #f5d0fe;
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
    border-top: 3px solid #8fd1f2; /* Cyan/blue accent top border from Rapla screenshot */
  }

  .header-tdot {
    background: #fffbeb !important;
    border-top: 3px solid #d97706 !important;
  }

  .tdot-header-pill {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    background: linear-gradient(135deg, #fef3c7, #fde68a);
    border: 1px solid #f59e0b;
    border-radius: 6px;
    padding: 2px 5px;
    margin-bottom: 3px;
    width: 96%;
    box-sizing: border-box;
  }

  .tdot-header-title {
    font-size: 0.65rem;
    font-weight: 800;
    color: #92400e;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tdot-header-toggle-btn {
    background: #ffffff;
    border: 1px solid #d97706;
    color: #92400e;
    border-radius: 4px;
    font-size: 0.62rem;
    font-weight: 800;
    padding: 1px 5px;
    cursor: pointer;
    white-space: nowrap;
    font-family: inherit;
    transition: all 0.15s ease;
  }

  .tdot-header-toggle-btn:hover {
    background: #d97706;
    color: #ffffff;
  }

  .tdot-column-cell {
    gap: 3px !important;
    padding: 3px !important;
    background: #fffdf9 !important;
  }

  .tdot-mini-card {
    padding: 3px 6px;
    border-radius: 5px;
    border: 1px solid rgba(0, 0, 0, 0.08);
    font-size: 0.72rem;
    line-height: 1.2;
    cursor: pointer;
    transition: all 0.15s ease;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
  }

  .tdot-mini-card:hover {
    transform: translateY(-1px);
    box-shadow: 0 2px 5px rgba(0, 0, 0, 0.08);
  }

  .tdot-mini-card.tdot-unassigned {
    border-style: dashed;
    border-color: #ef4444;
  }

  .tdot-mini-main {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
  }

  .tdot-mini-time {
    font-size: 0.66rem;
    font-weight: 800;
    color: #475569;
    flex-shrink: 0;
  }

  .tdot-mini-title {
    font-size: 0.72rem;
    font-weight: 700;
    color: #1e293b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
    min-width: 0;
  }

  .tdot-mini-expand-btn {
    background: rgba(255, 255, 255, 0.7);
    border: 1px solid rgba(0, 0, 0, 0.12);
    border-radius: 3px;
    font-size: 0.62rem;
    line-height: 1;
    padding: 1px 4px;
    cursor: pointer;
    color: #475569;
    flex-shrink: 0;
  }

  .tdot-mini-expand-btn:hover {
    background: #ffffff;
    color: #0f172a;
  }

  .tdot-mini-sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    margin-top: 1px;
    font-size: 0.65rem;
    color: #475569;
  }

  .tdot-mini-room {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 48%;
    opacity: 0.85;
  }

  .tdot-mini-teacher {
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 52%;
  }

  .tdot-mini-details {
    margin-top: 4px;
    padding-top: 4px;
    border-top: 1px dashed rgba(0, 0, 0, 0.15);
    font-size: 0.68rem;
    color: #334155;
    display: flex;
    flex-direction: column;
    gap: 2px;
    white-space: normal;
  }

  .tdot-mini-assign-hint {
    color: #c2410c;
    font-weight: 700;
    margin-top: 2px;
  }

  .tdot-group-toggle-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 4px 6px;
    border-radius: 5px;
    border: 1px dashed #d97706;
    background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
    color: #92400e;
    font-size: 0.68rem;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
    transition: all 0.15s ease;
    text-align: left;
  }

  .tdot-group-toggle-btn:hover {
    background: #fde68a;
    border-style: solid;
  }

  .tdot-group-toggle-btn.is-open {
    background: #f8fafc;
    border-color: #94a3b8;
    color: #475569;
  }

  .tdot-group-toggle-left {
    display: flex;
    align-items: center;
    gap: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tdot-group-toggle-right {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .tdot-group-count-pill {
    background: rgba(217, 119, 6, 0.15);
    color: #92400e;
    padding: 0px 4px;
    border-radius: 999px;
    font-size: 0.62rem;
    font-weight: 800;
  }

  .tdot-group-chevron {
    font-size: 0.7rem;
  }

  .week-header {
    font-weight: 700;
    font-size: 0.85rem;
    color: #444;
    background: #eaeaea;
    border-top: 3px solid #666;
  }

  .day-header {
    color: #333;
  }

  .header-schweigetag {
    background: #fdf4ff;
    border-top: 3px solid #c026d3;
  }

  .header-today.header-schweigetag {
    background: #faf5ff;
    border-top: 3px solid #9333ea;
  }

  .schweigetag-pill {
    background: #f3e8ff;
    border: 1px solid #d8b4fe;
    border-radius: 6px;
    padding: 3px 4px;
    margin-bottom: 4px;
    text-align: center;
    width: 95%;
    box-shadow: 0 1px 2px rgba(147, 51, 234, 0.1);
  }

  .schweigetag-pill-title {
    font-size: 0.72rem;
    font-weight: 800;
    color: #7e22ce;
    letter-spacing: 0.01em;
    line-height: 1.1;
  }

  .schweigetag-pill-sub {
    font-size: 0.62rem;
    font-weight: 600;
    color: #9333ea;
    line-height: 1.15;
    margin-top: 1px;
  }

  .header-today {
    background: #eef9ff;
    border-top: 3px solid var(--primary);
  }

  .day-label-short {
    font-size: 0.8rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .day-date {
    font-size: 0.8rem;
    color: #555;
  }

  .grid-midday-gap {
    grid-column: 1 / -1;
    background: #c8c8c8;
    height: 8px;
    min-height: 8px;
    box-sizing: border-box;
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
    transition: background-color 0.15s ease;
  }

  .grid-content-cell.admin-clickable-cell {
    cursor: pointer;
  }

  .grid-content-cell.admin-clickable-cell:hover {
    background: #fff7ed;
  }

  .grid-content-cell.empty-clickable-cell:hover {
    background: #fdf2f8;
  }

  .cell-add-hint {
    margin-top: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px dashed rgba(150, 0, 64, 0.35);
    color: #960040;
    background: rgba(255, 255, 255, 0.85);
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.01em;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.14s ease;
  }

  .grid-content-cell.empty-clickable-cell .cell-add-hint {
    margin: auto;
    padding: 4px 10px;
  }

  .grid-content-cell.admin-clickable-cell:hover .cell-add-hint {
    opacity: 1;
  }

  /* Rapla Course Card Styling */
  .course-card-rapla {
    padding: 6px 8px;
    border-radius: 4px;
    box-shadow: 0 1px 2px rgba(0,0,0,0.1);
    cursor: pointer;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 2px;
    transition: transform 0.1s ease, box-shadow 0.1s ease;
    flex-shrink: 0;
  }

  .course-card-rapla:hover {
    transform: translateY(-1px);
    box-shadow: 0 3px 6px rgba(0,0,0,0.15);
  }

  .card-top-line {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.68rem;
    font-weight: 700;
    color: #555;
  }

  .card-time {
    white-space: nowrap;
  }

  .card-room {
    font-weight: 700;
    font-size: 0.65rem;
    max-width: 60px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-title-line {
    font-size: 0.82rem;
    font-weight: 700;
    color: #000000;
    line-height: 1.25;
  }

  .card-teacher-line {
    font-size: 0.72rem;
    font-weight: 500;
    color: #444;
  }

  /* Agreed Slot Subtle Styling */
  .course-card-rapla.is-agreed-card {
    border-left: 4px solid #e11d48 !important;
    box-shadow: 0 1px 3px rgba(225, 29, 72, 0.15) !important;
  }

  .course-card-rapla.is-agreed-card:hover {
    box-shadow: 0 3px 6px rgba(225, 29, 72, 0.25) !important;
  }

  .note-indicator-dot {
    font-size: 0.72rem;
    margin-left: 4px;
    vertical-align: middle;
    display: inline-block;
  }

  .btn-agreed-filter {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem 0.75rem;
    font-size: 0.85rem;
    font-weight: 600;
    border-radius: 6px;
    border: 1px solid #f43f5e;
    background: #fff1f2;
    color: #be123c;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .btn-agreed-filter:hover {
    background: #ffe4e6;
  }

  .btn-agreed-filter.active {
    background: #e11d48;
    color: #ffffff;
    border-color: #be123c;
    box-shadow: 0 2px 4px rgba(225, 29, 72, 0.25);
  }

  /* Agreement section in edit modal */
  .agreement-edit-box {
    background: #fff1f2;
    border: 1.5px solid #fecdd3;
    border-radius: 8px;
    padding: 1rem;
    margin-top: 0.5rem;
  }

  .agreement-checkbox-label {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    cursor: pointer;
    user-select: none;
  }

  .agreement-main-checkbox {
    width: 1.25rem;
    height: 1.25rem;
    accent-color: #e11d48;
    margin-top: 0.15rem;
    cursor: pointer;
    flex-shrink: 0;
  }

  .agreement-headline {
    font-weight: 700;
    color: #9f1239;
    font-size: 0.95rem;
    display: block;
  }

  .agreement-subtext {
    font-size: 0.8rem;
    color: #be123c;
    display: block;
    margin-top: 0.25rem;
    line-height: 1.35;
  }

  .agreement-notes-field {
    margin-top: 0.85rem;
    padding-top: 0.75rem;
    border-top: 1px dashed #fecdd3;
  }

  .form-textarea {
    width: 100%;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--border-color, #cbd5e1);
    border-radius: 6px;
    font-family: inherit;
    font-size: 0.9rem;
    resize: vertical;
    box-sizing: border-box;
    transition: border-color 0.15s ease;
  }

  .form-textarea:focus {
    outline: none;
    border-color: #059669;
    box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.15);
  }

  .modal-quick-note {
    max-width: 480px;
    width: 92%;
  }

  .quick-note-course-meta {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    padding: 0.75rem;
  }

  /* Swami Sivananda Birthday Puja Card - Special Hindu Aesthetic */
  .sivananda-puja-card {
    background: #fffbeb !important;
    background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 45%, #fed7aa 100%) !important;
    border: 1.5px solid #f59e0b !important;
    border-left: 6px solid #d97706 !important;
    border-radius: 6px !important;
    box-shadow: 0 3px 10px rgba(217, 119, 6, 0.2), 0 0 0 1px rgba(245, 158, 11, 0.2) !important;
    padding: 6px 8px !important;
    position: relative;
    overflow: hidden;
    box-sizing: border-box !important;
    width: 100% !important;
  }

  .sivananda-puja-card:hover {
    box-shadow: 0 5px 14px rgba(217, 119, 6, 0.35), 0 0 0 1.5px #f59e0b !important;
    transform: translateY(-1px);
  }

  .puja-top-badge-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4px;
    margin-bottom: 2px;
  }

  .puja-time-badge {
    font-size: 0.7rem;
    font-weight: 800;
    color: #92400e;
    white-space: nowrap;
  }

  .puja-festive-badge {
    background: #fef3c7;
    background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
    color: #92400e;
    font-size: 0.6rem;
    font-weight: 800;
    padding: 1px 5px;
    border-radius: 10px;
    border: 1px solid #f59e0b;
    white-space: nowrap;
  }

  .puja-card-body {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 1px 0;
  }

  .puja-img-wrapper {
    position: relative;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    max-width: 44px;
    max-height: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .puja-sivananda-portrait {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    max-width: 44px;
    max-height: 44px;
    border-radius: 50%;
    object-fit: cover;
    display: block;
    border: 2px solid #d97706;
    box-shadow: 0 0 6px rgba(245, 158, 11, 0.4);
    background-color: #ffffff;
    flex-shrink: 0;
  }

  .puja-om-sparkle {
    position: absolute;
    bottom: -2px;
    right: -3px;
    font-size: 0.75rem;
    line-height: 1;
    background: #fffbeb;
    border: 1px solid #f59e0b;
    border-radius: 50%;
    padding: 0 1px;
    z-index: 2;
  }

  .puja-card-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
    overflow: hidden;
  }

  .puja-title {
    font-size: 0.82rem;
    font-weight: 800;
    color: #78350f;
    line-height: 1.2;
    margin: 0;
    word-break: break-word;
  }

  .puja-title-text {
    color: #78350f;
    font-weight: 800;
    display: inline-block;
  }

  .puja-room-label {
    font-size: 0.65rem;
    font-weight: 700;
    color: #c2410c;
  }

  .puja-teacher-line {
    font-size: 0.65rem;
    font-weight: 700;
    color: #92400e;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .puja-ornament-footer {
    text-align: center;
    font-size: 0.58rem;
    color: #b45309;
    letter-spacing: 0.12em;
    margin-top: 1px;
    opacity: 0.85;
  }

  /* Bottom Management Sections */
  .bottom-section-title {
    margin-top: 1rem;
    margin-bottom: 1.5rem;
    border-bottom: 2px solid var(--border-color);
    padding-bottom: 0.75rem;
  }

  .bottom-section-title h2 {
    font-size: 1.4rem;
    font-weight: 700;
    color: var(--text-primary);
  }

  .bottom-section-title p {
    font-size: 0.9rem;
    color: var(--text-secondary);
  }

  .dashboard-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.5rem;
    margin-bottom: 3rem;
  }

  @media (max-width: 992px) {
    .dashboard-grid {
      grid-template-columns: 1fr;
    }
  }

  .dashboard-card {
    padding: 1.25rem;
    background: #ffffff;
    border: 1px solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-height: 200px;
  }

  .card-header-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid var(--border-color);
    padding-bottom: 0.5rem;
  }

  .card-header-row h3 {
    font-size: 0.95rem;
    font-weight: 700;
    margin: 0;
    color: var(--text-primary);
  }

  .plans-list-horizontal {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    max-height: 240px;
    overflow-y: auto;
  }

  .plan-list-item-horizontal {
    display: flex;
    flex-direction: column;
    padding: 0.75rem;
    background: #f8fafc;
    border: 1px solid var(--border-color);
    border-radius: 6px;
    cursor: pointer;
    text-align: left;
    transition: var(--transition-smooth);
    width: 100%;
  }

  .plan-list-item-horizontal:hover {
    background: #f1f5f9;
    border-color: #cbd5e1;
  }

  .plan-list-item-horizontal.active {
    border-color: var(--primary);
    background: var(--primary-glow);
    font-weight: bold;
  }

  .plan-list-item-horizontal.active .plan-name-full {
    color: var(--primary);
    font-weight: 700;
  }

  .plan-name-full {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .plan-date-meta {
    font-size: 0.7rem;
    color: var(--text-muted);
    margin-top: 2px;
  }

  /* Fullscreen & Controls Row styling */
  .grid-controls-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 12px;
    background: #f1f5f9;
    border-bottom: 1px solid #cbd5e1;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .navigation-group {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .btn-current-week {
    background: var(--primary);
    color: white !important;
    font-weight: 700;
  }

  .btn-current-week:hover {
    background: var(--primary-hover);
  }

  .week-title-badge {
    font-weight: 700;
    font-size: 0.85rem;
    color: var(--text-primary);
    background: #ffffff;
    padding: 0.35rem 0.85rem;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
  }

  .btn-small {
    padding: 0.35rem 0.75rem;
    font-size: 0.8rem;
  }

  .fullscreen-title {
    margin-right: auto;
    font-weight: 700;
    font-size: 1rem;
    color: var(--primary);
  }

  .fullscreen-toggle-btn {
    font-weight: 600;
    cursor: pointer;
  }

  .action-buttons-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .print-trigger-btn {
    font-weight: 700;
    color: #960040;
    border-color: #f3c6d3;
    background: #fff5f8;
    cursor: pointer;
  }

  .print-trigger-btn:hover {
    background: #960040;
    color: #ffffff;
    border-color: #960040;
  }

  .calendar-grid-container.fullscreen-mode,
  .calendar-grid-container:fullscreen {
    position: fixed !important;
    top: 0 !important;
    left: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    max-width: 100vw !important;
    max-height: 100vh !important;
    z-index: 99999 !important;
    background: var(--bg-main) !important;
    padding: 0.75rem 1rem !important;
    margin: 0 !important;
    overflow-y: auto !important;
    overflow-x: auto !important;
    border-radius: 0 !important;
    box-sizing: border-box !important;
    display: flex !important;
    flex-direction: column !important;
    gap: 0.5rem !important;
    border: none !important;
  }

  .calendar-grid-container.fullscreen-mode .grid-controls-row,
  .calendar-grid-container:fullscreen .grid-controls-row {
    position: sticky !important;
    top: 0 !important;
    background: var(--secondary) !important;
    box-shadow: 0 2px 8px rgba(0,0,0,0.08) !important;
    z-index: 100 !important;
    margin-bottom: 0 !important;
    flex-shrink: 0 !important;
  }

  .calendar-grid-container.fullscreen-mode .calendar-grid,
  .calendar-grid-container:fullscreen .calendar-grid {
    height: auto !important;
    min-height: fit-content !important;
    grid-auto-rows: minmax(75px, auto) !important;
    min-width: 1140px !important;
    overflow: visible !important;
    flex: none !important;
    width: 100% !important;
  }

  .calendar-grid-container.fullscreen-mode .grid-content-cell,
  .calendar-grid-container:fullscreen .grid-content-cell {
    min-height: 75px !important;
    height: auto !important;
    padding: 4px 6px !important;
    gap: 4px !important;
    display: flex !important;
    flex-direction: column !important;
    justify-content: flex-start !important;
  }

  .calendar-grid-container.fullscreen-mode .course-card-rapla,
  .calendar-grid-container:fullscreen .course-card-rapla {
    padding: 6px 8px !important;
    min-height: fit-content !important;
    flex-shrink: 0 !important;
  }

  /* Externe Seminarleiter checklist styles */
  .seminar-leaders-card {
    padding: 1.25rem;
  }

  .subtitle-text {
    font-size: 0.825rem;
    color: var(--text-secondary);
    margin: 0;
  }

  .seminar-leaders-flex {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .leader-checkbox-label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text-secondary);
    transition: var(--transition-smooth);
    user-select: none;
  }

  .leader-checkbox-label:hover {
    background: #e2e8f0;
    border-color: #cbd5e1;
  }

  .leader-checkbox-label.active-leader {
    background: var(--primary-glow);
    border-color: var(--primary);
    color: var(--primary);
  }

  .week-nav-btn {
    background: none;
    border: none;
    color: var(--primary);
    cursor: pointer;
    font-size: 0.75rem;
    padding: 2px 6px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.2s, transform 0.1s;
    user-select: none;
  }
  .week-nav-btn:hover {
    background: var(--primary-light);
  }
  .week-nav-btn:active {
    transform: scale(0.9);
  }

  /* High Contrast Unassigned Card Warning Style */
  .unassigned-card {
    border: 1.5px solid #dc2626 !important;
    animation: pulse-warning 2.5s infinite ease-in-out;
  }

  .unassigned-card .card-top-line {
    color: #e11d48 !important;
  }

  .unassigned-card .card-room {
    color: #be123c !important;
  }

  .unassigned-card .card-title-line {
    color: #881337 !important;
  }

  .unassigned-card .card-teacher-line {
    color: #be123c !important;
    font-weight: 800 !important;
  }

  @keyframes pulse-warning {
    0%, 100% {
      background-color: #ffe4e6; /* rose-100 */
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    50% {
      background-color: #fecdd3; /* rose-200 - strong alert red/rose */
      box-shadow: 0 0 12px rgba(225, 29, 72, 0.4);
    }
  }

  /* Dedicated Schulung Card Style */
  .schulung-card {
    box-shadow: 0 2px 6px rgba(67, 56, 202, 0.15) !important;
    border: 1px solid #818cf8 !important;
    border-left: 5px solid #4338ca !important;
  }
  .schulung-card .card-top-line {
    color: #3730a3 !important;
    font-weight: 700;
  }
  .schulung-card .card-room {
    color: #4338ca !important;
    font-weight: 700;
  }
  .schulung-card .card-title-line {
    color: #1e1b4b !important;
    font-weight: 700;
  }
  .schulung-card .card-teacher-line {
    color: #4338ca !important;
    font-weight: 600;
  }
  .schulung-title {
    color: #1e1b4b !important;
    font-weight: 700 !important;
  }

  .approval-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.25rem 0.65rem;
    border-radius: 9999px;
    letter-spacing: 0.01em;
  }

  .approval-status-pill.approved {
    background: #ecfdf5;
    color: #047857;
    border: 1px solid #a7f3d0;
  }

  .approval-status-pill.draft {
    background: #fffbeb;
    color: #b45309;
    border: 1px solid #fde68a;
  }

  .approval-toggle-tool {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.35rem 0.85rem;
    border-radius: 8px;
    font-size: 0.825rem;
    cursor: pointer;
    user-select: none;
    transition: all 0.2s ease-in-out;
    background: #f8fafc;
    border: 1.5px solid #cbd5e1;
    color: #475569;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }

  .approval-toggle-tool:hover {
    filter: brightness(0.97);
    border-color: #94a3b8;
  }

  .approval-toggle-tool.is-approved {
    background: #ecfdf5;
    border-color: #10b981;
    color: #065f46;
  }

  .approval-toggle-tool input[type="checkbox"] {
    width: 1.15rem;
    height: 1.15rem;
    accent-color: #059669;
    cursor: pointer;
  }

  .approval-label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .approval-text small {
    opacity: 0.85;
    font-size: 0.75rem;
    margin-left: 0.25rem;
  }

  @media (max-width: 768px) {
    .filters-bar {
      flex-direction: column;
      align-items: stretch !important;
      gap: 1rem;
    }
    .filter-group {
      flex-direction: column;
      align-items: stretch !important;
      gap: 0.5rem;
    }
    .filter-select {
      width: 100% !important;
    }
    .legend-container {
      margin-left: 0 !important;
      justify-content: center;
    }
  }

  .btn-quick-add-teacher {
    background: #fff7ed;
    border: 1.5px solid #fdba74;
    color: #c2410c;
    font-size: 0.82rem;
    font-weight: 700;
    padding: 0.35rem 0.75rem;
    border-radius: 6px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    transition: all 0.2s ease;
  }

  .btn-quick-add-teacher:hover {
    background: #ffedd5;
    border-color: #f97316;
    color: #9a3412;
    transform: translateY(-1px);
    box-shadow: 0 2px 4px rgba(249, 115, 22, 0.15);
  }

  .modal-quick-person {
    max-width: 580px;
    width: 95%;
  }

  .custom-checkbox-row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.65rem 0.85rem;
    border: 1px solid var(--border-color);
    border-radius: 8px;
    background: #fafafa;
    cursor: pointer;
    margin-bottom: 0.5rem;
    transition: background 0.15s ease;
  }

  .custom-checkbox-row:hover {
    background: #f4f4f5;
  }

  .custom-checkbox-row input[type="checkbox"] {
    margin-top: 0.25rem;
    cursor: pointer;
    accent-color: #f97316;
  }

  .checkbox-text-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .checkbox-text-meta strong {
    font-size: 0.88rem;
    color: var(--text-primary);
  }

  .checkbox-text-meta span {
    font-size: 0.78rem;
    color: var(--text-secondary);
  }

  /* WhatsApp Deviation Check Button & Confirmation Modal Styles */
  .btn-whatsapp-check {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.9rem;
    border-radius: 8px;
    border: 1.5px solid #86efac;
    background: #f0fdf4;
    color: #166534;
    font-size: 0.85rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .btn-whatsapp-check:hover {
    background: #dcfce7;
    border-color: #22c55e;
    transform: translateY(-1px);
  }

  .btn-whatsapp-check.has-pending {
    background: #dcfce7;
    border-color: #16a34a;
    box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.2);
  }

  .wa-pending-badge {
    background: #16a34a;
    color: #ffffff;
    font-size: 0.72rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    font-weight: 800;
  }

  .wa-modal-container {
    max-width: 780px;
    width: 96%;
    max-height: 90vh;
    display: flex;
    flex-direction: column;
  }

  .wa-modal-body {
    overflow-y: auto;
    max-height: 68vh;
    padding-right: 0.25rem;
  }

  .wa-draft-banner {
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
    padding: 0.75rem 1rem;
    background: #fffbeb;
    border: 1px solid #fcd34d;
    border-radius: 8px;
    color: #92400e;
    font-size: 0.85rem;
    line-height: 1.4;
  }

  .wa-empty-state {
    text-align: center;
    padding: 2.25rem 1.5rem;
    background: #f8fafc;
    border: 1px dashed #cbd5e1;
    border-radius: 12px;
    color: #475569;
  }

  .wa-empty-state h3 {
    margin: 0 0 0.5rem 0;
    color: #0f172a;
    font-size: 1.1rem;
  }

  .wa-empty-state p {
    margin: 0;
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .wa-list-container {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .wa-deviation-card {
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    border-left: 5px solid #16a34a;
    border-radius: 10px;
    padding: 1rem 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
  }

  .wa-deviation-card.wa-card-notified {
    border-left-color: #94a3b8;
    background: #f8fafc;
  }

  .wa-card-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .wa-person-check {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    cursor: pointer;
  }

  .wa-person-check input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: #16a34a;
    cursor: pointer;
  }

  .wa-person-name {
    font-size: 1.05rem;
    font-weight: 700;
    color: #0f172a;
  }

  .wa-badge {
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
  }

  .wa-badge-new {
    background: #fef3c7;
    color: #b45309;
    border: 1px solid #fcd34d;
  }

  .wa-badge-done {
    background: #e2e8f0;
    color: #475569;
  }

  .wa-category-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .wa-cat-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.25rem 0.6rem;
    border-radius: 6px;
    font-size: 0.8rem;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    color: #334155;
  }

  .wa-cat-pill.wa-cat-plus {
    background: #eff6ff;
    border-color: #93c5fd;
    color: #1e40af;
  }

  .wa-cat-pill.wa-cat-minus {
    background: #fffbeb;
    border-color: #fcd34d;
    color: #92400e;
  }

  .wa-cat-pill.wa-cat-equal {
    background: #f0fdf4;
    border-color: #bbf7d0;
    color: #166534;
  }

  .wa-changes-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .wa-change-item {
    font-size: 0.83rem;
    padding: 0.35rem 0.65rem;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .wa-change-missing {
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #991b1b;
  }

  .wa-change-extra {
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    color: #1e40af;
  }

  .wa-change-swap {
    background: #fffbeb;
    border: 1px solid #fde68a;
    color: #92400e;
  }

  .wa-sub-tag {
    font-size: 0.75rem;
    font-weight: 700;
    background: rgba(255, 255, 255, 0.8);
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
  }

  .wa-card-controls {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding-top: 0.35rem;
    border-top: 1px solid #f1f5f9;
  }

  .wa-phone-box {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.82rem;
    font-weight: 600;
    color: #475569;
  }

  .wa-phone-input {
    width: 175px;
    padding: 0.35rem 0.6rem !important;
    font-size: 0.83rem !important;
  }

  .wa-action-buttons {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .btn-wa-preview {
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    color: #334155;
    padding: 0.38rem 0.7rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-wa-preview:hover {
    background: #e2e8f0;
  }

  .btn-wa-send-direct {
    background: #16a34a;
    border: 1px solid #15803d;
    color: #ffffff;
    padding: 0.38rem 0.85rem;
    border-radius: 6px;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .btn-wa-send-direct:hover {
    background: #15803d;
  }

  .btn-wa-send-api {
    background: #0284c7;
    border: 1px solid #0369a1;
    color: #ffffff;
    padding: 0.38rem 0.75rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }

  .btn-wa-mark-done {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    color: #475569;
    padding: 0.38rem 0.65rem;
    border-radius: 6px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .btn-wa-mark-done:hover {
    background: #f8fafc;
    color: #0f172a;
  }

  .wa-message-editor {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 0.65rem;
  }

  .wa-message-textarea {
    width: 100%;
    font-family: inherit;
    font-size: 0.82rem !important;
    line-height: 1.45;
  }

  .btn-wa-copy {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    padding: 0.2rem 0.55rem;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    color: #334155;
  }

  .wa-feedback-row {
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.35rem 0.65rem;
    border-radius: 6px;
  }

  .wa-fb-ok {
    background: #ecfdf5;
    color: #065f46;
    border: 1px solid #a7f3d0;
  }

  .wa-fb-err {
    background: #fef2f2;
    color: #991b1b;
    border: 1px solid #fecaca;
  }

  .wa-modal-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .wa-settings-link {
    font-size: 0.82rem;
    font-weight: 600;
    color: #475569;
    text-decoration: none;
  }

  .wa-settings-link:hover {
    color: var(--primary);
    text-decoration: underline;
  }

  /* ==========================================================================
     Kommende 8 Seminare — High-Visibility Top Showcase above Wochenplan Header
     ========================================================================== */
  .upcoming-eight-showcase {
    background: linear-gradient(135deg, #fffdf9 0%, #fff7ed 55%, #fef3c7 100%);
    border: 2px solid #f59e0b;
    border-left: 6px solid #960040;
    border-radius: 16px;
    padding: 1.05rem 1.25rem;
    margin-bottom: 1.35rem;
    box-shadow: 0 8px 24px rgba(150, 0, 64, 0.08), 0 2px 6px rgba(234, 88, 12, 0.06);
  }

  .u8-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
  }

  .u8-header-left {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .u8-eyebrow-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .u8-eyebrow-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    background: linear-gradient(135deg, #960040, #be123c);
    color: #ffffff;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    text-transform: uppercase;
    box-shadow: 0 2px 5px rgba(150, 0, 64, 0.22);
  }

  .u8-auto-rule-pill {
    display: inline-flex;
    align-items: center;
    background: rgba(255, 255, 255, 0.85);
    border: 1px solid #fde68a;
    color: #92400e;
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.16rem 0.55rem;
    border-radius: 999px;
  }

  .u8-section-title {
    font-family: 'Playfair Display', serif;
    font-size: 1.25rem;
    font-weight: 800;
    color: #1e293b;
    margin: 0;
    line-height: 1.25;
  }

  .u8-header-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.55rem;
  }

  .u8-all-seminars-link {
    display: inline-flex;
    align-items: center;
    background: #ffffff;
    border: 1px solid rgba(150, 0, 64, 0.25);
    color: #960040;
    font-size: 0.78rem;
    font-weight: 700;
    padding: 0.38rem 0.75rem;
    border-radius: 8px;
    text-decoration: none;
    transition: all 0.18s ease;
  }

  .u8-all-seminars-link:hover {
    background: #960040;
    color: #ffffff;
    border-color: #960040;
  }

  .u8-collapse-btn {
    background: rgba(255, 255, 255, 0.9);
    border: 1px solid #cbd5e1;
    color: #334155;
    font-family: inherit;
    font-size: 0.76rem;
    font-weight: 700;
    padding: 0.38rem 0.7rem;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.18s ease;
  }

  .u8-collapse-btn:hover {
    background: #ffffff;
    border-color: #94a3b8;
    color: #0f172a;
  }

  .u8-cards-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
    margin-top: 0.9rem;
  }

  .u8-cards-grid.u8-grid-six {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .u8-limit-switcher {
    display: inline-flex;
    background: rgba(255, 255, 255, 0.9);
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 2px;
    gap: 2px;
  }

  .u8-limit-btn {
    background: transparent;
    border: none;
    color: #475569;
    font-family: inherit;
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.25rem 0.55rem;
    border-radius: 6px;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .u8-limit-btn.active {
    background: #960040;
    color: #ffffff;
  }

  .u8-deleted-toggle-btn {
    background: #fef2f2;
    border: 1px solid #fca5a5;
    color: #b91c1c;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    padding: 0.36rem 0.68rem;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .u8-deleted-toggle-btn:hover,
  .u8-deleted-toggle-btn.active {
    background: #dc2626;
    color: #ffffff;
    border-color: #dc2626;
  }

  .u8-undo-toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
    margin-top: 0.75rem;
    padding: 0.55rem 0.85rem;
    background: #fff1f2;
    border: 1px solid #fecdd3;
    border-radius: 10px;
    font-size: 0.8rem;
    color: #881337;
  }

  .u8-undo-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .u8-undo-btn {
    background: #960040;
    color: #ffffff;
    border: none;
    border-radius: 6px;
    padding: 0.26rem 0.65rem;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
  }

  .u8-undo-dismiss {
    background: transparent;
    border: none;
    color: #881337;
    font-size: 0.9rem;
    cursor: pointer;
    padding: 0.1rem 0.35rem;
  }

  .u8-deleted-panel {
    margin-top: 0.75rem;
    padding: 0.75rem 0.9rem;
    background: rgba(255, 255, 255, 0.92);
    border: 1px dashed #f87171;
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .u8-deleted-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: #7f1d1d;
  }

  .u8-deleted-list {
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }

  .u8-deleted-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.38rem 0.65rem;
    background: #fef2f2;
    border: 1px solid #fee2e2;
    border-radius: 8px;
    font-size: 0.78rem;
  }

  .u8-deleted-info {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .u8-deleted-date {
    font-weight: 700;
    color: #475569;
  }

  .u8-deleted-leader {
    color: #64748b;
  }

  .u8-restore-btn {
    background: #ffffff;
    border: 1px solid #16a34a;
    color: #15803d;
    border-radius: 6px;
    padding: 0.22rem 0.58rem;
    font-family: inherit;
    font-size: 0.73rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .u8-restore-btn:hover {
    background: #16a34a;
    color: #ffffff;
  }

  .u8-top-right-group {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
  }

  .u8-card-icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    font-size: 0.72rem;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .u8-card-icon-btn.edit:hover {
    background: #eff6ff;
    border-color: #93c5fd;
  }

  .u8-card-icon-btn.delete {
    border-color: rgba(220, 38, 38, 0.25);
    background: #fef2f2;
  }

  .u8-card-icon-btn.delete:hover {
    background: #dc2626;
    color: #ffffff;
    border-color: #dc2626;
  }

  .u8-inline-edit-box {
    margin-top: 0.35rem;
    padding: 0.55rem;
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .u8-inline-edit-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.35rem;
  }

  .u8-inline-edit-grid label,
  .u8-inline-leader-field {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    font-size: 0.68rem;
    font-weight: 700;
    color: #475569;
  }

  .u8-inline-edit-grid input,
  .u8-inline-leader-field input,
  .u8-inline-leader-field select {
    padding: 0.24rem 0.4rem;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    color: #0f172a;
    background: #ffffff;
  }

  .u8-room-row {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    width: fit-content;
    padding: 0.14rem 0.5rem;
    border-radius: 999px;
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    color: #1e40af;
    font-size: 0.72rem;
    font-weight: 800;
  }

  .week-seminar-conflict-banner {
    margin-bottom: 1rem;
    padding: 0.85rem 1.1rem;
    border-radius: 12px;
    background: linear-gradient(135deg, #fef2f2 0%, #fff7ed 100%);
    border: 1px solid #fca5a5;
    border-left: 5px solid #dc2626;
    color: #7f1d1d;
    box-shadow: 0 2px 8px rgba(220, 38, 38, 0.08);
  }

  .wsc-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.65rem;
    margin-bottom: 0.45rem;
  }

  .wsc-title-group {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.9rem;
  }

  .wsc-auto-fix-btn {
    padding: 0.4rem 0.8rem;
    border-radius: 8px;
    border: 1px solid #dc2626;
    background: #dc2626;
    color: #ffffff;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .wsc-auto-fix-btn:hover {
    background: #b91c1c;
    transform: translateY(-1px);
  }

  .wsc-list {
    margin: 0;
    padding-left: 1.15rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.8rem;
  }

  .wsc-item-btn {
    background: none;
    border: none;
    padding: 0;
    margin: 0;
    text-align: left;
    color: #991b1b;
    font-family: inherit;
    font-size: inherit;
    cursor: pointer;
    text-decoration: underline dotted rgba(153, 27, 27, 0.45);
  }

  .wsc-item-btn:hover {
    color: #7f1d1d;
    text-decoration: underline;
  }

  .wsc-more {
    color: #9a3412;
    font-style: italic;
    font-weight: 600;
  }

  .u8-inline-edit-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .u8-save-edit-btn {
    background: #16a34a;
    color: #ffffff;
    border: none;
    border-radius: 5px;
    padding: 0.24rem 0.55rem;
    font-family: inherit;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }

  .u8-cancel-edit-btn {
    background: #ffffff;
    color: #475569;
    border: 1px solid #cbd5e1;
    border-radius: 5px;
    padding: 0.24rem 0.55rem;
    font-family: inherit;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }

  @media (max-width: 1280px) {
    .u8-cards-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 680px) {
    .u8-cards-grid {
      grid-template-columns: 1fr;
    }
    .upcoming-eight-showcase {
      padding: 0.9rem 0.95rem;
    }
  }

  .u8-seminar-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.5rem;
    background: #ffffff;
    border: 1px solid #eadfce;
    border-top: 3px solid #960040;
    border-radius: 12px;
    padding: 0.75rem 0.85rem;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
    transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  }

  .u8-seminar-card:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 14px rgba(150, 0, 64, 0.1);
    border-color: #f59e0b;
  }

  .u8-seminar-card.u8-unassigned {
    border-top-color: #ea580c;
    border-left: 4px solid #ea580c;
    background: #fffaf5;
  }

  .u8-seminar-card.u8-starts-today {
    border-top-color: #16a34a;
    box-shadow: 0 4px 12px rgba(22, 163, 74, 0.12);
  }

  .u8-seminar-card.u8-strikethrough {
    border-top-color: #9ca3af;
    background: #f8fafc;
    opacity: 0.86;
  }

  .u8-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .u8-date-group {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    flex-wrap: wrap;
  }

  .u8-rank-badge {
    font-size: 0.68rem;
    font-weight: 800;
    color: #960040;
    background: rgba(150, 0, 64, 0.09);
    padding: 0.08rem 0.36rem;
    border-radius: 5px;
  }

  .u8-date-text {
    font-size: 0.76rem;
    font-weight: 800;
    color: #1e293b;
  }

  .u8-we-tag {
    font-size: 0.64rem;
    font-weight: 800;
    background: #fef3c7;
    color: #92400e;
    border: 1px solid #fde68a;
    padding: 0.05rem 0.34rem;
    border-radius: 4px;
    text-transform: uppercase;
  }

  .u8-countdown-pill {
    font-size: 0.67rem;
    font-weight: 800;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    white-space: nowrap;
  }

  .u8-countdown-pill.today {
    background: #dcfce7;
    color: #166534;
    border: 1px solid #86efac;
  }

  .u8-countdown-pill.tomorrow {
    background: #ffedd5;
    color: #c2410c;
    border: 1px solid #fdba74;
  }

  .u8-countdown-pill.soon {
    background: #ffe4e6;
    color: #9f1239;
    border: 1px solid #fecdd3;
  }

  .u8-countdown-pill.future {
    background: #f1f5f9;
    color: #475569;
    border: 1px solid #e2e8f0;
  }

  .u8-card-body {
    display: flex;
    flex-direction: column;
    gap: 0.32rem;
    flex: 1;
  }

  .u8-strike-badge {
    display: inline-block;
    width: fit-content;
    font-size: 0.65rem;
    font-weight: 800;
    background: #fee2e2;
    color: #991b1b;
    border: 1px solid #fca5a5;
    padding: 0.06rem 0.4rem;
    border-radius: 4px;
  }

  .u8-card-title {
    font-size: 0.9rem;
    font-weight: 700;
    color: #0f172a;
    margin: 0;
    line-height: 1.3;
  }

  .u8-card-title del {
    color: #64748b;
    text-decoration-thickness: 2px;
  }

  .u8-leader-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.3rem;
    font-size: 0.78rem;
    color: #334155;
  }

  .u8-leader-icon {
    font-size: 0.85rem;
  }

  .u8-leader-green-badge {
    background: #dcfce7;
    color: #15803d;
    border: 1px solid #86efac;
    font-size: 0.66rem;
    font-weight: 800;
    padding: 0.04rem 0.32rem;
    border-radius: 4px;
  }

  .u8-leader-name {
    font-weight: 700;
    color: #960040;
  }

  .u8-leader-open {
    background: #ffedd5;
    border: 1px solid #fdba74;
    color: #c2410c;
    font-size: 0.72rem;
    font-weight: 800;
    padding: 0.14rem 0.48rem;
    border-radius: 6px;
    width: fit-content;
  }

  .u8-card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding-top: 0.42rem;
    border-top: 1px dashed #e2e8f0;
  }

  .u8-stats-pill {
    font-size: 0.73rem;
    color: #475569;
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
    flex-wrap: wrap;
  }

  .u8-stats-pill strong {
    color: #0f172a;
    font-weight: 800;
  }

  .u8-stats-pill.u8-overbooked strong {
    color: #15803d;
  }

  .u8-extra-stat {
    color: #64748b;
    font-size: 0.69rem;
  }

  .u8-jump-kw-btn {
    background: #fdf2f8;
    border: 1px solid rgba(150, 0, 64, 0.24);
    color: #960040;
    font-family: inherit;
    font-size: 0.7rem;
    font-weight: 800;
    padding: 0.16rem 0.48rem;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.15s ease;
  }

  .u8-jump-kw-btn:hover {
    background: #960040;
    color: #ffffff;
    border-color: #960040;
  }

  @media print {
    @page {
      size: A4 landscape;
      margin: 5mm;
    }

    .upcoming-eight-showcase,
    .page-header,
    .schedule-view-tabs-container,
    .filters-bar,
    .grid-controls-row,
    .week-seminar-conflict-banner,
    .sync-toast-alert,
    .modal-overlay {
      display: none !important;
    }

    .calendar-grid-container {
      border: none !important;
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      overflow: visible !important;
      width: 100% !important;
      max-width: none !important;
    }

    .calendar-grid {
      display: grid !important;
      grid-template-columns: 48px repeat(8, minmax(0, 1fr)) !important;
      width: 100% !important;
      min-width: 100% !important;
      gap: 1px !important;
      background: #cbd5e1 !important;
    }

    .grid-header-cell,
    .grid-time-cell,
    .grid-content-cell {
      padding: 2px !important;
      min-height: 28px !important;
    }

    .course-card-rapla {
      padding: 2px 3px !important;
      gap: 1px !important;
      box-shadow: none !important;
    }
  }
</style>
