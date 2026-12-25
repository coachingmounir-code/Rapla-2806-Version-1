import { db, doesAbsenceMatchTeacher, type Teacher, type Course, type Room, type TimeSlot } from './db';
import { EXCEL_ABSENCES } from './excel_absences';
import wochenplanRules from './data/wochenplan_rules.json' with { type: 'json' };
import { getYlaConflictForTeacher, isDateInYlaRange } from './ylaData';
import { getSeminarConflictForTeacher, getSeminarRoomConflict } from './seminarData';

export interface ConflictMessage {
  type: 'hard' | 'soft'; // hard = invalid assignment, soft = warning/preference
  message: string;
}

// Convert "HH:MM" string to minutes from start of day
export function timeToMinutes(timeStr: string): number {
  const [hrs, mins] = timeStr.split(':').map(Number);
  return hrs * 60 + mins;
}

// Check if two time ranges overlap
export function isOverlapping(start1: string, end1: string, start2: string, end2: string): boolean {
  const s1 = timeToMinutes(start1);
  const e1 = timeToMinutes(end1);
  const s2 = timeToMinutes(start2);
  const e2 = timeToMinutes(end2);
  return s1 < e2 && s2 < e1;
}

// Convert ISO week code (e.g. "2026-W28") to actual date string for a specific day of the week
export function getLocalDateForDay(weekCode: string, dayOfWeek: number, isEndFriday: boolean = false): string {
  const [yearStr, weekStr] = weekCode.split('-W');
  const year = parseInt(yearStr, 10);
  const week = parseInt(weekStr, 10);

  // Jan 4 is always in week 1
  const jan4 = new Date(year, 0, 4);
  const daysToMonday = jan4.getDay() === 0 ? 6 : jan4.getDay() - 1;
  const mondayOfW1 = new Date(jan4.getTime());
  mondayOfW1.setDate(jan4.getDate() - daysToMonday);

  // Monday of target week
  const targetMonday = new Date(mondayOfW1.getTime());
  targetMonday.setDate(mondayOfW1.getDate() + (week - 1) * 7);

  // Friday of target week (Monday - 3)
  const targetFriday = new Date(targetMonday.getTime());
  targetFriday.setDate(targetMonday.getDate() - 3);

  // Offset from Friday
  let offset = 0;
  if (dayOfWeek === 5) offset = isEndFriday ? 7 : 0;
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

export function getLocalDateForDayIndex(weekCode: string, dayIndex: number): string {
  const [yearStr, weekStr] = weekCode.split('-W');
  const year = parseInt(yearStr, 10);
  const week = parseInt(weekStr, 10);

  const jan4 = new Date(year, 0, 4);
  const daysToMonday = jan4.getDay() === 0 ? 6 : jan4.getDay() - 1;
  const mondayOfW1 = new Date(jan4.getTime());
  mondayOfW1.setDate(jan4.getDate() - daysToMonday);

  const targetMonday = new Date(mondayOfW1.getTime());
  targetMonday.setDate(mondayOfW1.getDate() + (week - 1) * 7);

  const targetFriday = new Date(targetMonday.getTime());
  targetFriday.setDate(targetMonday.getDate() - 3);

  const targetDate = new Date(targetFriday.getTime());
  targetDate.setDate(targetFriday.getDate() + dayIndex);

  const yyyy = targetDate.getFullYear();
  const mm = (targetDate.getMonth() + 1).toString().padStart(2, '0');
  const dd = targetDate.getDate().toString().padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getDayName(day: number): string {
  const dayNames = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  return dayNames[day] || '';
}

function findRuleTeacherKey(rawName: string): string | undefined {
  const nameLower = (rawName || '').toLowerCase().trim();
  if (!nameLower) return undefined;
  if (nameLower.includes('meinberg') || nameLower.includes('alex karma') || nameLower.includes('marlene externe')) {
    return undefined;
  }
  return Object.keys(wochenplanRules.teachers).find(k => {
    if (k === 'hu') return nameLower === 'hu' || nameLower === 'hu bürkle' || nameLower === 'hu buerkle' || nameLower === 'teacher-gen-hu-buerkle';
    if (k === 'mounir' || k === 'mouniir') return nameLower === 'mounir' || nameLower === 'mouniir' || nameLower.includes('mouniir-jaber');
    const firstToken = nameLower.split(/[\s,#]+/)[0];
    return nameLower === k || firstToken === k || (nameLower.startsWith('teacher-gen-') && nameLower.includes(`-${k}`));
  });
}

export function getAbsenceDetails(teacherName: string, dayOfWeek: number, targetWeekCode?: string, absences?: any[]): any | null {
  if (!targetWeekCode) return null;
  const courseDate = getLocalDateForDay(targetWeekCode, dayOfWeek);
  
  const checkList = absences || (typeof window !== 'undefined' ? db.getSevafrei() : []);
  const allAbsencesToCheck = [...(checkList || []), ...EXCEL_ABSENCES];
  if (allAbsencesToCheck.length > 0) {
    const entry = allAbsencesToCheck.find((entry: any) => {
      if (!entry) return false;
      return doesAbsenceMatchTeacher(entry, teacherName) && courseDate >= entry.startDate && courseDate <= entry.endDate;
    });
    if (entry) return entry;
  }

  // Regular free days (Seva-frei) from rules
  if (teacherName) {
    const teacherKey = findRuleTeacherKey(teacherName);
    const tRules = teacherKey ? (wochenplanRules.teachers as any)[teacherKey] : null;
    let effectiveFreeDays: number[] = tRules && tRules.freeDays ? [...tRules.freeDays] : [];
    // In KW 47, Narayani exceptionally takes her free day on Monday (1) instead of Saturday (6)
    if (teacherKey === 'narayani' && targetWeekCode === '2026-W47') {
      effectiveFreeDays = effectiveFreeDays.filter(d => d !== 6);
      if (!effectiveFreeDays.includes(1)) effectiveFreeDays.push(1);
    }
    if (effectiveFreeDays.includes(dayOfWeek)) {
      return {
        teacherName,
        type: 'Frei',
        startDate: courseDate,
        endDate: courseDate,
        note: teacherKey === 'narayani' && targetWeekCode === '2026-W47' && dayOfWeek === 1
          ? 'Freier Wochentag (in KW 47 auf Montag verschoben)'
          : 'Regulärer freier Wochentag (Seva-frei)'
      };
    }
  }

  // Abha is completely unavailable during the 4 weeks of Yogalehrerausbildung (YLA: 30.08.2026 - 27.09.2026)
  if (teacherName.toLowerCase().includes('abha') && isDateInYlaRange(courseDate)) {
    return {
      teacherName: 'Abha',
      type: 'Yogalehrerausbildung',
      startDate: '2026-08-30',
      endDate: '2026-09-27',
      note: 'In den 4 Wochen der Yogalehrerausbildung steht Abha komplett nicht zur Verfügung.'
    };
  }
  
  return null;
}

export function isTeacherAbsent(teacherName: string, dayOfWeek: number, targetWeekCode?: string, absences?: any[]): boolean {
  if (!teacherName) return false;
  if (teacherName.includes(',')) {
    return teacherName.split(',').some(part => isTeacherAbsent(part.trim(), dayOfWeek, targetWeekCode, absences));
  }
  const teacherKey = findRuleTeacherKey(teacherName);
  const tRules = teacherKey ? (wochenplanRules.teachers as any)[teacherKey] : null;
  let effectiveFreeDays: number[] = tRules && tRules.freeDays ? [...tRules.freeDays] : [];
  if (teacherKey === 'narayani' && targetWeekCode === '2026-W47') {
    effectiveFreeDays = effectiveFreeDays.filter(d => d !== 6);
    if (!effectiveFreeDays.includes(1)) effectiveFreeDays.push(1);
  }
  if (effectiveFreeDays.includes(dayOfWeek)) {
    return true;
  }
  return getAbsenceDetails(teacherName, dayOfWeek, targetWeekCode, absences) !== null;
}

// Validate a single assignment and return all conflict messages
export function validateAssignment(
  teacher: Teacher,
  course: Course,
  allCourses: Course[],
  seminarLeaderIds: string[] = [],
  targetWeekCode?: string,
  teachers?: Teacher[],
  absences?: any[]
): ConflictMessage[] {
  const conflicts: ConflictMessage[] = [];
  const teacherNameLower = teacher.name.toLowerCase();
  const courseNameLower = course.name.toLowerCase();
  const courseStyleLower = course.style.toLowerCase();

  // 0a. Check active Sevafrei / Abwesenheiten (Hard)
  if (targetWeekCode) {
    // Support composite teacher names (e.g. "Adam, Anjali")
    const namesToCheck: string[] = [];
    if (teacher.name.includes(',')) {
      teacher.name.split(',').forEach(n => namesToCheck.push(n.trim().toLowerCase()));
    } else {
      namesToCheck.push(teacher.name.toLowerCase().trim());
    }
    
    for (const name of namesToCheck) {
      const activeAbsence = getAbsenceDetails(name, course.dayOfWeek, targetWeekCode, absences);
      if (activeAbsence) {
        const isSatsang = course.name.toLowerCase().includes('satsang');
        const isWalk = courseNameLower.includes('spaziergang');
        const isPranava = teacherNameLower.includes('pranava');
        const isRegularFreeDay = activeAbsence.type.toLowerCase() === 'frei' || (activeAbsence.note && activeAbsence.note.toLowerCase().includes('regulärer freier wochentag'));

        const isNarayaniW48FridaySatsang =
          targetWeekCode === '2026-W48' &&
          name.includes('narayani') &&
          course.dayOfWeek === 5 &&
          course.name === 'Satsang' &&
          course.startTime === '20:00';

        if ((isWalk && isPranava && isRegularFreeDay) || (isNarayaniW48FridaySatsang && isRegularFreeDay)) {
          // Pranava standardmäßig für meditativen Spaziergang eingeteilt; Narayani in KW 48 für Freitagabend-Satsang eingeteilt
        } else {
          conflicts.push({
            type: 'hard',
            message: `${teacher.name} ist an diesem Datum (${getLocalDateForDay(targetWeekCode, course.dayOfWeek)}) abwesend (${activeAbsence.type}: ${activeAbsence.note || 'Keine Angabe'}).`
          });
          break;
        }
      } else if (isTeacherAbsent(name, course.dayOfWeek, targetWeekCode, absences)) {
        const isNarayaniW48FridaySatsang =
          targetWeekCode === '2026-W48' &&
          name.includes('narayani') &&
          course.dayOfWeek === 5 &&
          course.name === 'Satsang' &&
          course.startTime === '20:00';
        if (!isNarayaniW48FridaySatsang) {
          conflicts.push({
            type: 'hard',
            message: `${teacher.name} hat an diesem Wochentag (${getDayName(course.dayOfWeek)}) Seva-frei / ist abwesend.`
          });
          break;
        }
      }
    }
  }

  // --- SEVAKA RULES FROM JSON ---
  const isSevaka = teacher.roleType === 'sevaka';
  
  // Categorize course types
  const isOnnForSevaka = courseNameLower.includes('om namo') || courseNameLower.includes('narayanaya');
  const isMeditationForSevaka = (courseNameLower.includes('meditation') || courseNameLower.includes('medi.') || (courseStyleLower.includes('meditation') && !isOnnForSevaka)) && !courseNameLower.includes('satsang') && !isOnnForSevaka;
  const isSatsangForSevaka = courseNameLower.includes('satsang') && !courseNameLower.includes('einführung') && !courseNameLower.includes('einfuehrung');
  const isSatsangEinfuehrungForSevaka = courseNameLower.includes('satsang') && (courseNameLower.includes('einführung') || courseNameLower.includes('einfuehrung'));
  const isEntspannungForSevaka = courseStyleLower.includes('entspannung') || courseNameLower.includes('entspannung') || courseNameLower.includes('spaziergang');
  const isPranayamaForSevaka = courseNameLower.includes('pranayama') || courseStyleLower.includes('pranayama');
  const isSonstigesForSevaka = courseStyleLower.includes('sonstiges') || courseStyleLower.includes('buffet') || courseStyleLower.includes('schulung') || courseNameLower.includes('schulung') || courseNameLower.includes('hausführung') || courseNameLower.includes('hausfuehrung') || courseNameLower.includes('rezeption') || courseNameLower.includes('infopoint') || courseNameLower.includes('yoga-shop') || courseNameLower.includes('begrüßung') || courseNameLower.includes('ausbildung') || courseNameLower.includes('mantra-singen');
  const isYogaClassForSevaka = !isMeditationForSevaka && !isSatsangForSevaka && !isSatsangEinfuehrungForSevaka && !isOnnForSevaka && !isEntspannungForSevaka && !isSonstigesForSevaka && !isPranayamaForSevaka;

  // 0b. Check stay window for Karma-Yogis and Guest Teachers (Hard)
  // In 2026-W48, Tanja is explicitly approved for Friday (20.11.) and Saturday (21.11.) yoga classes (max 1 per day).
  const isTanjaApprovedW48 =
    targetWeekCode === '2026-W48' &&
    (teacher.id === 'teacher-karma-tanja-eichenmueller' || teacherNameLower === 'tanja');
  if (isTanjaApprovedW48) {
    if ((course.dayOfWeek !== 5 && course.dayOfWeek !== 6) || !isYogaClassForSevaka) {
      conflicts.push({
        type: 'hard',
        message: `Tanja ist in KW 48 ausschließlich für jeweils eine Yogastunde am Freitag (20.11.) und Samstag (21.11.) vorgesehen.`
      });
    } else {
      const otherTanjaYogaSameDay = allCourses.some(
        c => c.id !== course.id && c.teacherId === teacher.id && c.dayOfWeek === course.dayOfWeek
      );
      if (otherTanjaYogaSameDay) {
        conflicts.push({
          type: 'hard',
          message: `Tanja darf in KW 48 am Freitag und Samstag für jeweils maximal eine Yogastunde eingeteilt werden.`
        });
      }
    }
  } else if (targetWeekCode && teacher.roleType !== 'sevaka' && (teacher.stayStartDate || teacher.stayEndDate)) {
    const courseDate = getLocalDateForDay(targetWeekCode, course.dayOfWeek);
    if (teacher.stayStartDate && courseDate < teacher.stayStartDate) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist am ${courseDate} noch nicht im Haus (Aufenthaltszeitraum: ${teacher.stayStartDate} bis ${teacher.stayEndDate || 'offen'}).`
      });
    } else if (teacher.stayEndDate && courseDate > teacher.stayEndDate) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist am ${courseDate} nicht mehr im Haus (Aufenthaltszeitraum endete am ${teacher.stayEndDate}).`
      });
    }
  }

  // Complete exclusion for Satyam (Sevaka), but NOT Guest Teacher Sathyam Bad Meinberg
  if (teacherNameLower.includes('satyam') && !teacherNameLower.includes('meinberg')) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} ist komplett herausgenommen und darf für keine Stunden oder Dienste eingeteilt werden.`
    });
  }

  // Teresa: Kann aktuell einmal wöchentlich für das Om Namo Narayanaya eingeteilt werden; ansonsten für nichts
  if (teacherNameLower.includes('teresa')) {
    if (!isOnnForSevaka) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} kann aktuell ausschließlich einmal wöchentlich für das Om Namo Narayanaya eingeteilt werden (nicht für andere Stunden oder Dienste).`
      });
    }
  }

  // Harishakti, Ulrich und Adam sind nicht mehr Teil des Teams und können nicht mehr unterrichten
  if (teacherNameLower.includes('harishakti') || teacherNameLower.includes('ulrich') || teacherNameLower.includes('adam')) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} ist nicht mehr Teil des Teams und kann nicht mehr unterrichten (spielt in der Wochenplanung keine Rolle mehr).`
    });
  }

  // Qualifications for Karma-Yogis and Guest Teachers
  if (teacher.roleType === 'karma_yogi' || teacher.roleType === 'guest_teacher') {
    if (isYogaClassForSevaka && teacher.isYogaTeacher === false) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist nicht für das Unterrichten von Yogastunden eingeteilt.`
      });
    }
    if (isMeditationForSevaka && teacher.rules.canLeadMeditation === false) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist nicht für das Anleiten von geführten Meditationen eingetragen.`
      });
    }
    if (isSatsangForSevaka && teacher.rules.canLeadSatsang === false) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist nicht für das Leiten von Satsangs eingetragen.`
      });
    }
  }

  // KW 1 / 2027-01-02..08 Spezialregeln für Dirk Roth und Monika Adele Camara
  if (teacherNameLower.includes('dirk roth')) {
    if (!isYogaClassForSevaka) {
      conflicts.push({
        type: 'hard',
        message: `Dirk Roth ist vom 02.01. bis 08.01.2027 ausschließlich für täglich eine Yogastunde vorgesehen.`
      });
    }
  }
  if (teacherNameLower.includes('camara')) {
    const isCamaraJan2027Window =
      targetWeekCode === '2027-W01' ||
      (teacher.stayStartDate === '2027-01-03' && teacher.stayEndDate === '2027-01-07');
    if (isCamaraJan2027Window) {
      if (!isYogaClassForSevaka) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} ist vom 03.01. bis 07.01.2027 ausschließlich für Yogastunden (Anfänger, Rücken- oder yogatherapeutische Stunden) vorgesehen.`
        });
      } else if (courseNameLower.includes('mittelstufe')) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} unterrichtet keine Mittelstufen-Yogastunden – bitte nur für Anfänger-, Rücken- oder yogatherapeutische Stunden einteilen.`
        });
      }
    }
  }

  if (isOnnForSevaka && teacher.rules.canLeadOnn === false) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} ist nicht für das Leiten von Om Namo Narayanaya eingetragen.`
    });
  }

  const otherSevakaAssignments = allCourses.filter(
    c => c.teacherId === teacher.id && c.id !== course.id
  );

  // Chandrashekara rule: ONN is only allowed if he does NOT teach fortgeschrittenes Pranayama that week
  if (isOnnForSevaka && teacherNameLower.includes('chandrashekara')) {
    const hasPranayamaInWeek = otherSevakaAssignments.some(c => c.name.toLowerCase().includes('pranayama') || c.style.toLowerCase().includes('pranayama'));
    if (hasPranayamaInWeek) {
      conflicts.push({
        type: 'hard',
        message: `Chandrashekara darf nur für Om Namo Narayana eingeteilt werden, wenn er in der Woche nicht fortgeschrittenes Pranayama unterrichtet.`
      });
    }
  }

  const getWeeklyCounts = () => {
    let yogaCount = isYogaClassForSevaka ? 1 : 0;
    let meditationCount = isMeditationForSevaka ? 1 : 0;
    let satsangCount = isSatsangForSevaka ? 1 : 0;
    let onnCount = isOnnForSevaka ? 1 : 0;

    otherSevakaAssignments.forEach(c => {
      const cName = c.name.toLowerCase();
      const cStyle = c.style.toLowerCase();
      const cIsOnn = cName.includes('om namo') || cName.includes('narayanaya');
      const cIsMed = (cName.includes('meditation') || cName.includes('medi.') || (cStyle.includes('meditation') && !cIsOnn)) && !cName.includes('satsang') && !cIsOnn;
      const cIsSat = cName.includes('satsang') && !cName.includes('einführung') && !cName.includes('einfuehrung');
      const cIsSatEinf = cName.includes('satsang') && (cName.includes('einführung') || cName.includes('einfuehrung'));
      const cIsEntspannung = cStyle.includes('entspannung') || cName.includes('entspannung');
      const cIsSonstiges = cStyle.includes('sonstiges') || cName.includes('hausführung') || cName.includes('hausfuehrung');
      const cIsPran = cName.includes('pranayama') || cStyle.includes('pranayama');

      if (!cIsMed && !cIsSat && !cIsSatEinf && !cIsOnn && !cIsEntspannung && !cIsSonstiges && !cIsPran) {
        yogaCount++;
      } else if (cIsMed) {
        meditationCount++;
      } else if (cIsSat) {
        satsangCount++;
      } else if (cIsOnn) {
        onnCount++;
      }
    });

    return { yogaCount, meditationCount, satsangCount, onnCount };
  };

  const counts = getWeeklyCounts();

  // Look up teacher rules dynamically from wochenplanRules.teachers
  const teacherKey = findRuleTeacherKey(teacher.name);
  const tRules = teacherKey ? (wochenplanRules.teachers as any)[teacherKey] : null;

  // 1. Check availability / Free days (Hard)
  const courseStart = timeToMinutes(course.startTime);
  const courseEnd = timeToMinutes(course.endTime);
  const isNarayaniInW47 = teacherNameLower.includes('narayani') && targetWeekCode === '2026-W47';
  const daySlots = isNarayaniInW47 && course.dayOfWeek === 6
    ? [{ day: 6, start: '06:00', end: '22:00' }]
    : teacher.rules.availability.filter(slot => slot.day === course.dayOfWeek);
  
  const fitsAvailability = daySlots.some(slot => {
    const availStart = timeToMinutes(slot.start);
    const availEnd = timeToMinutes(slot.end);
    return courseStart >= availStart && courseEnd <= availEnd;
  });

  if (isNarayaniInW47) {
    if (course.dayOfWeek === 0 && courseStart >= timeToMinutes('12:00')) {
      conflicts.push({
        type: 'hard',
        message: `Narayani macht in KW 47 am Montag ihren freien Tag und kann daher am Sonntag ab Nachmittag (ab 12:00 Uhr) für keine Slots eingeteilt werden.`
      });
    } else if (course.dayOfWeek === 2 && courseStart < timeToMinutes('15:00')) {
      conflicts.push({
        type: 'hard',
        message: `Narayani macht in KW 47 am Montag ihren freien Tag und kann daher am Dienstag bis 15:00 Uhr für keine Slots eingeteilt werden.`
      });
    }
  }

  // Check date-bounded temporary availability restrictions from wochenplan_rules.json
  if (targetWeekCode && tRules?.temporaryAvailabilityRestrictions?.length > 0) {
    const courseDate = getLocalDateForDay(targetWeekCode, course.dayOfWeek);
    for (const rest of tRules.temporaryAvailabilityRestrictions) {
      if (rest.allowed !== false) continue;
      if (rest.day !== course.dayOfWeek) continue;
      if (rest.startDate && courseDate < rest.startDate) continue;
      if (rest.endDate && courseDate > rest.endDate) continue;

      let blocked = false;
      if (rest.timeBefore && courseStart < timeToMinutes(rest.timeBefore)) {
        blocked = true;
      } else if (rest.timeAfter && courseEnd > timeToMinutes(rest.timeAfter)) {
        blocked = true;
      } else if ((rest.timeFrom && rest.timeTo) || (rest.start && rest.end)) {
        const fromMins = timeToMinutes(rest.timeFrom || rest.start);
        const toMins = timeToMinutes(rest.timeTo || rest.end);
        if (courseStart < toMins && courseEnd > fromMins) {
          blocked = true;
        }
      } else if (!rest.timeBefore && !rest.timeAfter && !rest.timeFrom && !rest.start) {
        blocked = true;
      }

      if (blocked) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} ist am ${getDayName(course.dayOfWeek)} (${courseDate}) zur Kurszeit (${course.startTime} - ${course.endTime}) nicht einplanbar (${rest.note || 'Zeitraum-Einschränkung'}).`
        });
      }
    }
  }

  if (!fitsAvailability) {
    const isWalk = courseNameLower.includes('spaziergang');
    const isPranava = teacherNameLower.includes('pranava');
    const isNarayaniSundayOnn = isOnnForSevaka && teacherNameLower.includes('narayani') && course.dayOfWeek === 0 && targetWeekCode !== '2026-W47';
    const isNarayaniSundayPranayama = isPranayamaForSevaka && teacherNameLower.includes('narayani') && course.dayOfWeek === 0 && course.startTime === '06:00';
    const isNarayaniW48Override =
      targetWeekCode === '2026-W48' &&
      teacherNameLower.includes('narayani') &&
      ((course.dayOfWeek === 5 && course.name === 'Satsang' && course.startTime === '20:00') ||
       (course.dayOfWeek === 0 && course.startTime === '16:30' && courseNameLower.includes('mittelstufe')));
    if (!(isWalk && isPranava) && !isNarayaniSundayOnn && !isNarayaniSundayPranayama && !isNarayaniW48Override) {
      if (teacherNameLower.includes('chandrashekara') && course.dayOfWeek === 2 && courseStart >= timeToMinutes('12:00') && courseStart < timeToMinutes('18:30')) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} kann dienstags nachmittags laut Regeln nicht eingeplant werden.`
        });
      } else {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} ist am ${getDayName(course.dayOfWeek)} zur Kurszeit (${course.startTime} - ${course.endTime}) laut Regeln/Freitagen nicht verfügbar.`
        });
      }
    }
  } else if (teacherNameLower.includes('chandrashekara') && course.dayOfWeek === 2) {
    if (courseStart >= timeToMinutes('12:00') && courseStart < timeToMinutes('18:30')) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} kann dienstags nachmittags laut Regeln nicht eingeplant werden.`
      });
    }
  }

  // 2. Check Overlapping Classes (Hard)
  const otherAssignments = allCourses.filter(c => {
    if (c.id === course.id || c.dayOfWeek !== course.dayOfWeek) return false;
    if (c.teacherId) {
      const ids = c.teacherId.split(',').map(s => s.trim());
      if (ids.includes(teacher.id)) return true;
    }
    if (c.additionalVisibilityTeacherIds && c.additionalVisibilityTeacherIds.includes(teacher.id)) {
      return true;
    }
    return false;
  });

  const hasOverlap = otherAssignments.some(other => {
    if (!isOverlapping(course.startTime, course.endTime, other.startTime, other.endTime)) {
      return false;
    }
    // Check harmony between Schulung in Tripura and Mittelstufe in Tripura
    const cIsSchulungTripura = (course.name.toLowerCase().includes('schulung') || course.style?.toLowerCase().includes('schulung')) && course.roomId === 'room-5';
    const oIsSchulungTripura = (other.name.toLowerCase().includes('schulung') || other.style?.toLowerCase().includes('schulung')) && other.roomId === 'room-5';
    const cIsMittelstufeTripura = course.name.toLowerCase().includes('mittelstufe') && course.roomId === 'room-5';
    const oIsMittelstufeTripura = other.name.toLowerCase().includes('mittelstufe') && other.roomId === 'room-5';

    if ((cIsSchulungTripura && oIsMittelstufeTripura) || (oIsSchulungTripura && cIsMittelstufeTripura)) {
      // In harmony: Mittelstufenstunde in Tripura is part of the Schulung in Tripura!
      return false;
    }

    // Check harmony for Tag der offenen Tür 10:00-18:00 stations ("nicht während der Yogastunden")
    const cIsOpenDayStation = course.name.toLowerCase().includes('nicht während der yogastunden') || ['rezeption', 'infopoint', 'yoga-shop', 'room-10', 'room-11'].includes((course.roomId || '').toLowerCase()) || (course.startTime === '10:00' && course.endTime === '18:00');
    const oIsOpenDayStation = other.name.toLowerCase().includes('nicht während der yogastunden') || ['rezeption', 'infopoint', 'yoga-shop', 'room-10', 'room-11'].includes((other.roomId || '').toLowerCase()) || (other.startTime === '10:00' && other.endTime === '18:00');
    if ((cIsOpenDayStation && !oIsOpenDayStation) || (oIsOpenDayStation && !cIsOpenDayStation)) {
      return false;
    }

    return true;
  });

  if (hasOverlap) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} hat zur gleichen Zeit bereits eine andere Klasse zugeteilt.`
    });
  }

  // 2b. Check Yogalehrer-Ausbildung (YLA) Overlap (Hard)
  const ylaConflict = getYlaConflictForTeacher(
    teacher.name,
    course.dayOfWeek,
    course.startTime,
    course.endTime,
    targetWeekCode,
    course.name
  );
  if (ylaConflict) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} ist zeitgleich in der Yogalehrer-Ausbildung (YLA ${ylaConflict.weekNumber}. Woche: „${ylaConflict.shortTitle || ylaConflict.slotLabel}“ von ${ylaConflict.timeRange}) eingeteilt und steht nicht zur Verfügung.`
    });
  }

  // 2c. Check Active Seminar / 2-Year YLA Slot Overlap (Hard)
  const seminarConflict = getSeminarConflictForTeacher(
    teacher.name,
    course.dayOfWeek,
    course.startTime,
    course.endTime,
    targetWeekCode,
    course.name,
    teacher.id
  );
  if (seminarConflict) {
    if (seminarConflict.isSharedSatsangVortrag && course.name === 'Satsang' && course.startTime === '07:00') {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist im Seminar „${seminarConflict.seminarShortTitle}“ für „${seminarConflict.slotTitle}“ (${seminarConflict.timeRange}) eingeteilt (bleibt dort für die Ausbildungsgruppe/Vortrag stehen, leitet aber nicht den allgemeinen Wochenplan-Satsang um 7:00 Uhr).`
      });
    } else {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} ist zeitgleich im Seminar „${seminarConflict.seminarShortTitle}“ („${seminarConflict.slotTitle}“ von ${seminarConflict.timeRange}) eingeteilt und steht im Wochenplan nicht zur Verfügung.`
      });
    }
  }


  // 3. Pranayama constraints
  const isPranayama = courseNameLower.includes('pranayama') || courseStyleLower.includes('pranayama');
  if (isPranayama) {
    if (targetWeekCode) {
      const courseDate = getLocalDateForDay(targetWeekCode, course.dayOfWeek);
      if (isDateInYlaRange(courseDate)) {
        conflicts.push({
          type: 'hard',
          message: `Im Zeitraum der 4-wöchigen Yogalehrerausbildung (${courseDate}) finden keine Pranayama-Stunden statt.`
        });
      }
    }

    const allowed = wochenplanRules.pranayama.allowed;
    const isAllowed = allowed.some((a: string) => teacherNameLower.includes(a));
    if (!isAllowed) {
      conflicts.push({
        type: 'hard',
        message: `Pranayama darf nur von ${allowed.join(', ').toUpperCase()} unterrichtet werden.`
      });
    }

    if (course.dayOfWeek === 6) {
      const satAllowed = (wochenplanRules.pranayama as any)?.saturday?.allowed || ['karuna', 'chandrashekara', 'abha'];
      if (!satAllowed.some((a: string) => teacherNameLower.includes(a))) {
        conflicts.push({
          type: 'hard',
          message: `Samstags dürfen für das fortgeschrittene Pranayama nur ${satAllowed.join(', ').toUpperCase()} eingeteilt werden (Narayani und burnie unterrichten nur sonntags Pranayama).`
        });
      }
    }

    // 3.5 Pranayama Sunday Rule (only burnie, narayani, abha; burnie primary if available)
    if (course.dayOfWeek === 0) {
      const sunAllowed = (wochenplanRules.pranayama as any)?.sunday?.allowed || ['burnie', 'narayani', 'abha'];
      if (!sunAllowed.some((a: string) => teacherNameLower.includes(a))) {
        conflicts.push({
          type: 'hard',
          message: `Sonntags dürfen für das fortgeschrittene Pranayama nur ${sunAllowed.join(', ').toUpperCase()} eingeteilt werden (Karuna und Chandrashekara kommen nur für samstags in Frage).`
        });
      }
      const isBurnieAbsent = isTeacherAbsent('burnie', course.dayOfWeek, targetWeekCode, absences);
      if (!isBurnieAbsent) {
        if (!teacherNameLower.includes('burnie')) {
          conflicts.push({
            type: 'hard',
            message: `burnie steht am Sonntag zur Verfügung und muss für Pranayama eingeteilt werden.`
          });
        }
      }
    }

    // 3.6 Chandrashekara Pranayama & ONN mutual exclusion:
    if (teacherNameLower.includes('chandrashekara')) {
      const hasOnnInWeek = otherSevakaAssignments.some(c => c.name.toLowerCase().includes('om namo') || c.name.toLowerCase().includes('narayanaya'));
      if (hasOnnInWeek) {
        conflicts.push({
          type: 'hard',
          message: `Chandrashekara darf in einer Woche, in der er Om Namo Narayana leitet, nicht für fortgeschrittenes Pranayama eingeteilt werden.`
        });
      }
    }
  }

  // 4. Satsang Einführung rule
  const isSatsangEinfuehrung = courseNameLower.includes('satsang einführung') || courseNameLower.includes('satsang-einführung') || courseNameLower.includes('satsangeinführung');
  if (isSatsangEinfuehrung) {
    const generalAllowed = wochenplanRules.satsangEinfuehrung.allowed;
    const isGeneralAllowed = generalAllowed.some((a: string) => teacherNameLower.includes(a));
    if (!isGeneralAllowed) {
      conflicts.push({
        type: 'hard',
        message: `Die Satsang Einführung darf nur von ${generalAllowed.join(', ').toUpperCase()} geleitet werden.`
      });
    }

    if (course.dayOfWeek === 5) {
      const primary = wochenplanRules.satsangEinfuehrung.friday;
      const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences);
      if (!teacherNameLower.includes(primary) && !isPrimaryAbsent) {
        conflicts.push({
          type: 'hard',
          message: `Freitags darf die Satsang Einführung nur von ${primary.toUpperCase()} geleitet werden.`
        });
      }
    } else if (course.dayOfWeek === 0) {
      const allowed = wochenplanRules.satsangEinfuehrung.sunday;
      const isAllowed = allowed.some((a: string) => teacherNameLower.includes(a));
      if (!isAllowed) {
        conflicts.push({
          type: 'hard',
          message: `Sonntags darf die Satsang Einführung nur von ${allowed.join(', ').toUpperCase()} geleitet werden.`
        });
      }
    }
  }

  // 5. Satsang rules
  const isSatsangCourse = course.name === 'Satsang';
  if (isSatsangCourse) {
    const forbiddenForSatsang = wochenplanRules.satsang.forbidden;
    const isForbidden = forbiddenForSatsang.some((name: string) => teacherNameLower.includes(name));
    if (isForbidden) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} darf laut Satsang-Regeln nie für einen Satsang eingeteilt werden.`
      });
    }

    if (course.dayOfWeek === 2 && course.startTime === '20:00') {
      conflicts.push({
        type: 'hard',
        message: `Dienstagabends gibt es nie einen Satsang.`
      });
    }

    if (course.startTime === '07:00') {
      if (
        targetWeekCode === '2026-W47' &&
        (course.dayOfWeek === 6 || course.dayOfWeek === 0) &&
        (teacherNameLower.includes('anjali') || teacherNameLower.includes('karuna'))
      ) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} soll in KW 47 am Samstag- und Sonntagmorgen nicht für den 7:00-Uhr-Satsang eingeteilt werden.`
        });
      }
      const courseDate = targetWeekCode ? getLocalDateForDay(targetWeekCode, course.dayOfWeek) : '';
      const inYla = isDateInYlaRange(courseDate);
      if (!inYla) {
        const allowedMorningSatsang = wochenplanRules.satsang.morningAllowed;
        const isAllowedMorning = allowedMorningSatsang.some((name: string) => teacherNameLower.includes(name));
        if (!isAllowedMorning) {
          conflicts.push({
            type: 'hard',
            message: `${teacher.name} darf morgens keinen Satsang leiten. Nur ${allowedMorningSatsang.join(', ').toUpperCase()} sind dafür eingeteilt.`
          });
        } else {
          const canDoTwo = wochenplanRules.satsang.morningMaxTwo.some((name: string) => teacherNameLower.includes(name));
          const maxMorningSatsangs = canDoTwo ? 2 : 1;
          const otherMorningSatsangs = otherSevakaAssignments.filter(c => c.name === 'Satsang' && c.startTime === '07:00');
          if (otherMorningSatsangs.length >= maxMorningSatsangs) {
            conflicts.push({
              type: 'hard',
              message: `${teacher.name} darf maximal ${maxMorningSatsangs} mal pro Woche für einen Satsang am Morgen eingeteilt werden.`
            });
          }
        }
      }
    }

    if (course.startTime === '20:00') {
      if ([3, 4, 5, 6, 0].includes(course.dayOfWeek)) {
        const primary = wochenplanRules.satsang.evening.wedSun.primary;
        const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
        if (!teacherNameLower.includes(primary)) {
          if (!isPrimaryAbsent) {
            conflicts.push({
              type: 'hard',
              message: `${primary.toUpperCase()} leitet mittwochs bis sonntags den Abend-Satsang. Nur wenn sie laut sevafrei-Kalender nicht kann, werden andere eingeteilt.`
            });
          } else {
            const backups = wochenplanRules.satsang.evening.wedSun.backups;
            const isBackup = backups.some((name: string) => teacherNameLower.includes(name));
            if (!isBackup) {
              conflicts.push({
                type: 'hard',
                message: `${teacher.name} darf ${primary.toUpperCase()}s Abend-Satsang nicht vertreten. Nur ${backups.join(', ').toUpperCase()} sind als Vertretung erlaubt.`
              });
            }
          }
        }
      }

      if (course.dayOfWeek === 1) {
        const primary = wochenplanRules.satsang.evening.mon.primary;
        const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
        if (!teacherNameLower.includes(primary)) {
          if (!isPrimaryAbsent) {
            conflicts.push({
              type: 'hard',
              message: `${primary.toUpperCase()} leitet montags den Abend-Satsang. Nur wenn sie laut sevafrei-Kalender nicht kann, werden andere eingeteilt.`
            });
          } else {
            const backups = wochenplanRules.satsang.evening.mon.backups;
            const isBackup = backups.some((name: string) => teacherNameLower.includes(name));
            if (!isBackup) {
              conflicts.push({
                type: 'hard',
                message: `${teacher.name} darf ${primary.toUpperCase()}s Abend-Satsang nicht vertreten. Nur ${backups.join(', ').toUpperCase()} sind als Vertretung erlaubt.`
              });
            }
          }
        }
      }
    }
  }

  // 6. Meditation daily primary
  if (isMeditationForSevaka && course.startTime === '07:00') {
    const primaryName = (wochenplanRules.meditation.dailyPrimary as any)[course.dayOfWeek];
    if (primaryName) {
      const isPrimaryAbsent = isTeacherAbsent(primaryName, course.dayOfWeek, targetWeekCode, absences);
      const primaryTeacher = teachers?.find(t => findRuleTeacherKey(t.name) === primaryName || t.name.toLowerCase().trim() === primaryName);
      let isPrimaryAvailable = !isPrimaryAbsent;
      if (primaryTeacher && isPrimaryAvailable) {
        const cStart = timeToMinutes(course.startTime);
        const cEnd = timeToMinutes(course.endTime);
        const dSlots = primaryTeacher.rules.availability.filter(s => s.day === course.dayOfWeek);
        const fits = dSlots.some(s => cStart >= timeToMinutes(s.start) && cEnd <= timeToMinutes(s.end));
        if (!fits) isPrimaryAvailable = false;

        // Prevent deadlock if primary already has a parallel slot or reached maxMeditationPerWeek
        if (isPrimaryAvailable) {
          const primaryOtherCourses = allCourses.filter(c => c.teacherId === primaryTeacher.id && c.id !== course.id);
          const hasParallel = primaryOtherCourses.some(c => c.dayOfWeek === course.dayOfWeek && isOverlapping(c.startTime, c.endTime, course.startTime, course.endTime));
          if (hasParallel) isPrimaryAvailable = false;
          const pRulesKey = findRuleTeacherKey(primaryTeacher.name);
          const pRules = pRulesKey ? (wochenplanRules.teachers as any)[pRulesKey] : null;
          const maxMed = pRules?.maxMeditationPerWeek ?? primaryTeacher.rules.maxMeditationPerWeek;
          if (maxMed !== undefined && maxMed !== null) {
            const currentMedCount = primaryOtherCourses.filter(c => {
              const cn = c.name.toLowerCase();
              const cs = c.style.toLowerCase();
              const onn = cn.includes('om namo') || cn.includes('narayanaya');
              return (cn.includes('meditation') || cn.includes('medi.') || (cs.includes('meditation') && !onn)) && !cn.includes('satsang') && !onn;
            }).length;
            if (currentMedCount >= maxMed) isPrimaryAvailable = false;
          }
        }
      }
      if (isPrimaryAvailable && findRuleTeacherKey(teacher.name) !== primaryName && teacherNameLower !== primaryName) {
        conflicts.push({
          type: 'hard',
          message: `Die geführte Meditation am ${getDayName(course.dayOfWeek)} darf nur von ${primaryName.toUpperCase()} geleitet werden (es sei denn, ${primaryName.toUpperCase()} ist laut sevafrei-Kalender/Regeln abwesend).`
        });
      }
    }
  }

  // Helper: Prüft, ob Chandrashekara für die Freitag 16:30 Mittelstufe Ankommensstunde verfügbar ist
  const isChandrashekaraAvailableForFridayMittelstufe = (
    fridayCourse: Course,
    coursesList: Course[]
  ): boolean => {
    const chandraAbsent = isTeacherAbsent('chandrashekara', 5, targetWeekCode, absences);
    if (chandraAbsent) return false;
    const chandraYla = targetWeekCode
      ? !!getYlaConflictForTeacher('chandrashekara', 5, fridayCourse.startTime, fridayCourse.endTime, targetWeekCode, 'Mittelstufe Ankommensstunde')
      : false;
    const chandraSem = targetWeekCode
      ? !!getSeminarConflictForTeacher('chandrashekara', 5, fridayCourse.startTime, fridayCourse.endTime, targetWeekCode, 'Mittelstufe Ankommensstunde')
      : false;
    if (chandraYla || chandraSem) return false;

    const chandraTeacher = teachers?.find(
      t => findRuleTeacherKey(t.name) === 'chandrashekara' || t.name.toLowerCase().includes('chandrashekara')
    );
    if (chandraTeacher) {
      const otherChandraCourses = coursesList.filter(
        c =>
          c.teacherId === chandraTeacher.id &&
          !(c.dayOfWeek === 5 && c.startTime === '16:30' && c.name.toLowerCase().includes('mittelstufe'))
      );
      const hasParallelOnFriday = otherChandraCourses.some(
        c => c.dayOfWeek === 5 && isOverlapping(c.startTime, c.endTime, fridayCourse.startTime, fridayCourse.endTime)
      );
      if (hasParallelOnFriday) return false;
      const hasOtherFridayYoga = otherChandraCourses.some(c => {
        if (c.dayOfWeek !== 5) return false;
        const cn = c.name.toLowerCase();
        const cs = c.style.toLowerCase();
        return !cn.includes('meditation') && !cn.includes('satsang') && !cn.includes('om namo') && !cn.includes('narayanaya') && !cs.includes('entspannung') && !cn.includes('spaziergang') && !cs.includes('sonstiges') && !cn.includes('hausführung') && !cn.includes('pranayama');
      });
      if (hasOtherFridayYoga) return false;
    }
    return true;
  };

  // 7. Freitag & Sonntag 16:30 Ankommensstunden-Regeln:
  // - Freitag 16:30: Karuna ist fest für die Anfänger Ankommensstunde hinterlegt,
  //   AUSSER Chandrashekara steht nicht für die Mittelstufe zur Verfügung (er gibt nur Mittelstufen) -> dann übernimmt Karuna die Mittelstufe.
  // - Sonntag 16:30: Karuna leitet die Mittelstufe Ankommensstunde (Backups: Anjali -> Narayani).
  const isFridayAnfaengerAnkommen =
    course.dayOfWeek === 5 &&
    course.startTime === '16:30' &&
    courseNameLower.includes('anfänger');
  if (isFridayAnfaengerAnkommen) {
    const chandraAvail = isChandrashekaraAvailableForFridayMittelstufe(course, allCourses);
    const primary = (wochenplanRules.yoga as any).fridayAnfaengerAnkommen?.primary || 'karuna';
    const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
    if (chandraAvail && !isPrimaryAbsent && !teacherNameLower.includes(primary)) {
      conflicts.push({
        type: 'soft',
        message: `${primary.toUpperCase()} ist freitags um 16:30 Uhr fest für die Anfänger Ankommensstunde vorgesehen (da Chandrashekara für die Mittelstufe verfügbar ist).`
      });
    }
  }

  const isFridayMittelstufeAnkommen =
    course.dayOfWeek === 5 &&
    course.startTime === '16:30' &&
    courseNameLower.includes('mittelstufe');
  if (isFridayMittelstufeAnkommen) {
    const chandraAvail = isChandrashekaraAvailableForFridayMittelstufe(course, allCourses);
    if (!chandraAvail) {
      const fallbackPrimary = (wochenplanRules.yoga as any).fridayMittelstufeAnkommen?.fallbackWhenPrimaryUnavailable || 'karuna';
      const hasFallbackYla = targetWeekCode ? !!getYlaConflictForTeacher(fallbackPrimary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
      const hasFallbackSem = targetWeekCode ? !!getSeminarConflictForTeacher(fallbackPrimary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
      const isFallbackAbsent = isTeacherAbsent(fallbackPrimary, course.dayOfWeek, targetWeekCode, absences) || hasFallbackYla || hasFallbackSem;
      if (!isFallbackAbsent && !teacherNameLower.includes(fallbackPrimary)) {
        conflicts.push({
          type: 'hard',
          message: `Da Chandrashekara freitags um 16:30 Uhr nicht für die Mittelstufe verfügbar ist, muss ${fallbackPrimary.toUpperCase()} die Mittelstufe Ankommensstunde leiten.`
        });
      }
    }
  }

  const isSundayMittelstufeAnkommen =
    course.dayOfWeek === 0 &&
    course.startTime === '16:30' &&
    courseNameLower.includes('mittelstufe');
  if (isSundayMittelstufeAnkommen) {
    const primary = wochenplanRules.yoga.sundayMittelstufeAnkommen.primary;
    const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
    if (!isPrimaryAbsent) {
      if (!teacherNameLower.includes(primary)) {
        conflicts.push({
          type: 'hard',
          message: `${primary.toUpperCase()} muss die Mittelstufe Ankommensstunde am Sonntag leiten, da sie laut sevafrei-Kalender verfügbar ist.`
        });
      }
    } else {
      const backups = wochenplanRules.yoga.sundayMittelstufeAnkommen.backups;
      let assignedBackup = null;
      for (const backupName of backups) {
        const hasBackupYla = targetWeekCode ? !!getYlaConflictForTeacher(backupName, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const hasBackupSem = targetWeekCode ? !!getSeminarConflictForTeacher(backupName, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
        const isBackupAbsent = isTeacherAbsent(backupName, course.dayOfWeek, targetWeekCode, absences) || hasBackupYla || hasBackupSem;
        if (!isBackupAbsent) {
          const backupTeacher = teachers?.find(t => findRuleTeacherKey(t.name) === backupName || t.name.toLowerCase().includes(backupName));
          let canBackupTakeSlot = true;
          if (backupTeacher) {
            const bOther = allCourses.filter(c => c.teacherId === backupTeacher.id && c.id !== course.id);
            const hasParallel = bOther.some(c => c.dayOfWeek === course.dayOfWeek && isOverlapping(c.startTime, c.endTime, course.startTime, course.endTime));
            const bKey = findRuleTeacherKey(backupTeacher.name);
            const bRules = bKey ? (wochenplanRules.teachers as any)[bKey] : null;
            const bYogaCourses = bOther.filter(c => {
              const cn = c.name.toLowerCase();
              const cs = c.style.toLowerCase();
              return !cn.includes('meditation') && !cn.includes('satsang') && !cn.includes('om namo') && !cn.includes('narayanaya') && !cs.includes('entspannung') && !cn.includes('spaziergang') && !cs.includes('sonstiges') && !cn.includes('hausführung') && !cn.includes('pranayama');
            });
            const hasSameDayYoga = bYogaCourses.some(c => c.dayOfWeek === course.dayOfWeek);
            const maxYoga = bRules?.maxYogaClassesPerWeek ?? backupTeacher.rules.maxYogaClassesPerWeek;
            if (hasParallel || hasSameDayYoga || (maxYoga && bYogaCourses.length >= maxYoga)) {
              canBackupTakeSlot = false;
            }
          }
          if (canBackupTakeSlot) {
            assignedBackup = backupName;
            break;
          }
        }
      }
      if (assignedBackup && !teacherNameLower.includes(assignedBackup)) {
        conflicts.push({
          type: 'hard',
          message: `Da ${primary.toUpperCase()} abwesend/in YLA ist, muss ${assignedBackup.toUpperCase()} die Mittelstufe Ankommensstunde am Sonntag leiten.`
        });
      }
    }
  }

  // 8. Friday 09:15 Anfängerstunde
  const isFridayMorningAnfaenger = course.dayOfWeek === 5 &&
                                   course.startTime === '09:15' &&
                                   courseNameLower.includes('anfänger');
  if (isFridayMorningAnfaenger) {
    const primary = wochenplanRules.yoga.fridayMorningAnfaenger.primary;
    const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences);
    if (!isPrimaryAbsent) {
      if (!teacherNameLower.includes(primary)) {
        conflicts.push({
          type: 'hard',
          message: `${primary.toUpperCase()} muss die Anfängerstunde am Freitag um 09:15 Uhr leiten, da sie verfügbar ist.`
        });
      }
    } else if (wochenplanRules.yoga.fridayMorningAnfaenger.backup) {
      const backup = wochenplanRules.yoga.fridayMorningAnfaenger.backup;
      const isBackupAbsent = isTeacherAbsent(backup, course.dayOfWeek, targetWeekCode, absences);
      if (!isBackupAbsent && !teacherNameLower.includes(backup)) {
        conflicts.push({
          type: 'hard',
          message: `Da ${primary.toUpperCase()} abwesend ist, muss ${backup.toUpperCase()} die Anfängerstunde am Freitag um 09:15 Uhr leiten.`
        });
      }
    }
  }

  // 8.1 Saturday 09:15 Mittelstufe (Karuna erste Wahl)
  const isSaturdayMorningMittelstufe = course.dayOfWeek === 6 &&
                                       course.startTime === '09:15' &&
                                       courseNameLower.includes('mittelstufe');
  if (isSaturdayMorningMittelstufe) {
    const primary = (wochenplanRules.yoga as any).saturdayMorningMittelstufe?.primary || 'karuna';
    const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
    if (!isPrimaryAbsent) {
      if (!teacherNameLower.includes(primary)) {
        conflicts.push({
          type: 'soft',
          message: `${primary.toUpperCase()} ist die erste Wahl für die Mittelstufe am Samstag um 09:15 Uhr, da sie laut sevafrei-Kalender verfügbar ist.`
        });
      }
    }
  }

  // 8.2 Tuesday 09:15 Anfängerstunde (Karuna erste Wahl)
  const isTuesdayMorningAnfaenger = course.dayOfWeek === 2 &&
                                    course.startTime === '09:15' &&
                                    courseNameLower.includes('anfänger');
  if (isTuesdayMorningAnfaenger) {
    const primary = (wochenplanRules.yoga as any).tuesdayMorningAnfaenger?.primary || 'karuna';
    const hasPrimaryYla = targetWeekCode ? !!getYlaConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const hasPrimarySem = targetWeekCode ? !!getSeminarConflictForTeacher(primary, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name) : false;
    const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences) || hasPrimaryYla || hasPrimarySem;
    if (!isPrimaryAbsent) {
      if (!teacherNameLower.includes(primary)) {
        conflicts.push({
          type: 'soft',
          message: `${primary.toUpperCase()} ist die erste Wahl für die Anfängerstunde am Dienstag um 09:15 Uhr, da sie laut sevafrei-Kalender verfügbar ist.`
        });
      }
    }
  }

  // 8.5 Hausführung rules
  const isHausfuehrung = courseNameLower.includes('hausführung') || courseNameLower.includes('hausfuehrung');
  if (isHausfuehrung && course.dayOfWeek !== 6) {
    const otherHausfuehrung = otherSevakaAssignments.some(
      c => c.name.toLowerCase().includes('hausführung') || c.name.toLowerCase().includes('hausfuehrung')
    );
    if (otherHausfuehrung) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} darf maximal einmal pro Woche für eine Hausführung eingeteilt werden.`
      });
    }

    const rules = (wochenplanRules as any).hausfuehrung;
    if (rules) {
      const isAllowed = rules.allowed.some((a: string) => teacherNameLower.includes(a));
      if (!isAllowed) {
        conflicts.push({
          type: 'hard',
          message: `Für die Hausführung dürfen nur ${rules.allowed.join(', ').toUpperCase()} eingeteilt werden.`
        });
      }

      if (course.dayOfWeek === 5) { // Freitag
        const primary = rules.friday.primary;
        const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences);
        if (!isPrimaryAbsent) {
          if (!teacherNameLower.includes(primary)) {
            conflicts.push({
              type: 'hard',
              message: `Freitags muss ${primary.toUpperCase()} die Hausführung übernehmen, da er verfügbar ist.`
            });
          }
        } else if (rules.friday.backup) {
          const backup = rules.friday.backup;
          const isBackupAbsent = isTeacherAbsent(backup, course.dayOfWeek, targetWeekCode, absences);
          if (!isBackupAbsent) {
            if (!teacherNameLower.includes(backup)) {
              conflicts.push({
                type: 'hard',
                message: `Da ${primary.toUpperCase()} abwesend ist, muss ${backup.toUpperCase()} die Hausführung am Freitag übernehmen.`
              });
            }
          }
        }
      } else if (course.dayOfWeek === 0) { // Sonntag
        const fridayTour = allCourses.find(
          c => c.id !== course.id && c.dayOfWeek === 5 && (c.name.toLowerCase().includes('hausführung') || c.name.toLowerCase().includes('hausfuehrung'))
        );
        const fridayTourTeacher = fridayTour?.teacherId ? teachers?.find(t => t.id === fridayTour.teacherId) : null;
        const fridayTourNameLower = fridayTourTeacher?.name.toLowerCase() || '';

        if (targetWeekCode) {
          const weekNum = parseInt(targetWeekCode.split('-W')[1], 10);
          const alts = rules.sunday.alternating;
          
          let availableAlts = [];
          for (const alt of alts) {
            if (!isTeacherAbsent(alt, course.dayOfWeek, targetWeekCode, absences) && (!fridayTourNameLower || !fridayTourNameLower.includes(alt))) {
              availableAlts.push(alt);
            }
          }

          if (availableAlts.length > 0 && alts.length > 0) {
            let turnIndex = weekNum % alts.length;
            let primaryTurn = alts[turnIndex];
            
            let assignedPrimary = null;
            if (availableAlts.includes(primaryTurn)) {
              assignedPrimary = primaryTurn;
            } else if (availableAlts.length > 0) {
              assignedPrimary = availableAlts[0];
            }

            if (assignedPrimary && !teacherNameLower.includes(assignedPrimary)) {
              conflicts.push({
                type: 'hard',
                message: `Sonntags muss abwechselnd ${alts.join(' oder ').toUpperCase()} eingeteilt werden. Für diese Woche ist ${assignedPrimary.toUpperCase()} an der Reihe (und verfügbar).`
              });
            }
          }
        } else {
          const alts = rules.sunday.alternating;
          const isAnyAlt = alts.some((a: string) => teacherNameLower.includes(a));
          if (!isAnyAlt) {
            conflicts.push({
              type: 'hard',
              message: `Sonntags muss ${alts.join(' oder ').toUpperCase()} eingeteilt werden, sofern sie können.`
            });
          }
        }
      }
    }
  }

  // 8.6 Entspannungsangebote (Mon/Wed/Thu 21:10): Only Pranava, Hu, burnie allowed
  const isEveningEntspannung =
    (courseNameLower.includes('entspannung') ||
     courseNameLower.includes('klangreise') ||
     courseNameLower.includes('yogageschichten am kamin') ||
     courseNameLower.includes('peziebälle') ||
     courseNameLower.includes('yoganidra')) &&
    !courseNameLower.includes('spaziergang');
  if (isEveningEntspannung) {
    const allowedEntspannung = (wochenplanRules.entspannungsangebot as any)?.allowed || ['pranava', 'hu', 'burnie'];
    if (!allowedEntspannung.some((a: string) => teacherNameLower.includes(a))) {
      conflicts.push({
        type: 'hard',
        message: `Für die Entspannungsangebote um 21:10 Uhr dürfen ausschließlich ${allowedEntspannung.join(', ').toUpperCase()} eingeteilt werden.`
      });
    } else if (course.dayOfWeek === 1) {
      const isPranavaBlocked = isTeacherAbsent('pranava', 1, targetWeekCode, absences) ||
        (targetWeekCode ? !!getSeminarConflictForTeacher('pranava', 1, course.startTime, course.endTime, targetWeekCode, course.name) : false);
      if (!isPranavaBlocked && !teacherNameLower.includes('pranava')) {
        conflicts.push({
          type: 'hard',
          message: `Das Entspannungsangebot (Klangreise) am Montagabend um 21:10 Uhr wird von Pranava geleitet.`
        });
      }
    } else if (course.dayOfWeek === 3) {
      const isHuAbsent = isTeacherAbsent('hu', 3, targetWeekCode, absences) ||
        (targetWeekCode ? !!getSeminarConflictForTeacher('hu', 3, course.startTime, course.endTime, targetWeekCode, course.name) : false);
      if (!isHuAbsent && !teacherNameLower.includes('hu')) {
        conflicts.push({
          type: 'hard',
          message: `Die Yogageschichten am Kamin am Mittwochabend um 21:10 Uhr werden von Hu geleitet, wenn sie im Einsatz ist.`
        });
      } else if (isHuAbsent && !teacherNameLower.includes('burnie')) {
        conflicts.push({
          type: 'hard',
          message: `Wenn Hu am Mittwochabend nicht zur Verfügung steht, wird stattdessen ein Entspannungsangebot von burnie angeboten.`
        });
      }
    } else if (course.dayOfWeek === 4) {
      const isBurnieBlocked = isTeacherAbsent('burnie', 4, targetWeekCode, absences) ||
        (targetWeekCode ? !!getSeminarConflictForTeacher('burnie', 4, course.startTime, course.endTime, targetWeekCode, course.name) : false);
      if (!isBurnieBlocked && !teacherNameLower.includes('burnie')) {
        conflicts.push({
          type: 'hard',
          message: `Das Entspannungsangebot am Donnerstagabend um 21:10 Uhr (Pezibälle / Yoganidra) wird von burnie geleitet.`
        });
      }
    }
  }

  // 9. Generic limits from JSON
  if (teacher.isYogaTeacher === false && isYogaClassForSevaka) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} gibt keine Yogastunden.`
    });
  }

  if (teacher.rules.canLeadSatsang === false && isSatsangForSevaka) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} leitet nie Satsangs.`
    });
  }

  if (teacher.rules.canLeadSatsangEinfuehrung === false && isSatsangEinfuehrung) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} ist nicht für die Satsang Einführung eingetragen.`
    });
  }

  // Pranava: Geführte Meditation darf nicht an einem Freitag sein; Satsang Einführung max 1x wöchentlich
  if (teacherNameLower.includes('pranava')) {
    if (isMeditationForSevaka && course.dayOfWeek === 5) {
      conflicts.push({
        type: 'hard',
        message: `Pranava soll freitags nicht für die geführte Meditation eingeteilt werden.`
      });
    }
    if (isSatsangEinfuehrung) {
      const otherSatEinf = otherSevakaAssignments.some(
        c => c.name.toLowerCase().includes('satsang einführung') || c.name.toLowerCase().includes('satsang-einführung')
      );
      if (otherSatEinf) {
        conflicts.push({
          type: 'hard',
          message: `Pranava darf maximal einmal wöchentlich für die Satsang Einführung eingeteilt werden.`
        });
      }
    }
  }

  // Nirmaya: Anfänger-Yogastunden nur morgens um 09:15 Uhr an Samstag (6), Montag (1) oder Donnerstag (4)
  if (teacherNameLower.includes('nirmaya') && isYogaClassForSevaka && !isPranayamaForSevaka) {
    const isAllowedNirmayaDay = [6, 1, 4].includes(course.dayOfWeek);
    const isMorning0915 = course.startTime === '09:15';
    const isAnfaenger = courseNameLower.includes('anfänger');
    if (!isAllowedNirmayaDay || !isMorning0915 || !isAnfaenger) {
      conflicts.push({
        type: 'hard',
        message: `Nirmaya gibt ausschließlich Anfänger-Yogastunden morgens um 09:15 Uhr an den Tagen Samstag, Montag oder Donnerstag.`
      });
    }
  }

  // Hu: Om Namo Narayanaya nur donnerstags (4) oder samstags (6)
  if (teacherNameLower === 'hu' && isOnnForSevaka) {
    if (course.dayOfWeek !== 4 && course.dayOfWeek !== 6) {
      conflicts.push({
        type: 'hard',
        message: `Hu darf nur donnerstags oder samstags für das Om Namo Narayanaya eingeteilt werden.`
      });
    }
  }

  // Christopher: Einteilungen an einem Tag dürfen nicht zu weit auseinanderliegen (nicht morgens 07:00 und abends 19:00/19:30/20:00)
  if (teacherNameLower.includes('christopher')) {
    const sameDayOther = otherSevakaAssignments.filter(c => c.dayOfWeek === course.dayOfWeek);
    const thisIsMorning = courseStart < timeToMinutes('12:00');
    const thisIsEvening = courseStart >= timeToMinutes('18:00');
    const hasWideSpread = sameDayOther.some(c => {
      const oStart = timeToMinutes(c.startTime);
      return (thisIsMorning && oStart >= timeToMinutes('18:00')) || (thisIsEvening && oStart < timeToMinutes('12:00'));
    });
    if (hasWideSpread) {
      conflicts.push({
        type: 'hard',
        message: `Bei Christopher dürfen die Einteilungen am selben Tag nicht zu weit auseinanderliegen (nicht morgens und zusätzlich am Abend).`
      });
    }
  }

  // burnie: Wenn sonntags 06:00 Pranayama, spätestens nach dem Brunch nicht mehr einteilen
  if (teacherNameLower.includes('burnie') && course.dayOfWeek === 0) {
    const sameDayOther = otherSevakaAssignments.filter(c => c.dayOfWeek === 0);
    const thisIsPranayama = isPranayamaForSevaka && course.startTime === '06:00';
    const thisIsAfterBrunch = courseStart >= timeToMinutes('13:00');
    const hasSundaySpread = sameDayOther.some(c => {
      const oStart = timeToMinutes(c.startTime);
      const oIsPran = c.name.toLowerCase().includes('pranayama') && c.startTime === '06:00';
      return (thisIsPranayama && oStart >= timeToMinutes('13:00')) || (thisIsAfterBrunch && oIsPran);
    });
    if (hasSundaySpread) {
      conflicts.push({
        type: 'hard',
        message: `Wenn burnie sonntags um 06:00 Uhr das Pranayama leitet, soll er nach dem Brunch nicht mehr eingeteilt werden.`
      });
    }
  }

  if (teacher.rules.maxYogaClassesPerWeek !== undefined && teacher.rules.maxYogaClassesPerWeek !== null && isYogaClassForSevaka && counts.yogaCount > teacher.rules.maxYogaClassesPerWeek) {
    const allowsFourAsFallback =
      (teacherNameLower.includes('burnie') || teacherNameLower.includes('abha') || teacherNameLower.includes('narayani')) &&
      teacher.rules.maxYogaClassesPerWeek === 3 &&
      counts.yogaCount === 4;
    conflicts.push({
      type: allowsFourAsFallback ? 'soft' : 'hard',
      message: allowsFourAsFallback
        ? `${teacher.name} hat 4 Yogastunden (ideal: 3, bis zu 4 sind bei Engpass laut Regeln erlaubt).`
        : `${teacher.name} darf für maximal ${teacher.rules.maxYogaClassesPerWeek} Yogastunden wöchentlich eingeteilt werden.`
    });
  }

  if (teacher.rules.maxMeditationPerWeek !== undefined && teacher.rules.maxMeditationPerWeek !== null && isMeditationForSevaka && counts.meditationCount > teacher.rules.maxMeditationPerWeek) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} kann maximal ${teacher.rules.maxMeditationPerWeek} mal pro Woche für eine geführte Meditation eingeteilt werden.`
    });
  }

  if (teacher.rules.maxOnnPerWeek !== undefined && teacher.rules.maxOnnPerWeek !== null && isOnnForSevaka && counts.onnCount > teacher.rules.maxOnnPerWeek) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} darf für maximal ${teacher.rules.maxOnnPerWeek} mal pro Woche für Om Namo Narayanaya eingeteilt werden.`
    });
  }

  const courseDateForYla = targetWeekCode ? getLocalDateForDay(targetWeekCode, course.dayOfWeek) : '';
  const inYlaForSatsang = isDateInYlaRange(courseDateForYla);
  const canDoTwoMorning = wochenplanRules.satsang.morningMaxTwo.some((name: string) => teacherNameLower.includes(name));
  const effectiveMaxMorning = canDoTwoMorning ? 2 : teacher.rules.maxMorningSatsangsPerWeek;
  if (!inYlaForSatsang && effectiveMaxMorning !== undefined && effectiveMaxMorning !== null && isSatsangForSevaka && course.startTime < '12:00') {
    const morningSatsangs = otherSevakaAssignments.filter(c => c.name.toLowerCase().includes('satsang') && c.startTime < '12:00').length + 1;
    if (morningSatsangs > effectiveMaxMorning) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} kann maximal ${effectiveMaxMorning} mal pro Woche für einen Satsang am Morgen eingeteilt werden.`
      });
    }
  }

  // Om Namo Narayanaya is an independent category freed from rule limits; only the Sevafrei calendar applies.

  if (teacher.rules.noYogaOnWeekend && isYogaClassForSevaka && [5, 6, 0].includes(course.dayOfWeek)) {
    conflicts.push({
      type: 'hard',
      message: `${teacher.name} unterrichtet freitags, samstags und sonntags keine Yogastunden.`
    });
  }

  // Menge der Yogastunden an einem Tag: Bei allen Personen gilt, dass man sie nur für eine Yogastunde pro Tag einteilen darf.
  if (isYogaClassForSevaka) {
    const otherYogaOnDay = otherSevakaAssignments.some(c => {
      const cName = c.name.toLowerCase();
      const cStyle = c.style.toLowerCase();
      const cIsYoga =
        !cName.includes('meditation') &&
        !cName.includes('medi.') &&
        !cStyle.includes('meditation') &&
        !cName.includes('satsang') &&
        !cName.includes('om namo') &&
        !cName.includes('narayanaya') &&
        !cStyle.includes('entspannung') &&
        !cName.includes('entspannung') &&
        !cName.includes('spaziergang') &&
        !cStyle.includes('sonstiges') &&
        !cName.includes('hausführung') &&
        !cName.includes('hausfuehrung') &&
        !cName.includes('pranayama') &&
        !cStyle.includes('pranayama');
      return cIsYoga && c.dayOfWeek === course.dayOfWeek;
    });
    if (otherYogaOnDay) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} darf nicht zwei Yogastunden am selben Tag leiten (maximal eine Yogastunde pro Tag).`
      });
    }
  }

  if (teacher.rules.weekendAfternoonOnly && isYogaClassForSevaka && [5, 6, 0].includes(course.dayOfWeek)) {
    const isAfternoon = timeToMinutes(course.startTime) >= timeToMinutes('12:00');
    if (!isAfternoon) {
      conflicts.push({
        type: 'hard',
        message: `Am Wochenende darf ${teacher.name} nur am Nachmittag für eine Yogastunde eingeteilt werden.`
      });
    }
  }

  if (tRules && tRules.maxYinYogaAnfaengerPerWeek !== undefined && tRules.maxYinYogaAnfaengerPerWeek !== null) {
    const isYinAnfaenger = courseNameLower.includes('anfänger') && courseStyleLower.includes('yin');
    if (isYinAnfaenger) {
      const otherYinAnfaenger = otherSevakaAssignments.filter(c => c.name.toLowerCase().includes('anfänger') && c.style.toLowerCase().includes('yin')).length + 1;
      if (otherYinAnfaenger > tRules.maxYinYogaAnfaengerPerWeek) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} kann nur ${tRules.maxYinYogaAnfaengerPerWeek} mal wöchentlich für eine Yin Yoga Anfängerstunde eingeteilt werden.`
        });
      }
    }
  }

  // Chandrashekara / Anjali / onlyMittelstufeYoga rule: Only Mittelstufen yoga classes (or Mittelstufe variations like Mantrayogastunde) allowed
  const isOnlyMittelstufe = teacherNameLower.includes('chandrashekara') || teacherNameLower.includes('anjali') || (tRules && tRules.onlyMittelstufeYoga) || teacher.rules?.onlyMittelstufeYoga;

  if (!isOnlyMittelstufe && tRules && tRules.maxAnfaengerYogaPerWeek !== undefined && tRules.maxAnfaengerYogaPerWeek !== null && isYogaClassForSevaka && (courseNameLower.includes('anfänger') || courseNameLower.includes('anfaenger'))) {
    const anfaengerYogaCount = otherSevakaAssignments.filter(c => {
      const cName = c.name.toLowerCase();
      const cStyle = c.style.toLowerCase();
      const cIsYoga = !cName.includes('meditation') && !cName.includes('medi.') && !cStyle.includes('meditation') && !cName.includes('satsang') && !cName.includes('om namo') && !cName.includes('narayanaya');
      return cIsYoga && (cName.includes('anfänger') || cName.includes('anfaenger'));
    }).length + 1;
    if (anfaengerYogaCount > tRules.maxAnfaengerYogaPerWeek) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} kann maximal ${tRules.maxAnfaengerYogaPerWeek} mal wöchentlich für eine Anfängerstunde eingeteilt werden.`
      });
    }
  }

  if (isOnlyMittelstufe && isYogaClassForSevaka && !isPranayamaForSevaka) {
    const isExplicitAnfaenger = courseNameLower.includes('anfänger') || courseNameLower.includes('anfaenger');
    const isMittelstufeOrVariation =
      !isExplicitAnfaenger &&
      (courseNameLower.includes('mittelstufe') || courseNameLower.includes('mantra'));
    if (!isMittelstufeOrVariation) {
      conflicts.push({
        type: 'hard',
        message: `${teacher.name} unterrichtet ausschließlich Mittelstufen-Yogastunden bzw. Mittelstufen-Variationen (z. B. Mantrayogastunde) und darf nicht automatisch für Anfänger-Yogastunden eingeplant werden (Ausnahmen nur manuell).`
      });
    }
  }

  // Chandrashekara: Yogastunden dürfen nicht an zwei aufeinanderfolgenden Tagen sein (mindestens ein Tag dazwischen)
  if (isYogaClassForSevaka && (teacherNameLower.includes('chandrashekara') || tRules?.noConsecutiveYogaDays || teacher.rules?.noConsecutiveYogaDays)) {
    const otherYogaCourses = otherSevakaAssignments.filter(c => {
      const cName = c.name.toLowerCase();
      const cStyle = c.style.toLowerCase();
      const cIsOnn = cName.includes('om namo') || cName.includes('narayanaya');
      const cIsMed = (cName.includes('meditation') || cName.includes('medi.') || (cStyle.includes('meditation') && !cIsOnn)) && !cName.includes('satsang') && !cIsOnn;
      const cIsSat = cName.includes('satsang') && !cName.includes('einführung') && !cName.includes('einfuehrung');
      const cIsSatEinf = cName.includes('satsang') && (cName.includes('einführung') || cName.includes('einfuehrung'));
      const cIsEntspannung = cStyle.includes('entspannung') || cName.includes('entspannung');
      const cIsSonstiges = cStyle.includes('sonstiges') || cName.includes('hausführung') || cName.includes('hausfuehrung');
      const cIsPran = cName.includes('pranayama') || cStyle.includes('pranayama');
      return !cIsMed && !cIsSat && !cIsSatEinf && !cIsOnn && !cIsEntspannung && !cIsSonstiges && !cIsPran;
    });

    for (const other of otherYogaCourses) {
      if (other.dayOfWeek === course.dayOfWeek) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} darf maximal eine Yogastunde pro Tag leiten.`
        });
        break;
      }
      const diff = Math.abs(course.dayOfWeek - other.dayOfWeek);
      const cyclicDiff = Math.min(diff, 7 - diff);
      if (cyclicDiff <= 1) {
        conflicts.push({
          type: 'hard',
          message: `${teacher.name} darf Yogastunden nicht an zwei aufeinanderfolgenden Tagen unterrichten (es muss mindestens ein Tag dazwischen liegen; ${getDayName(course.dayOfWeek)} und ${getDayName(other.dayOfWeek)} sind aufeinanderfolgend).`
        });
        break;
      }
    }
  }

  // 10. Check Room Rules from Raum Regeln.txt (Hard)
  const roomConflicts = validateRoomRules(course, allCourses, teachers || db.getTeachers(), targetWeekCode);
  conflicts.push(...roomConflicts);

  return conflicts;
}

