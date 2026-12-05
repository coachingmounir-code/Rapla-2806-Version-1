import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

// try {
//   console.log('[PREPLANNING] Triggering Wochenplan rules compilation...');
//   execSync('node rapla-frontend/scripts/compile_rules.js', { stdio: 'inherit' });
// } catch (e) {
//   console.error('[PREPLANNING ERROR] Failed compiling rules:', e);
// }

import { db, doesAbsenceMatchTeacher, SPECIAL_SCHULUNG_COURSES, OPEN_DAY_2026_W44_SATURDAY_COURSES, SPECIAL_2026_W50_DEC_COURSES, SPECIAL_2026_W51_DEC_COURSES } from './rapla-frontend/src/lib/db.ts';
import { runAiPlanning } from './rapla-frontend/src/lib/planningEngine.ts';
import { EXCEL_ABSENCES } from './rapla-frontend/src/lib/excel_absences.ts';

// Mock browser globals before any db functions are called
global.window = { dispatchEvent: () => {} } as any;
const mockLocalStorage: Record<string, string> = {};
global.localStorage = {
  getItem: (key: string) => mockLocalStorage[key] || null,
  setItem: (key: string, value: string) => { mockLocalStorage[key] = value; },
  removeItem: (key: string) => { delete mockLocalStorage[key]; },
  clear: () => { for (const k in mockLocalStorage) delete mockLocalStorage[k]; },
  length: 0,
  key: (index: number) => null
};

// Populate rapla_teachers in mock localStorage so db.getTeachers() returns our teachers
const teachers = db.getTeachers();
localStorage.setItem('rapla_teachers', JSON.stringify(teachers));

// Populate rapla_sevafrei in mock localStorage from EXCEL_ABSENCES
const sevafreiList = EXCEL_ABSENCES.map((abs: any, i) => {
  const match = (abs.teacherId ? teachers.find(t => t.id === abs.teacherId) : undefined)
    || teachers.find(t => doesAbsenceMatchTeacher(abs, t.id) || doesAbsenceMatchTeacher(abs, t.name));

  return match ? {
    id: `excel-sf-${i}`,
    teacherId: match.id,
    teacherName: match.name,
    avatarColor: match.avatarColor || '#960040',
    startDate: abs.startDate,
    endDate: abs.endDate,
    type: abs.type,
    status: abs.status,
    note: abs.note
  } : null;
}).filter(Boolean) as any[];

// Load custom absences from JSON if available and merge
const absencesPath = './rapla-frontend/src/lib/data/sevafrei_absences.json';
if (fs.existsSync(absencesPath)) {
  try {
    const absencesData = fs.readFileSync(absencesPath, 'utf-8');
    const customAbsences = JSON.parse(absencesData);
    if (Array.isArray(customAbsences)) {
      let mergedCount = 0;
      customAbsences.forEach(abs => {
        const isDup = sevafreiList.some(
          existing => existing.teacherId === abs.teacherId &&
                      existing.startDate === abs.startDate &&
                      existing.endDate === abs.endDate
        );
        if (!isDup) {
          sevafreiList.push(abs);
          mergedCount++;
        }
      });
      console.log(`[PREPLANNING] ${mergedCount} zusätzliche Abwesenheiten aus JSON geladen.`);
    }
  } catch (e) {
    console.error('[PREPLANNING] Fehler beim Laden der Abwesenheiten:', e);
  }
}

localStorage.setItem('rapla_sevafrei', JSON.stringify(sevafreiList));

