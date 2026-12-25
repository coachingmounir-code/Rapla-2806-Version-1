import { type RoomReservation, getLocalDateForDay } from './db';

export interface SeminarSlot {
  id: string;
  seminarId: string;
  dayIndex: number; // 0 = Start-Freitag, 1 = Samstag, 2 = Sonntag, 3 = Montag, 4 = Dienstag, 5 = Mittwoch, 6 = Donnerstag, 7 = End-Freitag
  dayOfWeek: number; // 0 = So, 1 = Mo, 2 = Di, 3 = Mi, 4 = Do, 5 = Fr, 6 = Sa
  dayName: string;  // 'Sonntag', 'Montag', ...
  dateStr: string;  // '2026-11-01', ...
  timeLabel: string; // '08:10 Uhr Vortrag' or 'Nachmittags-Programm'
  startTime: string; // '08:10'
  endTime: string;   // '09:00'
  title: string;
  description?: string;
  isOrange: boolean; // True = feste Seminar-Einheit im Seminarraum (oben benannt)
  roomName?: string; // 'Sitaram Raum' or null
  roomId?: string;   // 'room-4' for Sitaram
  teacher?: string;  // 'Narayani Kedenburg'
  locationHint?: string; // e.g. "Treffpunkt: Eingang"
  category: 'lecture' | 'yoga' | 'meditation' | 'satsang' | 'meal' | 'afternoon' | 'evening' | 'departure' | 'workshop';
}

export interface Seminar {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  leader: string;
  roomName: string;
  roomId: string;
  color: string; // Hex color for seminar branding (e.g. orange for Narayani, green for Ayurveda, rose for Faceyoga)
  startDate: string; // '2026-11-01'
  endDate: string;   // '2026-11-06'
  startDayName: string; // 'Sonntag'
  endDayName: string;   // 'Freitag'
  weeks: string[]; // ['2026-W45', '2026-W46']
  type: 'fewo' | 'seminar';
  isBlueprint: boolean;
  upcomingSeminarId?: string;      // Linked ID from upcomingSeminarsData.ts (Kommende Seminare)
  enforceSeminarOverlap?: boolean; // Enforce room & leader overlap checks in Wochenplanung (e.g. edited in Kommende Seminare)
  isCancelled?: boolean;      // True if seminar is cancelled (Storniert)
  isHiddenFromTeam?: boolean; // True if hidden from Team view (automatically true when cancelled)
  deletedSlotIds?: string[];  // IDs of slots explicitly deleted by Admin (e.g. unnecessary duplicates)
  slots: SeminarSlot[];
  peaceChant?: {
    time: string;
    room: string;
    title: string;
  };
  notes?: string[];
}

export function isSeminarVisibleInTeam(seminar: Seminar): boolean {
  return !seminar.isCancelled && !seminar.isHiddenFromTeam;
}

export const DAYS_FEWO = [
  { index: 0, dayIndex: 0, dayOfWeek: 5, label: 'Freitag', short: 'Fr', dateStr: '2026-10-30', weekCode: '2026-W44', isStartFriday: true },
  { index: 1, dayIndex: 1, dayOfWeek: 6, label: 'Samstag', short: 'Sa', dateStr: '2026-10-31', weekCode: '2026-W44' },
  { index: 2, dayIndex: 2, dayOfWeek: 0, label: 'Sonntag', short: 'So', dateStr: '2026-11-01', weekCode: '2026-W45' },
  { index: 3, dayIndex: 3, dayOfWeek: 1, label: 'Montag', short: 'Mo', dateStr: '2026-11-02', weekCode: '2026-W45' },
  { index: 4, dayIndex: 4, dayOfWeek: 2, label: 'Dienstag', short: 'Di', dateStr: '2026-11-03', weekCode: '2026-W45' },
  { index: 5, dayIndex: 5, dayOfWeek: 3, label: 'Mittwoch', short: 'Mi', dateStr: '2026-11-04', weekCode: '2026-W45' },
  { index: 6, dayIndex: 6, dayOfWeek: 4, label: 'Donnerstag', short: 'Do', dateStr: '2026-11-05', weekCode: '2026-W45' },
  { index: 7, dayIndex: 7, dayOfWeek: 5, label: 'Freitag', short: 'Fr', dateStr: '2026-11-06', weekCode: '2026-W46', isEndFriday: true }
];

export function getDaysForSeminarWeek(weekCode: string) {
  return [
    { index: 0, dayIndex: 0, dayOfWeek: 5, label: 'Freitag', short: 'Fr', dateStr: getLocalDateForDay(weekCode, 5, false), weekCode, isStartFriday: true },
    { index: 1, dayIndex: 1, dayOfWeek: 6, label: 'Samstag', short: 'Sa', dateStr: getLocalDateForDay(weekCode, 6), weekCode, isStartFriday: false },
    { index: 2, dayIndex: 2, dayOfWeek: 0, label: 'Sonntag', short: 'So', dateStr: getLocalDateForDay(weekCode, 0), weekCode, isStartFriday: false },
    { index: 3, dayIndex: 3, dayOfWeek: 1, label: 'Montag', short: 'Mo', dateStr: getLocalDateForDay(weekCode, 1), weekCode, isStartFriday: false },
    { index: 4, dayIndex: 4, dayOfWeek: 2, label: 'Dienstag', short: 'Di', dateStr: getLocalDateForDay(weekCode, 2), weekCode, isStartFriday: false },
    { index: 5, dayIndex: 5, dayOfWeek: 3, label: 'Mittwoch', short: 'Mi', dateStr: getLocalDateForDay(weekCode, 3), weekCode, isStartFriday: false },
    { index: 6, dayIndex: 6, dayOfWeek: 4, label: 'Donnerstag', short: 'Do', dateStr: getLocalDateForDay(weekCode, 4), weekCode, isStartFriday: false },
    { index: 7, dayIndex: 7, dayOfWeek: 5, label: 'Freitag', short: 'Fr', dateStr: getLocalDateForDay(weekCode, 5, true), weekCode, isEndFriday: true }
  ];
}

export const TIME_ROWS_FEWO = [
  { id: 't-0700', label: '7:00 Uhr', subLabel: 'Meditation & Satsang', defaultStart: '07:00', defaultEnd: '08:00' },
  { id: 't-0810', label: '8:10 Uhr Vortrag', subLabel: 'Feste Seminar-Einheit', defaultStart: '08:10', defaultEnd: '09:00' },
  { id: 't-0915', label: '9:15 Uhr Yoga', subLabel: 'Offenes Hausprogramm', defaultStart: '09:15', defaultEnd: '10:45' },
  { id: 't-1100', label: '11:00 Uhr', subLabel: 'Vollwert-Brunch & Freizeit', defaultStart: '11:00', defaultEnd: '12:30' },
  { id: 't-afternoon', label: 'Nachmittags-Programm', subLabel: 'Ausflüge / Entspannung', defaultStart: '13:00', defaultEnd: '16:00' },
  { id: 't-1615', label: '16:15 Uhr / 16:30 Uhr', subLabel: 'Yogastunde / Ankommen', defaultStart: '16:15', defaultEnd: '17:45' },
  { id: 't-1800', label: '18:00 Uhr', subLabel: 'Vollwert-Abendessen', defaultStart: '18:00', defaultEnd: '19:30' },
  { id: 't-2000', label: '20:00 Uhr Satsang', subLabel: 'Mantra-Singen & Meditation', defaultStart: '20:00', defaultEnd: '21:00' },
  { id: 't-2115', label: 'Nach Satsang (ca. 21:15)', subLabel: 'Begrüßung / Abendprogramm', defaultStart: '21:15', defaultEnd: '22:00' }
];