// Check validation for all courses in a list and return a map of courseId -> conflicts
export function validateAllCourses(
  courses: Course[],
  teachers: Teacher[],
  seminarLeaderIds: string[] = [],
  targetWeekCode?: string,
  absences?: any[]
): Record<string, ConflictMessage[]> {
  const validationMap: Record<string, ConflictMessage[]> = {};
  
  courses.forEach(course => {
    if (!course.teacherId) {
      // Validate room rules even if no teacher is assigned
      validationMap[course.id] = validateRoomRules(course, courses, teachers, targetWeekCode);
      return;
    }
    const teacher = teachers.find(t => t.id === course.teacherId);
    if (!teacher) {
      validationMap[course.id] = validateRoomRules(course, courses, teachers, targetWeekCode);
      return;
    }
    validationMap[course.id] = validateAssignment(teacher, course, courses, seminarLeaderIds, targetWeekCode, teachers, absences);
  });
  
  return validationMap;
}

// AI Pre-planning Core Heuristic Engine
export function runAiPlanning(
  courses: Course[],
  teachers: Teacher[],
  seminarLeaderIds: string[] = [],
  targetWeekCode?: string,
  customConstraints: any[] = [],
  absences?: any[]
): {
  plannedCourses: Course[];
  logs: string[];
} {
  const logs: string[] = [];
  logs.push('Starte automatischen KI-Planungsalgorithmus...');
  
  // Only plan with Sevakas (Kernteam), prioritized Karma Yogis (Tanja, Swantje, Gopala),
  // and scheduled guest teachers for KW 1 / KW 2 2027 (Dirk Roth 02.01.–08.01., Monika Adele Camara 03.01.–07.01.)
  const yogaTeachers = teachers.filter(t => {
    const nl = (t.name || '').toLowerCase();
    if (nl.includes('harishakti') || nl.includes('ulrich') || nl.includes('adam')) return false;
    if (t.roleType === 'sevaka' || t.name === 'Tanja' || t.name === 'Swantje' || t.name === 'Gopala') return true;
    if ((targetWeekCode === '2027-W01' || targetWeekCode === '2027-W02') && nl.includes('dirk roth')) return true;
    if (targetWeekCode === '2027-W01' && nl.includes('camara')) return true;
    return false;
  });
  logs.push(`Berücksichtige ${yogaTeachers.length} Sevakas/Priorisierte Lehrer für die KI-Vorplanung.`);
  
  // Clone courses to avoid modifying original array until approved
  let workingCourses = courses.map(c => ({ ...c }));
  
  // Exclude Pranayama courses during the 4-week Yogalehrerausbildung (30.08.2026 – 27.09.2026)
  if (targetWeekCode) {
    workingCourses = workingCourses.filter(c => {
      const isPranayama = c.name.toLowerCase().includes('pranayama') || c.style.toLowerCase().includes('pranayama');
      if (isPranayama) {
        const courseDate = getLocalDateForDay(targetWeekCode, c.dayOfWeek);
        if (isDateInYlaRange(courseDate)) {
          logs.push(`[YLA-Regel] "${c.name}" (${c.startTime}) am ${courseDate} (${targetWeekCode}) entfällt wegen der 4-wöchigen Yogalehrerausbildung.`);
          return false;
        }
      }
      return true;
    });
  }
  
  // Helper für autoPlanWeek: Prüft, ob Chandrashekara am Freitag um 16:30 Uhr für die Mittelstufe Ankommensstunde verfügbar ist
  const isChandraAvailableForFriday1630 = (): boolean => {
    if (isTeacherAbsent('chandrashekara', 5, targetWeekCode, absences)) return false;
    if (targetWeekCode && getYlaConflictForTeacher('chandrashekara', 5, '16:30', '18:00', targetWeekCode, 'Mittelstufe Ankommensstunde')) return false;
    if (targetWeekCode && getSeminarConflictForTeacher('chandrashekara', 5, '16:30', '18:00', targetWeekCode, 'Mittelstufe Ankommensstunde')) return false;
    const chandraTeacher = teachers.find(
      t => findRuleTeacherKey(t.name) === 'chandrashekara' || t.name.toLowerCase().includes('chandrashekara')
    );
    if (!chandraTeacher) return false;
    const otherChandraFriday = workingCourses.filter(
      wc =>
        wc.teacherId === chandraTeacher.id &&
        wc.dayOfWeek === 5 &&
        !(wc.startTime === '16:30' && wc.name.toLowerCase().includes('mittelstufe'))
    );
    if (otherChandraFriday.some(wc => isOverlapping(wc.startTime, wc.endTime, '16:30', '18:00'))) return false;
    if (
      otherChandraFriday.some(wc => {
        const cn = wc.name.toLowerCase();
        const cs = wc.style.toLowerCase();
        return !cn.includes('meditation') && !cn.includes('satsang') && !cn.includes('om namo') && !cn.includes('narayanaya') && !cs.includes('entspannung') && !cn.includes('spaziergang') && !cs.includes('sonstiges') && !cn.includes('hausführung') && !cn.includes('pranayama');
      })
    ) {
      return false;
    }
    return true;
  };
  const chandraAvailableForFridayMittel = isChandraAvailableForFriday1630();
  const hasFridayMittelstufeSlot = workingCourses.some(
    wc => wc.dayOfWeek === 5 && wc.startTime === '16:30' && wc.name.toLowerCase().includes('mittelstufe')
  );

  // Find which courses need planning: either unassigned, marked for AI planning, targeted by customConstraints, or having an active absence (sevafrei/urlaub) for their pre-assigned teacher
  const coursesToPlan = workingCourses.filter(c => {
    // Schulungen, Buffet slots, and Tag der offenen Tür manual slots do not need automatic AI teacher assignment
    const isSchulung = c.name.toLowerCase().includes('schulung') || (c.style && c.style.toLowerCase().includes('schulung'));
    const isBuffet = c.name.toLowerCase().includes('buffet') || (c.style && c.style.toLowerCase().includes('buffet'));
    const isTdot = (c.id || '').includes('-tdot-');
    if (isSchulung || isBuffet || isTdot) {
      return false;
    }
    // Fixed agreements (firmly agreed with a teacher)
    // ALLERHÖCHSTE PRIORITÄT: Der Seva-Frei-Kalender sticht ausnahmslos jede feste Vereinbarung!
    // Selbst wenn für eine Stunde das Häkchen für "fest vereinbarte Stunde" (isFixedAgreement) gesetzt ist,
    // darf die Person an Tagen, an denen sie Seva-frei, Urlaub, krank ist, Seminartage hat, Seva außer Haus hat
    // oder sonst wie im Seva-Frei-Kalender als abwesend eingetragen ist, NIEMALS eingeteilt werden.
    if (c.isFixedAgreement) {
      const teacherIdToCheck = c.teacherId || c.agreedTeacherId;
      const teacherToCheck = teacherIdToCheck 
        ? teachers.find(t => t.id === teacherIdToCheck) 
        : (c.agreedTeacherName ? teachers.find(t => t.name.toLowerCase().trim() === c.agreedTeacherName?.toLowerCase().trim()) : null);

      // Spezialregel Freitag 16:30 Anfänger Ankommensstunde (Karuna):
      // Wenn Chandrashekara nicht für die parallele Mittelstufe am Freitag 16:30 verfügbar ist,
      // wechselt Karuna auf die Mittelstufe Ankommensstunde und die Anfängerstunde wird neu verplant.
      if (
        teacherToCheck &&
        teacherToCheck.name.toLowerCase().includes('karuna') &&
        c.dayOfWeek === 5 &&
        c.startTime === '16:30' &&
        c.name.toLowerCase().includes('anfänger') &&
        hasFridayMittelstufeSlot &&
        !chandraAvailableForFridayMittel &&
        !isTeacherAbsent('karuna', 5, targetWeekCode, absences)
      ) {
        logs.push(`[Ausnahme Fr 16:30] Chandrashekara steht für die Mittelstufe nicht zur Verfügung – Karuna wechselt auf die Mittelstufe Ankommensstunde, "${c.name}" wird für eine andere Lehrkraft verplant.`);
        return true;
      }

      if (teacherToCheck) {
        const isAbsent = isTeacherAbsent(teacherToCheck.name, c.dayOfWeek, targetWeekCode, absences);
        const absence = getAbsenceDetails(teacherToCheck.name, c.dayOfWeek, targetWeekCode, absences);
        const tempLayout = workingCourses.map(x => x.id === c.id ? { ...x, teacherId: teacherToCheck.id } : { ...x });
        adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
        const adjustedCourse = tempLayout.find(x => x.id === c.id)!;
        const conflicts = validateAssignment(teacherToCheck, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);
        const hardConflicts = conflicts.filter(conf => conf.type === 'hard');
        const blockingHardConflicts = c.isManuallyEdited
          ? hardConflicts.filter(conf => !conf.message.includes('unterrichtet ausschließlich Mittelstufen-Yogastunden'))
          : hardConflicts;
        const hasHardConflict = isAbsent || blockingHardConflicts.length > 0;

        if (hasHardConflict) {
          const reason = absence
            ? `${absence.type}${absence.note ? ` (${absence.note})` : ''}`
            : (blockingHardConflicts[0]?.message || 'Abwesenheit / Konflikt');
          logs.push(`[Feste Vereinbarung neu verplanen] "${c.name}" am ${getDayName(c.dayOfWeek)} (${c.startTime}): Ist zwar fest vereinbart für ${teacherToCheck.name}, muss aber neu verplant werden (${reason}).`);
          return true; // Must be replanned by AI!
        } else if (c.teacherId === teacherToCheck.id) {
          logs.push(`[Feste Vereinbarung] "${c.name}" am ${getDayName(c.dayOfWeek)} (${c.startTime}) bleibt für ${teacherToCheck.name} fest reserviert.`);
          return false;
        } else if (!c.teacherId) {
          c.teacherId = teacherToCheck.id;
          c.teacherName = teacherToCheck.name;
          logs.push(`[Feste Vereinbarung] "${c.name}" am ${getDayName(c.dayOfWeek)} (${c.startTime}) wurde vereinbarungsgemäß für Stamm-Lehrkraft ${teacherToCheck.name} eingeteilt.`);
          return false;
        }
      }
    }
    if (customConstraints && customConstraints.length > 0) {
      for (const rule of customConstraints) {
        if (!rule.teacherId) continue;
        let matchCourse = true;
        if (rule.dayOfWeek !== undefined && rule.dayOfWeek !== null && c.dayOfWeek !== rule.dayOfWeek) matchCourse = false;
        if (rule.startTime !== undefined && rule.startTime !== null && c.startTime !== rule.startTime) matchCourse = false;
        if (rule.courseName !== undefined && rule.courseName !== null) {
          const rcn = rule.courseName.toLowerCase();
          const cn = c.name.toLowerCase();
          if (rcn === 'satsang') {
            if (cn !== 'satsang') matchCourse = false;
          } else if (!cn.includes(rcn)) {
            matchCourse = false;
          }
        }
        if (rule.courseStyle !== undefined && rule.courseStyle !== null && !c.style.toLowerCase().includes(rule.courseStyle.toLowerCase())) matchCourse = false;
        if (matchCourse) {
          if (rule.type === 'include' && c.teacherId !== rule.teacherId) return true;
          if (rule.type === 'exclude' && c.teacherId === rule.teacherId) return true;
        }
      }
    }
    if (c.teacherId === null || c.isAiPlanned) return true;
    const teacher = teachers.find(t => t.id === c.teacherId);
    if (!teacher) return true;
    
    // Simulate layout with this assignment and auto-adjust rooms
    const tempLayout = workingCourses.map(x => x.id === c.id ? { ...x, teacherId: teacher.id } : { ...x });
    adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
    const adjustedCourse = tempLayout.find(x => x.id === c.id)!;

    const conflicts = validateAssignment(teacher, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);
    const hardConflicts = conflicts.filter(conf => conf.type === 'hard');
    // Respect explicit manual override of the Mittelstufe-only rule unless another hard conflict (e.g. Seva-frei/absence) applies
    const blockingHardConflicts = c.isManuallyEdited
      ? hardConflicts.filter(conf => !conf.message.includes('unterrichtet ausschließlich Mittelstufen-Yogastunden'))
      : hardConflicts;
    const hasHardConflict = blockingHardConflicts.length > 0;
    if (hasHardConflict) {
      const dayNames = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
      const dayName = dayNames[c.dayOfWeek] || c.dayOfWeek.toString();
      logs.push(`Replanung erforderlich für "${c.name}" am ${dayName} (${c.startTime}), da ${teacher.name} einen Konflikt/Abwesenheit hat.`);
      return true;
    }
    return false;
  });
  
  logs.push(`${coursesToPlan.length} Kurse müssen verplant werden.`);
  
  // Clear existing AI planning tags
  coursesToPlan.forEach(c => {
    c.teacherId = null;
    delete (c as any).teacherName;
    c.isAiPlanned = false;
    // Revert custom course names to original template names using template lookup
    const templateCourse = db.getDefaultCourses?.().find(tc => tc.dayOfWeek === c.dayOfWeek && tc.startTime === c.startTime && tc.roomId === c.roomId);
    if (templateCourse) {
      c.name = templateCourse.name;
    } else {
      if (c.name === 'Yoga Vidya meets Pavanmuktasana' || c.name === 'Yoga Vidya Pavanmuktasana' || c.name === 'Anfänger Yin Yoga') {
        c.name = 'Anfänger';
      } else if (c.name === 'Yoga Flow Mittelstufe') {
        c.name = 'Mittelstufe';
      }
    }
  });

  // Order coursesToPlan so fixed-primary / high-constraint slots and Rapla week order (Fr -> Do) are planned first
  const raplaDayOrder: Record<number, number> = { 5: 0, 6: 1, 0: 2, 1: 3, 2: 4, 3: 5, 4: 6 };
  const getCoursePlanPriority = (c: Course): number => {
    const cn = c.name.toLowerCase();
    // Spezialfall Freitag 16:30: Wenn Chandrashekara nicht verfügbar ist, Mittelstufe vor Anfänger planen (damit Karuna die Mittelstufe übernimmt)
    if (c.dayOfWeek === 5 && c.startTime === '16:30' && cn.includes('mittelstufe') && !chandraAvailableForFridayMittel) return 0;
    if (c.isFixedAgreement) return 0;
    if ((c.dayOfWeek === 5 || c.dayOfWeek === 0) && c.startTime === '16:30' && (cn.includes('mittelstufe') || cn.includes('anfänger'))) return 1;
    if ((c.dayOfWeek === 6 && c.startTime === '09:15' && cn.includes('mittelstufe')) || (c.dayOfWeek === 2 && c.startTime === '09:15' && cn.includes('anfänger'))) return 1;
    if (c.dayOfWeek === 4 && c.startTime === '09:15' && cn.includes('mittelstufe')) return 1; // Abha Donnerstag 09:15 Mittelstufe
    if (c.dayOfWeek === 4 && c.startTime === '16:15' && cn.includes('mittelstufe')) return 1; // Anjali Donnerstag 16:15 Mantrayogastunde
    if ((c.dayOfWeek === 2 && c.startTime === '16:15' && cn.includes('mittelstufe')) || (c.dayOfWeek === 3 && c.startTime === '09:15' && cn.includes('mittelstufe'))) return 1; // Narayani feste Mittelstufen
    if ([6, 1].includes(c.dayOfWeek) && c.startTime === '09:15' && cn.includes('anfänger')) return 1; // Nirmaya 09:15 Anfänger-Slots (Sa, Mo)
    if (c.dayOfWeek === 1 && (cn.includes('anfänger') || cn.includes('mittelstufe'))) return 1; // Montag: nur 4 Yogalehrer verfügbar (Anjali 09:15 Mittelstufe, Narayani 16:15 Mittelstufe)
    if (c.dayOfWeek === 0 && c.startTime === '09:15' && (cn.includes('anfänger') || cn.includes('mittelstufe'))) return 1; // Sonntag 09:15: Narayani & Alexander nicht verfügbar
    if (c.dayOfWeek === 2 && c.startTime === '16:15' && cn.includes('anfänger')) return 1; // Dienstag 16:15: nur Alexander frei
    if (c.dayOfWeek === 5 && c.startTime === '09:15' && cn.includes('anfänger')) return 1;
    if (cn.includes('meditation') && c.startTime === '07:00' && (wochenplanRules.meditation.dailyPrimary as any)[c.dayOfWeek]) return 2;
    if (cn.includes('hausführung') || cn.includes('hausfuehrung')) return 2;
    if (cn.includes('pranayama')) return 2;
    if (cn.includes('satsang')) return 3;
    return 4;
  };
  coursesToPlan.sort((a, b) => {
    const pa = getCoursePlanPriority(a);
    const pb = getCoursePlanPriority(b);
    if (pa !== pb) return pa - pb;
    const da = raplaDayOrder[a.dayOfWeek] ?? a.dayOfWeek;
    const dbDay = raplaDayOrder[b.dayOfWeek] ?? b.dayOfWeek;
    if (da !== dbDay) return da - dbDay;
    const timeCmp = a.startTime.localeCompare(b.startTime);
    if (timeCmp !== 0) return timeCmp;
    // At the same time slot, plan Mittelstufe before Anfänger so Mittelstufe specialists (Narayani, Chandrashekara, Anjali) take Mittelstufe
    const aIsMittel = a.name.toLowerCase().includes('mittelstufe') ? 0 : 1;
    const bIsMittel = b.name.toLowerCase().includes('mittelstufe') ? 0 : 1;
    return aIsMittel - bIsMittel;
  });

  // Plan course by course
  for (const course of coursesToPlan) {
    logs.push(`Analysiere Eignung für Kurs: "${course.name}" (${course.startTime} - ${course.endTime}, ${course.style})`);
    
    interface TeacherScore {
      teacher: Teacher;
      score: number;
      conflicts: ConflictMessage[];
    }
    
    const candidateScores: TeacherScore[] = [];

    // Score every teacher
    for (const teacher of yogaTeachers) {
      // Get conflicts for assigning this teacher to this course in the current layout
      // Simulate layout with this assignment and auto-adjust rooms
      const tempLayout = workingCourses.map(x => x.id === course.id ? { ...x, teacherId: teacher.id } : { ...x });
      adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
      const adjustedCourse = tempLayout.find(x => x.id === course.id)!;

      const conflicts = validateAssignment(teacher, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);
      const teacherNameLower = teacher.name.toLowerCase();
      
      const hardConflicts = conflicts.filter(c => c.type === 'hard');
      const softConflicts = conflicts.filter(c => c.type === 'soft');
      
      if (hardConflicts.length > 0) {
        // Teacher has hard conflicts, skip them or give them negative/zero scoring
        continue;
      }

      // Apply custom constraints (parsed from Gemini)
      let customExcluded = false;
      let customForced = false;
      let forceOther = false;

      if (customConstraints && customConstraints.length > 0) {
        for (const rule of customConstraints) {
          const ruleTeacherId = rule.teacherId;
          if (!ruleTeacherId) continue;

          // Fuzzy match candidate teacher
          let matchTeacher = false;
          const tIdLower = teacher.id.toLowerCase();
          const tNameLower = teacher.name.toLowerCase();
          const rIdLower = ruleTeacherId.toLowerCase();
          if (tIdLower === rIdLower || rIdLower.includes(tIdLower) || rIdLower.includes(tNameLower) || tNameLower.includes(rIdLower)) {
            matchTeacher = true;
          }

          const rDay = rule.dayOfWeek;
          const rStart = rule.startTime;
          const rCourseName = rule.courseName;
          const rCourseStyle = rule.courseStyle;

          // Check if course matches rule
          let matchCourse = true;
          if (rDay !== undefined && rDay !== null && course.dayOfWeek !== rDay) matchCourse = false;
          if (rStart !== undefined && rStart !== null && course.startTime !== rStart) matchCourse = false;
          if (rCourseName !== undefined && rCourseName !== null) {
            const rcn = rCourseName.toLowerCase();
            const cn = course.name.toLowerCase();
            if (rcn === 'satsang') {
              if (cn !== 'satsang') matchCourse = false;
            } else if (!cn.includes(rcn)) {
              matchCourse = false;
            }
          }
          if (rCourseStyle !== undefined && rCourseStyle !== null && !course.style.toLowerCase().includes(rCourseStyle.toLowerCase())) matchCourse = false;

          if (matchCourse) {
            if (rule.type === 'exclude' && matchTeacher) {
              customExcluded = true;
              logs.push(`  [KI-REGEL-JS] Schließe ${teacher.name} für Kurs "${course.name}" (${course.startTime}) aus.`);
            }
            if (rule.type === 'include') {
              if (matchTeacher) {
                customForced = true;
                logs.push(`  [KI-REGEL-JS] Zwinge Zuweisung von ${teacher.name} für Kurs "${course.name}" (${course.startTime}).`);
              } else {
                forceOther = true;
              }
            }
          }
        }
      }

      if (customExcluded || forceOther) {
        continue; // Skip this teacher for this course
      }
      
      // Calculate score base (starts at 100)
      let score = 100;
      if (customForced) {
        score += 100000;
      }

      // Fixed agreement preference: if this course is firmly agreed with this teacher and teacher has no hard conflict
      if (course.isFixedAgreement) {
        const isAgreedTeacher = (course.agreedTeacherId && course.agreedTeacherId === teacher.id) ||
                                (course.agreedTeacherName && teacher.name.toLowerCase().trim() === course.agreedTeacherName.toLowerCase().trim());
        const isKarunaFridayAnfaengerOverride =
          course.dayOfWeek === 5 &&
          course.startTime === '16:30' &&
          course.name.toLowerCase().includes('anfänger') &&
          teacherNameLower.includes('karuna') &&
          hasFridayMittelstufeSlot &&
          !chandraAvailableForFridayMittel;
        if (isAgreedTeacher && !isKarunaFridayAnfaengerOverride) {
          score += 200000; // Strongest priority to assign agreed teacher if available
        }
      }
      
      // PRIORITIES FOR SWANTJE AND TANJA
      if (teacher.name === 'Swantje') {
        const isMorning = timeToMinutes(course.startTime) < 12 * 60;
        const isYoga = course.name.toLowerCase().includes('yoga') || course.name.toLowerCase().includes('asanas') || course.name.toLowerCase().includes('mittelstufe') || course.name.toLowerCase().includes('anfänger');
        if (isMorning && isYoga) {
          score += 50000; // Prioritize Swantje for morning yoga
        } else {
          score -= 50000; // Penalize her elsewhere to keep her exclusively to her priority where possible
        }
      }
      if (teacher.name === 'Tanja') {
        const isAfternoon = timeToMinutes(course.startTime) >= 12 * 60;
        if (isAfternoon) {
          score += 40000; // Prioritize Tanja for afternoon classes
        } else {
          score -= 40000;
        }
      }

      // KW 1 / KW 2 (2027): Dirk Roth (02.01.–08.01., täglich eine Yogastunde) & Monika Adele Camara (03.01.–07.01., Anfänger/Rücken/Yogatherapie)
      const courseDateIso = targetWeekCode ? getLocalDateForDay(targetWeekCode, course.dayOfWeek) : '';
      const isYogaSlotForGuests =
        !course.name.toLowerCase().includes('meditation') &&
        !course.name.toLowerCase().includes('satsang') &&
        !course.name.toLowerCase().includes('om namo') &&
        !course.name.toLowerCase().includes('narayanaya') &&
        !course.name.toLowerCase().includes('pranayama') &&
        !course.style.toLowerCase().includes('entspannung') &&
        !course.name.toLowerCase().includes('spaziergang') &&
        !course.name.toLowerCase().includes('hausführung');
      if (teacherNameLower.includes('dirk roth') && isYogaSlotForGuests && courseDateIso >= '2027-01-02' && courseDateIso <= '2027-01-08') {
        score += 18000; // Bevorzugt für täglich eine Yogastunde vom 02.01. bis 08.01.2027 (respektiert feste Vereinbarungen & manuelle Slots)
      }
      if (teacherNameLower.includes('camara') && isYogaSlotForGuests && !course.name.toLowerCase().includes('mittelstufe') && courseDateIso >= '2027-01-03' && courseDateIso <= '2027-01-07') {
        score += 14000; // Bevorzugt für Anfänger-, Rücken- und yogatherapeutische Stunden vom 03.01. bis 07.01.2027
        if (course.name.toLowerCase().includes('rücken') || course.name.toLowerCase().includes('therap')) {
          score += 2000;
        }
      }
      
      // Preference: distribute hours evenly (favour teachers with fewer planned hours)
      const plannedHours = workingCourses
        .filter(c => c.teacherId === teacher.id)
        .reduce((sum, c) => sum + (timeToMinutes(c.endTime) - timeToMinutes(c.startTime)) / 60, 0);
      
      score -= plannedHours * 5; // deduct points to encourage balance (e.g. -5 points per planned hour)
      
      // Custom scoring rules from compiled rules: prefers Mittelstufe
      if (teacher.rules.prefersMittelstufe && course.name.toLowerCase().includes('mittelstufe')) {
        score += 150;
      }
      if (teacherNameLower.includes('chandrashekara') && course.name.toLowerCase().includes('mittelstufe')) {
        const plannedYoga = workingCourses.filter(c => c.teacherId === teacher.id && !c.name.toLowerCase().includes('pranayama') && !c.style.toLowerCase().includes('pranayama') && !c.name.toLowerCase().includes('om namo') && !c.name.toLowerCase().includes('narayanaya') && !c.name.toLowerCase().includes('satsang') && !c.name.toLowerCase().includes('meditation')).length;
        if (plannedYoga < 2) {
          score += 400; // Boost to help reach desired 2 classes per week
        }
      }

      // Custom scoring rules from compiled rules: weekend as backup only
      if (teacher.rules.weekendAsBackupOnly && [5, 6, 0].includes(course.dayOfWeek) && course.style.toLowerCase() !== 'meditation' && !course.name.toLowerCase().includes('om namo') && !course.name.toLowerCase().includes('narayanaya')) {
        if (timeToMinutes(course.startTime) >= timeToMinutes('12:00')) {
          score -= 1000;
        }
      }

      // Rule 8: Friday morning (09:15) Beginner class from compiled rules
      const yogaRules = wochenplanRules.yoga;
      if (course.dayOfWeek === 5 && course.startTime === '09:15' && course.name.toLowerCase().includes('anfänger')) {
        if (yogaRules.fridayMorningAnfaenger.primary && teacherNameLower.includes(yogaRules.fridayMorningAnfaenger.primary)) {
          score += 10000;
        } else if (yogaRules.fridayMorningAnfaenger.backup && teacherNameLower.includes(yogaRules.fridayMorningAnfaenger.backup)) {
          score += 5000;
        }
      }

      // Rule 9: Friday morning (09:15) Intermediate class from compiled rules
      if (course.dayOfWeek === 5 && course.startTime === '09:15' && course.name.toLowerCase().includes('mittelstufe')) {
        if (teacherNameLower.includes(yogaRules.fridayMorningMittelstufe.primary)) {
          score += 10000;
        }
      }

      // Saturday morning (09:15) Intermediate class: Karuna is primary
      if (course.dayOfWeek === 6 && course.startTime === '09:15' && course.name.toLowerCase().includes('mittelstufe')) {
        const primary = (yogaRules as any).saturdayMorningMittelstufe?.primary || 'karuna';
        if (teacherNameLower.includes(primary)) {
          score += 10000;
        }
      }

      // Tuesday morning (09:15) Beginner class: Karuna is primary
      if (course.dayOfWeek === 2 && course.startTime === '09:15' && course.name.toLowerCase().includes('anfänger')) {
        const primary = (yogaRules as any).tuesdayMorningAnfaenger?.primary || 'karuna';
        if (teacherNameLower.includes(primary)) {
          score += 10000;
        }
      }

      // Narayani: Stets Mittelstufe dienstags um 16:15 Uhr und mittwochs um 09:15 Uhr
      if (
        ((course.dayOfWeek === 2 && course.startTime === '16:15') ||
         (course.dayOfWeek === 3 && course.startTime === '09:15')) &&
        course.name.toLowerCase().includes('mittelstufe')
      ) {
        if (teacherNameLower.includes('narayani')) {
          score += 10000;
        }
      }

      // Abha: Donnerstag 09:15 Uhr Mittelstufe (fest vereinbart)
      if (course.dayOfWeek === 4 && course.startTime === '09:15' && course.name.toLowerCase().includes('mittelstufe')) {
        if (teacherNameLower.includes('abha')) {
          score += 10000;
        }
      }

      // Anjali: Donnerstag 16:15 Uhr Mittelstufe Mantrayogastunde
      if (course.dayOfWeek === 4 && course.startTime === '16:15' && course.name.toLowerCase().includes('mittelstufe')) {
        if (teacherNameLower.includes('anjali')) {
          score += 10000;
        }
      }

      // Nirmaya: Anfänger-Yogastunden morgens um 09:15 Uhr an Samstag (6), Montag (1) oder Donnerstag (4)
      if ([6, 1, 4].includes(course.dayOfWeek) && course.startTime === '09:15' && course.name.toLowerCase().includes('anfänger')) {
        if (teacherNameLower.includes('nirmaya')) {
          score += 2500;
        }
      }

      // Entspanntes Zeitmanagement (kompakter Zeitplan am selben Tag):
      // Wenn jemand am selben Vor- oder Nachmittag/Abend bereits einen benachbarten Slot hat, bevorzugen;
      // wenn jemand am anderen Ende des Tages (z. B. 07:00 morgens vs. 19:30/20:00 abends) eingeteilt ist, abwerten.
      const sameDayAssigned = workingCourses.filter(c => c.teacherId === teacher.id && c.dayOfWeek === course.dayOfWeek && c.id !== course.id);
      if (sameDayAssigned.length > 0) {
        const thisMin = timeToMinutes(course.startTime);
        for (const other of sameDayAssigned) {
          const otherMin = timeToMinutes(other.startTime);
          const gapHours = Math.abs(thisMin - otherMin) / 60;
          if (gapHours <= 3.5) {
            score += 400; // Kompakter Block (z. B. 07:00 + 09:15 oder 16:15 + 19:30/20:00 oder 19:00 + 20:00)
          } else if (gapHours >= 8) {
            score -= 1500; // Weit auseinanderliegende Slots (z. B. früh morgens und spät abends) vermeiden
          }
        }
      }

      // Rule 6 & 7: Friday and Sunday 16:30 Ankommensstunden
      // - Freitag 16:30: Karuna -> Anfänger Ankommensstunde (wenn Chandrashekara für Mittelstufe verfügbar ist);
      //   wenn Chandrashekara nicht verfügbar ist -> Karuna übernimmt Mittelstufe Ankommensstunde.
      // - Sonntag 16:30: Karuna -> Mittelstufe Ankommensstunde (Backups: Anjali -> Narayani).
      if (course.dayOfWeek === 5 && course.startTime === '16:30' && course.name.toLowerCase().includes('anfänger')) {
        if (chandraAvailableForFridayMittel && teacherNameLower.includes('karuna')) {
          score += 10000;
        }
      }
      if (course.dayOfWeek === 5 && course.startTime === '16:30' && course.name.toLowerCase().includes('mittelstufe')) {
        if (chandraAvailableForFridayMittel) {
          if (teacherNameLower.includes('chandrashekara')) {
            score += 10000;
          }
        } else {
          if (teacherNameLower.includes('karuna')) {
            score += 200000; // Karuna springt für Mittelstufe ein, da Chandrashekara nicht verfügbar ist
          }
        }
      }
      if (course.dayOfWeek === 0 && course.startTime === '16:30' && course.name.toLowerCase().includes('mittelstufe')) {
        const primary = yogaRules.sundayMittelstufeAnkommen.primary;
        if (teacherNameLower.includes(primary)) {
          score += 10000;
        } else {
          const backups = yogaRules.sundayMittelstufeAnkommen.backups;
          const idx = backups.findIndex((b: string) => teacherNameLower.includes(b));
          if (idx !== -1) {
            score += 5000 - idx * 2500;
          }
        }
      }

      // Hausführung Scoring
      const isHausfuehrungCourse = course.name.toLowerCase().includes('hausführung') || course.name.toLowerCase().includes('hausfuehrung');
      if (isHausfuehrungCourse) {
        const rules = (wochenplanRules as any).hausfuehrung;
        if (rules) {
          if (course.dayOfWeek === 5) { // Freitag
            if (rules.friday.primary && teacherNameLower.includes(rules.friday.primary)) {
              score += 10000;
            } else if (rules.friday.backup && teacherNameLower.includes(rules.friday.backup)) {
              score += 5000;
            }
          } else if (course.dayOfWeek === 0) { // Sonntag
            let weekNum = 0;
            if (targetWeekCode) {
              const match = targetWeekCode.match(/-W(\d+)/);
              if (match) {
                weekNum = parseInt(match[1], 10);
              }
            }
            const alts = rules.sunday.alternating;
            if (alts && alts.length > 0) {
              const turnIndex = weekNum % alts.length;
              const primaryTurn = alts[turnIndex];
              if (teacherNameLower.includes(primaryTurn)) {
                score += 10000;
              } else if (alts.some((a: string) => teacherNameLower.includes(a))) {
                score += 5000; // The other alternating person
              }
            }
          }
        }
      }

      // Custom scoring rules for Pranayama from compiled rules
      const isPranayamaCourse = course.name.toLowerCase().includes('pranayama') || course.style.toLowerCase().includes('pranayama');
      if (isPranayamaCourse) {
        const allowed = wochenplanRules.pranayama.allowed || [];
        const isAllowed = allowed.some((n: string) => teacherNameLower.includes(n));
        if (isAllowed) {
          score += 500;
          
          let weekNum = 0;
          if (targetWeekCode) {
            const match = targetWeekCode.match(/-W(\d+)/);
            if (match) {
              weekNum = parseInt(match[1], 10);
            }
          }
          if (weekNum > 0) {
            // Sonntags: nur burnie (primär), narayani, abha
            if (course.dayOfWeek === 0) {
              if (teacherNameLower.includes('burnie')) {
                score += 2000;
              } else {
                const backups = ["narayani", "abha"];
                const teacherIdx = backups.findIndex((n: string) => teacherNameLower.includes(n));
                if (teacherIdx !== -1) {
                  const targetIndex = (weekNum + 1) % backups.length;
                  const distance = (teacherIdx - targetIndex + backups.length) % backups.length;
                  score += 1000 - distance * 300;
                }
              }
            } else if (course.dayOfWeek === 6) {
              // Samstags: 14-tägig im Wechsel Karuna und Chandrashekara (Abha als Backup)
              const backups = (wochenplanRules.pranayama as any)?.saturday?.alternating || ["karuna", "chandrashekara"];
              const teacherIdx = backups.findIndex((n: string) => teacherNameLower.includes(n));
              if (teacherIdx !== -1) {
                const targetIndex = (weekNum + 1) % backups.length;
                const distance = (teacherIdx - targetIndex + backups.length) % backups.length;
                score += 5000 - distance * 3000;
              } else if (teacherNameLower.includes('abha')) {
                score += 300;
              }
            }
          }
        }
      }

      // Custom scoring rules for Sunday Satsang Einführung from compiled rules
      const isSatsangEinfuehrungCourse = course.name.toLowerCase().includes('satsang einführung') || course.name.toLowerCase().includes('satsang-einführung');
      if (isSatsangEinfuehrungCourse && course.dayOfWeek === 0) {
        const allowed = wochenplanRules.satsangEinfuehrung.sunday;
        const isAllowed = allowed.some((a: string) => teacherNameLower.includes(a));
        if (isAllowed) {
          score += 500;
          
          let weekNum = 0;
          if (targetWeekCode) {
            const match = targetWeekCode.match(/-W(\d+)/);
            if (match) {
              weekNum = parseInt(match[1], 10);
            }
          }
          if (weekNum > 0) {
            const preferredIndex = weekNum % allowed.length;
            const preferredName = allowed[preferredIndex];
            if (teacherNameLower.includes(preferredName)) {
              score += 1000;
            }
          }
        }
      }

      // Custom scoring rules for Entspannungsangebot from compiled rules
      const isEntspannungsangebot = 
        course.name.toLowerCase().includes('entspannung') ||
        course.name.toLowerCase().includes('klangreise') ||
        course.name.toLowerCase().includes('yogageschichten am kamin') ||
        course.name.toLowerCase().includes('peziebälle') ||
        course.name.toLowerCase().includes('fantasiereise') ||
        course.name.toLowerCase().includes('spaziergang');
        
      if (isEntspannungsangebot && wochenplanRules.entspannungsangebot) {
        const erules = wochenplanRules.entspannungsangebot;
        let isDesignatedTeacher = false;
        if (course.dayOfWeek === 1 && erules.montag?.primary) {
          if (teacherNameLower.includes(erules.montag.primary.toLowerCase())) {
            score += 10000;
            isDesignatedTeacher = true;
          }
        } else if (course.dayOfWeek === 2 && (erules as any).dienstag?.primary) {
          if (teacherNameLower.includes((erules as any).dienstag.primary.toLowerCase())) {
            score += 10000;
            isDesignatedTeacher = true;
          }
        } else if (course.dayOfWeek === 3 && erules.mittwoch?.primary) {
          if (teacherNameLower.includes(erules.mittwoch.primary.toLowerCase())) {
            score += 10000;
            isDesignatedTeacher = true;
          }
        } else if (course.dayOfWeek === 4 && erules.donnerstag?.alternating) {
          const allowed = erules.donnerstag.alternating;
          const isAllowed = allowed.some((a: string) => teacherNameLower.includes(a.toLowerCase()));
          if (isAllowed) {
            score += 5000;
            isDesignatedTeacher = true;
            let weekNum = 0;
            if (targetWeekCode) {
              const match = targetWeekCode.match(/-W(\d+)/);
              if (match) {
                weekNum = parseInt(match[1], 10);
              }
            }
            if (weekNum > 0) {
              const preferredIndex = weekNum % allowed.length;
              const preferredName = allowed[preferredIndex];
              if (teacherNameLower.includes(preferredName.toLowerCase())) {
                score += 5000;
              }
            }
          }
        }
        
        if (!isDesignatedTeacher) {
          score -= 20000; // Nobody else is allowed to teach this!
        }
      }

      // --- GEFÜHRTE MEDITATION SCORING RULES ---
      const isMeditationCourse = (course.name === 'Geführte Meditation' || course.style.toLowerCase() === 'meditation') && !course.name.toLowerCase().includes('om namo') && !course.name.toLowerCase().includes('narayanaya');
      if (isMeditationCourse) {
        const allowed = wochenplanRules.meditation.allowed;
        const forbidden = wochenplanRules.meditation.forbidden;
        const isAllowed = allowed.some((name: string) => teacherNameLower.includes(name));
        const isForbidden = forbidden.some((name: string) => teacherNameLower.includes(name));
        
        if (isForbidden) {
          score -= 10000;
        } else if (isAllowed) {
          score += 100;
          // Prioritize core meditation teachers (burnie, Alexander, Nirmaya, Mounir, Christopher, Hu, Pranava) over backup Chandrashekara
          if (!teacherNameLower.includes('chandrashekara')) {
            score += 2000;
          }
          // Pranava: 1x wöchentlich Geführte Meditation (nicht am Freitag, idealerweise am Sonntag)
          if (course.dayOfWeek === 0 && teacherNameLower.includes('pranava')) {
            score += 3000;
          }
          
          const primaryName = (wochenplanRules.meditation.dailyPrimary as any)[course.dayOfWeek];
          if (primaryName && teacherNameLower.includes(primaryName)) {
            score += 10000;
          }
        } else if (teacher.roleType === 'sevaka') {
          score -= 10000;
        }
      }

      // --- OM NAMO NARAYANAYA SCORING RULES ---
      const isOmNamoCourse = course.name.toLowerCase().includes('om namo') || course.name.toLowerCase().includes('narayanaya');
      if (isOmNamoCourse) {
        score += 100;
        // Narayani: Immer am Sonntag Abend macht sie das Om Namo Narayanaya
        if (course.dayOfWeek === 0 && teacherNameLower.includes('narayani')) {
          score += 10000;
        }
        // Suryani: Wird bevorzugt am Samstag für das Om Namo Narayanaya eingeteilt
        if (course.dayOfWeek === 6 && teacherNameLower.includes('suryani')) {
          score += 8000;
        }
      }

      // --- SATSANG SCORING RULES ---
      if (course.name === 'Satsang') {
        // Morgen-Satsang (07:00):
        if (course.startTime === '07:00') {
          const allowedMorningSatsang = wochenplanRules.satsang.morningAllowed;
          if (allowedMorningSatsang.some((name: string) => teacherNameLower.includes(name))) {
            score += 500;
            if (teacherNameLower.includes('burnie') && course.dayOfWeek === 1) {
              score += 2000;
            }
            // Narayani: Leitet stets den Satsang am Mittwoch morgen um 07:00 Uhr
            if (teacherNameLower.includes('narayani') && course.dayOfWeek === 3) {
              score += 10000;
            }
          } else {
            score -= 10000;
          }
        }
        
        // Abend-Satsang (20:00):
        if (course.startTime === '20:00') {
          // Mittwochs bis sonntags: Karuna ist Standard
          if ([3, 4, 5, 6, 0].includes(course.dayOfWeek)) {
            const primary = wochenplanRules.satsang.evening.wedSun.primary;
            if (teacherNameLower.includes(primary)) {
              score += 10000;
            } else {
              const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences);
              if (isPrimaryAbsent) {
                const backups = wochenplanRules.satsang.evening.wedSun.backups;
                const isBackup = backups.some((name: string) => teacherNameLower.includes(name));
                if (isBackup) {
                  score += 8000;
                  const eveningSatsangCount = workingCourses.filter(c => 
                    c.teacherId === teacher.id && 
                    c.name === 'Satsang' && 
                    c.startTime === '20:00'
                  ).length;
                  score -= eveningSatsangCount * 2000;
                } else {
                  score -= 10000;
                }
              } else {
                score -= 10000;
              }
            }
          }
          
          // Montag: Narayani ist Standard
          if (course.dayOfWeek === 1) {
            const primary = wochenplanRules.satsang.evening.mon.primary;
            if (teacherNameLower.includes(primary)) {
              score += 10000;
            } else {
              const isPrimaryAbsent = isTeacherAbsent(primary, course.dayOfWeek, targetWeekCode, absences);
              if (isPrimaryAbsent) {
                const backups = wochenplanRules.satsang.evening.mon.backups;
                const isBackup = backups.some((name: string) => teacherNameLower.includes(name));
                if (isBackup) {
                  score += 8000;
                  const eveningSatsangCount = workingCourses.filter(c => 
                    c.teacherId === teacher.id && 
                    c.name === 'Satsang' && 
                    c.startTime === '20:00'
                  ).length;
                  score -= eveningSatsangCount * 2000;
                } else {
                  score -= 10000;
                }
              } else {
                score -= 10000;
              }
            }
          }
        }
      }

      candidateScores.push({
        teacher,
        score,
        conflicts: softConflicts
      });
    }

    // Sort candidates by score descending
    candidateScores.sort((a, b) => b.score - a.score);

    // Fallback: If no candidate without hard conflicts was found for a Satsang, try again by relaxing rules
    if (candidateScores.length === 0 && course.name === 'Satsang') {
      logs.push(`  [NOTFALL] Kein konfliktfreier Lehrer für Satsang am Tag ${course.dayOfWeek} um ${course.startTime} gefunden. Versuche Regeln zu lockern...`);
      for (const teacher of yogaTeachers) {
        const teacherNameLower = teacher.name.toLowerCase();
        
        // Regel 4: Folgende Personen werden nie für einen Satsang eingeteilt: Adam, Hu, Mounir, Christopher, Suryani, Teresa, Satyam, Ulrich, Harishakti, Pranava
        const forbiddenForSatsang = ['adam', 'hu', 'mounir', 'mouniir', 'christopher', 'suryani', 'teresa', 'satyam', 'ulrich', 'harishakti', 'pranava'];
        if (forbiddenForSatsang.some(name => teacherNameLower.includes(name))) {
          continue; // Absolut verboten!
        }

        const tempLayout = workingCourses.map(x => x.id === course.id ? { ...x, teacherId: teacher.id } : { ...x });
        adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
        const adjustedCourse = tempLayout.find(x => x.id === course.id)!;

        const conflicts = validateAssignment(teacher, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);
        
        // Hard conflicts that are physical absence (cannot be relaxed under any circumstance)
        const nonRelaxableConflicts = conflicts.filter(c => {
          if (c.type !== 'hard') return false;
          const msg = c.message.toLowerCase();
          return msg.includes('abwesend') || msg.includes('urlaub') || msg.includes('krank') || msg.includes('satsang-regel 4') || msg.includes('nie für einen satsang') || msg.includes('nie satsangs') || msg.includes('verfügbar') || msg.includes('herausgenommen') || msg.includes('nicht mehr teil des teams') || msg.includes('zeitgleich im seminar') || msg.includes('im seminar') || msg.includes('yogalehrer-ausbildung') || msg.includes('zeitgleich für') || msg.includes('nicht mehr im haus') || msg.includes('noch nicht im haus') || msg.includes('aufenthaltszeitraum');
        });

        if (nonRelaxableConflicts.length === 0) {
          // Calculate score with high penalty for relaxed conflicts
          let score = 100;
          
          const plannedHours = workingCourses
            .filter(c => c.teacherId === teacher.id)
            .reduce((sum, c) => sum + (timeToMinutes(c.endTime) - timeToMinutes(c.startTime)) / 60, 0);
          score -= plannedHours * 5;

          // Huge penalty for each hard conflict we relaxed
          const hardConflictsToRelax = conflicts.filter(c => c.type === 'hard');
          score -= hardConflictsToRelax.length * 1000000;

          const combinedSoftConflicts = conflicts.map(c => {
            if (c.type === 'hard') {
              return { type: 'soft' as const, message: `[Regellockerung] ${c.message}` };
            }
            return c;
          });

          candidateScores.push({
            teacher,
            score,
            conflicts: combinedSoftConflicts
          });
        }
      }

      // Sort fallback candidates by score descending
      candidateScores.sort((a, b) => b.score - a.score);
    }

    // Fallback: If no candidate without hard conflicts was found for Om Namo Narayanaya, relax weekly ONN limit (maxOnnPerWeek)
    if (
      candidateScores.length === 0 &&
      (course.name.toLowerCase().includes('om namo') || course.name.toLowerCase().includes('narayanaya'))
    ) {
      logs.push(`  [NOTFALL] Kein konfliktfreier Lehrer für ${course.name} am Tag ${course.dayOfWeek} um ${course.startTime} gefunden. Prüfe verfügbare ONN-Lehrer mit gelockertem Wochenlimit...`);
      for (const teacher of yogaTeachers) {
        if (teacher.rules.canLeadOnn === false) continue;

        const tempLayout = workingCourses.map(x => x.id === course.id ? { ...x, teacherId: teacher.id } : { ...x });
        adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
        const adjustedCourse = tempLayout.find(x => x.id === course.id)!;

        const conflicts = validateAssignment(teacher, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);

        // Only allow relaxing the weekly maxOnnPerWeek limit; all other hard conflicts (absence, availability, overlap, Pranayama exclusion) remain strict
        const nonRelaxableConflicts = conflicts.filter(c => {
          if (c.type !== 'hard') return false;
          const msg = c.message.toLowerCase();
          const isWeeklyOnnLimit = msg.includes('maximal') && msg.includes('pro woche für om namo narayanaya');
          return !isWeeklyOnnLimit;
        });

        if (nonRelaxableConflicts.length === 0) {
          let score = 100;
          const plannedHours = workingCourses
            .filter(c => c.teacherId === teacher.id)
            .reduce((sum, c) => sum + (timeToMinutes(c.endTime) - timeToMinutes(c.startTime)) / 60, 0);
          score -= plannedHours * 5;

          const hardConflictsToRelax = conflicts.filter(c => c.type === 'hard');
          score -= hardConflictsToRelax.length * 1000000;

          const combinedSoftConflicts = conflicts.map(c => {
            if (c.type === 'hard') {
              return { type: 'soft' as const, message: `[Regellockerung] ${c.message}` };
            }
            return c;
          });

          candidateScores.push({
            teacher,
            score,
            conflicts: combinedSoftConflicts
          });
        }
      }

      candidateScores.sort((a, b) => b.score - a.score);
    }

    // Fallback: If no candidate without hard conflicts was found for a Yogastunde or Geführte Meditation,
    // only allow the exceptions explicitly permitted in "Regeln der Sevakas & weitere Regeln.txt":
    // - Yogastunden: Narayani, burnie, Abha idealerweise 3, dürfen wenn es nicht anders geht auch 4 geben (alle anderen bleiben strikt bei ihrem Limit: Karuna 4, Pranava 4, Anjali 2, Nirmaya 2, Chandrashekara 2, Alexander 2; und immer max 1 Yogastunde/Tag!).
    // - Geführte Meditation: Nirmaya, Mounir, burnie idealerweise 1x wöchentlich, dürfen bei zu wenigen Sevakas auch mehr geben.
    if (candidateScores.length === 0) {
      const cNameLower = course.name.toLowerCase();
      const cStyleLower = course.style.toLowerCase();
      const isMedCourse = (course.name === 'Geführte Meditation' || cStyleLower === 'meditation') && !cNameLower.includes('om namo') && !cNameLower.includes('narayanaya') && !cNameLower.includes('satsang');
      const isYogaCourse = !isMedCourse && !cNameLower.includes('satsang') && !cNameLower.includes('om namo') && !cNameLower.includes('narayanaya') && !cStyleLower.includes('entspannung') && !cNameLower.includes('entspannung') && !cNameLower.includes('spaziergang') && !cStyleLower.includes('sonstiges') && !cNameLower.includes('hausführung') && !cNameLower.includes('pranayama') && !cStyleLower.includes('pranayama');

      if (isYogaCourse || isMedCourse) {
        for (const teacher of yogaTeachers) {
          const tLower = teacher.name.toLowerCase();
          if (isYogaCourse) {
            // Laut Regeln dürfen NUR Narayani, burnie und Abha im Ausnahmefall 4 statt 3 Yogastunden geben
            const canDoFourYoga = tLower.includes('narayani') || tLower.includes('burnie') || tLower.includes('abha');
            if (!canDoFourYoga) continue;
          }
          if (isMedCourse) {
            // Laut Regeln dürfen NUR Nirmaya, Mounir und burnie bei Bedarf mehr als 1 geführte Meditation geben
            const canDoMoreMed = tLower.includes('nirmaya') || tLower.includes('mounir') || tLower.includes('mouniir') || tLower.includes('burnie');
            if (!canDoMoreMed || teacher.rules.canLeadMeditation === false) continue;
          }

          const tempLayout = workingCourses.map(x => x.id === course.id ? { ...x, teacherId: teacher.id } : { ...x });
          adjustRoomsForRules(tempLayout, teachers, targetWeekCode);
          const adjustedCourse = tempLayout.find(x => x.id === course.id)!;

          const conflicts = validateAssignment(teacher, adjustedCourse, tempLayout, seminarLeaderIds, targetWeekCode, teachers, absences);

          // Only allow relaxing the weekly count limit (maxYogaClassesPerWeek for Narayani/burnie/Abha up to 4, or maxMeditationPerWeek for Nirmaya/Mounir/burnie)
          const nonRelaxableConflicts = conflicts.filter(c => {
            if (c.type !== 'hard') return false;
            const msg = c.message.toLowerCase();
            const isWeeklyYogaLimit = isYogaCourse && msg.includes('maximal') && msg.includes('yogastunden wöchentlich');
            const isWeeklyMedLimit = isMedCourse && msg.includes('maximal') && msg.includes('pro woche für eine geführte meditation');
            return !isWeeklyYogaLimit && !isWeeklyMedLimit;
          });

          if (nonRelaxableConflicts.length === 0) {
            const currentYogaCount = workingCourses.filter(c => {
              if (c.teacherId !== teacher.id) return false;
              const cn = c.name.toLowerCase();
              const cs = c.style.toLowerCase();
              return !cn.includes('meditation') && !cs.includes('meditation') && !cn.includes('satsang') && !cn.includes('om namo') && !cn.includes('narayanaya') && !cs.includes('entspannung') && !cn.includes('entspannung') && !cn.includes('spaziergang') && !cs.includes('sonstiges') && !cn.includes('hausführung') && !cn.includes('pranayama') && !cs.includes('pranayama');
            }).length;

            if (isYogaCourse && currentYogaCount >= 4) {
              continue;
            }

            let score = 100;
            const plannedHours = workingCourses
              .filter(c => c.teacherId === teacher.id)
              .reduce((sum, c) => sum + (timeToMinutes(c.endTime) - timeToMinutes(c.startTime)) / 60, 0);
            score -= plannedHours * 20;

            const hardConflictsToRelax = conflicts.filter(c => c.type === 'hard');
            score -= hardConflictsToRelax.length * 1000000;

            const combinedSoftConflicts = conflicts.map(c => {
              if (c.type === 'hard') {
                return { type: 'soft' as const, message: `[Ausnahmeregel laut Dokument] ${c.message}` };
              }
              return c;
            });

            candidateScores.push({
              teacher,
              score,
              conflicts: combinedSoftConflicts
            });
          }
        }

        candidateScores.sort((a, b) => b.score - a.score);
      }
    }

    if (candidateScores.length > 0) {
      const bestCandidate = candidateScores[0];
      const index = workingCourses.findIndex(c => c.id === course.id);
      if (index !== -1) {
        workingCourses[index].teacherId = bestCandidate.teacher.id;
        workingCourses[index].teacherName = bestCandidate.teacher.name;
        workingCourses[index].isAiPlanned = true;

        // Apply custom course name based on Sevaka rules
        const tNameLower = bestCandidate.teacher.name.toLowerCase();
        const isYoga = !workingCourses[index].name.toLowerCase().includes('meditation') &&
                       !workingCourses[index].name.toLowerCase().includes('medi.') &&
                       !workingCourses[index].style.toLowerCase().includes('meditation') &&
                       !workingCourses[index].name.toLowerCase().includes('satsang') &&
                       !workingCourses[index].name.toLowerCase().includes('om namo') &&
                       !workingCourses[index].name.toLowerCase().includes('narayanaya');

        // Rule 5: Burnie beginner class rename (excluding Friday/Sunday 16:30 Ankommensstunde)
        const isAnkommenSlot = (workingCourses[index].dayOfWeek === 5 || workingCourses[index].dayOfWeek === 0) && workingCourses[index].startTime === '16:30';
        if (tNameLower.includes('burnie') && isYoga && workingCourses[index].name.toLowerCase().includes('anfänger') && !isAnkommenSlot) {
          const hasPavan = workingCourses.some(wc => wc.teacherId === bestCandidate.teacher.id && (wc.name === 'Pavanmukt Asana' || wc.name === 'Yoga Vidya meets Pavanmuktasana' || wc.name === 'Yoga Vidya Pavanmuktasana'));
          if (!hasPavan) {
            workingCourses[index].name = 'Pavanmukt Asana';
          }
        } else if (tNameLower.includes('satyam') && workingCourses[index].name === 'Mittelstufe') {
          workingCourses[index].name = 'Yoga Flow Mittelstufe';
        } else if (tNameLower.includes('abha') && workingCourses[index].name === 'Anfänger') {
          const hasYin = workingCourses.some(wc => wc.teacherId === bestCandidate.teacher.id && wc.name === 'Anfänger Yin Yoga');
          if (!hasYin) {
            workingCourses[index].name = 'Anfänger Yin Yoga';
          }
        }

        // Rule 9: Friday morning (09:15) intermediate class rename based on Pranava assignment
        if (workingCourses[index].dayOfWeek === 5 && workingCourses[index].startTime === '09:15' && workingCourses[index].name.toLowerCase().includes('mittelstufe')) {
          if (tNameLower.includes('pranava')) {
            workingCourses[index].name = 'Mittelstufe Klangyogastunde';
          } else {
            workingCourses[index].name = 'Mittelstufe';
          }
        }

        // Thursday 16:15 (and Saturday 16:15) intermediate class rename based on Anjali assignment (Mittelstufe Mantrayogastunde)
        if ((workingCourses[index].dayOfWeek === 4 || workingCourses[index].dayOfWeek === 6) && workingCourses[index].startTime === '16:15' && workingCourses[index].name.toLowerCase().includes('mittelstufe')) {
          if (tNameLower.includes('anjali')) {
            workingCourses[index].name = 'Mittelstufe Mantrayogastunde';
          } else {
            workingCourses[index].name = 'Mittelstufe';
          }
        }

        // Thursday 21:10 Entspannungsangebot rename based on assigned teacher (burnie -> Peziebälle, Pranava -> Klangreise, Hu -> Entspannungsangebot)
        if (workingCourses[index].dayOfWeek === 4 && workingCourses[index].startTime === '21:10') {
          if (tNameLower.includes('burnie')) {
            workingCourses[index].name = 'Entspannungsangebot: Peziebälle';
          } else if (tNameLower.includes('pranava')) {
            workingCourses[index].name = 'Entspannungsangebot: Klangreise';
          } else if (tNameLower.includes('hu')) {
            workingCourses[index].name = 'Entspannungsangebot: Yogageschichten am Kamin';
          }
        }
        
        logs.push(`✓ Zuweisung erfolgreich: ${bestCandidate.teacher.name} (Score: ${bestCandidate.score.toFixed(0)})`);
        if (workingCourses[index].isFixedAgreement && (workingCourses[index].agreedTeacherId || workingCourses[index].agreedTeacherName)) {
          const agreedId = workingCourses[index].agreedTeacherId;
          const agreedName = workingCourses[index].agreedTeacherName || teachers.find(t => t.id === agreedId)?.name || 'Stamm-Lehrkraft';
          if (bestCandidate.teacher.id !== agreedId && bestCandidate.teacher.name.toLowerCase().trim() !== agreedName.toLowerCase().trim()) {
            logs.push(`  [Vertretung für fest vereinbarten Slot] ${bestCandidate.teacher.name} übernimmt Vertretung für ${agreedName} am ${getDayName(course.dayOfWeek)} (${course.startTime}) wegen Abwesenheit laut Seva-Frei-Kalender.`);
          }
        }
        if (bestCandidate.conflicts.length > 0) {
          logs.push(`  Hinweis: ${bestCandidate.conflicts[0].message}`);
        }
      }
    } else {
      logs.push(`⚠️ Kein passender Yogalehrer ohne harte Konflikte für "${course.name}" gefunden.`);
    }
  }

  // Final name sweep to ensure custom names are consistently applied
  workingCourses.forEach(c => {
    if (!c.teacherId) return;
    const teacher = teachers.find(t => t.id === c.teacherId);
    if (!teacher) return;
    const tNameLower = teacher.name.toLowerCase();

    const isAnkommenSlot = (c.dayOfWeek === 5 || c.dayOfWeek === 0) && c.startTime === '16:30';
    // Look up teacher custom course renames dynamically (excluding Friday/Sunday 16:30 Ankommensstunde)
    const teacherKey = Object.keys(wochenplanRules.teachers).find(k => tNameLower.includes(k) || k.includes(tNameLower));
    const tRules = teacherKey ? (wochenplanRules.teachers as any)[teacherKey] : null;
    if (!isAnkommenSlot && tRules && tRules.customCourseNames && tRules.customCourseNames.length > 0) {
      tRules.customCourseNames.forEach((item: any) => {
        if (c.name.toLowerCase().includes(item.originalName.toLowerCase())) {
          c.name = item.customName;
        }
      });
    }
  });

  // Apply room rules to auto-adjust rooms based on final teacher assignments (before Burnie's Pavanmukt Asana rename so Mittelstufe vs Anfänger room logic is preserved)
  adjustRoomsForRules(workingCourses, teachers, targetWeekCode);

  // Post-process Burnie's Pavanmukt Asana rule across ALL courses (static and AI-planned)
  const burnieClasses = workingCourses.filter(c => {
    if (!c.teacherId) return false;
    const teacher = teachers.find(t => t.id === c.teacherId);
    return teacher && teacher.name.toLowerCase().includes('burnie');
  });

  // Sort them so we consistently pick the "first" one in Rapla week order (Fr -> Sa -> So -> Mo -> Di -> Mi -> Do)
  const raplaOrderForBurnie: Record<number, number> = { 5: 0, 6: 1, 0: 2, 1: 3, 2: 4, 3: 5, 4: 6 };
  burnieClasses.sort((a, b) => {
    const da = raplaOrderForBurnie[a.dayOfWeek] ?? a.dayOfWeek;
    const dbDay = raplaOrderForBurnie[b.dayOfWeek] ?? b.dayOfWeek;
    if (da !== dbDay) return da - dbDay;
    return a.startTime.localeCompare(b.startTime);
  });

  let pavanCount = 0;
  burnieClasses.forEach(c => {
    const isAnkommenSlot = (c.dayOfWeek === 5 || c.dayOfWeek === 0) && c.startTime === '16:30';
    const wasIntermediateSlot = c.id.endsWith('-25') || c.roomId === 'room-5' || (targetWeekCode === '2026-W48' && c.dayOfWeek === 0 && c.startTime === '09:15' && c.roomId === 'room-2');
    if (c.name === 'Pavanmukt Asana' || c.name === 'Yoga Vidya meets Pavanmuktasana' || c.name === 'Yoga Vidya Pavanmuktasana') {
      if (isAnkommenSlot) {
        c.name = wasIntermediateSlot ? 'Mittelstufe Ankommensstunde' : 'Anfänger Ankommensstunde';
        return;
      }
      pavanCount++;
      if (pavanCount > 1) {
        c.name = wasIntermediateSlot ? 'Mittelstufe' : 'Anfänger';
      } else {
        c.name = 'Pavanmukt Asana'; // Ensure exact correct name
      }
    }
  });

  if (pavanCount === 0) {
    // If he doesn't have one yet, rename his first regular yoga class of the week (Anfänger or Mittelstufe, excluding 16:30 Ankommensstunde and Pranayama)
    const firstBurnieYoga = burnieClasses.find(c => {
      const isAnkommenSlot = (c.dayOfWeek === 5 || c.dayOfWeek === 0) && c.startTime === '16:30';
      if (isAnkommenSlot) return false;
      const cn = c.name.toLowerCase();
      const cs = c.style.toLowerCase();
      const isYoga = !cn.includes('meditation') && !cs.includes('meditation') && !cn.includes('satsang') && !cn.includes('om namo') && !cn.includes('narayanaya') && !cn.includes('pranayama') && !cs.includes('pranayama') && !cs.includes('entspannung') && !cn.includes('peziebälle') && !cs.includes('sonstiges') && !cn.includes('hausführung');
      return isYoga && (cn.includes('anfänger') || cn.includes('mittelstufe'));
    });
    if (firstBurnieYoga) {
      firstBurnieYoga.name = 'Pavanmukt Asana';
    }
  }

  // Synchronize teacherName with final teacherId across all courses
  workingCourses.forEach(c => {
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

  const assignedCount = workingCourses.filter(c => c.teacherId !== null && c.isAiPlanned).length;
  logs.push(`Planung abgeschlossen. ${assignedCount} von ${coursesToPlan.length} Kursen wurden erfolgreich zugewiesen.`);
  
  return {
    plannedCourses: workingCourses,
    logs
  };
}

// Room rule validation from Raum Regeln.txt
export function validateRoomRules(
  course: Course,
  allCourses: Course[],
  teachers: Teacher[],
  targetWeekCode?: string
): ConflictMessage[] {
  const conflicts: ConflictMessage[] = [];
  const nameLower = course.name.toLowerCase();
  const styleLower = course.style.toLowerCase();

  if ((course.id || '').includes('-tdot-') || (targetWeekCode === '2026-W44' && course.dayOfWeek === 6)) {
    return conflicts;
  }

  const isBeginner = nameLower.includes('anfänger');
  const isIntermediate = nameLower.includes('mittelstufe');
  const isOnn = nameLower.includes('om namo') || nameLower.includes('narayanaya');

  // Check 4-week Yogalehrerausbildung (YLA: 30.08.2026 – 27.09.2026)
  if (targetWeekCode) {
    const courseDate = getLocalDateForDay(targetWeekCode, course.dayOfWeek);
    if (isDateInYlaRange(courseDate)) {
      if (isOnn) {
        if (course.roomId !== 'room-1') { // Devi
          conflicts.push({
            type: 'soft',
            message: `Hinweis: In den YLA-Wochen findet Om Namo Narayanaya standardmäßig im Devi Raum statt.`
          });
        }
      } else if (isBeginner) {
        if (course.roomId !== 'room-4') { // Sitaram
          conflicts.push({
            type: 'soft',
            message: `Hinweis: In den YLA-Wochen finden Anfängerstunden standardmäßig im Sitaram Raum statt.`
          });
        }
      } else if (isIntermediate) {
        if (course.roomId !== 'room-3') { // Hanuman
          conflicts.push({
            type: 'soft',
            message: `Hinweis: In den YLA-Wochen finden Mittelstufenstunden standardmäßig im Hanuman Raum statt.`
          });
        }
      }
      return conflicts;
    }
  }

  // 1. Pranayama rule: Pranayama always in Radhakrishna (room-2), except when blocked by an active seminar
  if (nameLower.includes('pranayama') || styleLower.includes('pranayama')) {
    const isPranayamaRoomBlockedBySeminar = targetWeekCode
      ? !!getSeminarRoomConflict('room-2', course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name, course.style)
      : false;
    if (!isPranayamaRoomBlockedBySeminar && course.roomId !== 'room-2') {
      conflicts.push({
        type: 'soft',
        message: `Pranayama-Stunden finden standardmäßig im Radhakrishna Raum statt.`
      });
    }
  }

  // 1b. Seminar room occupancy check (Hard): Check if the course's assigned room is blocked by an active seminar
  if (targetWeekCode) {
    const semRoomConflict = getSeminarRoomConflict(
      course.roomId,
      course.dayOfWeek,
      course.startTime,
      course.endTime,
      targetWeekCode,
      course.name,
      course.style
    );
    if (semRoomConflict) {
      conflicts.push({
        type: 'hard',
        message: `Raumkonflikt mit Seminar „${semRoomConflict.seminarShortTitle}“: Der Raum (${semRoomConflict.roomName}) ist zur Kurszeit durch „${semRoomConflict.slotTitle}“ (${semRoomConflict.timeRange}) belegt.`
      });
    }
  }

  // 2. Beginner rule: Yoga beginner classes in Radhakrishna (room-2), except when parallel to Pranava's Klangyogastunde Mittelstufe (then Tripura room-5) or when blocked by a seminar
  if (isBeginner) {
    // Check if there is a parallel Klangyogastunde taught by Pranava
    const hasParallelPranavaKlang = allCourses.some(c => {
      if (c.id === course.id) return false;
      if (c.dayOfWeek !== course.dayOfWeek || c.startTime !== course.startTime) return false;
      if (!c.name.toLowerCase().includes('mittelstufe') || !c.name.toLowerCase().includes('klang')) return false;
      if (!c.teacherId) return false;
      const t = teachers.find(x => x.id === c.teacherId);
      return t && t.name.toLowerCase().includes('pranava');
    });

    const preferredRoom = hasParallelPranavaKlang ? 'room-5' : 'room-2';
    const isPreferredRoomBlockedBySeminar = targetWeekCode
      ? !!getSeminarRoomConflict(preferredRoom, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name, course.style)
      : false;

    if (!isPreferredRoomBlockedBySeminar) {
      if (hasParallelPranavaKlang) {
        if (course.roomId !== 'room-5') {
          conflicts.push({
            type: 'soft',
            message: `Da parallel eine Klangyogastunde Mittelstufe von Pranava stattfindet, sollte die Anfängerstunde im Tripura Raum stattfinden.`
          });
        }
      } else {
        if (course.roomId !== 'room-2') {
          conflicts.push({
            type: 'soft',
            message: `Yoga-Anfängerstunden finden standardmäßig im Radhakrishna Raum statt.`
          });
        }
      }
    }
  }

  // 3. Intermediate rule: Yoga intermediate classes in Tripura (room-5), except when taught by Pranava as Klangyogastunde (then Radhakrishna room-2) or when blocked by a seminar / open seminar class
  if (isIntermediate) {
    const isKlang = nameLower.includes('klang');
    let isPranava = false;
    if (course.teacherId) {
      const t = teachers.find(x => x.id === course.teacherId);
      if (t && t.name.toLowerCase().includes('pranava')) {
        isPranava = true;
      }
    }

    const preferredRoom = isKlang && isPranava ? 'room-2' : 'room-5';
    const isPreferredRoomBlockedBySeminar = targetWeekCode
      ? !!getSeminarRoomConflict(preferredRoom, course.dayOfWeek, course.startTime, course.endTime, targetWeekCode, course.name, course.style)
      : false;
    const isPreferredRoomOccupiedBySpecialYoga = allCourses.some(c =>
      c.id !== course.id &&
      c.dayOfWeek === course.dayOfWeek &&
      isOverlapping(c.startTime, c.endTime, course.startTime, course.endTime) &&
      c.roomId === preferredRoom &&
      (c.name.toLowerCase().includes('räkel') || c.name.toLowerCase().includes('raekel') || c.name.toLowerCase().includes('yogilates') || c.name.toLowerCase().includes('jogi-lates'))
    );

    if (!isPreferredRoomBlockedBySeminar && !isPreferredRoomOccupiedBySpecialYoga) {
      if (isKlang && isPranava) {
        if (course.roomId !== 'room-2') {
          conflicts.push({
            type: 'soft',
            message: `Klangyogastunden Mittelstufe von Pranava sollten im Radhakrishna Raum stattfinden.`
          });
        }
      } else {
        if (course.roomId !== 'room-5') {
          conflicts.push({
            type: 'soft',
            message: `Yoga-Mittelstufen sollten standardmäßig im Tripura Raum stattfinden.`
          });
        }
      }
    }
  }

  // 4. Yogageschichten am Kamin rule: always im Kaminzimmer (room-6)
  if (nameLower.includes('yogageschichten am kamin') || nameLower.includes('am kamin') || nameLower.includes('kaminzimmer')) {
    if (course.roomId !== 'room-6') {
      conflicts.push({
        type: 'soft',
        message: `Yogageschichten am Kamin finden standardmäßig im Kaminzimmer statt.`
      });
    }
  }

  // 5. Meditativer Spaziergang rule: always im Eingangsbereich (room-7)
  if (nameLower.includes('spaziergang') || nameLower.includes('eingangsbereich')) {
    if (course.roomId !== 'room-7') {
      conflicts.push({
        type: 'soft',
        message: `Der meditative Spaziergang findet standardmäßig im Eingangsbereich statt.`
      });
    }
  }

  // 6. Hausführung rule: always im Eingangsbereich (room-7)
  if (nameLower.includes('hausführung') || nameLower.includes('hausfuehrung')) {
    if (course.roomId !== 'room-7') {
      conflicts.push({
        type: 'soft',
        message: `Hausführungen finden standardmäßig im Eingangsbereich statt.`
      });
    }
  }

  return conflicts;
}

// Room auto-adjustment logic
export function adjustRoomsForRules(courses: Course[], teachers: Teacher[], targetWeekCode?: string): Course[] {
  courses.forEach(course => {
    if ((course.id || '').includes('-tdot-') || (targetWeekCode === '2026-W44' && course.dayOfWeek === 6)) {
      return;
    }
    const nameLower = course.name.toLowerCase();
    const styleLower = course.style.toLowerCase();

    // 0. Yogageschichten am Kamin rule
    if (nameLower.includes('yogageschichten am kamin') || nameLower.includes('am kamin') || nameLower.includes('kaminzimmer')) {
      course.roomId = 'room-6'; // Kaminzimmer
      return;
    }

    // 0b. Meditativer Spaziergang rule
    if (nameLower.includes('spaziergang') || nameLower.includes('eingangsbereich')) {
      course.roomId = 'room-7'; // Eingangsbereich
      return;
    }

    // 0c. Hausführung rule
    if (nameLower.includes('hausführung') || nameLower.includes('hausfuehrung')) {
      course.roomId = 'room-7'; // Eingangsbereich
      return;
    }

    // 0d. Räkelyoga / Yogilates open class rule: always im Tripura-Raum (room-5)
    if (nameLower.includes('räkel') || nameLower.includes('raekel') || nameLower.includes('yogilates') || nameLower.includes('jogi-lates')) {
      course.roomId = 'room-5'; // Tripura
      return;
    }

    // 0e. YL-Schulung rule: always im Tripura-Raum (room-5)
    if (nameLower.includes('schulung') || styleLower.includes('schulung')) {
      course.roomId = 'room-5'; // Tripura
      return;
    }

    const isBeginner = nameLower.includes('anfänger');
    const isIntermediate = nameLower.includes('mittelstufe');
    const isOnn = nameLower.includes('om namo') || nameLower.includes('narayanaya');
    const isEntspannung = styleLower.includes('entspannung') || nameLower.includes('entspannung') || nameLower.includes('klangreise') || nameLower.includes('peziebälle');

    // Check 4-week Yogalehrerausbildung (YLA: 30.08.2026 – 27.09.2026)
    if (targetWeekCode) {
      const courseDate = getLocalDateForDay(targetWeekCode, course.dayOfWeek);
      if (isDateInYlaRange(courseDate)) {
        const isAfterYlaEnd = courseDate === '2026-09-27' && course.startTime >= '16:30';
        if (!isAfterYlaEnd) {
          if (isOnn) {
            course.roomId = 'room-1'; // Devi
          } else if (isBeginner) {
            course.roomId = 'room-4'; // Sitaram
          } else if (isIntermediate) {
            course.roomId = 'room-3'; // Hanuman
          }
          return;
        }
      }
    }

    // 1. Pranayama rule
    if (nameLower.includes('pranayama') || styleLower.includes('pranayama')) {
      course.roomId = 'room-2'; // Radhakrishna
      return;
    }

    // 2. Beginner/Intermediate rules
    if (isBeginner) {
      // Look for a parallel Klangyogastunde taught by Pranava
      const hasParallelPranavaKlang = courses.some(c => {
        if (c.id === course.id) return false;
        if (c.dayOfWeek !== course.dayOfWeek || c.startTime !== course.startTime) return false;
        if (!c.name.toLowerCase().includes('mittelstufe') || !c.name.toLowerCase().includes('klang')) return false;
        if (!c.teacherId) return false;
        const t = teachers.find(x => x.id === c.teacherId);
        return t && t.name.toLowerCase().includes('pranava');
      });

      if (hasParallelPranavaKlang) {
        course.roomId = 'room-5'; // Tripura
      } else {
        course.roomId = 'room-2'; // Radhakrishna
      }
    } else if (isIntermediate) {
      const isKlang = nameLower.includes('klang');
      let isPranava = false;
      if (course.teacherId) {
        const t = teachers.find(x => x.id === course.teacherId);
        if (t && t.name.toLowerCase().includes('pranava')) {
          isPranava = true;
        }
      }

      if (isKlang && isPranava) {
        course.roomId = 'room-2'; // Radhakrishna
      } else {
        course.roomId = 'room-5'; // Tripura
      }
    } else if (isEntspannung) {
      course.roomId = 'room-2'; // Montags & donnerstags 21:10 standardmäßig im Radha Krishna Raum (wird im 2. Pass bei Seminarbelegung auf Tripura verlegt)
    }
  });

  // Second pass: Relocate courses if their assigned room is blocked by an active seminar or occupied by a parallel course (e.g. Räkelyoga in Tripura)
  if (targetWeekCode) {
    const courseDateSample = getLocalDateForDay(targetWeekCode, 5);
    if (!isDateInYlaRange(courseDateSample)) {
      courses.forEach(course => {
        if ((course.id || '').includes('-tdot-') || (targetWeekCode === '2026-W44' && course.dayOfWeek === 6)) {
          return;
        }
        const nameLower = course.name.toLowerCase();
        const styleLower = course.style.toLowerCase();
        if (
          nameLower.includes('schulung') ||
          styleLower.includes('schulung') ||
          nameLower.includes('räkel') ||
          nameLower.includes('raekel') ||
          nameLower.includes('yogilates') ||
          nameLower.includes('jogi-lates') ||
          nameLower.includes('am kamin') ||
          nameLower.includes('spaziergang') ||
          nameLower.includes('hausführung') ||
          nameLower.includes('hausfuehrung')
        ) {
          return;
        }

        const isBeginner = nameLower.includes('anfänger');
        const isIntermediate = nameLower.includes('mittelstufe');
        const isPranayama = nameLower.includes('pranayama') || styleLower.includes('pranayama');
        const isEntspannung = styleLower.includes('entspannung') || nameLower.includes('entspannung') || nameLower.includes('klangreise') || nameLower.includes('peziebälle');
        const isSatsang = nameLower.includes('satsang');
        const isOnn = nameLower.includes('om namo') || nameLower.includes('narayanaya');
        const isBuffetOrSonstiges = styleLower.includes('buffet') || styleLower.includes('sonstiges') || nameLower.includes('buffet');
        const isRelocatableGeneralYoga = !isSatsang && !isOnn && !isBuffetOrSonstiges && (
          nameLower.includes('yoga') || styleLower.includes('hatha') || styleLower.includes('yin') || styleLower.includes('flow') || styleLower.includes('klang') || styleLower.includes('meditation')
        );

        if (!isBeginner && !isIntermediate && !isEntspannung && !isPranayama && !isRelocatableGeneralYoga) {
          return;
        }

        const isRoomTakenByParallelCourse = (candRoomId: string): boolean => {
          return courses.some(other => {
            if (other.id === course.id || other.dayOfWeek !== course.dayOfWeek) return false;
            if (other.roomId !== candRoomId) return false;
            const oName = other.name.toLowerCase();
            const oStyle = (other.style || '').toLowerCase();
            // YL-Schulung in Tripura is in harmony with Mittelstufe in Tripura
            if (oName.includes('schulung') || oStyle.includes('schulung')) return false;
            return isOverlapping(course.startTime, course.endTime, other.startTime, other.endTime);
          });
        };

        const hasSemConflict = !!getSeminarRoomConflict(
          course.roomId,
          course.dayOfWeek,
          course.startTime,
          course.endTime,
          targetWeekCode,
          course.name,
          course.style
        );
        const hasParallelConflict = isRoomTakenByParallelCourse(course.roomId);

        if (hasSemConflict || hasParallelConflict) {
          const isW48Sunday0915Mittelstufe =
            targetWeekCode === '2026-W48' && course.dayOfWeek === 0 && course.startTime === '09:15' && isIntermediate;
          const fallbackOrder = isW48Sunday0915Mittelstufe
            ? ['room-2', 'room-4', 'room-3', 'room-5', 'room-1']
            : isIntermediate
              ? ['room-5', 'room-4', 'room-3', 'room-2', 'room-1']
              : ['room-2', 'room-5', 'room-4', 'room-3', 'room-1'];

          for (const candRoomId of fallbackOrder) {
            const candSemConflict = getSeminarRoomConflict(
              candRoomId,
              course.dayOfWeek,
              course.startTime,
              course.endTime,
              targetWeekCode,
              course.name,
              course.style
            );
            if (!candSemConflict && !isRoomTakenByParallelCourse(candRoomId)) {
              course.roomId = candRoomId;
              break;
            }
          }
        }
      });
    }
  }

  return courses;
}

// Name auto-adjustment logic
export function adjustNamesForRules(courses: Course[], teachers: Teacher[]): Course[] {
  courses.forEach(course => {
    if (!course.teacherId) {
      // Revert to template name if possible, or keep original
      if (course.name === 'Yoga Vidya meets Pavanmuktasana' || course.name === 'Yoga Vidya Pavanmuktasana' || course.name === 'Yoga Flow Mittelstufe' || course.name === 'Anfänger Yin Yoga') {
        course.name = course.name.includes('Mittelstufe') ? 'Mittelstufe' : 'Anfänger';
      }
      if (course.dayOfWeek === 5 && course.startTime === '09:15' && course.name === 'Mittelstufe Klangyogastunde') {
        course.name = 'Mittelstufe';
      }
      return;
    }
    const teacher = teachers.find(t => t.id === course.teacherId);
    if (!teacher) return;
    const tNameLower = teacher.name.toLowerCase();

    const isYoga = !course.name.toLowerCase().includes('meditation') &&
                   !course.name.toLowerCase().includes('medi.') &&
                   !course.style.toLowerCase().includes('meditation') &&
                   !course.name.toLowerCase().includes('satsang') &&
                   !course.name.toLowerCase().includes('om namo') &&
                   !course.name.toLowerCase().includes('narayanaya');

    if (isYoga) {
      // Identify base type
      let baseType = 'Unknown';
      if (course.name.toLowerCase().includes('anfänger') || course.name === 'Yoga Vidya meets Pavanmuktasana' || course.name === 'Yoga Vidya Pavanmuktasana' || course.name === 'Anfänger Yin Yoga') {
        baseType = 'Anfänger';
      } else if (course.name.toLowerCase().includes('mittelstufe') || course.name === 'Yoga Flow Mittelstufe' || course.name === 'Mittelstufe Klangyogastunde') {
        baseType = 'Mittelstufe';
      }

      if (baseType !== 'Unknown') {
        const isFridayOrSundayAfternoonAnkommen = (course.dayOfWeek === 5 || course.dayOfWeek === 0) && course.startTime === '16:30';

        if (isFridayOrSundayAfternoonAnkommen) {
          course.name = baseType === 'Anfänger' ? 'Anfänger Ankommensstunde' : 'Mittelstufe Ankommensstunde';
        } else {
          // Step 1: Revert all custom names to their standard template names based on time for non-Ankommensstunden
          if (course.name === 'Yoga Vidya meets Pavanmuktasana' || course.name === 'Yoga Vidya Pavanmuktasana' || course.name === 'Yoga Flow Mittelstufe' || course.name === 'Anfänger Yin Yoga' || course.name === 'Mittelstufe Klangyogastunde') {
            course.name = baseType;
          }

          // Step 2: Apply specific sevaka rules for other times
          if (tNameLower.includes('burnie') && baseType === 'Anfänger') {
            const hasPavan = courses.some(wc => wc.teacherId === course.teacherId && (wc.name === 'Yoga Vidya meets Pavanmuktasana' || wc.name === 'Yoga Vidya Pavanmuktasana'));
            if (!hasPavan) {
              course.name = 'Yoga Vidya meets Pavanmuktasana';
            }
          }
          else if (tNameLower.includes('satyam') && baseType === 'Mittelstufe') {
            course.name = 'Yoga Flow Mittelstufe';
          }
          else if (tNameLower.includes('abha') && baseType === 'Anfänger') {
            const hasYin = courses.some(wc => wc.teacherId === course.teacherId && wc.name === 'Anfänger Yin Yoga');
            if (!hasYin) {
              course.name = 'Anfänger Yin Yoga';
            }
          }
        }
      }
    }

    // 4. Friday morning (09:15) intermediate class rename based on Pranava assignment
    if (course.dayOfWeek === 5 && course.startTime === '09:15' && course.name.toLowerCase().includes('mittelstufe')) {
      if (tNameLower.includes('pranava')) {
        course.name = 'Mittelstufe Klangyogastunde';
      } else {
        course.name = 'Mittelstufe';
      }
    }
  });

  return courses;
}

// Combined adjustment logic
export function adjustCoursesForRules(courses: Course[], teachers: Teacher[], targetWeekCode?: string): Course[] {
  adjustNamesForRules(courses, teachers);
  adjustRoomsForRules(courses, teachers, targetWeekCode);
  return courses;
}

// ============================================================================
// Interactive Teacher Suggestion & Suitability Ranking Engine (Wochenplanung)
// ============================================================================

export type SuitabilityTier = 'ideal' | 'good' | 'conditional' | 'unavailable';

export type CandidateRoleLabel =
  | 'Sevaka'
  | 'Karma-Yogi'
  | 'Langzeit-Mithelfer'
  | 'Gast im Haus'
  | 'Extern';

export interface TeacherRecommendation {
  teacher: Teacher;
  rank: number; // 1-based rank among suggested candidates
  score: number;
  tier: SuitabilityTier;
  tierLabel: string;
  roleLabel: CandidateRoleLabel;
  reasons: string[];
  warnings: string[];
  blockers: string[];
  stats: {
    weeklyHours: number;
    categoryCount: number;
    categoryMax: number | null;
    categoryLabel: string;
    sameDayCount: number;
  };
  isPrimaryForSlot: boolean;
  isInSuggestionPool: boolean;
}

const PERMANENTLY_EXCLUDED_TEACHER_TOKENS = ['satyam', 'harishakti', 'ulrich', 'adam'];

function isPermanentlyExcludedTeacher(teacher: Teacher): boolean {
  const n = (teacher.name || '').toLowerCase().trim();
  if (!n || n.startsWith('!') || n === 'offen' || n === 'unbesetzt') return true;
  if (n.includes('satyam') && !n.includes('meinberg')) return true;
  return PERMANENTLY_EXCLUDED_TEACHER_TOKENS.some(tok => tok !== 'satyam' && n.includes(tok));
}

function getCourseCategoryForRanking(course: Course):
  | 'yoga'
  | 'meditation'
  | 'satsang'
  | 'satsang_einfuehrung'
  | 'onn'
  | 'pranayama'
  | 'entspannung'
  | 'spaziergang'
  | 'hausfuehrung'
  | 'sonstiges' {
  const nameLower = (course.name || '').toLowerCase();
  const styleLower = (course.style || '').toLowerCase();

  if (nameLower.includes('om namo') || nameLower.includes('narayanaya')) return 'onn';
  if (nameLower.includes('pranayama') || styleLower.includes('pranayama')) return 'pranayama';
  if (nameLower.includes('satsang') && (nameLower.includes('einführung') || nameLower.includes('einfuehrung'))) {
    return 'satsang_einfuehrung';
  }
  if (nameLower.includes('satsang')) return 'satsang';
  if (nameLower.includes('hausführung') || nameLower.includes('hausfuehrung')) return 'hausfuehrung';
  if (nameLower.includes('spaziergang')) return 'spaziergang';
  if (
    styleLower.includes('entspannung') ||
    nameLower.includes('entspannung') ||
    nameLower.includes('klangreise') ||
    nameLower.includes('yogageschichten am kamin') ||
    nameLower.includes('peziebälle') ||
    nameLower.includes('yoganidra')
  ) {
    return 'entspannung';
  }
  if (nameLower.includes('meditation') || nameLower.includes('medi.') || styleLower.includes('meditation')) {
    return 'meditation';
  }
  if (
    styleLower.includes('sonstiges') ||
    styleLower.includes('buffet') ||
    styleLower.includes('schulung') ||
    nameLower.includes('schulung') ||
    nameLower.includes('rezeption') ||
    nameLower.includes('infopoint') ||
    nameLower.includes('yoga-shop') ||
    nameLower.includes('begrüßung') ||
    nameLower.includes('ausbildung') ||
    nameLower.includes('mantra-singen')
  ) {
    return 'sonstiges';
  }
  return 'yoga';
}

function getStayDurationDays(teacher: Teacher): number | null {
  if (!teacher.stayStartDate || !teacher.stayEndDate) return null;
  const s = new Date(teacher.stayStartDate + 'T00:00:00');
  const e = new Date(teacher.stayEndDate + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / 86400000));
}