// Helper to get date for a day of a given week code (Friday start)
function getLocalDateForDay(weekCode: string, dayOfWeek: number): string {
  const parts = weekCode.split('-W');
  const year = parseInt(parts[0], 10);
  const weekNum = parseInt(parts[1], 10);

  // Find the first Thursday of January
  const jan4 = new Date(year, 0, 4);
  const dayNum = jan4.getDay() || 7;
  const monday = new Date(jan4.getTime());
  monday.setDate(jan4.getDate() - dayNum + 1);
  
  const targetMonday = new Date(monday.getTime());
  targetMonday.setDate(monday.getDate() + (weekNum - 1) * 7);

  const targetFriday = new Date(targetMonday.getTime());
  targetFriday.setDate(targetMonday.getDate() - 3);

  let offset = 0;
  if (dayOfWeek === 5) offset = 0;
  else if (dayOfWeek === 6) offset = 1;
  else if (dayOfWeek === 0) offset = 2;
  else if (dayOfWeek === 1) offset = 3;
  else if (dayOfWeek === 2) offset = 4;
  else if (dayOfWeek === 3) offset = 5;
  else if (dayOfWeek === 4) offset = 6;

  const targetDate = new Date(targetFriday.getTime());
  targetDate.setDate(targetFriday.getDate() + offset);

  const yyyy = targetDate.getFullYear();
  const mm = (targetDate.getMonth() + 1).toString().padStart(2, '0');
  const dd = targetDate.getDate().toString().padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Check standard week absences and do replanning for a given week
function planWeekWithAbsences(weekCode: string, standardCourses: any[]) {
  console.log(`\n======================================================`);
  console.log(`PLANNING FOR WEEK: ${weekCode}`);
  console.log(`======================================================`);

  // Build working courses from standard week (excluding Pranayama during 4-week YLA: 30.08.2026 - 27.09.2026)
  // For 2026-W44, Saturday (dayOfWeek === 6) is completely replaced by Tag der offenen Tür (OPEN_DAY_2026_W44_SATURDAY_COURSES)
  const courses = standardCourses
    .filter(c => {
      if (weekCode === '2026-W44' && c.dayOfWeek === 6) {
        return false;
      }
      // KW 50: Plan only up to and including Sunday 06.12.2026 (Fri 04.12., Sat 05.12., Sun 06.12.).
      // From Monday 07.12.2026 onwards, a special schedule will be planned separately.
      if (weekCode === '2026-W50' && ![5, 6, 0].includes(c.dayOfWeek)) {
        return false;
      }
      const isPranayama = c.name.toLowerCase().includes('pranayama') || c.style.toLowerCase().includes('pranayama');
      if (isPranayama) {
        const courseDate = getLocalDateForDay(weekCode, c.dayOfWeek);
        if (courseDate >= '2026-08-30' && courseDate <= '2026-09-27') {
          console.log(`[PRANAYAMA REMOVED] ${c.name} (${c.startTime}) entfällt am ${courseDate} (${weekCode}) wegen der 4-wöchigen Yogalehrerausbildung.`);
          return false;
        }
      }
      return true;
    })
    .map((c, idx) => {
      const courseDate = getLocalDateForDay(weekCode, c.dayOfWeek);
      const inYla = courseDate >= '2026-08-30' && courseDate <= '2026-09-27';
      let roomId = c.roomId;
      if (inYla) {
        const isAfterYlaEnd = courseDate === '2026-09-27' && c.startTime >= '16:30';
        if (!isAfterYlaEnd) {
          if (c.name.toLowerCase().includes('anfänger')) roomId = 'room-4';
          else if (c.name.toLowerCase().includes('mittelstufe')) roomId = 'room-3';
        }
        if (c.name.toLowerCase().includes('om namo') || c.name.toLowerCase().includes('narayanaya')) roomId = 'room-1';
      }
      const courseCopy = {
        ...c,
        roomId,
        id: `course-${weekCode}-${idx + 1}`,
        isAiPlanned: false,
        status: 'approved'
      };

      // KW 47 Sunday 09:15 special rule:
      // Instead of the usual Sunday 09:15 Anfänger class, there is an open Räkelyoga class in Tripura (room-5) with Erkan Batmaz,
      // and the parallel Mittelstufe class takes place in Sitaram (room-4).
      if (weekCode === '2026-W47' && courseCopy.dayOfWeek === 0 && courseCopy.startTime === '09:15') {
        if (courseCopy.name.toLowerCase().includes('anfänger')) {
          courseCopy.name = 'Räkelyoga';
          courseCopy.roomId = 'room-5';
          courseCopy.teacherId = 'teacher-gen-erkan-batmaz';
          (courseCopy as any).teacherName = 'Erkan Batmaz';
          courseCopy.isAiPlanned = false;
          return courseCopy;
        } else if (courseCopy.name.toLowerCase().includes('mittelstufe')) {
          courseCopy.roomId = 'room-4';
        }
      }

      // KW 48 Sunday 09:15 special rule:
      // Instead of the usual Sunday 09:15 Anfänger class, there is an open Yogilates class in Tripura (room-5) with Carina van Anken,
      // and the parallel Mittelstufe class takes place in Radha Krishna (room-2).
      if (weekCode === '2026-W48' && courseCopy.dayOfWeek === 0 && courseCopy.startTime === '09:15') {
        if (courseCopy.name.toLowerCase().includes('anfänger')) {
          courseCopy.name = 'Yogilates';
          courseCopy.roomId = 'room-5';
          courseCopy.teacherId = 'teacher-gen-carina-van-anken';
          (courseCopy as any).teacherName = 'Carina van Anken';
          courseCopy.isAiPlanned = false;
          return courseCopy;
        } else if (courseCopy.name.toLowerCase().includes('mittelstufe')) {
          courseCopy.roomId = 'room-2';
        }
      }

    if (!courseCopy.teacherId) {
      courseCopy.isAiPlanned = true;
      return courseCopy;
    }

    const teacher = teachers.find(t => t.id === courseCopy.teacherId);
    if (!teacher) return courseCopy;

    // Check absence
    // For composite teachers, check if any of the components is absent
    const namesToCheck: string[] = [];
    if (teacher.name.includes(',')) {
      teacher.name.split(',').forEach(n => namesToCheck.push(n.trim().toLowerCase()));
    } else {
      namesToCheck.push(teacher.name.toLowerCase().trim());
    }

    let isAnyAbsent = false;
    for (const name of namesToCheck) {
      // KW 47 special rule for Narayani: free day shifted to Monday -> unavailable Sunday afternoon/evening (>= 12:00) and Tuesday morning (< 15:00)
      if (weekCode === '2026-W47' && name.includes('narayani')) {
        if (
          (courseCopy.dayOfWeek === 0 && courseCopy.startTime >= '12:00') ||
          (courseCopy.dayOfWeek === 2 && courseCopy.startTime < '15:00')
        ) {
          console.log(`[ABSENCE] ${teacher.name} has unavailable member "${name}" on ${courseDate} at ${courseCopy.startTime} (Narayani KW 47 free-day shift to Monday).`);
          isAnyAbsent = true;
          break;
        }
      }

      const activeAbsence = sevafreiList.find(entry => {
        if (!entry) return false;
        return doesAbsenceMatchTeacher(entry, name) && courseDate >= entry.startDate && courseDate <= entry.endDate;
      });

      if (activeAbsence) {
        const isWalk = courseCopy.name.toLowerCase().includes('spaziergang');
        const isPranava = teacher.name.toLowerCase().includes('pranava');
        const isRegularFreeDay = activeAbsence.type.toLowerCase() === 'frei' || (activeAbsence.note && activeAbsence.note.toLowerCase().includes('regulärer freier wochentag'));

        if (isWalk && isPranava && isRegularFreeDay) {
          // Pranava is assigned as standard for meditative walk
        } else {
          console.log(`[ABSENCE] ${teacher.name} has absent member "${name}" on ${courseDate} (${activeAbsence.type}: ${activeAbsence.note || 'no note'}).`);
          isAnyAbsent = true;
          break;
        }
      }
    }

    if (isAnyAbsent) {
      // Set to null to force AI replanning
      courseCopy.teacherId = null;
      courseCopy.isAiPlanned = true;
    }

    return courseCopy;
  });

  // Inject special Schulung courses for this week
  const schulungenForWeek = SPECIAL_SCHULUNG_COURSES.filter(s => s.targetWeekCode === weekCode);
  for (const s of schulungenForWeek) {
    const courseId = `course-${s.targetWeekCode}-schulung-${s.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
    const exists = courses.some(c => c.id === courseId || (c.dayOfWeek === s.dayOfWeek && c.startTime === s.startTime && c.name.toLowerCase().includes('schulung')));
    if (!exists) {
      courses.push({
        id: courseId,
        name: s.name,
        style: s.style,
        dayOfWeek: s.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        roomId: s.roomId,
        teacherId: null,
        isAiPlanned: false,
        status: 'approved'
      });
    }
  }

  const customConstraintsForWeek = weekCode === '2026-W43' ? [
    { type: "include", dayOfWeek: 5, startTime: "16:30", courseName: "Mittelstufe Ankommensstunde", teacherId: "teacher-gen-anjali-gelzleichter" },
    { type: "include", dayOfWeek: 5, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-adam-zmuda" },
    { type: "include", dayOfWeek: 6, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-alexander-melior" },
    { type: "include", dayOfWeek: 6, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-christopher" },
    { type: "include", dayOfWeek: 0, startTime: "07:00", courseName: "Geführte Meditation", teacherId: "teacher-gen-hu-buerkle" },
    { type: "include", dayOfWeek: 0, startTime: "19:00", courseName: "Hausführung", teacherId: "teacher-gen-christopher" },
    { type: "include", dayOfWeek: 0, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-burnie-bansemer" },
    { type: "include", dayOfWeek: 2, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-anjali-gelzleichter" },
    { type: "include", dayOfWeek: 2, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-chandrashekara" },
    { type: "include", dayOfWeek: 3, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-alexander-melior" },
    { type: "include", dayOfWeek: 3, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-teresa-allgaeu" },
    { type: "include", dayOfWeek: 3, startTime: "21:10", courseName: "Entspannungsangebot", teacherId: "teacher-gen-chandrashekara" },
    { type: "include", dayOfWeek: 4, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-burnie-bansemer" },
    { type: "include", dayOfWeek: 4, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-christopher" }
  ] : weekCode === '2026-W48' ? [
    { type: "include", dayOfWeek: 5, startTime: "09:15", courseName: "Anfänger", teacherId: "teacher-karma-tanja-eichenmueller" },
    { type: "include", dayOfWeek: 5, startTime: "20:00", courseName: "Satsang Einführung", teacherId: "teacher-gen-pranava-pauly" },
    { type: "include", dayOfWeek: 5, startTime: "20:00", courseName: "Satsang", teacherId: "teacher-gen-narayani-kedenburg" },
    { type: "include", dayOfWeek: 6, startTime: "16:15", courseName: "Mittelstufe", teacherId: "teacher-karma-tanja-eichenmueller" },
    { type: "include", dayOfWeek: 0, startTime: "16:30", courseName: "Mittelstufe Ankommensstunde", teacherId: "teacher-gen-narayani-kedenburg" }
  ] : weekCode === '2026-W50' ? [
    { type: "include", dayOfWeek: 5, startTime: "07:00", courseName: "Geführte Meditation", teacherId: "teacher-gen-mouniir-jaber" },
    { type: "include", dayOfWeek: 5, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-alexander-melior" },
    { type: "include", dayOfWeek: 5, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-anjali-gelzleichter" },
    { type: "include", dayOfWeek: 6, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-anjali-gelzleichter" },
    { type: "include", dayOfWeek: 6, startTime: "19:30", courseName: "Om Namo Narayanaya", teacherId: "teacher-gen-hu-buerkle" },
    { type: "include", dayOfWeek: 0, startTime: "07:00", courseName: "Geführte Meditation", teacherId: "teacher-gen-christopher" },
    { type: "include", dayOfWeek: 0, startTime: "07:00", courseName: "Satsang", teacherId: "teacher-gen-nirmaya-fodor" },
    { type: "include", dayOfWeek: 0, startTime: "16:30", courseName: "Anfänger Ankommensstunde", teacherId: "teacher-gen-pranava-pauly" }
  ] : [];

  // Run AI Planning - CORRECT PARAMETER ORDER: runAiPlanning(courses, teachers, seminarLeaderIds, targetWeekCode, customConstraints, absences)
  const result = runAiPlanning(courses, teachers, [], weekCode, customConstraintsForWeek, sevafreiList);

  if (weekCode === '2026-W44') {
    for (const openDayCourse of OPEN_DAY_2026_W44_SATURDAY_COURSES) {
      result.plannedCourses.push({ ...openDayCourse });
    }
    console.log(`[OPEN DAY] Added ${OPEN_DAY_2026_W44_SATURDAY_COURSES.length} Tag der offenen Tür courses for Saturday 24.10.2026 (2026-W44).`);
  }

  if (weekCode === '2026-W50') {
    for (const specCourse of SPECIAL_2026_W50_DEC_COURSES) {
      result.plannedCourses.push({ ...specCourse });
    }
    console.log(`[SPECIAL DEC] Added ${SPECIAL_2026_W50_DEC_COURSES.length} special courses for 07.12.–10.12.2026 (Wed 09.12. free).`);
  }

  if (weekCode === '2026-W51') {
    result.plannedCourses = SPECIAL_2026_W51_DEC_COURSES.map(c => ({ ...c }));
    console.log(`[SPECIAL DEC] Set ${SPECIAL_2026_W51_DEC_COURSES.length} special courses for 11.12.–12.12.2026 (2026-W51).`);
  }
  
  // Ensure teacherName matches the final assigned teacherId
  result.plannedCourses.forEach(c => {
    if (c.teacherId) {
      if (c.teacherId === 'teacher-gen-yl') {
        c.teacherName = '! YL';
      } else {
        const assignedTeacher = teachers.find(t => t.id === c.teacherId);
        if (assignedTeacher) {
          c.teacherName = assignedTeacher.name;
        }
      }
    } else {
      delete (c as any).teacherName;
    }
  });

  result.plannedCourses.sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
    return a.startTime.localeCompare(b.startTime);
  });

  // Print replanned courses
  const replanned = result.plannedCourses.filter(c => c.isAiPlanned);
  console.log(`Replanned ${replanned.length} courses:`);
  replanned.forEach(c => {
    const origCourse = standardCourses.find(orig => orig.name === c.name && orig.dayOfWeek === c.dayOfWeek && orig.startTime === c.startTime);
    const origTeacher = teachers.find(t => t.id === origCourse?.teacherId)?.name || 'Unbesetzt';
    const newTeacher = teachers.find(t => t.id === c.teacherId)?.name || 'NONE';
    console.log(` - ${c.name} (${c.startTime}): ${origTeacher} -> ${newTeacher}`);
  });

  // Print logs for replanned courses that ended up unassigned (newTeacher === 'NONE')
  result.logs.forEach(log => {
    if (log.includes('Kein passender') || log.includes('Warnung') || log.includes('Fehler') || log.includes('Replanung erforderlich')) {
      console.log(`  LOG: ${log}`);
    }
  });

  return result.plannedCourses;
}

// Build standard courses array based on the updated definitions
const getTeacherIdByName = (shortName: string): string | null => {
  if (!shortName) return null;
  const nameLower = shortName.toLowerCase().trim();
  if (nameLower === 'pranava') return 'teacher-gen-pranava-pauly';
  if (nameLower === 'nirmaya') return 'teacher-gen-nirmaya-fodor';
  if (nameLower === 'harishakti') return 'teacher-gen-harishakti';
  if (nameLower === 'abha') return 'teacher-gen-abha-morkoetter';
  if (nameLower === 'karuna') return 'teacher-gen-karuna-wapke';
  if (nameLower === 'adam') return 'teacher-gen-adam-zmuda';
  if (nameLower === 'anjali') return 'teacher-gen-anjali-gelzleichter';
  if (nameLower === 'yl' || nameLower === '! yl' || nameLower === '! yl #') return 'teacher-gen-yl';
  if (nameLower === 'burnie') return 'teacher-gen-burnie-bansemer';
  if (nameLower === 'hu') return 'teacher-gen-hu-buerkle';
  if (nameLower === 'ulrich') return 'teacher-gen-ulrich-nebel';
  if (nameLower === 'alexander') return 'teacher-gen-alexander-melior';
  if (nameLower === 'narayani') return 'teacher-gen-narayani-kedenburg';
  if (nameLower === 'mouniir') return 'teacher-gen-mouniir-jaber';
  if (nameLower === 'christopher') return 'teacher-gen-christopher';
  if (nameLower === 'chandrashekara') return 'teacher-gen-chandrashekara';
  if (nameLower === 'suryani') return 'teacher-guest-1791278735445';
  if (nameLower === 'satyam') return 'teacher-gen-satyam';
  if (nameLower === 'adam, anjali' || nameLower === 'adam,anjali') return 'teacher-gen-adam-anjali';
  if (nameLower === 'burnie, narayani' || nameLower === 'burnie,narayani') return 'teacher-gen-burnie-narayani';
  if (nameLower === 'mouniir, christopher' || nameLower === 'mouniir,christopher') return 'teacher-gen-mouniir-christopher';
  if (nameLower === 'anjali, abha' || nameLower === 'anjali,abha') return 'teacher-gen-anjali-abha';
  return null;
};

// Custom mock teachers list that contains composite teachers as well
const mockCompositeTeachers = [
  { name: 'Adam, Anjali', id: 'teacher-gen-adam-anjali' },
  { name: 'burnie, Narayani', id: 'teacher-gen-burnie-narayani' },
  { name: 'Mouniir, Christopher', id: 'teacher-gen-mouniir-christopher' },
  { name: 'Anjali, Abha', id: 'teacher-gen-anjali-abha' }
].map(t => ({
  id: t.id,
  name: t.name,
  email: t.name.toLowerCase().replace(/[^a-z]/g, '') + '@yoga.de',
  phone: '',
  avatarColor: 'from-purple-500 to-indigo-600',
  specialties: ['Hatha', 'Vinyasa', 'Yin', 'Meditation', 'Power Yoga', 'Kundalini'],
  isYogaTeacher: true,
  availabilityMode: 'always' as const,
  roleType: 'external' as const,
  rules: {
    maxClassesPerDay: 2,
    maxHoursPerWeek: 10,
    minRestTime: 30,
    preferredRooms: [],
    preferredDays: [],
    canLeadMeditation: false,
    canLeadSatsang: false,
    availability: [0, 1, 2, 3, 4, 5, 6].map(d => ({ day: d, start: '06:00', end: '22:00' }))
  }
}));

teachers.push(...mockCompositeTeachers);
localStorage.setItem('rapla_teachers', JSON.stringify(teachers));

const standardCoursesDefs = [
  // Friday (dayOfWeek: 5)
  { name: 'Hausführung', style: 'Sonstiges', dayOfWeek: 5, startTime: '19:00', endTime: '19:30', roomId: 'room-7', teacherName: '' },
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 5, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 5, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: 'Nirmaya' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 5, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: '' },
  { name: 'Mittelstufe Klangyogastunde', style: 'Hatha', dayOfWeek: 5, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: 'Pranava' },
  { name: 'Anfänger Ankommensstunde', style: 'Hatha', dayOfWeek: 5, startTime: '16:30', endTime: '18:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe Ankommensstunde', style: 'Hatha', dayOfWeek: 5, startTime: '16:30', endTime: '18:00', roomId: 'room-5', teacherName: 'Karuna' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 5, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: '' },
  { name: 'Satsang Einführung', style: 'Meditation', dayOfWeek: 5, startTime: '20:00', endTime: '20:35', roomId: 'room-5', teacherName: 'Pranava' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 5, startTime: '20:00', endTime: '21:00', roomId: 'room-2', teacherName: 'Karuna' },

  // Saturday (dayOfWeek: 6)
  { name: 'Fortgeschrittenes Pranayama', style: 'Hatha', dayOfWeek: 6, startTime: '06:00', endTime: '06:50', roomId: 'room-2', teacherName: '' },
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 6, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: 'Nirmaya' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 6, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: 'Abha' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 6, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: 'Nirmaya' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 6, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: 'Karuna' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 6, startTime: '16:15', endTime: '18:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 6, startTime: '16:15', endTime: '18:00', roomId: 'room-5', teacherName: 'Pranava' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 6, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: 'Anjali' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 6, startTime: '20:00', endTime: '22:00', roomId: 'room-2', teacherName: 'Karuna' },

  // Sunday (dayOfWeek: 0)
  { name: 'Hausführung', style: 'Sonstiges', dayOfWeek: 0, startTime: '19:00', endTime: '19:30', roomId: 'room-7', teacherName: '' },
  { name: 'Fortgeschrittenes Pranayama', style: 'Hatha', dayOfWeek: 0, startTime: '06:00', endTime: '06:50', roomId: 'room-2', teacherName: '' },
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 0, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 0, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: 'burnie' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 0, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: 'burnie' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 0, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: '' },
  { name: 'Anfänger Ankommensstunde', style: 'Hatha', dayOfWeek: 0, startTime: '16:30', endTime: '18:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe Ankommensstunde', style: 'Hatha', dayOfWeek: 0, startTime: '16:30', endTime: '18:00', roomId: 'room-5', teacherName: 'Karuna' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 0, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: 'Narayani' },
  { name: 'Satsang Einführung', style: 'Meditation', dayOfWeek: 0, startTime: '20:00', endTime: '20:35', roomId: 'room-5', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 0, startTime: '20:00', endTime: '21:00', roomId: 'room-2', teacherName: 'Karuna' },

  // Monday (dayOfWeek: 1)
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 1, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: 'hu' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 1, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: 'Anjali' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 1, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: 'burnie' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 1, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: '' },
  { name: 'Anfänger Rückenstunde', style: 'Hatha', dayOfWeek: 1, startTime: '16:15', endTime: '18:00', roomId: 'room-2', teacherName: 'Pranava' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 1, startTime: '16:15', endTime: '18:00', roomId: 'room-5', teacherName: '' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 1, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: 'Nirmaya' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 1, startTime: '20:00', endTime: '21:00', roomId: 'room-2', teacherName: 'Narayani' },
  { name: 'Entspannungsangebot: Klangreise', style: 'Entspannung', dayOfWeek: 1, startTime: '21:10', endTime: '22:00', roomId: 'room-2', teacherName: '' },

  // Tuesday (dayOfWeek: 2)
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 2, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: 'Alexander' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 2, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: '' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 2, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: 'Karuna' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 2, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: '' },
  { name: 'Anfänger Yin Yoga', style: 'Hatha', dayOfWeek: 2, startTime: '16:15', endTime: '18:00', roomId: 'room-2', teacherName: 'Abha' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 2, startTime: '16:15', endTime: '18:00', roomId: 'room-5', teacherName: 'Narayani' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 2, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: 'Suryani' },
  { name: 'Meditativer Spaziergang', style: 'Entspannung', dayOfWeek: 2, startTime: '19:30', endTime: '20:30', roomId: 'room-7', teacherName: 'Pranava' },

  // Wednesday (dayOfWeek: 3)
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 3, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 3, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: 'Narayani' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 3, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 3, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: 'Narayani' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 3, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 3, startTime: '20:00', endTime: '21:00', roomId: 'room-2', teacherName: 'Karuna' },
  { name: 'Entspannungsangebot: Yogageschichten am Kamin', style: 'Entspannung', dayOfWeek: 3, startTime: '21:10', endTime: '22:00', roomId: 'room-6', teacherName: '' },

  // Thursday (dayOfWeek: 4)
  { name: 'Geführte Meditation', style: 'Meditation', dayOfWeek: 4, startTime: '07:00', endTime: '07:30', roomId: 'room-5', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 4, startTime: '07:00', endTime: '08:00', roomId: 'room-2', teacherName: '' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 4, startTime: '09:15', endTime: '11:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe', style: 'Hatha', dayOfWeek: 4, startTime: '09:15', endTime: '11:00', roomId: 'room-5', teacherName: 'Abha' },
  { name: 'Anfänger', style: 'Hatha', dayOfWeek: 4, startTime: '16:15', endTime: '18:00', roomId: 'room-2', teacherName: '' },
  { name: 'Mittelstufe Mantrayogastunde', style: 'Hatha', dayOfWeek: 4, startTime: '16:15', endTime: '18:00', roomId: 'room-5', teacherName: 'Anjali' },
  { name: 'Om Namo Narayanaya', style: 'Meditation', dayOfWeek: 4, startTime: '19:30', endTime: '20:00', roomId: 'room-2', teacherName: '' },
  { name: 'Satsang', style: 'Meditation', dayOfWeek: 4, startTime: '20:00', endTime: '21:00', roomId: 'room-2', teacherName: 'Karuna' },
  { name: 'Entspannungsangebot: Peziebälle', style: 'Entspannung', dayOfWeek: 4, startTime: '21:10', endTime: '22:00', roomId: 'room-2', teacherName: '' }
];

const standardCourses = standardCoursesDefs.map((c, index) => ({
  id: `course-def-${index + 1}`,
  name: c.name,
  style: c.style,
  dayOfWeek: c.dayOfWeek,
  startTime: c.startTime,
  endTime: c.endTime,
  roomId: c.roomId,
  teacherId: getTeacherIdByName(c.teacherName),
  isAiPlanned: false,
  status: 'draft' as const
}));

// Helper to generate 8 weeks starting from KW 35
function getNext8WeekCodes(): string[] {
  const weeks = [];
  const startWeek = 35;
  for (let i = 0; i < 8; i++) {
    const weekNum = startWeek + i;
    weeks.push(`2026-W${weekNum.toString().padStart(2, '0')}`);
  }
  return weeks;
}

const weeksToPlan = ["2026-W41", "2026-W42", "2026-W43", "2026-W44", "2026-W45", "2026-W46", "2026-W47", "2026-W48", "2026-W49", "2026-W50"];
console.log(`[PREPLANNING] Planning for weeks: ${weeksToPlan.join(', ')}`);

const existingWeekPlans = db.getWeekPlans();
const results: Record<string, any[]> = {};
for (const week of weeksToPlan) {
  const existingPlan = existingWeekPlans.find(p => p.targetWeekCode === week);
  if (week !== "2026-W50" && existingPlan && (existingPlan.courses?.length > 0)) {
    console.log(`[PREPLANNING] Preserving existing plan for ${week} (${existingPlan.courses.length} courses).`);
    results[week] = existingPlan.courses;
  } else {
    results[week] = planWeekWithAbsences(week, standardCourses);
  }
}

// Let's print out the exact TS code structure to put into db.ts
function formatPlanCoursesCode(courses: any[]): string {
  const lines = courses.map(c => {
    const extraFields: string[] = [];
    if (c.teacherName) extraFields.push(`        "teacherName": ${JSON.stringify(c.teacherName)}`);
    if (c.isManuallyEdited !== undefined) extraFields.push(`        "isManuallyEdited": ${Boolean(c.isManuallyEdited)}`);
    if (c.lastEditedAt) extraFields.push(`        "lastEditedAt": ${JSON.stringify(c.lastEditedAt)}`);
    if (c.isFixedAgreement) extraFields.push(`        "isFixedAgreement": true`);
    if (c.agreementNotes) extraFields.push(`        "agreementNotes": ${JSON.stringify(c.agreementNotes)}`);
    const extraStr = extraFields.length > 0 ? ',\n' + extraFields.join(',\n') : '';
    return `      {
        "id": "${c.id}",
        "name": ${JSON.stringify(c.name)},
        "style": ${JSON.stringify(c.style)},
        "dayOfWeek": ${c.dayOfWeek},
        "startTime": "${c.startTime}",
        "endTime": "${c.endTime}",
        "roomId": "${c.roomId}",
        "teacherId": ${c.teacherId ? `"${c.teacherId}"` : 'null'},
        "isAiPlanned": ${Boolean(c.isAiPlanned)},
        "status": "draft"${extraStr}
      }`;
  });
  return '[\n' + lines.join(',\n') + '\n    ]';
}

fs.writeFileSync('planned_weeks_output.txt', 
  Object.entries(results).map(([week, courses]) => `// === ${week} ===\n${formatPlanCoursesCode(courses)}`).join('\n\n')
);
console.log("\nDone! Output written to planned_weeks_output.txt");

// Update db.ts
const dbPath = './rapla-frontend/src/lib/db.ts';
if (fs.existsSync(dbPath)) {
  let dbContent = fs.readFileSync(dbPath, 'utf-8');

  // Insert or update plan-pre-2026-W50
  const w50Courses = results['2026-W50'];
  if (w50Courses) {
    const w50PlanCode = `  {
    "id": "plan-pre-2026-W50",
    "name": "Vorplanung 2026-W50 (bis 06.12.)",
    "status": "draft",
    "isApproved": false,
    "manuallyUnapproved": true,
    "targetWeekCode": "2026-W50",
    "courses": ${formatPlanCoursesCode(w50Courses)},
    "createdAt": "${new Date().toISOString()}"
  }`;

    const existingW50Idx = dbContent.indexOf('"id": "plan-pre-2026-W50"');
    if (existingW50Idx !== -1) {
      const braceStart = dbContent.lastIndexOf('  {', existingW50Idx);
      const createdIdx = dbContent.indexOf('"createdAt":', existingW50Idx);
      const braceEnd = dbContent.indexOf('  }', createdIdx) + 3;
      dbContent = dbContent.substring(0, braceStart) + w50PlanCode + dbContent.substring(braceEnd);
      console.log(`[PREPLANNING] Updated existing plan-pre-2026-W50 in db.ts.`);
    } else {
      const insertMarker = '\n];\n\n\n// Cloud-aware storage';
      const insertIdx = dbContent.indexOf(insertMarker);
      if (insertIdx !== -1) {
        dbContent = dbContent.substring(0, insertIdx) + ',\n' + w50PlanCode + dbContent.substring(insertIdx);
        console.log(`[PREPLANNING] Appended plan-pre-2026-W50 to DEFAULT_WEEK_PLANS in db.ts.`);
      } else {
        console.error('[PREPLANNING] Could not find insertion marker in db.ts');
      }
    }

    // Do NOT add to APPROVED_WEEKS - newly planned weeks should remain unapproved/draft by default!

    // Bump CURRENT_DB_VERSION
    dbContent = dbContent.replace(
      /const CURRENT_DB_VERSION = \d+;/,
      match => {
        const v = parseInt(match.match(/\d+/)![0], 10);
        return `const CURRENT_DB_VERSION = ${v + 1};`;
      }
    );

    fs.writeFileSync(dbPath, dbContent, 'utf-8');
    console.log(`[PREPLANNING] rapla-frontend/src/lib/db.ts wurde erfolgreich mit KW 50 (bis 06.12.) aktualisiert (CURRENT_DB_VERSION erhöht).`);
  }
} else {
  console.error('[PREPLANNING] db.ts Pfad existiert nicht.');
}