// --- 1. BLAUPAUSE: YOGA FERIENWOCHE (NARAYANI KEDENBURG im SITARAM RAUM) ---
export const NARAYANI_FEWO_SLOTS: SeminarSlot[] = [
  // Sonntag
  {
    id: 'fewo-so-ankommen',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:30',
    endTime: '18:00',
    title: '16:30 Uhr: Ankommens-Yogastunde',
    description: 'Sanftes Ankommen im Haus Yoga Vidya Nordsee (Mittelstufe / Einsteiger laut Tagesaushang).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-so-dinner',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Reichhaltiges biologisch-vegetarisches Vollwert-Buffet im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-so-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Mantra-Singen, stille Meditation und traditionelles Arati (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-so-begruessung',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßungsrunde / Seminarplan',
    description: 'Offizielle Begrüßung der Seminar-Gruppe durch Narayani, Vorstellung des Wochenplans und Raum für persönliche Fragen.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'evening'
  },

  // Montag
  {
    id: 'fewo-mo-morgen-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgendlicher Satsang mit Meditation und Kirtan (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-mo-vortrag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Einführung in die Meditation',
    description: 'Theorie und Praxis: Grundlagen einer stabilen Meditationshaltung, Atemführung, Konzentration und Geistestraining.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'lecture'
  },
  {
    id: 'fewo-mo-yoga-vormittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Offenes Hausprogramm: Anfänger- oder Mittelstunden nach individueller Wahl laut Aushang.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-mo-brunch',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Buffet und Zeit zur freien Erholung an der Nordseeluft.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-mo-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:00',
    endTime: '15:00',
    title: '13:00 Uhr: Spaziergang nach Horumersiel',
    description: 'Gemeinsamer Deichspaziergang nach Horumersiel. Treffpunkt: Rezeption / Haupteingang.',
    isOrange: true,
    roomName: 'Treffpunkt Eingang',
    locationHint: 'Treffpunkt: Rezeption / Eingang',
    teacher: 'Narayani Kedenburg',
    category: 'afternoon'
  },
  {
    id: 'fewo-mo-yoga-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde (siehe Hausaushang).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-mo-dinner',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-mo-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Abendlicher Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-mo-abendprogramm',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Gemeinsames Abendprogramm und Vertiefung im Seminarraum Sitaram.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'evening'
  },

  // Dienstag
  {
    id: 'fewo-di-morgen-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgendlicher Satsang laut Tagesplan.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-di-vortrag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Die 6 Yoga Wege',
    description: 'Ein fundierter Einblick in die sechs klassischen Wege des Yoga: Raja, Jnana, Bhakti, Karma, Kundalini und Hatha Yoga.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'lecture'
  },
  {
    id: 'fewo-di-yoga-vormittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Offene Yogastunde laut Hausplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-di-brunch',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-di-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: 'Nachmittags-Programm',
    startTime: '15:00',
    endTime: '16:00',
    title: '15:00 – 16:00 Uhr: Entspannung und Meditation mit Bodyscan',
    description: 'Geführte Tiefenentspannung und intensive Achtsamkeitspraxis durch systematische Körperreise im Sitaram Raum.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'afternoon'
  },
  {
    id: 'fewo-di-yoga-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde laut Tagesplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-di-dinner',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-di-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '19:30',
    endTime: '20:30',
    title: '19:30 – 20:30 Uhr: Meditativer Spaziergang',
    description: 'Gemeinsames Gehen in der Stille an der frischen Nordseeluft.',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-di-abendprogramm',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Freier Abend',
    description: 'Freie Gestaltung, Entspannung oder Sauna.',
    isOrange: false,
    category: 'evening'
  },

  // Mittwoch
  {
    id: 'fewo-mi-morgen-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgenpraxis im Schweigen.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-mi-vortrag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Yoga Vidya Grundreihe',
    description: 'Aufbau, energetische und anatomische Wirkungen der 12 klassischen Yoga Vidya Asanas.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'lecture'
  },
  {
    id: 'fewo-mi-yoga-vormittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Vertiefende Vormittags-Yogastunde.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-mi-brunch',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit (Schweigen bis 12 Uhr)',
    description: 'Achtsamer Brunch in der Stille.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-mi-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:00',
    endTime: '18:00',
    title: 'Mittwochvormittag bis 12 Uhr Schweigen · Freier Nachmittag',
    description: 'Freier Nachmittag für Erholung, Wattwanderung oder Ausflüge in die Region.',
    isOrange: false,
    category: 'afternoon'
  },
  {
    id: 'fewo-mi-dinner',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-mi-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Gemeinsamer Abend-Satsang (siehe Aushang).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-mi-abendprogramm',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Seminar-Abendprogramm mit Narayani im Sitaram Raum.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'evening'
  },

  // Donnerstag
  {
    id: 'fewo-do-morgen-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgen-Satsang laut Tagesplan.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-do-vortrag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Vertiefung Meditation und 6 Yogawege',
    description: 'Vertiefende Betrachtung der Yoga-Philosophie und deren lebendige Übertragung in den modernen Alltag.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'lecture'
  },
  {
    id: 'fewo-do-yoga-vormittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Vormittags-Yogastunde.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-do-brunch',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-do-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:30',
    endTime: '15:30',
    title: 'Nach Absprache: Spaziergang Wangermeer oder Strand',
    description: 'Gemeinsamer Spaziergang ans Wangermeer oder an den Nordseestrand (Absprache am Vormittag).',
    isOrange: true,
    roomName: 'Treffpunkt Eingang',
    locationHint: 'Nach Absprache: Wangermeer oder Strand',
    teacher: 'Narayani Kedenburg',
    category: 'afternoon'
  },
  {
    id: 'fewo-do-yoga-nachmittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde laut Tagesplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-do-dinner',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-do-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Abendlicher Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-do-abendprogramm',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Seminar-Abendprogramm und Abschlussvorbereitung im Sitaram Raum.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'evening'
  },

  // Freitag
  {
    id: 'fewo-fr-morgen-satsang',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Abschluss-Morgenmeditation.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-fr-vortrag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Abschlussrunde / Tipps für die weitere Praxis',
    description: 'Gemeinsame Abschluss- und Feedbackrunde mit Narayani, Beantwortung von Fragen und wertvolle Impulse für die tägliche Praxis zu Hause.',
    isOrange: true,
    roomName: 'Sitaram Raum',
    roomId: 'room-4',
    teacher: 'Narayani Kedenburg',
    category: 'lecture'
  },
  {
    id: 'fewo-fr-yoga-vormittag',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Abschließende Yogastunde laut Hausaushang.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-fr-brunch',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:00',
    title: 'Brunch',
    description: 'Gemeinsamer Abschluss-Brunch.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-fr-abreise',
    seminarId: 'seminar-fewo-narayani-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: 'Nachmittags-Programm',
    startTime: '12:00',
    endTime: '12:30',
    title: 'Bei Abreise bitte Zimmer bis 12:30 Uhr räumen',
    description: 'Das Yoga Vidya Team wünscht dir eine gute und gesegnete Heimfahrt!',
    isOrange: false,
    category: 'departure'
  }
];

export const NARAYANI_FEWO_SEMINAR: Seminar = {
  id: 'seminar-fewo-narayani-2026-11-01',
  title: 'Yoga Ferienwoche',
  shortTitle: 'FEWO Narayani',
  subtitle: 'So. 01.11. bis Fr. 06.11.2026',
  leader: 'Narayani Kedenburg',
  roomName: 'Sitaram Raum',
  roomId: 'room-4',
  color: '#ea580c', // Warm Amber / Orange
  startDate: '2026-11-01',
  endDate: '2026-11-06',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W45', '2026-W46'],
  type: 'fewo',
  isBlueprint: true,
  slots: NARAYANI_FEWO_SLOTS,
  peaceChant: {
    time: '19:30 - 20:00 Uhr',
    room: 'Radha Krishna Raum',
    title: 'Om Namonarayanaya Singen (Singen für den Weltfrieden)'
  },
  notes: [
    'Die orangenen Slots finden exklusiv im Sitaram Raum statt und sind fest als Raumbelegung hinterlegt.',
    'Die weiß hinterlegten Slots sind freie Programmpunkte und beziehen sich auf das offene Hausprogramm laut Wochenplan.',
    'Kurzfristige Änderungen vorbehalten.'
  ]
};

// --- 2. PARALLEL-SEMINAR: AYURVEDA WOHLFÜHL-RETREAT (DR. PHIL. MARLENE VOGEL im HANUMAN RAUM) ---
export const MARLENE_AYURVEDA_SLOTS: SeminarSlot[] = [
  {
    id: 'ayur-so-begruessung',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßung & Einführung in die Doshas',
    description: 'Kennenlernrunde und Überblick über das Ayurveda-Wohlfühl-Retreat im Hanuman Raum.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'evening'
  },
  {
    id: 'ayur-mo-vortrag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Ayurveda-Vortrag: Die drei Bioenergien (Vata, Pitta, Kapha)',
    description: 'Einführung in die Grundlagen der ayurvedischen Typenlehre und individuelle Balance.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'lecture'
  },
  {
    id: 'ayur-mo-nachmittag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:30',
    endTime: '16:00',
    title: 'Workshop: Ayurvedische Selbstmassage & Morgenroutine (Dinacharya)',
    description: 'Praktisches Erlernen von Selbstmassage-Techniken und wohltuenden Ritualen.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'afternoon'
  },
  {
    id: 'ayur-di-vortrag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Ayurveda-Vortrag: Agni – Das Verdauungsfeuer stärken',
    description: 'Ernährungslehre im Ayurveda: Richtige Kombinationen und Gewürze für vitale Energie.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'lecture'
  },
  {
    id: 'ayur-di-nachmittag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:30',
    endTime: '16:00',
    title: 'Praxis-Workshop: Ayurvedische Hausmittel & Kräuterkunde',
    description: 'Zubereitung von stärkenden Tees, Gewürzmischungen und kleinen Hausmitteln.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'afternoon'
  },
  {
    id: 'ayur-mi-vortrag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Ayurveda-Vortrag: Geistige Balance & die Gunas im Ayurveda',
    description: 'Sattva, Rajas und Tamas verstehen und seelische Ausgeglichenheit fördern.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'lecture'
  },
  {
    id: 'ayur-do-vortrag',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Ayurveda-Vortrag: Rasayana – Regeneration & Verjüngung',
    description: 'Wie man Langlebigkeit, Immunkraft (Ojas) und Lebensfreude im Alltag bewahrt.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'lecture'
  },
  {
    id: 'ayur-do-abend',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abend-Ritual: Ojas-Aufbau & Klangentspannung',
    description: 'Sanfter abendlicher Ausklang im Hanuman Raum.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'evening'
  },
  {
    id: 'ayur-fr-abschluss',
    seminarId: 'seminar-ayurveda-marlene-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Abschlussrunde: Mein individueller Ayurveda-Plan für zu Hause',
    description: 'Zusammenfassung, persönliche Reflexion und Übergabe der Empfehlungen.',
    isOrange: true,
    roomName: 'Hanuman Raum',
    roomId: 'room-3',
    teacher: 'Dr. phil. Marlene Vogel',
    category: 'lecture'
  }
];

export const MARLENE_AYURVEDA_SEMINAR: Seminar = {
  id: 'seminar-ayurveda-marlene-2026-11-01',
  title: 'Ayurveda Wohlfühl-Retreat',
  shortTitle: 'Ayurveda Retreat',
  subtitle: 'So. 01.11. bis Fr. 06.11.2026',
  leader: 'Dr. phil. Marlene Vogel',
  roomName: 'Hanuman Raum',
  roomId: 'room-3',
  color: '#16a34a', // Soft Forest Green
  startDate: '2026-11-01',
  endDate: '2026-11-06',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W45', '2026-W46'],
  type: 'seminar',
  isBlueprint: false,
  slots: MARLENE_AYURVEDA_SLOTS,
  notes: [
    'Die Praxiseinheiten und Vorträge finden exklusiv im Hanuman Raum statt.',
    'Teilnehmer nehmen an den gemeinsamen Mahlzeiten und Morgen-/Abendsatsangs teil.'
  ]
};

// --- 3. PARALLEL-SEMINAR: GANZHEITLICHE FACEYOGA AUSBILDUNG (CHARRY DEVI RUIZ im DEVI RAUM) ---
export const CHARRY_FACEYOGA_SLOTS: SeminarSlot[] = [
  {
    id: 'face-so-begruessung',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 0,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßungsrunde & Lehrgangsübersicht',
    description: 'Einführung in die Ausbildungsstruktur und Vorstellung im Devi Raum.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'evening'
  },
  {
    id: 'face-mo-vortrag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Theorie: Anatomie der mimischen Gesichtsmuskulatur',
    description: 'Muskelketten, Verspannungsmuster und biomechanische Grundlagen des Faceyoga.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'lecture'
  },
  {
    id: 'face-mo-nachmittag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 1,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-02',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:00',
    endTime: '16:00',
    title: 'Praxis-Modul 1: Stirn-, Schläfen- und Augenpartie',
    description: 'Gezielte Übungen zur Entspannung von Zornesfalten und Straffung der Augenregion.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'afternoon'
  },
  {
    id: 'face-di-vortrag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Theorie: Lymphdrainage & Faszienstimulation im Gesicht',
    description: 'Aktivierung des Lymphflusses zur Reduktion von Schwellungen und Förderung des Teints.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'lecture'
  },
  {
    id: 'face-di-nachmittag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 2,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-03',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:00',
    endTime: '16:00',
    title: 'Praxis-Modul 2: Wangen-, Mund- und Kieferentspannung',
    description: 'Lösen von Bruxismus (Zähneknirschen) und Stärkung der Wangenmuskulatur.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'afternoon'
  },
  {
    id: 'face-mi-vortrag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 3,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-04',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Theorie: Hals, Dekolleté und ganzheitliche Körperhaltung',
    description: 'Zusammenhang zwischen Nacken-Ausrichtung, Schulterspannung und Gesichtsausdruck.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'lecture'
  },
  {
    id: 'face-do-vortrag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Didaktik: Stundenaufbau & Unterrichten von Faceyoga',
    description: 'Methodik für Einzelcoachings und Gruppenkurse im Devi Raum.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'lecture'
  },
  {
    id: 'face-do-nachmittag',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 4,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-05',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:00',
    endTime: '16:00',
    title: 'Lehrproben & Feedbackrunde (Modul 3)',
    description: 'Praktische Unterrichtsübungen der Teilnehmerinnen unter Anleitung.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'afternoon'
  },
  {
    id: 'face-fr-abschluss',
    seminarId: 'seminar-faceyoga-charry-2026-11-01',
    dayIndex: 5,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-06',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Zertifikatsübergabe & feierlicher Ausbildungsabschluss',
    description: 'Abschlussrunde und Aushändigung der Zertifikate im Devi Raum.',
    isOrange: true,
    roomName: 'Devi Raum',
    roomId: 'room-1',
    teacher: 'Charry Devi Ruiz',
    category: 'lecture'
  }
];

export const CHARRY_FACEYOGA_SEMINAR: Seminar = {
  id: 'seminar-faceyoga-charry-2026-11-01',
  title: 'Ganzheitliche Faceyoga Ausbildung',
  shortTitle: 'Faceyoga Ausbildung',
  subtitle: 'So. 01.11. bis Fr. 06.11.2026',
  leader: 'Charry Devi Ruiz',
  roomName: 'Devi Raum',
  roomId: 'room-1',
  color: '#e11d48', // Elegant Rose / Crimson
  startDate: '2026-11-01',
  endDate: '2026-11-06',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W45', '2026-W46'],
  type: 'seminar',
  isBlueprint: false,
  slots: CHARRY_FACEYOGA_SLOTS,
  notes: [
    'Alle Ausbildungsmodule finden im Devi Raum statt.',
    'Gemeinsame Teilnahme am allgemeinen Hausprogramm.'
  ]
};

// --- 4. WOCHENEND-SEMINAR: YOGA UND MEDITATION EINFÜHRUNG (GOPALA im TRIPURA RAUM) ---
export const WEEKEND_YOGA_INTRO_SLOTS: SeminarSlot[] = [
  // Freitag 30.10.
  {
    id: 'we-fr-ankommen',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-10-30',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:30',
    endTime: '18:00',
    title: '16:30 Uhr: Ankommens-Yogastunde (WE-Seminar)',
    description: 'Sanftes Ankommen im Haus Yoga Vidya Nordsee (Mittelstufe / Anfänger).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'we-fr-dinner',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-10-30',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen & Zimmerbezug',
    description: 'Biologisch-vegetarisches Vollwert-Buffet im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we-fr-satsang',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-10-30',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Gemeinsamer Abend-Satsang im Sivananda Saal',
    description: 'Meditation, Kirtan-Singen, Friedensgebete und Arati.',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'we-fr-begruessung',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-10-30',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Eröffnungsrunde & Seminar-Einführung',
    description: 'Kennenlernen und Vorstellung des Wochenend-Retreats im Tripura Raum.',
    isOrange: true,
    roomName: 'Tripura Raum',
    roomId: 'room-5',
    teacher: 'Gopala Kirill Serov',
    category: 'evening'
  },

  // Samstag 31.10.
  {
    id: 'we-sa-morgensatsang',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Morgenmeditation, Mantra-Singen & Satsang',
    description: 'Stille Meditation und gemeinsames Kirtan-Singen im Sivananda Saal.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'we-sa-vortrag',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Die 4 Yoga-Wege & Philosophie',
    description: 'Jnana, Raja, Bhakti und Karma Yoga im täglichen Leben.',
    isOrange: true,
    roomName: 'Tripura Raum',
    roomId: 'room-5',
    teacher: 'Gopala Kirill Serov',
    category: 'lecture'
  },
  {
    id: 'we-sa-yoga',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: '9:15 Uhr Yogastunde: Sanfte Praxis für Körper & Geist',
    description: 'Asana-Praxis für Einsteiger und Entspannungssuchende.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'we-sa-brunch',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Vollwert-Brunch & Entspannungspause',
    description: 'Pause für Strandspaziergang oder Entspannung.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we-sa-workshop',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:30',
    endTime: '16:00',
    title: 'Workshop: Yoga-Atem (Pranayama) & Tiefenentspannung',
    description: 'Praktisches Erlernen von Wechselatmung, Kapalabhati und Yoga Nidra.',
    isOrange: true,
    roomName: 'Tripura Raum',
    roomId: 'room-5',
    teacher: 'Gopala Kirill Serov',
    category: 'afternoon'
  },
  {
    id: 'we-sa-yoga-nachmittag',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: '16:15 Uhr: Yogastunde am Nachmittag',
    description: 'Vertiefung der Asana-Praxis im offenen Hausprogramm.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'we-sa-dinner',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Vollwert-Abendessen',
    description: 'Speisesaal-Buffet.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we-sa-satsang',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-10-31',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '22:00',
    title: 'Großer Fest-Satsang am Samstagabend',
    description: 'Meditation, Kirtan-Konzert und Segenswünsche.',
    isOrange: false,
    category: 'satsang'
  },

  // Sonntag 01.11. (Abschluss WE-Seminar)
  {
    id: 'we-so-morgensatsang',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Morgenmeditation & Satsang',
    description: 'Gemeinsamer Start in den Sonntag.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'we-so-vortrag',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Yoga im Alltag integrieren & Meditation',
    description: 'Tipps für eine nachhaltige eigene Praxis nach der Abreise.',
    isOrange: true,
    roomName: 'Tripura Raum',
    roomId: 'room-5',
    teacher: 'Gopala Kirill Serov',
    category: 'lecture'
  },
  {
    id: 'we-so-yoga',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Abschluss-Yogastunde (WE-Seminar)',
    description: 'Inspirierende Abschluss-Yogastunde vor der Heimreise.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'we-so-brunch',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Vollwert-Brunch & Verabschiedung',
    description: 'Brunchbuffet vor der Abreise.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we-so-abschluss',
    seminarId: 'seminar-we-yoga-intro-2026-10-30',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-01',
    timeLabel: 'Nachmittags-Programm',
    startTime: '12:30',
    endTime: '13:30',
    title: 'Abschlusskreis & Seminarabschluss (Abreise WE-Seminar)',
    description: 'Gemeinsames Singen und Segen für den Heimweg im Tripura Raum.',
    isOrange: true,
    roomName: 'Tripura Raum',
    roomId: 'room-5',
    teacher: 'Gopala Kirill Serov',
    category: 'departure'
  }
];

export const WEEKEND_YOGA_INTRO_SEMINAR: Seminar = {
  id: 'seminar-we-yoga-intro-2026-10-30',
  title: 'Yoga und Meditation Einführung (Wochenend-Seminar)',
  shortTitle: 'Yoga & Meditation Einführung (WE)',
  subtitle: 'Fr. 30.10. bis So. 01.11.2026',
  leader: 'Gopala Kirill Serov',
  roomName: 'Tripura Raum',
  roomId: 'room-5',
  color: '#8b5cf6', // Violet
  startDate: '2026-10-30',
  endDate: '2026-11-01',
  startDayName: 'Freitag',
  endDayName: 'Sonntag',
  weeks: ['2026-W44', '2026-W45'],
  type: 'seminar',
  isBlueprint: false,
  slots: WEEKEND_YOGA_INTRO_SLOTS,
  notes: [
    'Die Praxiseinheiten und Vorträge finden exklusiv im Tripura Raum statt.',
    'Abreise erfolgt Sonntag nach dem Brunch / Abschlusskreis (ca. 13:30 Uhr).'
  ]
};

// --- 5. WOCHENEND-SEMINAR: WE 4 - YOGA ANATOMIE (2-JAHRES-YLA, 1. JAHR im RADHAKRISHNA RAUM) ---
export const WE4_YOGA_ANATOMIE_SLOTS: SeminarSlot[] = [
  // Freitag 13.11.2026
  {
    id: 'we4-anat-fr-ankommen',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '16:45 - 18:00 Uhr Yogastunde',
    startTime: '16:30',
    endTime: '18:00',
    title: '16:30 Uhr: Ankommensyogastunde (siehe Aushang / rosa Plan)',
    description: 'Ankommensyogastunde um 16:30 Uhr – siehe Aushang (rosa Plan).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'we4-anat-fr-dinner',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '18:00 Uhr Abendessen & Karmayoga',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen, Pause & Karmayoga',
    description: 'Vollwert-Abendessen im Speisesaal, Pause und Karmayoga.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we4-anat-fr-satsang',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Satsang (siehe Aushang)',
    description: 'Gemeinsamer Abend-Satsang mit Meditation und Mantrasingen (siehe Aushang).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'we4-anat-fr-vortrag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '21:05 Uhr Vortrag / Workshop',
    startTime: '21:05',
    endTime: '22:00',
    title: 'Begrüßung / Karmayoga-Verteilung & Vortrag (30 Min.): Verdauung und Stoffwechsel',
    description: 'Begrüßung der Ausbildungsgruppe (2-Jahres-YLA, 1. Jahr), Karmayoga-Verteilung („Türengel“) und 30-minütiger Vortrag „Verdauung und Stoffwechsel“ im Radakrishna-Raum.',
    isOrange: true,
    roomName: 'Radakrishna-Raum',
    roomId: 'room-2',
    teacher: 'Offen',
    category: 'evening'
  },
  {
    id: 'we4-anat-fr-namensgebung',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '22:00 - 22:15 Uhr',
    startTime: '22:00',
    endTime: '22:15',
    title: 'Anmeldung Namensgebung',
    description: '22:00 – 22:15 Uhr: Möglichkeit zur Anmeldung für die spirituelle Namensgebung.',
    isOrange: false,
    category: 'evening'
  },

  // Samstag 14.11.2026
  {
    id: 'we4-anat-sa-pranayama',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '6:00 Uhr Pranayama',
    startTime: '06:00',
    endTime: '07:00',
    title: '6:00 Uhr: Pranayama (im Sivananda Saal)',
    description: 'Morgendliches Pranayama um 6:00 Uhr im Sivananda Saal.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'we4-anat-sa-satsang-vortrag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '7:00 - 9:15 Uhr Satsang & Vortrag',
    startTime: '07:00',
    endTime: '09:15',
    title: 'Satsang & Vortrag: Yoga wirkt – Chronische Erkrankungen (Stoffwechsel, Verdauung)',
    description: '7:00 – 8:00 Uhr gemeinsamer Morgen-Satsang laut Wochenplan (der Satsang wird von der regulär im Wochenplan eingeteilten Satsang-Leitung angeleitet) · anschließend YLA-Vortrag mit Karuna: Yoga wirkt – Chronische Erkrankungen (Stoffwechsel, Verdauung) im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Karuna',
    category: 'lecture'
  },
  {
    id: 'we4-anat-sa-yoga-vormittag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '9:30 - 11:00 Uhr Yogastunde',
    startTime: '09:30',
    endTime: '11:00',
    title: 'Yogastunde: Korrekte Aussprache der Asanas & Mantra – Ausgleich Verdauungssystem & Selbstregulation Immunsystem',
    description: 'Korrekte Aussprache der Asanas und Mantra · Yogastunde zum Ausgleich des Verdauungssystems und zur Selbstregulation des Immunsystems im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani',
    category: 'yoga'
  },
  {
    id: 'we4-anat-sa-brunch',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '11:00 Uhr Brunch & Karmayoga',
    startTime: '11:00',
    endTime: '13:15',
    title: 'Brunch · 12:15 Uhr Mantraweihe · Ab 12:30 Uhr Karmayoga',
    description: '11:00 Uhr Vollwert-Brunch im Speisesaal · 12:15 Uhr Mantraweihe · Ab 12:30 Uhr Karmayoga (45 Minuten Pflichtdienst).',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we4-anat-sa-workshop',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '14:30 - 16:30 Uhr Workshop',
    startTime: '14:30',
    endTime: '16:30',
    title: 'Workshop: Neurologische Erkrankungen und Yoga (Depressive Erkrankungen, Burn-out)',
    description: 'Neurologische Erkrankungen und Yoga: Depressive Erkrankungen, psychologische und neurowissenschaftliche Aspekte in Bezug auf die Yoga-Praxis (Depression, Burn-out) im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Anjali',
    category: 'afternoon'
  },
  {
    id: 'we4-anat-sa-yoga-nachmittag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '16:45 - 18:00 Uhr Yogastunde',
    startTime: '16:45',
    endTime: '18:00',
    title: 'Yogastunde: Korrekte Aussprache der Asanas & Mantra – Yoga exakt mit Lagebezeichnung & Faszien',
    description: 'Korrekte Aussprache der Asanas und Mantra · Yoga exakt mit Lagebezeichnung und Hinweis auf die angesprochenen Faszien im Radakrishna-Raum.',
    isOrange: true,
    roomName: 'Radakrishna-Raum',
    roomId: 'room-2',
    teacher: 'Offen',
    category: 'yoga'
  },
  {
    id: 'we4-anat-sa-dinner',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '18:00 Uhr Abendessen & Karmayoga',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen, Pause und Karmayoga',
    description: 'Vollwert-Abendessen im Speisesaal, Pause und Karmayoga.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we4-anat-sa-satsang',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:30',
    title: 'Satsang im Sivananda-Saal (Thema: „Anatomie im Yoga“)',
    description: 'Abend-Satsang im Sivananda-Saal – berücksichtigt das spirituelle Thema dieses Wochenendes: „Anatomie im Yoga“.',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'we4-anat-sa-namensgebung',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '22:00 - 22:15 Uhr',
    startTime: '22:00',
    endTime: '22:15',
    title: 'Namensgebung im Sivananda-Saal',
    description: 'Spirituelle Namensgebung im Sivananda-Saal (22:00 – 22:15 Uhr).',
    isOrange: false,
    category: 'satsang'
  },

  // Sonntag 15.11.2026
  {
    id: 'we4-anat-so-pranayama',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '6:00 Uhr Pranayama',
    startTime: '06:00',
    endTime: '07:00',
    title: '6:00 Uhr: Pranayama (im Sivananda Saal)',
    description: 'Morgendliches Pranayama um 6:00 Uhr im Sivananda Saal.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'we4-anat-so-satsang-vortrag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '7:00 - 9:15 Uhr Satsang & Vortrag',
    startTime: '07:00',
    endTime: '09:15',
    title: 'Satsang & Vortrag: Wie Yoga & Meditation bei chronischen Erkrankungen helfen',
    description: '7:00 – 8:00 Uhr gemeinsamer Morgen-Satsang laut Wochenplan (der Satsang wird von der regulär im Wochenplan eingeteilten Satsang-Leitung angeleitet) · anschließend YLA-Vortrag mit Karuna: Wie Yoga und Meditation bei chronischen Erkrankungen helfen (z. B. Krebs, Darmerkrankungen, Lebererkrankungen, Hepatitis usw.) im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Karuna',
    category: 'lecture'
  },
  {
    id: 'we4-anat-so-yoga-vormittag',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '9:30 - 11:00 Uhr Yogastunde',
    startTime: '09:30',
    endTime: '11:00',
    title: 'Yogastunde: Korrekte Aussprache der Asanas & Mantra – Yoga bei chronischen neurologischen Erkrankungen',
    description: 'Korrekte Aussprache der Asanas und Mantra · Yogastunde: Yoga bei chronischen neurologischen Erkrankungen im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani',
    category: 'yoga'
  },
  {
    id: 'we4-anat-so-brunch',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '11:00 Uhr Brunch & Karmayoga',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch, Pause und Zimmerreinigung',
    description: 'Vollwert-Brunch im Speisesaal, Pause und Zimmerreinigung.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'we4-anat-so-abschluss',
    seminarId: 'seminar-yla2j-we4-anatomie-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '12:30 - 14:30 Uhr Abschluss',
    startTime: '12:30',
    endTime: '14:30',
    title: '12:30 – 14:30 Uhr Abschluss: Yoga bei chronischen Erkrankungen – Ganzheitliche Sicht des Menschen',
    description: 'Abschluss-Workshop (12:30 – 14:30 Uhr): Yoga bei chronischen Erkrankungen und ganzheitliche Sicht des Menschen im Radakrishna-Raum.',
    isOrange: true,
    roomName: 'Radakrishna-Raum',
    roomId: 'room-2',
    teacher: 'Offen',
    category: 'departure'
  }
];

export const WE4_YOGA_ANATOMIE_SEMINAR: Seminar = {
  id: 'seminar-yla2j-we4-anatomie-2026-11-13',
  title: 'WE 4 – Yoga Anatomie (2-Jahres-Yogalehrerausbildung, 1. Jahr)',
  shortTitle: 'WE 4 Yoga Anatomie (2J-YLA)',
  subtitle: 'Fr. 13.11. bis So. 15.11.2026',
  leader: 'Offen',
  roomName: 'Radakrishna-Raum',
  roomId: 'room-2',
  color: '#0284c7', // Ocean Blue
  startDate: '2026-11-13',
  endDate: '2026-11-15',
  startDayName: 'Freitag',
  endDayName: 'Sonntag',
  weeks: ['2026-W46', '2026-W47'],
  type: 'seminar',
  isBlueprint: false,
  slots: WE4_YOGA_ANATOMIE_SLOTS,
  notes: [
    'Ausbildungs-Wochenende WE 4 (Yoga Anatomie) der 2-Jahres-Yogalehrerausbildung (1. Jahr).',
    'Findet durchgehend im Radakrishna-Raum statt.',
    'Pflichtveranstaltungen: Morgens/vormittags Satsang, Vortrag & Yogastunde · mittags/abends 45 Min. Karma-Yoga-Dienst („Türengel“) · nachmittags/abends Workshop/Yogastunde · abends Satsang & Vortrag.'
  ]
};

// --- 6. WOCHENEND-SEMINAR: RÄKELYOGA (ERKAN BATMAZ im TRIPURA RAUM) ---
export const RAEKELYOGA_ERKAN_SLOTS: SeminarSlot[] = [
  // Freitag 13.11.2026
  {
    id: 'raekel-fr-ankommen',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '16:30 - 18:00 Uhr',
    startTime: '16:30',
    endTime: '18:00',
    title: 'Ankommens-Yogastunde',
    description: '16:30 – 18:00 Uhr: Sanftes Ankommen in der Ankommens-Yogastunde (laut Tagesaushang).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'raekel-fr-dinner',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '18:00 - 19:00 Uhr',
    startTime: '18:00',
    endTime: '19:00',
    title: 'Abendessen (18:00 – 19:00 Uhr)',
    description: 'Vollwert-Abendessen von 18:00 – 19:00 Uhr im Speisesaal (19:00 – 20:00 Uhr: Om Namonarayanaya Singen im RadhaKrishna Raum).',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'raekel-fr-satsang',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Satsang: Meditation, Mantrasingen',
    description: 'Gemeinsamer Abend-Satsang mit Meditation und Mantrasingen im Sivananda-Saal.',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'raekel-fr-vorstellrunde',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-13',
    timeLabel: 'Nach dem Satsang',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Vorstellrunde (nach dem Satsang)',
    description: 'Begrüßung und Vorstellrunde nach dem Satsang mit Erkan Batmaz im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'evening'
  },

  // Samstag 14.11.2026
  {
    id: 'raekel-sa-morgensatsang',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '7:00 - 8:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Satsang: Stille Meditation oder geführte Meditation',
    description: 'Morgendlicher Satsang mit stiller Meditation oder geführter Meditation (Treffpunkt geführte Meditation: Speisesaal beim Teeautomaten um 6:55 Uhr).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'raekel-sa-vortrag',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '8:15 - 9:15 Uhr',
    startTime: '08:15',
    endTime: '09:15',
    title: 'Workshop / Vortrag / Yogastunde',
    description: '8:15 – 9:15 Uhr: Räkelyoga Workshop / Vortrag / Yogastunde mit Erkan Batmaz im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'raekel-sa-brunch',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: 'ab 11:00 Uhr',
    startTime: '11:00',
    endTime: '12:00',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch von 11:00 – 12:00 Uhr im Speisesaal und Freizeit.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'raekel-sa-nachmittag',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '15:00 - 18:00 Uhr Nachmittag',
    startTime: '15:00',
    endTime: '18:00',
    title: '15:00 – 18:00 Uhr: Workshop / Yogastunde',
    description: 'Nachmittags-Einheit (15:00 – 18:00 Uhr): Räkelyoga Workshop / Yogastunde mit Erkan Batmaz im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'afternoon'
  },
  {
    id: 'raekel-sa-dinner',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '18:00 - 19:00 Uhr',
    startTime: '18:00',
    endTime: '19:00',
    title: 'Abendessen (18:00 – 19:00 Uhr)',
    description: 'Vollwert-Abendessen von 18:00 – 19:00 Uhr im Speisesaal (19:00 – 20:00 Uhr: Om Namonarayanaya Singen im RadhaKrishna Raum).',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'raekel-sa-satsang',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-14',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:30',
    title: 'Langer Satsang: Meditation, Mantrasingen, Vortrag und Arati',
    description: 'Langer Samstagabend-Satsang mit Meditation, Mantrasingen, Vortrag und Arati im Sivananda-Saal.',
    isOrange: false,
    category: 'satsang'
  },

  // Sonntag 15.11.2026
  {
    id: 'raekel-so-morgensatsang',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '7:00 - 8:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Satsang: Stille Meditation oder geführte Meditation',
    description: 'Morgendlicher Satsang mit stiller Meditation oder geführter Meditation (Treffpunkt geführte Meditation: Speisesaal beim Teeautomaten um 6:55 Uhr).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'raekel-so-vortrag',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '8:15 - 9:15 Uhr',
    startTime: '08:15',
    endTime: '09:15',
    title: 'Workshop / Vortrag',
    description: '8:15 – 9:15 Uhr: Räkelyoga Workshop / Vortrag mit Erkan Batmaz im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'raekel-so-yogastunde',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '9:15 - 11:15 Uhr Yogastunde',
    startTime: '09:15',
    endTime: '11:15',
    title: '09:15 – 11:15 Uhr: Yogastunde Räkelyoga (offen)',
    description: 'Offene Räkelyoga-Yogastunde (09:15 – 11:15 Uhr) mit Erkan Batmaz im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'yoga'
  },
  {
    id: 'raekel-so-brunch',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: 'ab 11:00 Uhr',
    startTime: '11:00',
    endTime: '12:00',
    title: 'Brunch und Freizeit (Bitte Zimmer räumen bis 12:30 Uhr)',
    description: 'Brunch von 11:00 – 12:00 Uhr und Freizeit. Bitte Zimmer bis 12:30 Uhr räumen.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'raekel-so-abschlussrunde',
    seminarId: 'seminar-we-raekelyoga-erkan-2026-11-13',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '12:00 - 14:00 Uhr Nachmittag',
    startTime: '12:00',
    endTime: '14:00',
    title: '12:00 – 14:00 Uhr: Abschlussrunde',
    description: 'Gemeinsame Abschlussrunde von 12:00 – 14:00 Uhr mit Erkan Batmaz im Tripura-Raum. Bitte Zimmer bis 12:30 Uhr räumen. Das Team von Yoga Vidya wünscht dir eine gute Heimfahrt und freut sich auf ein baldiges Wiedersehen!',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Erkan Batmaz',
    category: 'departure'
  }
];

export const RAEKELYOGA_ERKAN_SEMINAR: Seminar = {
  id: 'seminar-we-raekelyoga-erkan-2026-11-13',
  title: 'Räkelyoga (Wochenend-Seminar)',
  shortTitle: 'Räkelyoga (WE)',
  subtitle: 'Fr. 13.11. bis So. 15.11.2026',
  leader: 'Erkan Batmaz',
  roomName: 'Tripura-Raum',
  roomId: 'room-5',
  color: '#8b5cf6', // Violet
  startDate: '2026-11-13',
  endDate: '2026-11-15',
  startDayName: 'Freitag',
  endDayName: 'Sonntag',
  weeks: ['2026-W46', '2026-W47'],
  type: 'seminar',
  isBlueprint: false,
  slots: RAEKELYOGA_ERKAN_SLOTS,
  peaceChant: {
    time: '19:00 - 20:00 Uhr',
    room: 'Radha Krishna Raum',
    title: 'Om Namonarayanaya Singen (Singen für den Weltfrieden)'
  },
  notes: [
    'Alle festen Räkelyoga-Einheiten finden mit Erkan Batmaz im Tripura-Raum statt.',
    'Brunch von 11:00 – 12:00 Uhr / Abendessen von 18:00 – 19:00 Uhr.',
    'Geführte Meditation – Treffpunkt Speisesaal beim Teeautomaten um 6:55 Uhr.',
    'Bitte am Abreisetag (Sonntag) die Zimmer bis 12:30 Uhr räumen.'
  ]
};

// --- 7. YOGA FERIENWOCHE (ERKAN BATMAZ im RADHA KRISHNA RAUM, 15.11. – 20.11.2026) ---
export const ERKAN_FEWO_SLOTS: SeminarSlot[] = [
  // Sonntag 15.11.2026
  {
    id: 'fewo-erkan-so-ankommen',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:30',
    endTime: '18:00',
    title: '16:30 Uhr: Ankommens-Yogastunde',
    description: 'Sanftes Ankommen im Haus Yoga Vidya Nordsee (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-so-dinner',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Reichhaltiges biologisch-vegetarisches Vollwert-Buffet im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-so-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Meditieren, Mantrasingen und Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-erkan-so-begruessung',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-15',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßungsrunde / Seminarplan',
    description: 'Offizielle Begrüßung der Seminar-Gruppe durch Erkan im Radha Krishna Raum und Vorstellung des Seminarplans.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'evening'
  },

  // Montag 16.11.2026
  {
    id: 'fewo-erkan-mo-morgen-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgendlicher Satsang mit stiller oder geführter Meditation (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-erkan-mo-vortrag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Yoga Vidya Grundreihe',
    description: 'Aufbau, energetische und anatomische Wirkungen der Yoga Vidya Grundreihe mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'fewo-erkan-mo-yoga-vormittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Offenes Hausprogramm: Yogastunde laut Aushang Tagesplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-mo-brunch',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Buffet und Zeit zur freien Erholung an der Nordseeluft.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-mo-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:00',
    endTime: '15:00',
    title: '13:00 Uhr: Spaziergang nach Horumersiel',
    description: 'Gemeinsamer Spaziergang nach Horumersiel mit Erkan. Treffpunkt: Eingang.',
    isOrange: true,
    roomName: 'Treffpunkt Eingang',
    locationHint: 'Treffpunkt: Eingang',
    teacher: 'Erkan Batmaz',
    category: 'afternoon'
  },
  {
    id: 'fewo-erkan-mo-yoga-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-mo-dinner',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-mo-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Abendlicher Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-erkan-mo-abendprogramm',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-16',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Gemeinsames Abendprogramm und Vertiefung im Radha Krishna Raum (siehe Aushang Tagesplan).',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'evening'
  },

  // Dienstag 17.11.2026
  {
    id: 'fewo-erkan-di-morgen-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgendlicher Satsang laut Tagesplan.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-erkan-di-vortrag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Einführung in die Meditation',
    description: 'Theorie und Praxis: Grundlagen einer stabilen Meditationshaltung, Atemführung und Geistestraining mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'fewo-erkan-di-yoga-vormittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Offene Yogastunde laut Hausplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-di-brunch',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-di-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:30',
    endTime: '16:00',
    title: '14:30 – 16:00 Uhr: Workshop',
    description: 'Nachmittags-Workshop (14:30 – 16:00 Uhr) mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'afternoon'
  },
  {
    id: 'fewo-erkan-di-yoga-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde laut Tagesplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-di-dinner',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-di-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '19:30',
    endTime: '20:30',
    title: '19:30 – 20:30 Uhr: Meditativer Spaziergang',
    description: 'Gemeinsames Gehen in der Stille an der frischen Nordseeluft (19:30 – 20:30 Uhr).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-erkan-di-abendprogramm',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-17',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Freier Abend',
    description: 'Freie Gestaltung, Entspannung oder Sauna.',
    isOrange: false,
    category: 'evening'
  },

  // Mittwoch 18.11.2026
  {
    id: 'fewo-erkan-mi-morgen-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgenpraxis mit stiller oder geführter Meditation und Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-erkan-mi-vortrag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: 6 Yogawege & 5 Säulen des Hatha Yoga',
    description: 'Einblick in die 6 klassischen Yogawege sowie die 5 Säulen des Hatha Yoga mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'fewo-erkan-mi-yoga-vormittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Vertiefende Vormittags-Yogastunde laut Aushang.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-mi-brunch',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch und Freizeit.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-mi-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:00',
    endTime: '18:00',
    title: 'Freier Nachmittag',
    description: 'Freier Nachmittag für Erholung, Wattwanderung oder Ausflüge an die Nordsee.',
    isOrange: false,
    category: 'afternoon'
  },
  {
    id: 'fewo-erkan-mi-dinner',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-mi-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Gemeinsamer Abend-Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-erkan-mi-abendprogramm',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-18',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Seminar-Abendprogramm mit Erkan im Radha Krishna Raum (siehe Aushang Tagesplan).',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'evening'
  },

  // Donnerstag 19.11.2026
  {
    id: 'fewo-erkan-do-morgen-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Morgen-Satsang laut Tagesplan.',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-erkan-do-vortrag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Vortrag: Die 3 Gunas und yogische Ernährung',
    description: 'Sattva, Rajas und Tamas sowie die Prinzipien einer lebendigen, yogischen Ernährung mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'fewo-erkan-do-yoga-vormittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Vormittags-Yogastunde laut Aushang.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-do-brunch',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:30',
    title: 'Brunch und Freizeit',
    description: 'Vollwert-Brunch im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-do-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: 'Nachmittags-Programm',
    startTime: '14:30',
    endTime: '16:00',
    title: '14:30 – 16:00 Uhr: Workshop',
    description: 'Vertiefender Nachmittags-Workshop (14:30 – 16:00 Uhr) mit Erkan im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'afternoon'
  },
  {
    id: 'fewo-erkan-do-yoga-nachmittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '16:15 Uhr / 16:30 Uhr',
    startTime: '16:15',
    endTime: '17:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Nachmittags-Yogastunde laut Tagesplan.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-do-dinner',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '18:00 Uhr',
    startTime: '18:00',
    endTime: '19:30',
    title: 'Abendessen und Freizeit',
    description: 'Vollwert-Abendessen im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-do-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: '20:00 Uhr Satsang',
    startTime: '20:00',
    endTime: '21:00',
    title: 'Meditieren Mantrasingen Satsang',
    description: 'Abendlicher Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'satsang'
  },
  {
    id: 'fewo-erkan-do-abendprogramm',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-19',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm (siehe Aushang Tagesplan)',
    description: 'Seminar-Abendprogramm und Abschlussvorbereitung mit Erkan im Radha Krishna Raum (siehe Aushang Tagesplan).',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'evening'
  },

  // Freitag 20.11.2026
  {
    id: 'fewo-erkan-fr-morgen-satsang',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: '7:00 Uhr',
    startTime: '07:00',
    endTime: '08:00',
    title: 'Stille Meditation oder geführte Meditation / Satsang',
    description: 'Abschluss-Morgenmeditation und Satsang (siehe Aushang Tagesplan).',
    isOrange: false,
    category: 'meditation'
  },
  {
    id: 'fewo-erkan-fr-vortrag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: '8:10 Uhr Vortrag',
    startTime: '08:10',
    endTime: '09:00',
    title: 'Abschlussrunde / Tipps für die weitere Praxis',
    description: 'Gemeinsame Abschluss- und Feedbackrunde mit Erkan im Radha Krishna Raum, Beantwortung von Fragen und wertvolle Impulse für die weitere Praxis zu Hause.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Erkan Batmaz',
    category: 'lecture'
  },
  {
    id: 'fewo-erkan-fr-yoga-vormittag',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: '9:15 Uhr Yoga',
    startTime: '09:15',
    endTime: '10:45',
    title: 'Yogastunde (siehe Aushang Tagesplan)',
    description: 'Abschließende Yogastunde laut Hausaushang.',
    isOrange: false,
    category: 'yoga'
  },
  {
    id: 'fewo-erkan-fr-brunch',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: '11:00 Uhr',
    startTime: '11:00',
    endTime: '12:00',
    title: 'Brunch',
    description: 'Gemeinsamer Abschluss-Brunch im Speisesaal.',
    isOrange: false,
    category: 'meal'
  },
  {
    id: 'fewo-erkan-fr-abreise',
    seminarId: 'seminar-fewo-erkan-2026-11-15',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: 'Nachmittags-Programm',
    startTime: '12:00',
    endTime: '12:30',
    title: 'Bei Abreise bitte Zimmer bis 12:30 Uhr räumen',
    description: 'Das Yoga Vidya Team wünscht dir eine gute Heimfahrt!',
    isOrange: false,
    category: 'departure'
  }
];

export const ERKAN_FEWO_SEMINAR: Seminar = {
  id: 'seminar-fewo-erkan-2026-11-15',
  title: 'Yoga Ferienwoche',
  shortTitle: 'FEWO Erkan',
  subtitle: 'So. 15.11. bis Fr. 20.11.2026',
  leader: 'Erkan Batmaz',
  roomName: 'Radha Krishna Raum',
  roomId: 'room-2',
  color: '#ea580c', // Warm Amber / Orange (FEWO Branding)
  startDate: '2026-11-15',
  endDate: '2026-11-20',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W47', '2026-W48'],
  type: 'fewo',
  isBlueprint: false,
  slots: ERKAN_FEWO_SLOTS,
  peaceChant: {
    time: '19:30 - 20:00 Uhr',
    room: 'Tripura Raum',
    title: 'Om Namonarayanaya Singen (Singen für den Weltfrieden)'
  },
  notes: [
    'Die orangenen Seminar-Einheiten finden im Radha Krishna Raum statt und sind fest als Raumbelegung hinterlegt.',
    'Om Namonarayanaya Singen (Singen für den Weltfrieden): 19:30 – 20:00 Uhr im Tripura Raum.',
    'Die weiß hinterlegten Slots beziehen sich auf das offene Hausprogramm laut Tagesaushang.',
    'Kurzfristige Änderungen vorbehalten.'
  ]
};

// --- 8. WOCHENEND-SEMINAR: YOGA UND PILATES / YOGILATES (CARINA VAN ANKEN im TRIPURA RAUM, 20.11. – 22.11.2026) ---
export const YOGA_PILATES_CARINA_SLOTS: SeminarSlot[] = [
  // Freitag 20.11.2026
  {
    id: 'yogilates-fr-vorstellrunde',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-20',
    timeLabel: 'Nach dem Satsang',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Vorstellrunde',
    description: 'Vorstellrunde und Begrüßung der Seminargruppe nach dem Satsang mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'evening'
  },

  // Samstag 21.11.2026
  {
    id: 'yogilates-sa-vortrag',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-21',
    timeLabel: '8:15 - 9:00 Uhr',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Einführung Pilates: Hintergründe und Prinzipien',
    description: '8:15 – 9:00 Uhr: Einführung Pilates – Hintergründe und Prinzipien mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'lecture'
  },
  {
    id: 'yogilates-sa-yoga',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-21',
    timeLabel: '9:15 - 11:00 Uhr',
    startTime: '09:15',
    endTime: '11:00',
    title: 'Pilates Flow',
    description: '9:15 – 11:00 Uhr: Pilates Flow mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'yoga'
  },
  {
    id: 'yogilates-sa-nachmittag',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-11-21',
    timeLabel: '15:00 - ca. 16:15 Uhr',
    startTime: '15:00',
    endTime: '16:15',
    title: 'Workshop Pilates: Magic Circle und Redondoball',
    description: '15:00 – ca. 16:15 Uhr: Workshop Pilates – Magic Circle und Redondoball mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'afternoon'
  },

  // Sonntag 22.11.2026
  {
    id: 'yogilates-so-vortrag',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-22',
    timeLabel: '8:15 - 9:00 Uhr',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Theorie „Joseph Pilates“ und Abschluss',
    description: '8:15 – 9:00 Uhr: Theorie „Joseph Pilates“ und Abschluss mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'lecture'
  },
  {
    id: 'yogilates-so-yogastunde',
    seminarId: 'sem-2026-11-20-we-pilates',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-22',
    timeLabel: '9:15 - 11:00 Uhr',
    startTime: '09:15',
    endTime: '11:00',
    title: 'Offene Yogastunde: Yogilates',
    description: '9:15 – 11:00 Uhr: Offene Yogastunde „Yogilates“ (für Anfängerinnen und alle Gäste) mit Carina van Anken im Tripura-Raum.',
    isOrange: true,
    roomName: 'Tripura-Raum',
    roomId: 'room-5',
    teacher: 'Carina van Anken',
    category: 'yoga'
  }
];

export const YOGA_PILATES_CARINA_SEMINAR: Seminar = {
  id: 'sem-2026-11-20-we-pilates',
  title: 'Yoga und Pilates',
  shortTitle: 'Yoga & Pilates (WE)',
  subtitle: 'Fr. 20.11. bis So. 22.11.2026',
  leader: 'Carina van Anken',
  roomName: 'Tripura-Raum',
  roomId: 'room-5',
  color: '#0284c7',
  startDate: '2026-11-20',
  endDate: '2026-11-22',
  startDayName: 'Freitag',
  endDayName: 'Sonntag',
  weeks: ['2026-W47', '2026-W48'],
  type: 'seminar',
  isBlueprint: false,
  slots: YOGA_PILATES_CARINA_SLOTS,
  peaceChant: {
    time: '19:30 - 20:00 Uhr',
    room: 'Radha Krishna Raum',
    title: 'Om Namonarayanaya Singen (Singen für den Weltfrieden)'
  },
  notes: [
    'Die orangenen Seminar-Einheiten von Yoga und Pilates finden mit Carina van Anken im Tripura-Raum statt.',
    'Am Sonntagmorgen (22.11., 09:15 – 11:00 Uhr) findet im Tripura-Raum die offene Yogastunde „Yogilates“ statt.',
    'Kurzfristige Änderungen vorbehalten.'
  ]
};

// --- 9. YOGA FERIENWOCHE (BEATE MENKARSKI im RADHA KRISHNA RAUM, 22.11. – 27.11.2026) ---
export const BEATE_FEWO_SLOTS: SeminarSlot[] = [
  // Sonntag 22.11.2026
  {
    id: 'fewo-beate-so-begruessung',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-11-22',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßungsrunde / Seminarplan',
    description: 'Begrüßungsrunde und Vorstellung des Seminarplans mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'evening'
  },

  // Montag 23.11.2026
  {
    id: 'fewo-beate-mo-vortrag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-23',
    timeLabel: '8:15 Uhr Vortrag',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Die 6 Yoga Wege',
    description: 'Vortrag: Die 6 Yoga Wege mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'lecture'
  },
  {
    id: 'fewo-beate-mo-nachmittag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-23',
    timeLabel: 'Nachmittags-Programm',
    startTime: '13:00',
    endTime: '15:00',
    title: '13:00 Uhr: Spaziergang nach Horumersiel',
    description: 'Gemeinsamer Spaziergang nach Horumersiel. Treffpunkt: Eingang.',
    isOrange: true,
    roomName: 'Treffpunkt Eingang',
    locationHint: 'Treffpunkt: Eingang',
    teacher: 'Beate Menkarski',
    category: 'afternoon'
  },
  {
    id: 'fewo-beate-mo-abendprogramm',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 3,
    dayOfWeek: 1,
    dayName: 'Montag',
    dateStr: '2026-11-23',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm',
    description: 'Seminar-Abendprogramm im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'evening'
  },

  // Dienstag 24.11.2026
  {
    id: 'fewo-beate-di-vortrag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-24',
    timeLabel: '8:15 Uhr Vortrag',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Einführung in die Meditation',
    description: 'Vortrag: Einführung in die Meditation mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'lecture'
  },
  {
    id: 'fewo-beate-di-nachmittag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 4,
    dayOfWeek: 2,
    dayName: 'Dienstag',
    dateStr: '2026-11-24',
    timeLabel: 'Nachmittags-Programm',
    startTime: '15:00',
    endTime: '16:15',
    title: '15:00 – 16:15 Uhr: Workshop',
    description: 'Nachmittags-Workshop (15:00 – 16:15 Uhr) mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'afternoon'
  },

  // Mittwoch 25.11.2026
  {
    id: 'fewo-beate-mi-vortrag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-25',
    timeLabel: '8:15 Uhr Vortrag',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Die 3 Gunas und yogische Ernährung',
    description: 'Vortrag: Die 3 Gunas und yogische Ernährung mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'lecture'
  },
  {
    id: 'fewo-beate-mi-abendprogramm',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 5,
    dayOfWeek: 3,
    dayName: 'Mittwoch',
    dateStr: '2026-11-25',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm',
    description: 'Seminar-Abendprogramm im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'evening'
  },

  // Donnerstag 26.11.2026
  {
    id: 'fewo-beate-do-vortrag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-26',
    timeLabel: '8:15 Uhr Vortrag',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Die Yoga Vidya Grundreihe',
    description: 'Vortrag: Die Yoga Vidya Grundreihe mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'lecture'
  },
  {
    id: 'fewo-beate-do-nachmittag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-26',
    timeLabel: 'Nachmittags-Programm',
    startTime: '15:00',
    endTime: '16:15',
    title: '15:00 – 16:15 Uhr: Workshop',
    description: 'Nachmittags-Workshop (15:00 – 16:15 Uhr) mit Beate Menkarski im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'afternoon'
  },
  {
    id: 'fewo-beate-do-abendprogramm',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 6,
    dayOfWeek: 4,
    dayName: 'Donnerstag',
    dateStr: '2026-11-26',
    timeLabel: 'Nach Satsang (ca. 21:15)',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Abendprogramm',
    description: 'Seminar-Abendprogramm im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'evening'
  },

  // Freitag 27.11.2026
  {
    id: 'fewo-beate-fr-vortrag',
    seminarId: 'sem-2026-11-22-fewo-beate',
    dayIndex: 7,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-11-27',
    timeLabel: '8:15 Uhr Vortrag',
    startTime: '08:15',
    endTime: '09:00',
    title: 'Abschlussrunde / Tipps für die weitere Praxis',
    description: 'Gemeinsame Abschlussrunde und Tipps für die weitere Praxis im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Beate Menkarski',
    category: 'lecture'
  }
];

export const BEATE_FEWO_SEMINAR: Seminar = {
  id: 'sem-2026-11-22-fewo-beate',
  title: 'Yoga Ferienwoche',
  shortTitle: 'FEWO Beate',
  subtitle: 'So. 22.11. bis Fr. 27.11.2026',
  leader: 'Beate Menkarski',
  roomName: 'Radha Krishna Raum',
  roomId: 'room-2',
  color: '#ea580c',
  startDate: '2026-11-22',
  endDate: '2026-11-27',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W48', '2026-W49'],
  type: 'fewo',
  isBlueprint: false,
  slots: BEATE_FEWO_SLOTS,
  peaceChant: {
    time: '19:30 - 20:00 Uhr',
    room: 'Radha Krishna Raum',
    title: 'Om Namonarayanaya Singen (Singen für den Weltfrieden)'
  },
  notes: [
    'Die orangenen Seminar-Einheiten der Yoga Ferienwoche finden im Radha Krishna Raum statt.',
    'Om Namonarayanaya Singen (Singen für den Weltfrieden): 19:30 – 20:00 Uhr (RadhaKrishna Raum).',
    'Kurzfristige Änderungen vorbehalten.'
  ]
};

// --- 10. SCHWEIGERETREAT AN DER NORDSEE (PRANAVA HEINZ PAULY im HANUMAN RAUM, 22.11. – 27.11.2026) ---
// Raum ist fest auf Hanuman-Raum (room-3) hinterlegt; die konkreten Zeitslots bleiben zunächst offen und können später nachgepflegt werden.
export const SCHWEIGERETREAT_PRANAVA_SEMINAR: Seminar = {
  id: 'sem-2026-11-22-schweigeretreat',
  title: 'Schweigeretreat an der Nordsee',
  shortTitle: 'Schweigeretreat Nordsee',
  subtitle: 'So. 22.11. bis Fr. 27.11.2026',
  leader: 'Pranava Heinz Pauly',
  roomName: 'Hanuman-Raum',
  roomId: 'room-3',
  color: '#d97706',
  startDate: '2026-11-22',
  endDate: '2026-11-27',
  startDayName: 'Sonntag',
  endDayName: 'Freitag',
  weeks: ['2026-W48', '2026-W49'],
  type: 'seminar',
  isBlueprint: true,
  slots: [],
  notes: [
    'Raumzuweisung: Hanuman-Raum (Einheiten werden noch nachgepflegt).'
  ]
};

// --- 11. 2-JAHRES-YLA: PRAKTISCHE PRÜFUNG UND SANSKRIT (NARAYANI & SARADA im RADHA KRISHNA RAUM, 04.12. – 06.12.2026) ---
// Ausschließlich seminarinterne Einheiten (isOrange: true) aus dem Ausbildungsplan (ohne offenes Hausprogramm wie Satsang, Brunch, Abendessen oder Zimmer räumen).
export const YLA2J_PRUEFUNG_SANSKRIT_SLOTS: SeminarSlot[] = [
  // Freitag, 04.12.2026
  {
    id: 'yla2j-pruef-fr-yoga-samyama',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-12-04',
    timeLabel: '16:30 - 18:00 Uhr',
    startTime: '16:30',
    endTime: '18:00',
    title: 'Yogastunde mit Samyama (YLA-intern)',
    description: '16:30 – 18:00 Uhr (statt 16:15 Uhr): Seminarinterne Yogastunde mit Samyama ausschließlich für die Teilnehmer der 2-Jahres-Yogalehrerausbildung mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'yoga'
  },
  {
    id: 'yla2j-pruef-fr-begruessung',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 0,
    dayOfWeek: 5,
    dayName: 'Freitag',
    dateStr: '2026-12-04',
    timeLabel: 'Nach dem Satsang',
    startTime: '21:15',
    endTime: '22:00',
    title: 'Begrüßung und Einteilung der Gruppen',
    description: 'Vortrag/Workshop nach dem Satsang: Begrüßung und Einteilung der Gruppen mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'evening'
  },

  // Samstag, 05.12.2026
  {
    id: 'yla2j-pruef-sa-vortrag-samyama',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-12-05',
    timeLabel: '08:15 - 08:45 Uhr',
    startTime: '08:15',
    endTime: '08:45',
    title: 'Vortrag Samyama',
    description: '08:15 – 08:45 Uhr: Vortrag Samyama mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'lecture'
  },
  {
    id: 'yla2j-pruef-sa-pruefung-vormittag',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-12-05',
    timeLabel: '09:00 - 11:15 Uhr',
    startTime: '09:00',
    endTime: '11:15',
    title: 'Praktische Prüfung',
    description: '09:00 – 11:15 Uhr: Praktische Prüfung (2-Jahres-YLA) mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'workshop'
  },
  {
    id: 'yla2j-pruef-sa-sanskrit',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-12-05',
    timeLabel: '14:30 - 16:00 Uhr',
    startTime: '14:30',
    endTime: '16:00',
    title: 'Sanskrit (Wiederholung)',
    description: '14:30 – 16:00 Uhr: Vortrag/Workshop Sanskrit (Wiederholung) mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'workshop'
  },
  {
    id: 'yla2j-pruef-sa-pruefung-nachmittag',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 1,
    dayOfWeek: 6,
    dayName: 'Samstag',
    dateStr: '2026-12-05',
    timeLabel: '16:00 - 18:00 Uhr',
    startTime: '16:00',
    endTime: '18:00',
    title: 'Praktische Prüfung',
    description: '16:00 – 18:00 Uhr: Praktische Prüfung (2-Jahres-YLA) mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'workshop'
  },

  // Sonntag, 06.12.2026
  {
    id: 'yla2j-pruef-so-sanskrit-abschluss',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-12-06',
    timeLabel: '08:15 - 09:15 Uhr',
    startTime: '08:15',
    endTime: '09:15',
    title: 'Sanskrit (Wiederholung) und Abschluss',
    description: '08:15 – 09:15 Uhr: Vortrag/Workshop Sanskrit (Wiederholung) und Abschluss mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'lecture'
  },
  {
    id: 'yla2j-pruef-so-yoga-chakra',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-12-06',
    timeLabel: '09:30 - 11:00 Uhr',
    startTime: '09:30',
    endTime: '11:00',
    title: 'Yogastunde mit Chakra Konzentration und Buchstaben der Blütenblätter',
    description: '09:30 – 11:00 Uhr: Seminarinterne Yogastunde mit Chakra Konzentration und Buchstaben der Blütenblätter mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'yoga'
  },
  {
    id: 'yla2j-pruef-so-abschlussworkshop',
    seminarId: 'sem-2026-12-04-we-yla2j-pruefung',
    dayIndex: 2,
    dayOfWeek: 0,
    dayName: 'Sonntag',
    dateStr: '2026-12-06',
    timeLabel: '12:30 - 14:30 Uhr',
    startTime: '12:30',
    endTime: '14:30',
    title: 'Abschlussworkshop',
    description: '12:30 – 14:30 Uhr: Abschlussworkshop (2-Jahres-YLA Praktische Prüfung & Sanskrit) mit Narayani und Sarada im Radha Krishna Raum.',
    isOrange: true,
    roomName: 'Radha Krishna Raum',
    roomId: 'room-2',
    teacher: 'Narayani, Sarada',
    category: 'departure'
  }
];

export const YLA2J_PRUEFUNG_SANSKRIT_SEMINAR: Seminar = {
  id: 'sem-2026-12-04-we-yla2j-pruefung',
  title: '2-Jahres-YLA Praktische Prüfung, Samyama, Wiederholung Sanskrit',
  shortTitle: '2J-YLA Praktische Prüfung (WE)',
  subtitle: 'Fr. 04.12. bis So. 06.12.2026',
  leader: 'Narayani, Sarada',
  roomName: 'Radha Krishna Raum',
  roomId: 'room-2',
  color: '#0284c7',
  startDate: '2026-12-04',
  endDate: '2026-12-06',
  startDayName: 'Freitag',
  endDayName: 'Sonntag',
  weeks: ['2026-W49', '2026-W50'],
  type: 'seminar',
  isBlueprint: false,
  slots: YLA2J_PRUEFUNG_SANSKRIT_SLOTS,
  notes: [
    'Yogalehrer/innen Ausbildungswochenende 2-jährig im 2. Jahr: Praktische Prüfung und Sanskrit.',
    'Seminarleitung: Narayani und Sarada · Raum: Radha Krishna Raum.',
    'Die Yogastunde am Freitag findet bereits um 16:30 Uhr (statt 16:15 Uhr) seminarintern ausschließlich für die YLA-Teilnehmer statt.',
    'Bitte Karmayoga nicht vergessen!'
  ]
};

// --- CORE ASHRAM SEMINAR ROOMS (matching RoomOccupancyView) ---
export const SEMINAR_ROOMS = [
  { id: 'room-2', name: 'Radha Krishna Raum', shortName: 'Radha Krishna', icon: '🟠' },
  { id: 'room-4', name: 'Sitaram-Raum', shortName: 'Sitaram', icon: '🔵' },
  { id: 'room-3', name: 'Hanuman-Raum', shortName: 'Hanuman', icon: '🟢' },
  { id: 'room-5', name: 'Tripura-Raum', shortName: 'Tripura', icon: '🟣' },
  { id: 'room-1', name: 'Devi-Raum', shortName: 'Devi', icon: '🔴' }
] as const;

export function getSeminarRoomDisplayName(roomId?: string | null, fallbackName?: string): string {
  if (roomId) {
    const found = SEMINAR_ROOMS.find(r => r.id === roomId);
    if (found) return found.name;
  }
  if (!fallbackName) return '';
  const norm = fallbackName.toLowerCase().replace(/[^a-z]/g, '');
  if (norm === 'radhakrishnaraum' || norm === 'radakrishnaraum' || norm === 'radhakrishna' || norm === 'radakrishna') return 'Radha Krishna Raum';
  if (norm === 'sitaramraum' || norm === 'sitaram') return 'Sitaram-Raum';
  if (norm === 'hanumanraum' || norm === 'hanuman') return 'Hanuman-Raum';
  if (norm === 'tripuraraum' || norm === 'tripura') return 'Tripura-Raum';
  if (norm === 'deviraum' || norm === 'devi') return 'Devi-Raum';
  return fallbackName;
}

export function getSeminarRoomShortName(roomId?: string | null, fallbackName?: string): string {
  if (roomId) {
    const found = SEMINAR_ROOMS.find(r => r.id === roomId);
    if (found) return found.shortName;
  }
  if (!fallbackName) return '';
  return fallbackName.replace(/-?Raum$/i, '').replace(/\s+Raum$/i, '').trim();
}

export function getLeaderShortName(leader?: string | null): string {
  if (!leader || !leader.trim()) return 'Offen';
  const cleaned = leader
    .trim()
    .replace(/^(?:Prof\.|Dr\.|phil\.|med\.|rer\.|nat\.|Dipl\.-[A-Za-z]+\.?)\s*/gi, '')
    .replace(/^(?:Prof\.|Dr\.|phil\.|med\.|rer\.|nat\.)\s*/gi, '')
    .trim();
  const parts = (cleaned || leader.trim()).split(/\s+/);
  if (parts[0]?.toLowerCase() === 'swami' && parts[1]) {
    return `Swami ${parts[1]}`;
  }
  return parts[0] || leader.trim();
}

export function isIndoorSeminarRoomSlot(slot: SeminarSlot): boolean {
  if (!slot.isOrange) return false;
  if (slot.roomId && SEMINAR_ROOMS.some(r => r.id === slot.roomId)) return true;
  const titleLower = (slot.title || '').toLowerCase();
  const roomLower = (slot.roomName || '').toLowerCase();
  if (!slot.roomId && (titleLower.includes('spaziergang') || roomLower.includes('treffpunkt'))) {
    return false;
  }
  return true;
}

export function replaceRoomMentionInText(text: string | undefined, newRoomName: string): string | undefined {
  if (!text || !newRoomName) return text;
  return text
    .replace(/\bSeminarraum\s+(?:Radha[\s-]?Krishna|Radhakrishna|Radakrishna|Sita[\s-]?Ram|Sitaram|Hanuman|Tripura|Devi)\b/gi, newRoomName)
    .replace(/\b(?:Radha[\s-]?Krishna|Radhakrishna|Radakrishna|Sita[\s-]?Ram|Sitaram|Hanuman|Tripura|Devi)[\s-]Raum\b/gi, newRoomName);
}

// Normalize legacy 6-day dayIndex (0=So..5=Fr) to 8-day Friday-to-Friday dayIndex (2=So..7=End-Fr)
function normalizeWeeklySlotsDayIndex(slots: SeminarSlot[]): SeminarSlot[] {
  const mapByDow: Record<number, number> = { 0: 2, 1: 3, 2: 4, 3: 5, 4: 6, 5: 7, 6: 1 };
  return slots.map(sl => ({
    ...sl,
    dayIndex: mapByDow[sl.dayOfWeek] ?? sl.dayIndex
  }));
}

NARAYANI_FEWO_SEMINAR.slots = normalizeWeeklySlotsDayIndex(NARAYANI_FEWO_SLOTS);
MARLENE_AYURVEDA_SEMINAR.slots = normalizeWeeklySlotsDayIndex(MARLENE_AYURVEDA_SLOTS);
CHARRY_FACEYOGA_SEMINAR.slots = normalizeWeeklySlotsDayIndex(CHARRY_FACEYOGA_SLOTS);
ERKAN_FEWO_SEMINAR.slots = normalizeWeeklySlotsDayIndex(ERKAN_FEWO_SLOTS);

export function getIsoWeekCodeFromDateStr(dateStr: string): string {
  const parts = (dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '2026-W45';
  const utc = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function enumerateDatesInclusive(startDateStr: string, endDateStr: string): string[] {
  const result: string[] = [];
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  if (!sy || !ey) return result;
  const cur = new Date(sy, sm - 1, sd, 12, 0, 0);
  const end = new Date(ey, em - 1, ed, 12, 0, 0);
  while (cur.getTime() <= end.getTime() && result.length < 40) {
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    result.push(`${yyyy}-${mm}-${dd}`);
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

const GERMAN_DAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const SEMINAR_ACCENT_PALETTE = ['#8b5cf6', '#16a34a', '#0284c7', '#e11d48', '#d97706', '#0d9488'];

function formatGermanShortRange(startDateStr: string, endDateStr: string): string {
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const sDate = new Date(sy, sm - 1, sd, 12, 0, 0);
  const eDate = new Date(ey, em - 1, ed, 12, 0, 0);
  const sDow = GERMAN_DAY_NAMES[sDate.getDay()]?.slice(0, 2) || '';
  const eDow = GERMAN_DAY_NAMES[eDate.getDay()]?.slice(0, 2) || '';
  return `${sDow}. ${String(sd).padStart(2, '0')}.${String(sm).padStart(2, '0')}. bis ${eDow}. ${String(ed).padStart(2, '0')}.${String(em).padStart(2, '0')}.${ey}`;
}

export function getSeminarDurationDays(startDateStr?: string, endDateStr?: string): number {
  if (!startDateStr || !endDateStr) return 0;
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const s = new Date(sy, sm - 1, sd, 12, 0, 0).getTime();
  const e = new Date(ey, em - 1, ed, 12, 0, 0).getTime();
  return Math.max(0, Math.round((e - s) / 86400000));
}

export interface NordseeSeminarSeed {
  id: string;
  title: string;
  shortTitle?: string;
  startDate: string;
  endDate: string;
  isWE: boolean;
  leader: string;
  colorIndex?: number;
  roomId?: string;
  upcomingSeminarId?: string;
  enforceSeminarOverlap?: boolean;
}

export function buildNordseeBlueprintSeminar(seed: NordseeSeminarSeed): Seminar {
  const isFewo = /ferienwoche|yogaferien/i.test(seed.title);
  const leaderClean = (seed.leader || '').trim() || 'Offen';
  const assignedRoomId = (seed.roomId || '').trim();
  const assignedRoomName = assignedRoomId
    ? getSeminarRoomDisplayName(assignedRoomId)
    : 'Laut Tagesaushang';
  const color = isFewo
    ? '#ea580c'
    : SEMINAR_ACCENT_PALETTE[(seed.colorIndex ?? 0) % SEMINAR_ACCENT_PALETTE.length];

  const dates = enumerateDatesInclusive(seed.startDate, seed.endDate);
  const weekSet = new Set<string>();
  const slots: SeminarSlot[] = [];

  dates.forEach((dateStr, idx) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    const dow = dt.getDay();
    const dayName = GERMAN_DAY_NAMES[dow] || 'Tag';
    weekSet.add(getIsoWeekCodeFromDateStr(dateStr));
    // Friday dates also belong to the next ISO week's Friday-to-Friday view
    if (dow === 5) {
      const nextMon = new Date(y, m - 1, d + 3, 12, 0, 0);
      const nextMonStr = `${nextMon.getFullYear()}-${String(nextMon.getMonth() + 1).padStart(2, '0')}-${String(nextMon.getDate()).padStart(2, '0')}`;
      weekSet.add(getIsoWeekCodeFromDateStr(nextMonStr));
    }

    const isFirstDay = idx === 0;
    const isLastDay = idx === dates.length - 1;
    const dayIndex = seed.isWE
      ? (dow === 5 ? 0 : dow === 6 ? 1 : 2)
      : (dow === 0 ? 2 : dow === 1 ? 3 : dow === 2 ? 4 : dow === 3 ? 5 : dow === 4 ? 6 : 7);

    if (isFirstDay) {
      slots.push({
        id: `${seed.id}-${dateStr}-welcome`,
        seminarId: seed.id,
        dayIndex,
        dayOfWeek: dow,
        dayName,
        dateStr,
        timeLabel: 'Nach Satsang (ca. 21:15)',
        startTime: '21:15',
        endTime: '22:00',
        title: seed.isWE ? 'Eröffnungsrunde & Seminar-Einführung' : 'Begrüßungsrunde / Seminarplan',
        description: `Begrüßung und Vorstellung des Seminarablaufs (${seed.title}).`,
        isOrange: true,
        roomId: assignedRoomId || undefined,
        roomName: assignedRoomName,
        teacher: leaderClean,
        category: 'evening'
      });
    } else if (isLastDay) {
      slots.push({
        id: `${seed.id}-${dateStr}-closing`,
        seminarId: seed.id,
        dayIndex,
        dayOfWeek: dow,
        dayName,
        dateStr,
        timeLabel: '8:10 Uhr Vortrag',
        startTime: '08:10',
        endTime: '09:00',
        title: 'Abschlussrunde & Praxis-Impulse für zu Hause',
        description: `Gemeinsamer Abschluss und Ausblick (${seed.title}).`,
        isOrange: true,
        roomId: assignedRoomId || undefined,
        roomName: assignedRoomName,
        teacher: leaderClean,
        category: 'lecture'
      });
      if (seed.isWE) {
        slots.push({
          id: `${seed.id}-${dateStr}-we-departure`,
          seminarId: seed.id,
          dayIndex,
          dayOfWeek: dow,
          dayName,
          dateStr,
          timeLabel: 'Nachmittags-Programm',
          startTime: '12:30',
          endTime: '13:30',
          title: 'Abschlusskreis & Seminarabschluss (Abreise WE-Seminar)',
          description: `Verabschiedung der Wochenend-Seminargruppe (${seed.title}).`,
          isOrange: true,
          roomId: assignedRoomId || undefined,
          roomName: assignedRoomName,
          teacher: leaderClean,
          category: 'departure'
        });
      }
    } else {
      slots.push({
        id: `${seed.id}-${dateStr}-morning`,
        seminarId: seed.id,
        dayIndex,
        dayOfWeek: dow,
        dayName,
        dateStr,
        timeLabel: '8:10 Uhr Vortrag',
        startTime: '08:10',
        endTime: '09:00',
        title: isFewo ? 'Vortrag & Praxisimpulse (Ferienwoche)' : 'Morgen-Vortrag / Seminar-Einheit',
        description: `Morgendliche Theorie- und Praxiseinheit (${seed.title}).`,
        isOrange: true,
        roomId: assignedRoomId || undefined,
        roomName: assignedRoomName,
        teacher: leaderClean,
        category: 'lecture'
      });
      slots.push({
        id: `${seed.id}-${dateStr}-afternoon`,
        seminarId: seed.id,
        dayIndex,
        dayOfWeek: dow,
        dayName,
        dateStr,
        timeLabel: 'Nachmittags-Programm',
        startTime: isFewo ? '13:30' : '14:15',
        endTime: isFewo ? '15:30' : '15:45',
        title: isFewo ? 'Nachmittags-Programm / Ausflug' : 'Workshop & Vertiefung',
        description: `Nachmittagseinheit im Rahmen von „${seed.title}“.`,
        isOrange: true,
        roomId: isFewo ? undefined : (assignedRoomId || undefined),
        roomName: isFewo ? 'Treffpunkt Eingang' : assignedRoomName,
        teacher: leaderClean,
        category: 'afternoon'
      });
      if (!seed.isWE && (dow === 2 || dow === 4)) {
        slots.push({
          id: `${seed.id}-${dateStr}-evening`,
          seminarId: seed.id,
          dayIndex,
          dayOfWeek: dow,
          dayName,
          dateStr,
          timeLabel: 'Nach Satsang (ca. 21:15)',
          startTime: '21:15',
          endTime: '22:00',
          title: 'Seminar-Abendprogramm',
          description: `Abendvertiefung / Austausch (${seed.title}).`,
          isOrange: true,
          roomId: assignedRoomId || undefined,
          roomName: assignedRoomName,
          teacher: leaderClean,
          category: 'evening'
        });
      }
    }
  });

  const [sy, sm, sd] = seed.startDate.split('-').map(Number);
  const [ey, em, ed] = seed.endDate.split('-').map(Number);
  const startDowName = GERMAN_DAY_NAMES[new Date(sy, sm - 1, sd, 12, 0, 0).getDay()] || 'Sonntag';
  const endDowName = GERMAN_DAY_NAMES[new Date(ey, em - 1, ed, 12, 0, 0).getDay()] || 'Freitag';

  const defaultShort = seed.shortTitle
    || (isFewo
      ? (seed.title === 'Yoga Ferienwoche' ? `FEWO ${getLeaderShortName(leaderClean)}` : seed.title)
      : (seed.title.length > 30 ? `${seed.title.slice(0, 28).trim()}…` : seed.title));

  return {
    id: seed.id,
    title: seed.title,
    shortTitle: defaultShort,
    subtitle: formatGermanShortRange(seed.startDate, seed.endDate),
    leader: leaderClean,
    roomName: assignedRoomName,
    roomId: assignedRoomId,
    color,
    startDate: seed.startDate,
    endDate: seed.endDate,
    startDayName: startDowName,
    endDayName: endDowName,
    weeks: Array.from(weekSet),
    type: isFewo ? 'fewo' : 'seminar',
    isBlueprint: true,
    upcomingSeminarId: seed.upcomingSeminarId,
    enforceSeminarOverlap: seed.enforceSeminarOverlap,
    slots,
    notes: [
      assignedRoomId
        ? `Seminarraum: ${assignedRoomName} (aus Kommende Seminare zugewiesen).`
        : 'Seminareinheiten laut Tagesaushang im Haus Yoga Vidya Nordsee.',
      'Gemeinsame Teilnahme am offenen Hausprogramm (Morgen-/Abend-Satsang, Yogastunden, Vollwert-Buffet).'
    ]
  };
}

// Real Nordsee seminars from KommendeSeminare (09.08.2026 – 30.10.2026) without unverified room locks
const NORDSEE_CALENDAR_SEMINAR_SEEDS: NordseeSeminarSeed[] = [
  // 09.08. – 16.08.2026
  { id: 'sem-2026-08-09-fewo-beate', title: 'Yoga Ferienwoche', startDate: '2026-08-09', endDate: '2026-08-14', isWE: false, leader: 'Beate Menkarski' },
  { id: 'sem-2026-08-09-inselyoga', title: 'Insel-Yoga', startDate: '2026-08-09', endDate: '2026-08-14', isWE: false, leader: 'Ananda Schaak', colorIndex: 1 },
  { id: 'sem-2026-08-09-kinder', title: 'Yoga für Kinder 7-12 Jahre', shortTitle: 'Kinderyoga (7–12 J.)', startDate: '2026-08-09', endDate: '2026-08-14', isWE: false, leader: 'Suniti Jacob', colorIndex: 2 },
  { id: 'sem-2026-08-09-ruecken', title: 'Yoga für den Rücken', startDate: '2026-08-09', endDate: '2026-08-14', isWE: false, leader: 'Kamala Lubina', colorIndex: 3 },
  { id: 'sem-2026-08-09-yinyoga', title: 'Yin Yoga', startDate: '2026-08-09', endDate: '2026-08-14', isWE: false, leader: 'Cornelia Surya Haag', colorIndex: 4 },
  { id: 'sem-2026-08-14-we-trommeln', title: 'Die Satsang-Trommeln der Kirtan-Musik', shortTitle: 'Satsang-Trommeln (WE)', startDate: '2026-08-14', endDate: '2026-08-16', isWE: true, leader: 'Bernardo Juni', colorIndex: 0 },
  { id: 'sem-2026-08-14-we-vinyasa', title: 'Vinyasa Power Yoga - Meditation in Bewegung', shortTitle: 'Vinyasa Power Yoga (WE)', startDate: '2026-08-14', endDate: '2026-08-16', isWE: true, leader: 'Kamala Lubina', colorIndex: 3 },
  { id: 'sem-2026-08-14-we-augen', title: 'Weg mit der Brille - Yoga für die Augen', shortTitle: 'Augen-Yoga (WE)', startDate: '2026-08-14', endDate: '2026-08-16', isWE: true, leader: 'Susan Holze', colorIndex: 5 },

  // 16.08. – 23.08.2026
  { id: 'sem-2026-08-16-fewo-ananda', title: 'Yoga Ferienwoche', startDate: '2026-08-16', endDate: '2026-08-21', isWE: false, leader: 'Ananda Schaak' },
  { id: 'sem-2026-08-16-shakti', title: 'Shakti Yoga - Erwecke die Kraft deiner Weiblichkeit', shortTitle: 'Shakti Yoga', startDate: '2026-08-16', endDate: '2026-08-21', isWE: false, leader: 'Susan Holze', colorIndex: 3 },
  { id: 'sem-2026-08-16-swings', title: 'Swings, Vibrations, Rotations', startDate: '2026-08-16', endDate: '2026-08-21', isWE: false, leader: 'Monika Adele Camara', colorIndex: 1 },
  { id: 'sem-2026-08-16-surfen', title: 'Yogaferien mit Surfen', startDate: '2026-08-16', endDate: '2026-08-21', isWE: false, leader: 'Abha Morkötter', colorIndex: 2 },
  { id: 'sem-2026-08-21-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-08-21', endDate: '2026-08-23', isWE: true, leader: 'Jnanadev David Ianni', colorIndex: 0 },
  { id: 'sem-2026-08-21-we-hula', title: 'Hawaiianischer Tanz und Yoga am Meer', shortTitle: 'Hawaiianischer Tanz (WE)', startDate: '2026-08-21', endDate: '2026-08-23', isWE: true, leader: 'Monika Adele Camara', colorIndex: 4 },
  { id: 'sem-2026-08-21-we-atemwege', title: 'Yogatherapie für die Atemwege an der Nordsee', shortTitle: 'Yogatherapie Atemwege (WE)', startDate: '2026-08-21', endDate: '2026-08-23', isWE: true, leader: 'Susan Holze', colorIndex: 5 },

  // 23.08. – 30.08.2026
  { id: 'sem-2026-08-23-fewo-jnanadev', title: 'Yoga Ferienwoche', startDate: '2026-08-23', endDate: '2026-08-28', isWE: false, leader: 'Jnanadev David Ianni' },
  { id: 'sem-2026-08-23-geburt', title: 'Yoga rund um die Geburt - Yogalehrer Weiterbildung', shortTitle: 'Yoga rund um die Geburt', startDate: '2026-08-23', endDate: '2026-08-30', isWE: false, leader: 'Susan Holze', colorIndex: 3 },
  { id: 'sem-2026-08-23-kundalini', title: 'Schamanisches Kundalini Retreat', shortTitle: 'Kundalini Retreat', startDate: '2026-08-23', endDate: '2026-08-28', isWE: false, leader: 'Satyadevi Bretz, Yogita Sari', colorIndex: 0 },
  { id: 'sem-2026-08-23-wandern', title: 'Yoga, Wandern und Fahrradfahren', shortTitle: 'Yoga, Wandern & Rad', startDate: '2026-08-23', endDate: '2026-08-28', isWE: false, leader: 'Ananda Schaak', colorIndex: 1 },
  { id: 'sem-2026-08-28-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-08-28', endDate: '2026-08-30', isWE: true, leader: 'Offen', colorIndex: 0 },
  { id: 'sem-2026-08-28-we-qigong', title: 'Meditation und Qi Gong', shortTitle: 'Meditation & Qi Gong (WE)', startDate: '2026-08-28', endDate: '2026-08-30', isWE: true, leader: 'Michael Büchel', colorIndex: 2 },

  // 30.08. – 06.09.2026
  { id: 'sem-2026-08-30-fewo-yin', title: 'Yoga Ferienwoche - Yin Yoga', shortTitle: 'FEWO Yin Yoga', startDate: '2026-08-30', endDate: '2026-09-04', isWE: false, leader: 'Beate Menkarski' },
  { id: 'sem-2026-08-30-rituale', title: 'Themenwoche: Indische Rituale und Rezitationen mit Swami Nivedanananda', shortTitle: 'Indische Rituale & Rezitation', startDate: '2026-08-30', endDate: '2026-09-04', isWE: false, leader: 'Swami Nivedanananda', colorIndex: 4 },
  { id: 'sem-2026-09-04-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-09-04', endDate: '2026-09-06', isWE: true, leader: 'Offen', colorIndex: 0 },
  { id: 'sem-2026-09-04-we-bauchraum', title: 'Erleben mit dem Bauchraum', shortTitle: 'Erleben mit dem Bauchraum (WE)', startDate: '2026-09-04', endDate: '2026-09-06', isWE: true, leader: 'Erkan Batmaz', colorIndex: 1 },

  // 06.09. – 13.09.2026
  { id: 'sem-2026-09-06-fewo-erkan', title: 'Yoga Ferienwoche', startDate: '2026-09-06', endDate: '2026-09-11', isWE: false, leader: 'Erkan Batmaz' },
  { id: 'sem-2026-09-06-inselyoga', title: 'Insel-Yoga', startDate: '2026-09-06', endDate: '2026-09-11', isWE: false, leader: 'Pranava Heinz Pauly', colorIndex: 2 },
  { id: 'sem-2026-09-11-we-harmonium', title: 'Harmonium Lernseminar', shortTitle: 'Harmonium Seminar (WE)', startDate: '2026-09-11', endDate: '2026-09-13', isWE: true, leader: 'Jürgen Wade', colorIndex: 4 },

  // 13.09. – 20.09.2026
  { id: 'sem-2026-09-13-fewo-madhavi', title: 'Yoga Ferienwoche', shortTitle: 'FEWO Madhavi & Gopala', startDate: '2026-09-13', endDate: '2026-09-18', isWE: false, leader: 'Madhavi Füllen, Gopala Kirill Serov' },
  { id: 'sem-2026-09-13-wandern', title: 'Yoga, Wandern und Fahrradfahren', shortTitle: 'Yoga, Wandern & Rad', startDate: '2026-09-13', endDate: '2026-09-18', isWE: false, leader: 'Pranava Heinz Pauly', colorIndex: 1 },
  { id: 'sem-2026-09-18-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-09-18', endDate: '2026-09-20', isWE: true, leader: 'Gopala Kirill Serov', colorIndex: 0 },
  { id: 'sem-2026-09-18-we-schamanismus', title: 'Schamanismus als Medizin', shortTitle: 'Schamanismus als Medizin (WE)', startDate: '2026-09-18', endDate: '2026-09-20', isWE: true, leader: 'Maharani Fritsch de Navarrete', colorIndex: 3 },

  // 20.09. – 27.09.2026
  { id: 'sem-2026-09-20-fewo-chandradevi', title: 'Yoga Ferienwoche', startDate: '2026-09-20', endDate: '2026-09-25', isWE: false, leader: 'Chandradevi Winterhalter' },
  { id: 'sem-2026-09-25-we-acro', title: 'Acro Yoga', shortTitle: 'Acro Yoga (WE)', startDate: '2026-09-25', endDate: '2026-09-27', isWE: true, leader: 'Jnanadev Wallaschkowski', colorIndex: 2 },
  { id: 'sem-2026-09-25-we-mudita', title: 'Freude im Herzen - Mantra Singen und Yoga', shortTitle: 'Mantra Singen & Yoga (WE)', startDate: '2026-09-25', endDate: '2026-09-27', isWE: true, leader: 'Gruppe Mudita', colorIndex: 4 },
  { id: 'sem-2026-09-25-we-yla-pruefung', title: 'YLA Prüfungswochenende', shortTitle: 'YLA Prüfungswochenende', startDate: '2026-09-25', endDate: '2026-09-27', isWE: true, leader: 'Karuna M. Wapke', colorIndex: 0 },

  // 27.09. – 04.10.2026
  { id: 'sem-2026-09-27-fewo-gita', title: 'Yoga Ferienwoche', startDate: '2026-09-27', endDate: '2026-10-02', isWE: false, leader: 'Gita Irene Hofmann' },
  { id: 'sem-2026-09-27-fasten', title: 'Ayurvedisches Fasten für Pitta und Vata', shortTitle: 'Ayurvedisches Fasten', startDate: '2026-09-27', endDate: '2026-10-02', isWE: false, leader: 'Satyananda Wahl, Aziza Lena Alemi', colorIndex: 1 },
  { id: 'sem-2026-10-02-we-schulter', title: 'Ayur-Yoga-Therapie für Schultern und Nacken', shortTitle: 'Ayur-Yoga Schulter/Nacken (WE)', startDate: '2026-10-02', endDate: '2026-10-04', isWE: true, leader: 'Gita Irene Hofmann', colorIndex: 5 },
  { id: 'sem-2026-10-02-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-10-02', endDate: '2026-10-04', isWE: true, leader: 'Parashakti Küttner', colorIndex: 0 },
  { id: 'sem-2026-10-02-we-schweigend', title: 'Meditation Intensiv Schweigend', shortTitle: 'Meditation Schweigend (WE)', startDate: '2026-10-02', endDate: '2026-10-04', isWE: true, leader: 'Karuna M. Wapke', colorIndex: 2 },

  // 04.10. – 11.10.2026
  { id: 'sem-2026-10-04-aufrichtung', title: 'Aufrichtung in der Asana erleben und verstehen', shortTitle: 'Aufrichtung in der Asana', startDate: '2026-10-04', endDate: '2026-10-09', isWE: false, leader: 'Gita Irene Hofmann', colorIndex: 2 },
  { id: 'sem-2026-10-04-wellness', title: 'Wellnesswoche: Ayurveda, Massagen, Yoga & Medi(t)', shortTitle: 'Ayurveda Wellnesswoche', startDate: '2026-10-04', endDate: '2026-10-09', isWE: false, leader: 'Madhavi Veronika Broszinski, Venulo Bernd Broszinski', colorIndex: 1 },
  { id: 'sem-2026-10-04-yin-ausbildung', title: 'Yin Yoga Übungsleiter Ausbildung', shortTitle: 'Yin Yoga Ausbildung', startDate: '2026-10-04', endDate: '2026-10-16', isWE: false, leader: 'Offen', colorIndex: 3 },
  { id: 'sem-2026-10-09-we-rajayoga', title: 'Raja Yoga 2', shortTitle: 'Raja Yoga 2 (WE)', startDate: '2026-10-09', endDate: '2026-10-11', isWE: true, leader: 'Karuna M. Wapke, Sukadev Bretz', colorIndex: 0 },

  // 11.10. – 18.10.2026
  { id: 'sem-2026-10-11-fewo-shankara', title: 'Yoga Ferienwoche', startDate: '2026-10-11', endDate: '2026-10-16', isWE: false, leader: 'Shankara Stefan Maune' },
  { id: 'sem-2026-10-11-frauentempel', title: 'Stärke deine Weiblichkeit im Frauentempel', shortTitle: 'Frauentempel', startDate: '2026-10-11', endDate: '2026-10-16', isWE: false, leader: 'Rajeshwari Gemnich', colorIndex: 3 },
  { id: 'sem-2026-10-16-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-10-16', endDate: '2026-10-18', isWE: true, leader: 'Pranava Heinz Pauly', colorIndex: 0 },
  { id: 'sem-2026-10-16-we-jnana', title: 'Jnana Yoga, Vedanta, Meditation und Schweigen', shortTitle: 'Jnana Yoga & Vedanta (WE)', startDate: '2026-10-16', endDate: '2026-10-18', isWE: true, leader: 'Karuna M. Wapke', colorIndex: 2 },
  { id: 'sem-2026-10-16-we-ukulele', title: 'Mantra-Begleitung mit Ukulele | Aufbauseminar', shortTitle: 'Mantra & Ukulele (WE)', startDate: '2026-10-16', endDate: '2026-10-18', isWE: true, leader: 'Shankari Susanne Hill', colorIndex: 4 },

  // 18.10. – 25.10.2026
  { id: 'sem-2026-10-18-fewo-erkan', title: 'Yoga Ferienwoche', startDate: '2026-10-18', endDate: '2026-10-23', isWE: false, leader: 'Erkan Batmaz' },
  { id: 'sem-2026-10-18-klang', title: 'Nordsee Special: Yoga und Klangthemenwoche', shortTitle: 'Yoga & Klangthemenwoche', startDate: '2026-10-18', endDate: '2026-10-23', isWE: false, leader: 'Wolfgang Meisel, Jutta Kremer', colorIndex: 5 },
  { id: 'sem-2026-10-18-timeout', title: 'Time out statt Burn out', startDate: '2026-10-18', endDate: '2026-10-23', isWE: false, leader: 'Nicole Padmini Neumann', colorIndex: 1 },

  // 25.10. – 30.10.2026 (endet am Start-Freitag 30.10. von KW 45)
  { id: 'sem-2026-10-25-fewo-praevention', title: 'Hatha Yoga Prävention Ferienwoche', shortTitle: 'Hatha Prävention FEWO', startDate: '2026-10-25', endDate: '2026-10-30', isWE: false, leader: 'Pranava Heinz Pauly' },
  { id: 'sem-2026-10-25-yin-vipassana', title: 'Yin Yoga meets Vipassana', startDate: '2026-10-25', endDate: '2026-10-30', isWE: false, leader: 'Christian Bliedtner', colorIndex: 2 },

  // 20.11. – 06.12.2026 (Seminarauswertung Nordsee)
  { id: 'sem-2026-11-20-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-11-20', endDate: '2026-11-22', isWE: true, leader: 'Monika Adele Camara', colorIndex: 0 },
  { id: 'sem-2026-11-20-we-schatten', title: 'Selbsthilfe-Praktiken für Schatten-Bewusstsein', shortTitle: 'Schatten-Bewusstsein (WE)', startDate: '2026-11-20', endDate: '2026-11-22', isWE: true, leader: 'Erkan Batmaz', colorIndex: 1 },
  { id: 'sem-2026-11-27-we-autogene', title: 'Autogene Entspannung', shortTitle: 'Autogene Entspannung (WE)', startDate: '2026-11-27', endDate: '2026-11-29', isWE: true, leader: 'Roswitha Breitkopf', colorIndex: 3 },
  { id: 'sem-2026-11-27-we-stress', title: 'Hatha Yoga, Entspannung und Stress Management – Yogalehrer Weiterbildung', shortTitle: 'Stress Management YLW (WE)', startDate: '2026-11-27', endDate: '2026-11-29', isWE: true, leader: 'Michael Büchel', colorIndex: 1 },
  { id: 'sem-2026-11-27-we-yinyoga', title: 'Yin Yoga & Selbstakupressur', shortTitle: 'Yin Yoga & Akupressur (WE)', startDate: '2026-11-27', endDate: '2026-11-29', isWE: true, leader: 'Maharani Schons', colorIndex: 5 },
  { id: 'sem-2026-11-29-fewo-offen', title: 'Yoga Ferienwoche', shortTitle: 'Yoga Ferienwoche', startDate: '2026-11-29', endDate: '2026-12-04', isWE: false, leader: 'Offen' },
  { id: 'sem-2026-11-29-yinthai', title: 'YinThai – Erfahre deine innere Stille', shortTitle: 'YinThai – Innere Stille', startDate: '2026-11-29', endDate: '2026-12-04', isWE: false, leader: 'Cara Osterholzer', colorIndex: 2 },
  { id: 'sem-2026-12-04-we-intro', title: 'Yoga und Meditation Einführung', shortTitle: 'Yoga & Meditation (WE)', startDate: '2026-12-04', endDate: '2026-12-06', isWE: true, leader: 'Offen', colorIndex: 0 },
  { id: 'sem-2026-12-04-we-beckenboden', title: 'Yoga für den Beckenboden', shortTitle: 'Yoga Beckenboden (WE)', startDate: '2026-12-04', endDate: '2026-12-06', isWE: true, leader: 'Parashakti Küttner', colorIndex: 3 }
];

export const HISTORICAL_NORDSEE_SEMINARS: Seminar[] = NORDSEE_CALENDAR_SEMINAR_SEEDS.map(buildNordseeBlueprintSeminar);

// --- DEFAULT LIST OF ALL SEMINARS ---
export const DEFAULT_SEMINARS: Seminar[] = [
  ...HISTORICAL_NORDSEE_SEMINARS,
  WEEKEND_YOGA_INTRO_SEMINAR,
  NARAYANI_FEWO_SEMINAR,
  MARLENE_AYURVEDA_SEMINAR,
  CHARRY_FACEYOGA_SEMINAR,
  WE4_YOGA_ANATOMIE_SEMINAR,
  RAEKELYOGA_ERKAN_SEMINAR,
  ERKAN_FEWO_SEMINAR,
  YOGA_PILATES_CARINA_SEMINAR,
  BEATE_FEWO_SEMINAR,
  SCHWEIGERETREAT_PRANAVA_SEMINAR,
  YLA2J_PRUEFUNG_SANSKRIT_SEMINAR
];

let cachedSeminarsRaw: string | null | undefined = undefined;
let cachedRegisteredSeminars: Seminar[] | null = null;

// Helper to get all seminars
export function getRegisteredSeminars(): Seminar[] {
  if (typeof window === 'undefined') return DEFAULT_SEMINARS;
  try {
    const raw = localStorage.getItem('rapla_seminars');
    if (raw === cachedSeminarsRaw && cachedRegisteredSeminars) {
      return cachedRegisteredSeminars;
    }
    if (!raw) {
      cachedSeminarsRaw = raw;
      cachedRegisteredSeminars = JSON.parse(JSON.stringify(DEFAULT_SEMINARS));
      return cachedRegisteredSeminars!;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const upgradedIds = new Set(['sem-2026-11-20-we-pilates', 'sem-2026-11-22-fewo-beate', 'sem-2026-11-22-schweigeretreat', 'sem-2026-12-04-we-yla2j-pruefung']);
      const existingIds = new Set<string>();
      const merged = parsed.map((s: Seminar) => {
        existingIds.add(s.id);
        if (upgradedIds.has(s.id) && (!s.roomId || s.isBlueprint)) {
          const defMatch = DEFAULT_SEMINARS.find(d => d.id === s.id);
          if (defMatch) return JSON.parse(JSON.stringify(defMatch));
        }
        return s;
      });
      for (const defSem of DEFAULT_SEMINARS) {
        if (!existingIds.has(defSem.id)) {
          merged.push(JSON.parse(JSON.stringify(defSem)));
        }
      }
      cachedSeminarsRaw = raw;
      cachedRegisteredSeminars = merged;
      return merged;
    }
  } catch {}
  return JSON.parse(JSON.stringify(DEFAULT_SEMINARS));
}

export function getSeminarFridayRange(weekCode: string): { startFr: string; endFr: string } {
  return {
    startFr: getLocalDateForDay(weekCode, 5, false),
    endFr: getLocalDateForDay(weekCode, 5, true)
  };
}

export function getSeminarTransitionType(
  seminar: Seminar,
  weekCode: string
): 'departing-start-fr' | 'arriving-end-fr' | null {
  const { startFr, endFr } = getSeminarFridayRange(weekCode);
  if (seminar.endDate === startFr && seminar.startDate < startFr) {
    return 'departing-start-fr';
  }
  if (seminar.startDate === endFr && seminar.endDate > endFr) {
    return 'arriving-end-fr';
  }
  return null;
}

// Helper to get active seminars overlapping the Friday-to-Friday cycle of a given week code (e.g. '2026-W45')
export function getSeminarsForWeek(
  weekCode: string,
  seminarsInput?: Seminar[],
  options?: { includeHidden?: boolean }
): Seminar[] {
  const all = seminarsInput || getRegisteredSeminars();
  const includeHidden = options?.includeHidden ?? false;
  const { startFr, endFr } = getSeminarFridayRange(weekCode);

  const matching = all.filter(s => {
    if (!includeHidden && !isSeminarVisibleInTeam(s)) return false;
    if (s.startDate && s.endDate) {
      if (s.startDate <= endFr && s.endDate >= startFr) return true;
    }
    return Array.isArray(s.slots) && s.slots.some(sl => sl.dateStr && sl.dateStr >= startFr && sl.dateStr <= endFr);
  });

  return matching.sort((a, b) => {
    const visA = isSeminarVisibleInTeam(a) ? 0 : 1;
    const visB = isSeminarVisibleInTeam(b) ? 0 : 1;
    if (visA !== visB) return visA - visB;
    const transA = getSeminarTransitionType(a, weekCode);
    const transB = getSeminarTransitionType(b, weekCode);
    const rankA = transA === null ? 0 : transA === 'departing-start-fr' ? 1 : 2;
    const rankB = transB === null ? 0 : transB === 'departing-start-fr' ? 1 : 2;
    if (rankA !== rankB) return rankA - rankB;
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    if (a.type !== b.type) return a.type === 'fewo' ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}

// Returns ONLY internal seminar slots (isOrange === true) for the given seminar and day.
// Open Ashram Hausprogramm slots (Meditation, Satsang, Brunch, Abendessen, offene Yogastunden lt. Tagesplan, etc.)
// are intentionally excluded here to avoid duplication with the main Wochenplan.
export function getEffectiveSeminarSlotsForDay(
  seminar: Seminar,
  day: { dateStr: string; dayIndex: number; dayOfWeek: number; label: string }
): SeminarSlot[] {
  const deletedSet = new Set(seminar.deletedSlotIds || []);
  return (seminar.slots || [])
    .filter(sl => sl.isOrange === true)
    .filter(sl => (sl.dateStr ? sl.dateStr === day.dateStr : sl.dayIndex === day.dayIndex))
    .filter(sl => !deletedSet.has(sl.id))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

// Generates the standard room reservations for ashram wide room occupancy
export function getSeminarRoomReservations(seminar: Seminar): RoomReservation[] {
  if (!isSeminarVisibleInTeam(seminar)) return [];
  const deletedSet = new Set(seminar.deletedSlotIds || []);
  const reservations: RoomReservation[] = [];

  for (const slot of seminar.slots) {
    if (deletedSet.has(slot.id)) continue;
    // Only orange slots located in a specific ashram room reserve room occupancy
    if (!slot.isOrange || !slot.roomId) continue;

    const weekCode = slot.dateStr
      ? getIsoWeekCodeFromDateStr(slot.dateStr)
      : (slot.dayOfWeek === 5 ? '2026-W46' : '2026-W45');
    const displayRoom = getSeminarRoomDisplayName(slot.roomId, slot.roomName || seminar.roomName);

    reservations.push({
      id: `res-seminar-${seminar.id}-${slot.id}`,
      roomId: slot.roomId,
      weekCode: weekCode,
      dayOfWeek: slot.dayOfWeek,
      date: slot.dateStr,
      startTime: slot.startTime,
      endTime: slot.endTime,
      title: `${slot.title} (${seminar.shortTitle})`,
      reservedBy: slot.teacher || seminar.leader,
      notes: `Seminar-Raumbelegung (${displayRoom}): ${slot.description || slot.title}`,
      createdAt: new Date().toISOString()
    });
  }

  return reservations;
}

// Combined room reservations for seminars (defaults to DEFAULT_SEMINARS)
export function getAllSeminarRoomReservations(seminars: Seminar[] = DEFAULT_SEMINARS): RoomReservation[] {
  const allRes: RoomReservation[] = [];
  for (const sem of seminars) {
    allRes.push(...getSeminarRoomReservations(sem));
  }
  return allRes;
}

export function parseSeminarReservationId(
  resId: string,
  seminars: Seminar[]
): { seminar: Seminar; slot: SeminarSlot } | null {
  if (!resId || !resId.startsWith('res-seminar-')) return null;
  for (const sem of seminars) {
    const prefix = `res-seminar-${sem.id}-`;
    if (resId.startsWith(prefix)) {
      const slotId = resId.slice(prefix.length);
      const slot = sem.slots.find(s => s.id === slotId);
      if (slot) return { seminar: sem, slot };
    }
  }
  return null;
}

export const DEFAULT_SEMINAR_RESERVATIONS: RoomReservation[] = getAllSeminarRoomReservations();

export interface SeminarTeacherWeekSlot {
  id: string;
  name: string;
  style: string;
  dayOfWeek: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  dayIndex?: number; // 0 = Start-Freitag .. 7 = End-Freitag
  isEndFriday?: boolean;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  roomId: string;
  roomName: string;
  teacherId: string;
  teacherName: string;
  isAiPlanned: boolean;
  status: 'approved';
  isSeminarSlot: true;
  seminarId: string;
  seminarTitle: string;
  seminarShortTitle: string;
  seminarColor: string;
  seminarType: 'fewo' | 'seminar';
  slotId: string;
  slotTitle: string;
  slotDescription?: string;
  locationHint?: string;
  category: SeminarSlot['category'];
  dateStr: string;
  dayName: string;
}

function tokenizePersonName(raw: string): string[] {
  if (!raw) return [];
  return raw
    .toLowerCase()
    .replace(/menkalski/g, 'menkarski')
    .replace(/^(?:prof\.|dr\.|phil\.|med\.|rer\.|nat\.|dipl\.-[a-z]+\.?)\s*/gi, '')
    .replace(/\b(?:prof|dr|phil|med|rer|nat|dipl)\b\.?/gi, '')
    .replace(/[#?!()]/g, ' ')
    .split(/[\s\-]+/)
    .map(t => t.replace(/^\.+|\.+$/g, '').trim())
    .filter(t => t.length >= 2 && t !== 'offen' && t !== 'unbesetzt' && t !== 'de' && t !== 'van' && t !== 'und');
}

export function doesSeminarPersonMatchTeacher(
  slotPersonRaw: string | undefined | null,
  teacherName: string | undefined | null,
  teacherId?: string | null
): boolean {
  if (!slotPersonRaw || !teacherName) return false;
  const targetTokens = tokenizePersonName(teacherName);
  if (targetTokens.length === 0) return false;

  const subPersons = slotPersonRaw
    .split(/[,;+/&]+|\bund\b/i)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sub of subPersons) {
    const personTokens = tokenizePersonName(sub);
    if (personTokens.length === 0) continue;
    const allTargetInPerson = targetTokens.every(tt => personTokens.includes(tt));
    const allPersonInTarget = personTokens.every(pt => targetTokens.includes(pt));
    if (allTargetInPerson || allPersonInTarget) return true;
  }

  if (teacherId && (teacherId === 'teacher-karma-gopala' || teacherId.includes('gopala'))) {
    if (slotPersonRaw.toLowerCase().includes('gopala')) return true;
  }
  return false;
}

export function cleanSeminarSlotTitle(rawTitle: string): string {
  return (rawTitle || '')
    .replace(/^\d{1,2}:\d{2}(?:\s*[–\-]\s*\d{1,2}:\d{2})?\s*Uhr\s*:?\s*/i, '')
    .replace(/^\d{1,2}:\d{2}\s*Uhr\s+/i, '')
    .trim();
}

/**
 * Resolves all internal seminar slots (isOrange === true) assigned to a specific teacher
 * within a target 8-day Wochenplan week (Friday-to-Friday cycle).
 */
export function getSeminarSlotsForTeacherAndWeek(
  teacherName: string,
  targetWeekCode: string,
  teacherId?: string,
  seminarsInput?: Seminar[]
): SeminarTeacherWeekSlot[] {
  if (!teacherName || !targetWeekCode) return [];

  const activeSeminars = getSeminarsForWeek(targetWeekCode, seminarsInput, { includeHidden: false });
  if (activeSeminars.length === 0) return [];

  const result: SeminarTeacherWeekSlot[] = [];
  // 8-day Rapla week cycle: Start-Friday (dayIndex 0) through End-Friday (dayIndex 7)
  const weekDays = getDaysForSeminarWeek(targetWeekCode);

  for (const day of weekDays) {
    const dayVal = day.dayOfWeek;
    const isoDate = day.dateStr;
    if (!isoDate) continue;

    for (const seminar of activeSeminars) {
      if (!isSeminarVisibleInTeam(seminar)) continue;
      const deletedSet = new Set(seminar.deletedSlotIds || []);

      const daySlots = (seminar.slots || []).filter(sl => {
        if (deletedSet.has(sl.id)) return false;
        // ONLY internal/fixed seminar slots, never open Hausprogramm slots
        if (!sl.isOrange) return false;
        if (sl.dateStr) {
          return sl.dateStr === isoDate;
        }
        if (seminar.startDate && seminar.endDate && (isoDate < seminar.startDate || isoDate > seminar.endDate)) {
          return false;
        }
        return sl.dayOfWeek === dayVal;
      });

      for (const slot of daySlots) {
        const effectivePerson = (slot.teacher || seminar.leader || '').trim();
        if (!doesSeminarPersonMatchTeacher(effectivePerson, teacherName, teacherId)) continue;

        const cleanTitle = cleanSeminarSlotTitle(slot.title);
        const resolvedRoomName = slot.roomId
          ? getSeminarRoomDisplayName(slot.roomId, slot.roomName || seminar.roomName)
          : (slot.roomName || seminar.roomName || 'Laut Tagesaushang');

        result.push({
          id: `sem-slot-${seminar.id}-${slot.id}-${isoDate}`,
          name: `${seminar.shortTitle}: ${cleanTitle}`,
          style: 'Seminar',
          dayOfWeek: dayVal,
          dayIndex: day.dayIndex,
          isEndFriday: !!day.isEndFriday,
          startTime: slot.startTime,
          endTime: slot.endTime,
          roomId: slot.roomId || seminar.roomId || 'room-seminar',
          roomName: resolvedRoomName,
          teacherId: teacherId || teacherName,
          teacherName: effectivePerson,
          isAiPlanned: false,
          status: 'approved',
          isSeminarSlot: true,
          seminarId: seminar.id,
          seminarTitle: seminar.title,
          seminarShortTitle: seminar.shortTitle,
          seminarColor: seminar.color || '#ea580c',
          seminarType: seminar.type,
          slotId: slot.id,
          slotTitle: cleanTitle,
          slotDescription: slot.description,
          locationHint: slot.locationHint,
          category: slot.category,
          dateStr: isoDate,
          dayName: slot.dayName || GERMAN_DAY_NAMES[dayVal] || ''
        });
      }
    }
  }

  return result.sort((a, b) => {
    const idxA = a.dayIndex ?? 0;
    const idxB = b.dayIndex ?? 0;
    if (idxA !== idxB) return idxA - idxB;
    return a.startTime.localeCompare(b.startTime);
  });
}

/**
 * Returns true if a seminar slot is a combined "7:00 - 9:15 Uhr Satsang & Vortrag" block
 * (e.g. in the 2-Year YLA WE 4 Yoga Anatomie on Saturday & Sunday morning).
 * Domain rule:
 * - The 07:00 - 08:00 Satsang taking place in this frame is the exact same general Ashram Satsang
 *   from the regular Wochenplan.
 * - However, the person leading the regular 07:00 - 08:00 Wochenplan Satsang is NOT the person
 *   assigned to the 07:00 - 09:15 YLA slot (e.g. Karuna is assigned to the 07:00 - 09:15 YLA slot
 *   for the YLA group/Vortrag and must remain assigned there, while the Wochenplan Satsang has its
 *   regular morning Satsang teacher).
 */
export function isSharedMorningSatsangVortragSlot(slot: SeminarSlot): boolean {
  const titleLower = (slot.title || '').toLowerCase();
  return (
    slot.startTime === '07:00' &&
    (slot.id.includes('satsang-vortrag') || (titleLower.includes('satsang') && titleLower.includes('vortrag')))
  );
}

function seminarTimeToMinutes(t: string): number {
  const [h, m] = (t || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function seminarTimesOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  const a1 = seminarTimeToMinutes(s1);
  const b1 = seminarTimeToMinutes(e1);
  const a2 = seminarTimeToMinutes(s2);
  const b2 = seminarTimeToMinutes(e2);
  return a1 < b2 && a2 < b1;
}

export interface SeminarConflictInfo {
  seminarId: string;
  seminarTitle: string;
  seminarShortTitle: string;
  slotId: string;
  slotTitle: string;
  timeRange: string;
  roomName: string;
  isSharedSatsangVortrag?: boolean;
}

/**
 * Computes the general Ashram seminar occupancy window for a seminar configured
 * via "Kommende Seminare" (or without a custom slot-by-slot PDF schedule).
 */
function getGeneralSeminarWindowForDate(
  seminar: Seminar,
  isoDate: string,
  dayOfWeek: number
): { start: string; end: string; label: string } | null {
  if (!seminar.startDate || !seminar.endDate) return null;
  if (isoDate < seminar.startDate || isoDate > seminar.endDate) return null;
  const durationDays = getSeminarDurationDays(seminar.startDate, seminar.endDate);
  if (durationDays > 35) return null; // Skip multi-month/multi-year overview entries

  if (seminar.startDate === seminar.endDate) {
    return { start: '08:00', end: '22:00', label: '08:00–22:00 Uhr' };
  }
  if (isoDate === seminar.startDate) {
    return { start: '16:00', end: '22:00', label: 'ab 16:00 Uhr (Anreisetag)' };
  }
  if (isoDate === seminar.endDate) {
    const isWeekendEnd = dayOfWeek === 0 || durationDays <= 3;
    return isWeekendEnd
      ? { start: '08:00', end: '15:00', label: '08:00–15:00 Uhr (Abreisetag)' }
      : { start: '08:00', end: '12:00', label: '08:00–12:00 Uhr (Abreisetag)' };
  }
  return { start: '08:00', end: '22:00', label: '08:00–22:00 Uhr (Seminartag)' };
}

/**
 * Checks whether a teacher is occupied in an internal seminar slot (isOrange === true)
 * or leading an active configured seminar at the given day and time window of a target week.
 */
export function getSeminarConflictForTeacher(
  teacherName: string,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  targetWeekCode?: string,
  courseName?: string,
  teacherId?: string,
  isEndFriday: boolean = false,
  seminarsInput?: Seminar[]
): SeminarConflictInfo | null {
  if (!teacherName || !targetWeekCode) return null;

  const isoDate = getLocalDateForDay(targetWeekCode, dayOfWeek, isEndFriday);
  if (!isoDate) return null;

  const activeSeminars = getSeminarsForWeek(targetWeekCode, seminarsInput, { includeHidden: false });
  if (activeSeminars.length === 0) return null;

  const cNameLower = (courseName || '').toLowerCase();
  const isPureMorningSatsangCourse = cNameLower.includes('satsang') && !cNameLower.includes('einführung') && startTime === '07:00';

  for (const seminar of activeSeminars) {
    if (!isSeminarVisibleInTeam(seminar)) continue;

    const isEnforced = Boolean(seminar.enforceSeminarOverlap);
    const hasExplicitSlots = Array.isArray(seminar.slots) && seminar.slots.length > 0;
    const shouldCheckSlots = !seminar.isBlueprint || isEnforced;
    const shouldCheckGeneralWindow = isEnforced && !hasExplicitSlots;

    if (!shouldCheckSlots && !shouldCheckGeneralWindow) continue;

    if (shouldCheckSlots && hasExplicitSlots) {
      const deletedSet = new Set(seminar.deletedSlotIds || []);
      const daySlots = (seminar.slots || []).filter(sl => {
        if (deletedSet.has(sl.id)) return false;
        if (!sl.isOrange) return false;
        if (sl.dateStr) return sl.dateStr === isoDate;
        if (seminar.startDate && seminar.endDate && (isoDate < seminar.startDate || isoDate > seminar.endDate)) {
          return false;
        }
        return sl.dayOfWeek === dayOfWeek;
      });

      for (const slot of daySlots) {
        const effectivePerson = (slot.teacher || seminar.leader || '').trim();
        if (!doesSeminarPersonMatchTeacher(effectivePerson, teacherName, teacherId)) continue;
        if (!seminarTimesOverlap(startTime, endTime, slot.startTime, slot.endTime)) continue;

        const sharedSatsangVortrag = isSharedMorningSatsangVortragSlot(slot);

        // If a seminar has a pure 07:00-08:00 Satsang slot (not a 07:00-09:15 Satsang & Vortrag block),
        // it is the identical house Satsang.
        if (!sharedSatsangVortrag && isPureMorningSatsangCourse && slot.startTime === '07:00' && slot.endTime === '08:00') {
          continue;
        }

        // Open seminar yoga class that is itself represented as an open Wochenplan course (e.g. Räkelyoga or Yogilates on Sunday 09:15)
        const slotTitleLower = (slot.title || '').toLowerCase();
        if (
          ((cNameLower.includes('räkel') || cNameLower.includes('raekel')) &&
            (slotTitleLower.includes('räkel') || slotTitleLower.includes('raekel') || slotTitleLower.includes('(offen)'))) ||
          ((cNameLower.includes('yogilates') || cNameLower.includes('jogi-lates') || cNameLower.includes('pilates')) &&
            (slotTitleLower.includes('yogilates') || slotTitleLower.includes('offene yogastunde')))
        ) {
          continue;
        }

        const cleanTitle = cleanSeminarSlotTitle(slot.title);
        const resolvedRoomName = slot.roomId
          ? getSeminarRoomDisplayName(slot.roomId, slot.roomName || seminar.roomName)
          : (slot.roomName || seminar.roomName || 'Laut Tagesaushang');

        return {
          seminarId: seminar.id,
          seminarTitle: seminar.title,
          seminarShortTitle: seminar.shortTitle,
          slotId: slot.id,
          slotTitle: cleanTitle,
          timeRange: `${slot.startTime}–${slot.endTime} Uhr`,
          roomName: resolvedRoomName,
          isSharedSatsangVortrag: sharedSatsangVortrag
        };
      }
    }

    if (shouldCheckGeneralWindow && doesSeminarPersonMatchTeacher(seminar.leader, teacherName, teacherId)) {
      if (isPureMorningSatsangCourse) continue;
      const win = getGeneralSeminarWindowForDate(seminar, isoDate, dayOfWeek);
      if (win && seminarTimesOverlap(startTime, endTime, win.start, win.end)) {
        const semTitleLower = (seminar.title || '').toLowerCase();
        if (
          ((cNameLower.includes('räkel') || cNameLower.includes('raekel')) && semTitleLower.includes('räkel')) ||
          ((cNameLower.includes('yogilates') || cNameLower.includes('jogi-lates')) && semTitleLower.includes('pilates'))
        ) {
          continue;
        }
        const resolvedRoomName = seminar.roomId
          ? getSeminarRoomDisplayName(seminar.roomId, seminar.roomName)
          : (seminar.roomName || 'Laut Tagesaushang');
        return {
          seminarId: seminar.id,
          seminarTitle: seminar.title,
          seminarShortTitle: seminar.shortTitle,
          slotId: 'upcoming-general-leader',
          slotTitle: 'Seminarleitung',
          timeRange: win.label,
          roomName: resolvedRoomName
        };
      }
    }
  }

  return null;
}

/**
 * Checks whether a room is occupied by an active, visible seminar slot (isOrange === true)
 * at the given day and time window of a target week, or blocked by a seminar-wide room rule
 * (such as no open yoga classes in Radha Krishna Raum on Saturday & Sunday until 15:00 during 2J-YLA WE 4,
 * or a room explicitly assigned to a seminar via "Kommende Seminare").
 */
export function getSeminarRoomConflict(
  roomId: string,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  targetWeekCode?: string,
  courseName?: string,
  courseStyle?: string,
  isEndFriday: boolean = false,
  seminarsInput?: Seminar[]
): SeminarConflictInfo | null {
  if (!roomId || !targetWeekCode) return null;

  const isoDate = getLocalDateForDay(targetWeekCode, dayOfWeek, isEndFriday);
  if (!isoDate) return null;

  const cNameLower = (courseName || '').toLowerCase();
  const cStyleLower = (courseStyle || '').toLowerCase();

  // YL-Schulungen have a fixed room (Tripura room-5) per GEMINI.md
  if (cNameLower.includes('schulung') || cStyleLower.includes('schulung')) {
    return null;
  }

  const isPureMorningSatsangCourse = cNameLower.includes('satsang') && !cNameLower.includes('einführung') && startTime === '07:00';
  const isOnn = cNameLower.includes('om namo') || cNameLower.includes('narayanaya');
  const isMeditation = (cNameLower.includes('meditation') || cNameLower.includes('medi.') || (cStyleLower.includes('meditation') && !isOnn)) && !cNameLower.includes('satsang') && !isOnn;
  const isSatsang = cNameLower.includes('satsang');
  const isPureHouseSatsang = isSatsang && !cNameLower.includes('einführung') && !cNameLower.includes('einfuehrung');
  const isEntspannung = cStyleLower.includes('entspannung') || cNameLower.includes('entspannung') || cNameLower.includes('klangreise') || cNameLower.includes('peziebälle') || cNameLower.includes('spaziergang') || cNameLower.includes('am kamin');
  const isSonstiges = cStyleLower.includes('sonstiges') || cStyleLower.includes('buffet') || cNameLower.includes('hausführung') || cNameLower.includes('hausfuehrung');
  const isPranayama = cNameLower.includes('pranayama') || cStyleLower.includes('pranayama');
  const isOpenYogaClass = !isMeditation && !isSatsang && !isOnn && !isEntspannung && !isSonstiges && !isPranayama;

  const activeSeminars = getSeminarsForWeek(targetWeekCode, seminarsInput, { includeHidden: false });
  if (activeSeminars.length === 0) return null;

  for (const seminar of activeSeminars) {
    if (!isSeminarVisibleInTeam(seminar)) continue;

    const isEnforced = Boolean(seminar.enforceSeminarOverlap);
    const hasExplicitSlots = Array.isArray(seminar.slots) && seminar.slots.length > 0;
    const shouldCheckSlots = !seminar.isBlueprint || isEnforced;
    const shouldCheckGeneralRoomWindow =
      Boolean(seminar.roomId) && isEnforced && !hasExplicitSlots;

    if (!shouldCheckSlots && !shouldCheckGeneralRoomWindow) continue;

    // Special domain rule for 2-Year YLA WE 4 in KW 47:
    // On Saturday (2026-11-14) and Sunday until 15:00 (2026-11-15 < 15:00), no open yoga classes may take place in Radha Krishna Raum (room-2).
    if (
      seminar.id === 'seminar-yla2j-we4-anatomie-2026-11-13' &&
      roomId === 'room-2' &&
      isOpenYogaClass &&
      (isoDate === '2026-11-14' || (isoDate === '2026-11-15' && seminarTimeToMinutes(startTime) < seminarTimeToMinutes('15:00')))
    ) {
      return {
        seminarId: seminar.id,
        seminarTitle: seminar.title,
        seminarShortTitle: seminar.shortTitle,
        slotId: 'we4-room2-block',
        slotTitle: '2-Jahres-YLA Seminar (Sa. & So. bis 15:00 Uhr im Radha Krishna Raum)',
        timeRange: isoDate === '2026-11-14' ? 'ganztägig' : 'bis 15:00 Uhr',
        roomName: 'Radha Krishna Raum'
      };
    }

    if (shouldCheckSlots && hasExplicitSlots) {
      const deletedSet = new Set(seminar.deletedSlotIds || []);
      const daySlots = (seminar.slots || []).filter(sl => {
        if (deletedSet.has(sl.id)) return false;
        if (!sl.isOrange) return false;
        if (!isIndoorSeminarRoomSlot(sl)) return false;
        if (sl.dateStr) return sl.dateStr === isoDate;
        if (seminar.startDate && seminar.endDate && (isoDate < seminar.startDate || isoDate > seminar.endDate)) {
          return false;
        }
        return sl.dayOfWeek === dayOfWeek;
      });

      for (const slot of daySlots) {
        const effectiveRoomId = slot.roomId || seminar.roomId;
        if (effectiveRoomId !== roomId) continue;
        if (!seminarTimesOverlap(startTime, endTime, slot.startTime, slot.endTime)) continue;

        const sharedSatsangVortrag = isSharedMorningSatsangVortragSlot(slot);
        if (isPureMorningSatsangCourse && (sharedSatsangVortrag || (slot.startTime === '07:00' && slot.endTime === '08:00'))) {
          continue;
        }

        const slotTitleLower = (slot.title || '').toLowerCase();
        if (
          ((cNameLower.includes('räkel') || cNameLower.includes('raekel')) &&
            (slotTitleLower.includes('räkel') || slotTitleLower.includes('raekel') || slotTitleLower.includes('(offen)'))) ||
          ((cNameLower.includes('yogilates') || cNameLower.includes('jogi-lates') || cNameLower.includes('pilates')) &&
            (slotTitleLower.includes('yogilates') || slotTitleLower.includes('offene yogastunde')))
        ) {
          continue;
        }

        const cleanTitle = cleanSeminarSlotTitle(slot.title);
        const resolvedRoomName = effectiveRoomId
          ? getSeminarRoomDisplayName(effectiveRoomId, slot.roomName || seminar.roomName)
          : (slot.roomName || seminar.roomName || 'Seminarraum');

        return {
          seminarId: seminar.id,
          seminarTitle: seminar.title,
          seminarShortTitle: seminar.shortTitle,
          slotId: slot.id,
          slotTitle: cleanTitle,
          timeRange: `${slot.startTime}–${slot.endTime} Uhr`,
          roomName: resolvedRoomName,
          isSharedSatsangVortrag: sharedSatsangVortrag
        };
      }
    }

    if (shouldCheckGeneralRoomWindow && seminar.roomId === roomId) {
      // Open house Satsang & ONN are shared with all seminars and never blocked by a general room assignment
      if (isPureHouseSatsang || isOnn) continue;
      const win = getGeneralSeminarWindowForDate(seminar, isoDate, dayOfWeek);
      if (win && seminarTimesOverlap(startTime, endTime, win.start, win.end)) {
        const semTitleLower = (seminar.title || '').toLowerCase();
        if (
          ((cNameLower.includes('räkel') || cNameLower.includes('raekel')) && semTitleLower.includes('räkel')) ||
          ((cNameLower.includes('yogilates') || cNameLower.includes('jogi-lates')) && semTitleLower.includes('pilates'))
        ) {
          continue;
        }
        return {
          seminarId: seminar.id,
          seminarTitle: seminar.title,
          seminarShortTitle: seminar.shortTitle,
          slotId: 'upcoming-general-room',
          slotTitle: 'Seminar-Raumbelegung',
          timeRange: win.label,
          roomName: getSeminarRoomDisplayName(seminar.roomId, seminar.roomName)
        };
      }
    }
  }

  return null;
}