export function getCandidateRoleLabel(teacher: Teacher): CandidateRoleLabel {
  if (teacher.roleType === 'sevaka') return 'Sevaka';
  const combinedNotes = `${teacher.name || ''} ${teacher.stayNotes || ''} ${teacher.customWishes || ''}`.toLowerCase();
  if (combinedNotes.includes('langzeit') || combinedNotes.includes('mithelfer')) {
    return 'Langzeit-Mithelfer';
  }
  if (teacher.roleType === 'karma_yogi') {
    const stayDays = getStayDurationDays(teacher);
    if ((stayDays !== null && stayDays >= 28) || (teacher.stayStartDate && !teacher.stayEndDate)) {
      return 'Langzeit-Mithelfer';
    }
    return 'Karma-Yogi';
  }
  if (teacher.roleType === 'guest_teacher') return 'Gast im Haus';
  return 'Extern';
}

function isPureRoomConflictMessage(message: string): boolean {
  const m = (message || '').toLowerCase();
  return (
    m.startsWith('raumkonflikt mit seminar') ||
    m.includes('finden standardmäßig im') ||
    m.includes('findet standardmäßig im') ||
    m.includes('sollten standardmäßig im') ||
    m.includes('sollte die anfängerstunde im tripura raum') ||
    m.includes('klangyogastunden mittelstufe von pranava sollten im radhakrishna')
  );
}

function isRelaxableHardConflictForRanking(message: string): {
  relaxable: boolean;
  kind: 'primary_reserved' | 'weekly_limit' | 'level_preference' | 'consecutive_days' | 'hard_blocker';
} {
  const m = (message || '').toLowerCase();

  // Primary / standard rotation reservation (another person is first choice, so this candidate is a valid backup/substitute)
  if (
    m.includes('muss die mittelstufe ankommensstunde leiten') ||
    m.includes('muss die anfängerstunde am freitag') ||
    m.includes('muss die hausführung übernehmen') ||
    m.includes('sonntags muss abwechselnd') ||
    m.includes('leitet mittwochs bis sonntags den abend-satsang') ||
    m.includes('leitet montags den abend-satsang') ||
    m.includes('darf nur von') && m.includes('geleitet werden (es sei denn') ||
    m.includes('steht am sonntag zur verfügung und muss für pranayama') ||
    m.includes('freitags darf die satsang einführung nur von') ||
    m.includes('wird von pranava geleitet') ||
    m.includes('werden von hu geleitet') ||
    m.includes('wird stattdessen ein entspannungsangebot von burnie') ||
    m.includes('wird von burnie geleitet')
  ) {
    return { relaxable: true, kind: 'primary_reserved' };
  }

  // Weekly count limit reached (physically available & qualified, but quota already full)
  if (
    (m.includes('maximal') && m.includes('yogastunden wöchentlich')) ||
    (m.includes('maximal') && m.includes('pro woche für eine geführte meditation')) ||
    (m.includes('maximal') && m.includes('pro woche für om namo narayanaya')) ||
    (m.includes('maximal') && m.includes('pro woche für einen satsang am morgen')) ||
    (m.includes('maximal einmal pro woche für eine hausführung')) ||
    (m.includes('maximal einmal wöchentlich für die satsang einführung')) ||
    (m.includes('maximal') && m.includes('wöchentlich für eine anfängerstunde')) ||
    (m.includes('wöchentlich für eine yin yoga anfängerstunde'))
  ) {
    return { relaxable: true, kind: 'weekly_limit' };
  }

  // Consecutive yoga days preference (Chandrashekara)
  if (m.includes('nicht an zwei aufeinanderfolgenden tagen')) {
    return { relaxable: true, kind: 'consecutive_days' };
  }

  return { relaxable: false, kind: 'hard_blocker' };
}

function formatShortBlocker(message: string): string {
  const m = (message || '').toLowerCase();
  if (m.includes('seva-frei') || m.includes('regulärer freier wochentag')) return 'Seva-frei';
  if (m.includes('abwesend')) {
    const typeMatch = message.match(/abwesend\s*\(([^):]+)/i);
    return typeMatch ? `Abwesend (${typeMatch[1].trim()})` : 'Abwesend';
  }
  if (m.includes('noch nicht im haus')) return 'Noch nicht im Haus';
  if (m.includes('nicht mehr im haus')) return 'Nicht mehr im Haus';
  if (m.includes('zur gleichen zeit bereits eine andere klasse')) return 'Zeitkonflikt';
  if (m.includes('zeitgleich im seminar') || m.includes('ist im seminar')) return 'Im Seminar eingeteilt';
  if (m.includes('yogalehrer-ausbildung')) return 'In YLA eingeteilt';
  if (m.includes('zwei yogastunden am selben tag') || m.includes('eine yogastunde pro tag')) return 'Schon 1 Yogastunde heute';
  if (m.includes('gibt keine yogastunden') || m.includes('nicht für das unterrichten von yogastunden')) return 'Kein Yogalehrer';
  if (m.includes('nie für einen satsang') || m.includes('nie satsangs') || m.includes('nicht für das leiten von satsangs')) return 'Leitet keine Satsangs';
  if (m.includes('morgens keinen satsang')) return 'Kein Morgen-Satsang';
  if (m.includes('keine geführte meditation') || m.includes('nicht für das anleiten von geführten meditationen')) return 'Keine gef. Meditation';
  if (m.includes('nicht für das leiten von om namo')) return 'Kein Om Namo';
  if (m.includes('nicht für die satsang einführung')) return 'Keine Satsang-Einf.';
  if (m.includes('pranayama')) return 'Kein Pranayama';
  if (m.includes('hausführung')) return 'Keine Hausführung';
  if (m.includes('entspannungsangebote')) return 'Kein Entspannungsang.';
  if (m.includes('nicht verfügbar') || m.includes('nicht einplanbar') || m.includes('dienstags nachmittags')) return 'Zeitlich nicht verfügbar';
  if (m.includes('unterrichtet ausschließlich mittelstufen-yogastunden')) return 'Unterrichtet nur Mittelstufe';
  if (m.includes('nirmaya gibt ausschließlich')) return 'Nur Sa/Mo/Do 09:15 Anfänger';
  if (m.includes('hu darf nur donnerstags oder samstags')) return 'Nur Do/Sa für ONN';
  if (m.includes('nicht zu weit auseinanderliegen')) return 'Tagesabstand zu groß';
  if (m.includes('nach dem brunch')) return 'Nach Brunch frei';
  return message.length > 52 ? message.slice(0, 49) + '…' : message;
}

/**
 * Ranks all eligible Sevakas, Karma-Yogis, and Langzeit-Mithelfer (plus active guests)
 * by how well they fit a specific course slot at its day, time, and weekly context.
 */
export function rankTeachersForCourse(
  course: Course,
  allCourses: Course[],
  teachers: Teacher[],
  seminarLeaderIds: string[] = [],
  targetWeekCode?: string,
  absences?: any[]
): TeacherRecommendation[] {
  if (!course.startTime || !course.endTime || !course.startTime.includes(':') || !course.endTime.includes(':')) {
    return [];
  }
  const courseNameLower = (course.name || '').toLowerCase();
  const courseStyleLower = (course.style || '').toLowerCase();
  const category = getCourseCategoryForRanking(course);
  const courseDate = targetWeekCode ? getLocalDateForDay(targetWeekCode, course.dayOfWeek) : '';
  const courseStartMins = timeToMinutes(course.startTime || '09:00');
  const weekNumMatch = targetWeekCode ? targetWeekCode.match(/-W(\d+)/) : null;
  const weekNum = weekNumMatch ? parseInt(weekNumMatch[1], 10) : 0;

  const isAnfaenger = courseNameLower.includes('anfänger') || courseNameLower.includes('anfaenger');
  const isMittelstufe = courseNameLower.includes('mittelstufe');

  const results: TeacherRecommendation[] = [];

  for (const teacher of teachers) {
    if (isPermanentlyExcludedTeacher(teacher)) continue;

    const teacherNameLower = (teacher.name || '').toLowerCase().trim();
    const roleLabel = getCandidateRoleLabel(teacher);
    const hasStayDates = Boolean(teacher.stayStartDate || teacher.stayEndDate);
    const isCustomHistorical = teacher.id.startsWith('teacher-custom-');
    const isAssignedInWeek = allCourses.some(
      c => c.id !== course.id && c.teacherId && c.teacherId.split(',').map(s => s.trim()).includes(teacher.id)
    );
    const isWithinStayWindow =
      !hasStayDates ||
      !courseDate ||
      ((!teacher.stayStartDate || courseDate >= teacher.stayStartDate) &&
        (!teacher.stayEndDate || courseDate <= teacher.stayEndDate));

    const combinedNotes = `${teacher.name || ''} ${teacher.stayNotes || ''} ${teacher.customWishes || ''}`.toLowerCase();
    const mentionsMithelferOrKarma =
      combinedNotes.includes('mithelfer') || combinedNotes.includes('langzeit') || combinedNotes.includes('karma');

    // Determine whether this person belongs in the primary suggestion pool (Sevakas, active Karma-Yogis, Langzeit-Mithelfer, in-house guests)
    // Note: Expired/future Karma-Yogis outside their stay window stay selectable in the "anderes Zeitfenster" dropdown group instead of cluttering suggestions.
    const isInSuggestionPool =
      (teacher.roleType === 'sevaka' && isWithinStayWindow) ||
      (teacher.roleType === 'karma_yogi' &&
        isWithinStayWindow &&
        (!isCustomHistorical || hasStayDates || isAssignedInWeek)) ||
      (roleLabel === 'Langzeit-Mithelfer' && isWithinStayWindow && (!isCustomHistorical || hasStayDates || isAssignedInWeek)) ||
      ((teacher.roleType === 'guest_teacher' || teacher.roleType === 'external') &&
        isWithinStayWindow &&
        (hasStayDates || (mentionsMithelferOrKarma && !isCustomHistorical)));

    if (!isInSuggestionPool) continue;

    // Strict per-person qualification & permission gate:
    // Never suggest anyone who is not explicitly permitted to teach/lead this course category!
    const teacherKeyEarly = findRuleTeacherKey(teacher.name);
    const tRulesEarly = teacherKeyEarly ? (wochenplanRules.teachers as any)[teacherKeyEarly] : null;
    const isQualifiedForCategory = (() => {
      if (category === 'yoga') {
        if (teacher.isYogaTeacher !== true) return false;
        if (teacher.rules?.maxYogaClassesPerWeek === 0) return false;
        if (tRulesEarly?.isYogaTeacher === false || tRulesEarly?.maxYogaClassesPerWeek === 0) return false;
        return true;
      }
      if (category === 'meditation') {
        if (teacher.rules?.canLeadMeditation === false) return false;
        if (teacher.rules?.maxMeditationPerWeek === 0 || tRulesEarly?.maxMeditationPerWeek === 0) return false;
        const forbidden = wochenplanRules.meditation.forbidden || [];
        if (forbidden.some((n: string) => teacherNameLower.includes(n))) return false;
        if (teacher.roleType === 'sevaka') {
          const allowed = wochenplanRules.meditation.allowed || [];
          return allowed.some((n: string) => teacherNameLower.includes(n));
        }
        return teacher.rules?.canLeadMeditation === true;
      }
      if (category === 'satsang') {
        if (teacher.rules?.canLeadSatsang !== true) return false;
        const forbidden = wochenplanRules.satsang.forbidden || [];
        if (forbidden.some((n: string) => teacherNameLower.includes(n))) return false;
        if (tRulesEarly?.canLeadSatsang === false || tRulesEarly?.maxSatsangsPerWeek === 0) return false;
        if (course.startTime === '07:00') {
          const inYla = courseDate ? isDateInYlaRange(courseDate) : false;
          if (!inYla && teacher.roleType === 'sevaka') {
            const morningAllowed = wochenplanRules.satsang.morningAllowed || [];
            if (!morningAllowed.some((n: string) => teacherNameLower.includes(n))) return false;
          }
          if (tRulesEarly?.maxMorningSatsangsPerWeek === 0) return false;
        } else if (course.startTime === '20:00' && teacher.roleType === 'sevaka') {
          if ([3, 4, 5, 6, 0].includes(course.dayOfWeek)) {
            const p = wochenplanRules.satsang.evening.wedSun.primary;
            const b = wochenplanRules.satsang.evening.wedSun.backups || [];
            if (!teacherNameLower.includes(p) && !b.some((n: string) => teacherNameLower.includes(n))) return false;
          } else if (course.dayOfWeek === 1) {
            const p = wochenplanRules.satsang.evening.mon.primary;
            const b = wochenplanRules.satsang.evening.mon.backups || [];
            if (!teacherNameLower.includes(p) && !b.some((n: string) => teacherNameLower.includes(n))) return false;
          }
        }
        return true;
      }
      if (category === 'onn') {
        if (teacher.rules?.canLeadOnn === false) return false;
        if (tRulesEarly?.canLeadOnn === false || tRulesEarly?.maxOnnPerWeek === 0) return false;
        return true;
      }
      if (category === 'pranayama') {
        const allowed = wochenplanRules.pranayama.allowed || [];
        if (!allowed.some((n: string) => teacherNameLower.includes(n)) && teacher.rules?.canLeadPranayama !== true) {
          return false;
        }
        if (course.dayOfWeek === 6) {
          const satAllowed = (wochenplanRules.pranayama as any)?.saturday?.allowed || ['karuna', 'chandrashekara', 'abha'];
          if (!satAllowed.some((n: string) => teacherNameLower.includes(n))) return false;
        } else if (course.dayOfWeek === 0) {
          const sunAllowed = (wochenplanRules.pranayama as any)?.sunday?.allowed || ['burnie', 'narayani', 'abha'];
          if (!sunAllowed.some((n: string) => teacherNameLower.includes(n))) return false;
        }
        return true;
      }
      if (category === 'satsang_einfuehrung') {
        if (teacher.rules?.canLeadSatsangEinfuehrung === false) return false;
        const allowed = wochenplanRules.satsangEinfuehrung.allowed || [];
        return allowed.some((n: string) => teacherNameLower.includes(n)) || teacher.rules?.canLeadSatsangEinfuehrung === true;
      }
      if (category === 'hausfuehrung') {
        if (course.dayOfWeek === 6) return true;
        if (teacher.rules?.canLeadHausfuehrung === false) return false;
        const allowed = (wochenplanRules as any).hausfuehrung?.allowed || [];
        return allowed.some((n: string) => teacherNameLower.includes(n)) || teacher.rules?.canLeadHausfuehrung === true;
      }
      if (category === 'entspannung') {
        const allowed = (wochenplanRules.entspannungsangebot as any)?.allowed || ['pranava', 'hu', 'burnie'];
        return allowed.some((n: string) => teacherNameLower.includes(n));
      }
      return true;
    })();

    if (!isQualifiedForCategory) continue;

    // Build simulated week layout with this teacher assigned to the target course
    const existsInLayout = allCourses.some(c => c.id === course.id);
    const simulatedCourse: Course = {
      ...course,
      teacherId: teacher.id,
      teacherName: teacher.name
    };
    const tempLayout = existsInLayout
      ? allCourses.map(c => (c.id === course.id ? simulatedCourse : c))
      : [...allCourses, simulatedCourse];

    const rawConflicts = validateAssignment(
      teacher,
      simulatedCourse,
      tempLayout,
      seminarLeaderIds,
      targetWeekCode,
      teachers,
      absences
    );

    // Filter out room-only conflicts so a room issue doesn't falsely disqualify every teacher
    const teacherConflicts = rawConflicts.filter(c => !isPureRoomConflictMessage(c.message));
    const hardConflicts = teacherConflicts.filter(c => c.type === 'hard');
    const softConflicts = teacherConflicts.filter(c => c.type === 'soft');

    const nonRelaxableBlockers: string[] = [];
    const relaxableWarnings: string[] = [];
    let hasPrimaryReservedConflict = false;
    let hasWeeklyLimitConflict = false;
    let hasLevelConflict = false;
    let hasConsecutiveConflict = false;

    for (const hc of hardConflicts) {
      const classified = isRelaxableHardConflictForRanking(hc.message);
      if (!classified.relaxable) {
        nonRelaxableBlockers.push(hc.message);
      } else {
        relaxableWarnings.push(hc.message);
        if (classified.kind === 'primary_reserved') hasPrimaryReservedConflict = true;
        if (classified.kind === 'weekly_limit') hasWeeklyLimitConflict = true;
        if (classified.kind === 'level_preference') hasLevelConflict = true;
        if (classified.kind === 'consecutive_days') hasConsecutiveConflict = true;
      }
    }

    // Extra category-specific guards that exist in runAiPlanning scoring
    if (category === 'meditation') {
      const forbidden = wochenplanRules.meditation.forbidden || [];
      const allowed = wochenplanRules.meditation.allowed || [];
      const isForbidden = forbidden.some((n: string) => teacherNameLower.includes(n));
      const isAllowed = allowed.some((n: string) => teacherNameLower.includes(n));
      if (isForbidden || (teacher.roleType === 'sevaka' && !isAllowed)) {
        nonRelaxableBlockers.push(`${teacher.name} leitet laut Regeln keine geführte Meditation.`);
      }
    }

    if (category === 'satsang' && course.startTime === '20:00') {
      if ([3, 4, 5, 6, 0].includes(course.dayOfWeek)) {
        const primary = wochenplanRules.satsang.evening.wedSun.primary;
        const backups = wochenplanRules.satsang.evening.wedSun.backups || [];
        if (!teacherNameLower.includes(primary) && !backups.some((b: string) => teacherNameLower.includes(b))) {
          nonRelaxableBlockers.push(
            `${teacher.name} ist nicht als Vertretung für den Abend-Satsang vorgesehen (nur ${backups.join(', ').toUpperCase()}).`
          );
        }
      } else if (course.dayOfWeek === 1) {
        const primary = wochenplanRules.satsang.evening.mon.primary;
        const backups = wochenplanRules.satsang.evening.mon.backups || [];
        if (!teacherNameLower.includes(primary) && !backups.some((b: string) => teacherNameLower.includes(b))) {
          nonRelaxableBlockers.push(
            `${teacher.name} ist nicht als Vertretung für den Montags-Satsang vorgesehen (nur ${backups.join(', ').toUpperCase()}).`
          );
        }
      }
    }

    if (category === 'spaziergang') {
      const spPrimary = (wochenplanRules.entspannungsangebot as any)?.dienstag?.primary || 'pranava';
      if (!teacherNameLower.includes(spPrimary)) {
        const isSpPrimaryAbsent = isTeacherAbsent(spPrimary, course.dayOfWeek, targetWeekCode, absences);
        if (!isSpPrimaryAbsent) {
          relaxableWarnings.push(`Standardmäßig von ${spPrimary.toUpperCase()} geleitet.`);
          hasPrimaryReservedConflict = true;
        }
      }
    }

    // Gather weekly & daily workload statistics (excluding current slot)
    const otherCourses = allCourses.filter(c => {
      if (c.id === course.id || !c.teacherId) return false;
      return c.teacherId.split(',').map(s => s.trim()).includes(teacher.id);
    });

    const weeklyHours = otherCourses.reduce(
      (sum, c) => sum + Math.max(0, timeToMinutes(c.endTime) - timeToMinutes(c.startTime)) / 60,
      0
    );
    const sameDayCourses = otherCourses.filter(c => c.dayOfWeek === course.dayOfWeek);

    let yogaCount = 0;
    let medCount = 0;
    let satsangCount = 0;
    let morningSatsangCount = 0;
    let onnCount = 0;

    for (const oc of otherCourses) {
      const ocCat = getCourseCategoryForRanking(oc);
      if (ocCat === 'yoga') yogaCount++;
      else if (ocCat === 'meditation') medCount++;
      else if (ocCat === 'satsang') {
        satsangCount++;
        if (oc.startTime < '12:00') morningSatsangCount++;
      } else if (ocCat === 'onn') onnCount++;
    }

    const teacherKey = findRuleTeacherKey(teacher.name);
    const tRules = teacherKey ? (wochenplanRules.teachers as any)[teacherKey] : null;

    let categoryCount = yogaCount;
    let categoryMax: number | null =
      tRules?.maxYogaClassesPerWeek ?? teacher.rules.maxYogaClassesPerWeek ?? null;
    let categoryLabel = 'Yoga';

    if (category === 'meditation') {
      categoryCount = medCount;
      categoryMax = tRules?.maxMeditationPerWeek ?? teacher.rules.maxMeditationPerWeek ?? null;
      categoryLabel = 'Meditation';
    } else if (category === 'satsang') {
      if (course.startTime < '12:00') {
        categoryCount = morningSatsangCount;
        const canDoTwoMorning = (wochenplanRules.satsang.morningMaxTwo || []).some((n: string) =>
          teacherNameLower.includes(n)
        );
        categoryMax = canDoTwoMorning
          ? 2
          : (tRules?.maxMorningSatsangsPerWeek ?? teacher.rules.maxMorningSatsangsPerWeek ?? null);
        categoryLabel = 'Morgen-Satsang';
      } else {
        categoryCount = satsangCount;
        categoryMax = tRules?.maxSatsangsPerWeek ?? teacher.rules.maxSatsangsPerWeek ?? null;
        categoryLabel = 'Satsang';
      }
    } else if (category === 'onn') {
      categoryCount = onnCount;
      categoryMax = tRules?.maxOnnPerWeek ?? teacher.rules.maxOnnPerWeek ?? null;
      categoryLabel = 'ONN';
    } else if (category !== 'yoga') {
      categoryCount = otherCourses.length;
      categoryMax = null;
      categoryLabel = 'Slots';
    }

    const reasons: string[] = [];
    const warnings: string[] = [
      ...softConflicts.map(c => c.message),
      ...relaxableWarnings
    ];
    let isPrimaryForSlot = false;
    let score = 100;

    // 1. Fixed agreement owner
    if (course.isFixedAgreement) {
      const isAgreedOwner =
        (course.agreedTeacherId && course.agreedTeacherId === teacher.id) ||
        (course.agreedTeacherName && teacherNameLower === course.agreedTeacherName.toLowerCase().trim());
      if (isAgreedOwner) {
        score += 20000;
        isPrimaryForSlot = true;
        reasons.push('Fest vereinbarte Stamm-Lehrkraft');
      }
    }

    // 2. Slot-specific primary / backup rules from wochenplan_rules.json
    const yogaRules = wochenplanRules.yoga as any;

    if (category === 'yoga') {
      if (course.dayOfWeek === 5 && course.startTime === '09:15' && isAnfaenger) {
        if (yogaRules.fridayMorningAnfaenger?.primary && teacherNameLower.includes(yogaRules.fridayMorningAnfaenger.primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Fr 09:15 Anfänger');
        } else if (yogaRules.fridayMorningAnfaenger?.backup && teacherNameLower.includes(yogaRules.fridayMorningAnfaenger.backup)) {
          score += 5000;
          reasons.push('Vorgesehene Vertretung Fr 09:15');
        }
      }
      if (course.dayOfWeek === 5 && course.startTime === '09:15' && isMittelstufe) {
        if (yogaRules.fridayMorningMittelstufe?.primary && teacherNameLower.includes(yogaRules.fridayMorningMittelstufe.primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Fr 09:15 Mittelstufe');
        }
      }
      if (course.dayOfWeek === 6 && course.startTime === '09:15' && isMittelstufe) {
        const primary = yogaRules.saturdayMorningMittelstufe?.primary || 'karuna';
        const backup = yogaRules.saturdayMorningMittelstufe?.backup;
        if (teacherNameLower.includes(primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Sa 09:15 Mittelstufe');
        } else if (backup && teacherNameLower.includes(backup)) {
          score += 1800;
          reasons.push('Vorgesehene Vertretung Sa 09:15');
        }
      }
      if (course.dayOfWeek === 2 && course.startTime === '09:15' && isAnfaenger) {
        const primary = yogaRules.tuesdayMorningAnfaenger?.primary || 'karuna';
        const backup = yogaRules.tuesdayMorningAnfaenger?.backup;
        if (teacherNameLower.includes(primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Di 09:15 Anfänger');
        } else if (backup && teacherNameLower.includes(backup)) {
          score += 1800;
          reasons.push('Vorgesehene Vertretung Di 09:15');
        }
      }
      if (
        ((course.dayOfWeek === 2 && course.startTime === '16:15') ||
          (course.dayOfWeek === 3 && course.startTime === '09:15')) &&
        isMittelstufe &&
        teacherNameLower.includes('narayani')
      ) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Stamm-Mittelstufe laut Regeln');
      }
      if (course.dayOfWeek === 4 && course.startTime === '09:15' && isMittelstufe && teacherNameLower.includes('abha')) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Fest vereinbarte Stamm-Mittelstufe (Do 09:15)');
      }
      if (course.dayOfWeek === 4 && course.startTime === '16:15' && isMittelstufe && teacherNameLower.includes('anjali')) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Stamm-Slot (Do 16:15 Mantrayogastunde)');
      }
      if ([6, 1, 4].includes(course.dayOfWeek) && course.startTime === '09:15' && isAnfaenger && teacherNameLower.includes('nirmaya')) {
        score += 2500;
        reasons.push('Passt ideal zu Nirmayas 09:15-Anfänger-Zeiten');
      }
      if (course.dayOfWeek === 5 && course.startTime === '16:30') {
        const chandraAbsentFr =
          isTeacherAbsent('chandrashekara', 5, targetWeekCode, absences) ||
          (targetWeekCode ? !!getYlaConflictForTeacher('chandrashekara', 5, '16:30', '18:00', targetWeekCode, 'Mittelstufe Ankommensstunde') : false) ||
          (targetWeekCode ? !!getSeminarConflictForTeacher('chandrashekara', 5, '16:30', '18:00', targetWeekCode, 'Mittelstufe Ankommensstunde') : false);
        if (isAnfaenger && !chandraAbsentFr && teacherNameLower.includes('karuna')) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Fest vereinbart für Fr 16:30 Anfänger (Chandrashekara für Mittelstufe verfügbar)');
        } else if (isMittelstufe) {
          if (!chandraAbsentFr && teacherNameLower.includes('chandrashekara')) {
            score += 10000;
            isPrimaryForSlot = true;
            reasons.push('Erste Wahl für Fr 16:30 Mittelstufe (unterrichtet nur Mittelstufe)');
          } else if (chandraAbsentFr && teacherNameLower.includes('karuna')) {
            score += 15000;
            isPrimaryForSlot = true;
            reasons.push('Ausnahmeregel: Chandrashekara nicht da → Karuna übernimmt Mittelstufe');
          }
        }
      }
      if (course.dayOfWeek === 0 && course.startTime === '16:30' && isMittelstufe) {
        const primary = yogaRules.sundayMittelstufeAnkommen?.primary || 'karuna';
        if (teacherNameLower.includes(primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Mittelstufe Ankommensstunde');
        } else {
          const backups: string[] = yogaRules.sundayMittelstufeAnkommen?.backups || [];
          const idx = backups.findIndex(b => teacherNameLower.includes(b));
          if (idx !== -1) {
            score += 4000 - idx * 1200;
            reasons.push(`Vorgesehene Vertretung (#${idx + 1})`);
          }
        }
      }

      // Level & specialty matching
      const prefersMittel = Boolean(teacher.rules.prefersMittelstufe || tRules?.prefersMittelstufe);
      const onlyMittel = Boolean(teacher.rules.onlyMittelstufeYoga || tRules?.onlyMittelstufeYoga);
      if (isMittelstufe) {
        if (onlyMittel) {
          score += 320;
          reasons.push('Spezialisiert auf Mittelstufe');
        } else if (prefersMittel) {
          score += 220;
          reasons.push('Bevorzugt Mittelstufe');
        }
        if (teacherNameLower.includes('chandrashekara') && yogaCount < 2) {
          score += 350;
          reasons.push(`Noch ${2 - yogaCount} Mittelstufe(n) bis Wochenziel`);
        }
      } else if (isAnfaenger) {
        if (prefersMittel && !onlyMittel) {
          score -= 60;
        }
        if (combinedNotes.includes('anfänger') || (teacher.specialties || []).some(s => s.toLowerCase().includes('anfänger'))) {
          score += 140;
          reasons.push('Erfahren für Anfängerstunden');
        }
      }

      // Swantje / Tanja time-of-day preferences
      if (teacher.name === 'Swantje') {
        if (courseStartMins < 12 * 60) {
          score += 1500;
          reasons.push('Bevorzugt Vormittags-Yogastunden');
        } else {
          score -= 500;
        }
      }
      if (teacher.name === 'Tanja') {
        if (courseStartMins >= 12 * 60) {
          score += 1500;
          reasons.push('Bevorzugt Nachmittags-Yogastunden');
        } else {
          score -= 500;
        }
      }
      if (teacherNameLower.includes('dirk roth') && courseDate && courseDate >= '2027-01-02' && courseDate <= '2027-01-08') {
        score += 2200;
        reasons.push('KW 1/2 Gastlehrer (02.–08.01., täglich 1 Yogastunde)');
      }
      if (teacherNameLower.includes('camara') && !isMittelstufe && courseDate && courseDate >= '2027-01-03' && courseDate <= '2027-01-07') {
        score += 2000;
        reasons.push('KW 1 (03.–07.01., Anfänger / Rücken / Yogatherapie)');
      }
    }

    if (category === 'meditation') {
      const primaryName = (wochenplanRules.meditation.dailyPrimary as any)?.[course.dayOfWeek];
      if (primaryName && (findRuleTeacherKey(teacher.name) === primaryName || teacherNameLower.includes(primaryName))) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push(`Erste Wahl am ${getDayName(course.dayOfWeek)}`);
      } else if (course.dayOfWeek === 0 && teacherNameLower.includes('pranava')) {
        score += 2500;
        reasons.push('Idealer Termin für Pranavas Meditation');
      } else if (!teacherNameLower.includes('chandrashekara') && teacher.roleType === 'sevaka') {
        score += 600;
        reasons.push('Kern-Meditationsteam');
      }
    }

    if (category === 'satsang') {
      if (course.startTime === '07:00') {
        if (teacherNameLower.includes('narayani') && course.dayOfWeek === 3) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Stamm-Termin (Mi 07:00 Satsang)');
        } else if (teacherNameLower.includes('burnie') && course.dayOfWeek === 1) {
          score += 2000;
          reasons.push('Bevorzugt Mo 07:00 Satsang');
        }
      } else if (course.startTime === '20:00') {
        const eveningRule = course.dayOfWeek === 1 ? wochenplanRules.satsang.evening.mon : wochenplanRules.satsang.evening.wedSun;
        if (teacherNameLower.includes(eveningRule.primary)) {
          score += 10000;
          isPrimaryForSlot = true;
          reasons.push('Erste Wahl für Abend-Satsang');
        } else if ((eveningRule.backups || []).some((b: string) => teacherNameLower.includes(b))) {
          const idx = eveningRule.backups.findIndex((b: string) => teacherNameLower.includes(b));
          score += 4000 - idx * 500;
          reasons.push('Vorgesehene Vertretung für Abend-Satsang');
        }
      }
    }

    if (category === 'onn' && course.dayOfWeek === 0 && teacherNameLower.includes('narayani')) {
      score += 10000;
      isPrimaryForSlot = true;
      reasons.push('Stamm-Termin (So Om Namo Narayanaya)');
    }
    if (category === 'onn' && course.dayOfWeek === 6 && teacherNameLower.includes('suryani')) {
      score += 8000;
      isPrimaryForSlot = true;
      reasons.push('Bevorzugt am Samstag für Om Namo Narayanaya');
    }

    if (category === 'pranayama') {
      if (course.dayOfWeek === 0 && teacherNameLower.includes('burnie')) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl für So Pranayama');
      } else if (course.dayOfWeek === 6) {
        const alts: string[] = (wochenplanRules.pranayama as any)?.saturday?.alternating || ['karuna', 'chandrashekara'];
        const idx = alts.findIndex(n => teacherNameLower.includes(n));
        if (idx !== -1 && weekNum > 0) {
          const targetIndex = (weekNum + 1) % alts.length;
          if (idx === targetIndex) {
            score += 8000;
            isPrimaryForSlot = true;
            reasons.push('Diese Woche im Wechsel an der Reihe');
          } else {
            score += 2500;
            reasons.push('Im 14-tägigen Wechsel (Alternativ)');
          }
        }
      }
    }

    if (category === 'hausfuehrung') {
      const hRules = (wochenplanRules as any).hausfuehrung;
      if (hRules) {
        if (course.dayOfWeek === 5) {
          if (hRules.friday?.primary && teacherNameLower.includes(hRules.friday.primary)) {
            score += 10000;
            isPrimaryForSlot = true;
            reasons.push('Erste Wahl für Fr Hausführung');
          } else if (hRules.friday?.backup && teacherNameLower.includes(hRules.friday.backup)) {
            score += 4500;
            reasons.push('Vorgesehene Vertretung Fr');
          }
        } else if (course.dayOfWeek === 0 && hRules.sunday?.alternating?.length > 0) {
          const alts: string[] = hRules.sunday.alternating;
          const idx = alts.findIndex(a => teacherNameLower.includes(a));
          if (idx !== -1 && weekNum > 0 && idx === weekNum % alts.length) {
            score += 8000;
            isPrimaryForSlot = true;
            reasons.push('Diese Woche im Wechsel an der Reihe');
          } else if (idx !== -1) {
            score += 2000;
            reasons.push('Im Sonntags-Wechsel');
          }
        }
      }
    }

    if (category === 'satsang_einfuehrung') {
      if (course.dayOfWeek === 5 && teacherNameLower.includes(wochenplanRules.satsangEinfuehrung.friday)) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl für Fr Satsang-Einführung');
      } else if (course.dayOfWeek === 0) {
        const alts = wochenplanRules.satsangEinfuehrung.sunday || [];
        const idx = alts.findIndex((a: string) => teacherNameLower.includes(a));
        if (idx !== -1 && weekNum > 0 && idx === weekNum % alts.length) {
          score += 4000;
          isPrimaryForSlot = true;
          reasons.push('Diese Woche im Sonntags-Wechsel');
        }
      }
    }

    if (category === 'entspannung' || category === 'spaziergang') {
      const eRules = wochenplanRules.entspannungsangebot as any;
      if (course.dayOfWeek === 1 && eRules?.montag?.primary && teacherNameLower.includes(eRules.montag.primary)) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl (Klangreise)');
      } else if (course.dayOfWeek === 2 && eRules?.dienstag?.primary && teacherNameLower.includes(eRules.dienstag.primary)) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl (Meditativer Spaziergang)');
      } else if (course.dayOfWeek === 3 && eRules?.mittwoch?.primary && teacherNameLower.includes(eRules.mittwoch.primary)) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl (Yogageschichten am Kamin)');
      } else if (course.dayOfWeek === 4 && eRules?.donnerstag?.alternating?.some((a: string) => teacherNameLower.includes(a))) {
        score += 10000;
        isPrimaryForSlot = true;
        reasons.push('Erste Wahl (Do Entspannungsangebot)');
      }
    }

    // 3. Day & Time-of-Day fit (Passung zu Tag & Uhrzeit)
    if (teacher.rules.preferredDays?.includes(course.dayOfWeek)) {
      score += 300;
      reasons.push(`Bevorzugter Tag (${getDayName(course.dayOfWeek)})`);
    }
    if (teacher.rules.nonPreferredDays?.includes(course.dayOfWeek)) {
      score -= 300;
      warnings.push(`${getDayName(course.dayOfWeek)} ist kein bevorzugter Tag für ${teacher.name}.`);
    }
    if (
      teacher.rules.weekendAsBackupOnly &&
      [5, 6, 0].includes(course.dayOfWeek) &&
      courseStyleLower !== 'meditation' &&
      category !== 'onn' &&
      courseStartMins >= timeToMinutes('12:00')
    ) {
      score -= 500;
      warnings.push('Wochenend-Nachmittage möglichst nur als Vertretung.');
    }

    // Same-day schedule compactness & spread
    if (sameDayCourses.length === 0) {
      score += 80;
      reasons.push(`Am ${getDayName(course.dayOfWeek)} noch frei`);
    } else {
      let hasCompactNeighbor = false;
      let compactLabel = '';
      let hasWideSpread = false;

      for (const other of sameDayCourses) {
        const otherStartMins = timeToMinutes(other.startTime);
        const gapHours = Math.abs(courseStartMins - otherStartMins) / 60;
        if (gapHours <= 3.5) {
          hasCompactNeighbor = true;
          compactLabel = `${other.startTime} ${other.name}`;
        } else if (gapHours >= 8) {
          hasWideSpread = true;
        }
      }

      if (hasCompactNeighbor) {
        score += 320;
        reasons.push(`Kompakt zu ${compactLabel}`);
      }
      if (hasWideSpread) {
        score -= 550;
        warnings.push('Großer Zeitabstand zu einem anderen Einsatz am selben Tag.');
      }
      if (sameDayCourses.length >= 2) {
        score -= 300;
        warnings.push(`Bereits ${sameDayCourses.length} Einsätze am ${getDayName(course.dayOfWeek)}.`);
      }
    }

    // 4. Weekly workload & remaining capacity balance
    if (categoryMax !== null && categoryMax > 0) {
      const remaining = Math.max(0, categoryMax - categoryCount);
      const remainingRatio = remaining / categoryMax;
      score += Math.round(remainingRatio * 300);
      reasons.push(`${categoryCount}/${categoryMax} ${categoryLabel} diese Woche`);
    } else {
      reasons.push(
        otherCourses.length === 0
          ? 'Diese Woche noch keine Einsätze'
          : `${otherCourses.length} ${otherCourses.length === 1 ? 'Einsatz' : 'Einsätze'} (${weeklyHours.toFixed(1).replace('.0', '')} Std.)`
      );
    }

    score -= Math.round(weeklyHours * 22);

    // 5. Role & in-house context for Karma-Yogis / Langzeit-Mithelfer
    if (roleLabel === 'Karma-Yogi' || roleLabel === 'Langzeit-Mithelfer') {
      if (hasStayDates && isWithinStayWindow) {
        score += 180;
        const endPart = teacher.stayEndDate
          ? `bis ${teacher.stayEndDate.split('-').reverse().slice(0, 2).join('.')}.`
          : 'im Haus';
        reasons.push(`${roleLabel} (${endPart})`);
      } else if (!hasStayDates) {
        score += 40;
        reasons.push(`${roleLabel} (Zeitraum offen)`);
      }
    } else if (roleLabel === 'Gast im Haus') {
      if (teacher.availabilityMode === 'seminar_only') {
        score -= 120;
      }
      if (hasStayDates && isWithinStayWindow) {
        reasons.push('Aktuell im Haus');
      }
    }

    // 6. Soft conflicts penalty
    score -= softConflicts.length * 250;

    // 7. Determine Suitability Tier
    let tier: SuitabilityTier;
    let tierLabel: string;

    if (nonRelaxableBlockers.length > 0) {
      tier = 'unavailable';
      tierLabel = 'Nicht verfügbar';
      score -= 100000 + nonRelaxableBlockers.length * 10000;
    } else if (relaxableWarnings.length > 0) {
      tier = 'conditional';
      if (hasPrimaryReservedConflict && !hasWeeklyLimitConflict && !hasLevelConflict && !hasConsecutiveConflict) {
        tierLabel = 'Gute Alternative';
        score -= 12000;
      } else if (hasWeeklyLimitConflict) {
        tierLabel = 'Wochenlimit erreicht';
        // Slight preference for Narayani/burnie/Abha on 4th yoga class per official exception rule
        const isOfficialFourYogaException =
          category === 'yoga' &&
          yogaCount === 3 &&
          (teacherNameLower.includes('narayani') || teacherNameLower.includes('burnie') || teacherNameLower.includes('abha'));
        score -= isOfficialFourYogaException ? 14000 : 18000;
        if (isOfficialFourYogaException) {
          tierLabel = 'Ausnahme (4. Yoga)';
        }
      } else {
        tierLabel = 'Bedingt geeignet';
        score -= 20000;
      }
    } else if (isPrimaryForSlot || (softConflicts.length === 0 && score >= 260)) {
      tier = 'ideal';
      tierLabel = isPrimaryForSlot ? 'Top-Vorschlag (1. Wahl)' : 'Sehr gut geeignet';
    } else {
      tier = 'good';
      tierLabel = 'Gut geeignet';
    }

    results.push({
      teacher,
      rank: 0,
      score,
      tier,
      tierLabel,
      roleLabel,
      reasons: reasons.slice(0, 3),
      warnings,
      blockers: nonRelaxableBlockers.map(formatShortBlocker),
      stats: {
        weeklyHours: Math.round(weeklyHours * 10) / 10,
        categoryCount,
        categoryMax,
        categoryLabel,
        sameDayCount: sameDayCourses.length
      },
      isPrimaryForSlot,
      isInSuggestionPool
    });
  }

  const tierWeight: Record<SuitabilityTier, number> = {
    ideal: 0,
    good: 1,
    conditional: 2,
    unavailable: 3
  };

  results.sort((a, b) => {
    if (tierWeight[a.tier] !== tierWeight[b.tier]) {
      return tierWeight[a.tier] - tierWeight[b.tier];
    }
    if (b.score !== a.score) return b.score - a.score;
    return a.teacher.name.localeCompare(b.teacher.name, 'de');
  });

  // Ensure the #1 conflict-free candidate is always promoted to 'ideal' if none crossed the score threshold
  if (results.length > 0 && results[0].tier === 'good') {
    results[0].tier = 'ideal';
    results[0].tierLabel = 'Top-Vorschlag';
  }

  results.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return results;
}
