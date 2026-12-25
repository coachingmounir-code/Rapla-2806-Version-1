---
description: Wichtige Notizen und Regeln für das Rapla Projekt
always_on: true
---

# Automatisches Live-Deployment (immer verbindlich!)
- Für **alle Aufträge und Änderungen** in diesem Projekt (`Rapla 2.0`) gilt: Änderungen **immer direkt bauen (`npm run check && npm run build:mittwald`), verpacken (`node infra/mittwald/compose.mjs ... --release`), per `rsync` über `mittwald-yvn` nach `/home/p-kgnqd7/html/rapla-2/` hochladen, den Live-Container `rapla-app` über die Mittwald API v2 aktualisieren und `https://yvn-orga.de/rapla/api/health` prüfen**, sodass jede Änderung sofort live unter `https://yvn-orga.de/rapla/` sichtbar ist. Verbindungs- und Stack-IDs stehen in `../MITTWALD_CONNECTION.md`.

# Hausführungen
Bitte merken: Ab KW 41 gibt es wieder Hausführungen. 
Diese finden wie in der Vergangenheit auch zu den üblichen Zeiten statt.
Bitte bei zukünftigen Zuweisungen und Planungen entsprechend beachten!

# Allgemeine Planungsregeln
- Bitte stets darauf achten, dass alle Slots besetzt werden (kein Slot darf bei der endgültigen Planung unbesetzt bleiben).
- **Allerhöchste Priorität des Seva-Frei-Kalenders & Fest vereinbarte Stunden**:
  - Der **Seva-Frei-Kalender hat ausnahmslos die allerhöchste Priorität** bei der Entscheidung, ob eine Person einplanbar ist oder nicht.
  - Wenn bei einem Slot das Häkchen für **„Fest vereinbarte Stunde“ (`isFixedAgreement`)** gesetzt ist, gilt uneingeschränkt: Hat die betreffende Lehrkraft an diesem Tag **Seva frei, Urlaub, ist krank, hat Seminartage, Seva außer Haus oder ist aus beliebigem anderem Grund im Seva-Frei-Kalender als abwesend vermerkt**, darf sie an diesem Tag **automatisch NICHT eingeplant werden**!
  - Die Abwesenheit sticht jede feste Vereinbarung. Der Slot muss in solchen Fällen automatisch von der KI für eine andere verfügbare Lehrkraft verplant bzw. vertreten werden.
- **Seminarpläne – Ausschließlich seminarinterne Slots (Allgemeine Regel für alle bestehenden & zukünftigen Seminare)**:
  - Im **Seminare**-Bereich von Rapla (sowohl in der Gesamtübersicht „Alle Seminare“ als auch beim Klick auf ein einzelnes Seminar) werden **ausschließlich seminarinterne Einheiten (`isOrange: true`)** angezeigt und neu eingepflegt.
  - In den Seminarplänen (PDFs/Dokumenten) sind seminarinterne Stunden stets daran zu erkennen, dass sie **farbig hinterlegt** sind.
  - Sämtliche **offenen Hausprogramm-Slots** (weiß hinterlegt / `isOrange: false`), die für alle Haus- und Individualgäste gelten – wie z. B. *Stille Meditation oder geführte Meditation*, *Satsang*, *Großer Fest-Satsang*, *Offenes Haus / Hausprogramm*, *Yogastunde (siehe Aushang Tagesplan)*, *Ankommens-Yogastunde*, *Brunch / Vollwert-Brunch*, *Abendessen*, *Freier Nachmittag* oder *Zimmer räumen* – werden **stets herausgenommen** und **nicht** im Seminare-Reiter angezeigt, um unnötige Dopplungen mit dem regulären Wochenplan zu vermeiden.
- **Raumbelegungen durch Seminare (Allgemeine Regel ab KW 47)**:
  - Bei der Wochenplanung muss stets berücksichtigt werden, in welchen Räumen aktive Seminare stattfinden (`isOrange: true` Raumbelegungen im Seminarplan) und welche offenen Wochenplan-Slots dadurch in diesen Räumen blockiert sind.
  - Wenn der Standardraum einer offenen Yogastunde oder eines Angebots (z. B. Radha Krishna Raum oder Tripura Raum) durch ein parallel laufendes Seminar belegt ist, wird die offene Stunde automatisch auf einen freien Ausweichraum (z. B. Sitaram Raum oder Hanuman Raum) verlegt.
  - Speziell für **KW 47**:
    - Samstag (14.11.) ganztägig und Sonntag (15.11.) bis 15:00 Uhr finden im **Radha Krishna Raum (`room-2`)** wegen des 2-Jahres-YLA-Seminars (`WE 4 – Yoga Anatomie`) **keine offenen Yogastunden** statt (ab Sonntag 15:00 Uhr ist der Raum wieder frei für die 16:30 Uhr Ankommensstunde).
    - Sonntagmorgen (15.11., 09:15 Uhr): Statt der üblichen Anfängerstunde findet eine offene **Räkelyoga**-Yogastunde im **Tripura-Raum (`room-5`)** (mit Erkan Batmaz) statt; parallel dazu findet die **Mittelstufenstunde** im **Sitaram-Raum (`room-4`)** statt.
    - **Narayani in KW 47**: Macht ausnahmsweise am **Montag (16.11.)** ihren freien Tag (statt Samstag). Daher kann sie am **Sonntag (15.11.) ab Nachmittag (ab 12:00 Uhr)**, am **Montag (16.11.) ganztägig** sowie am **Dienstag (17.11.) Vormittag bis 15:00 Uhr** für keinerlei Slots eingeteilt werden.
    - **Morgen-Satsang (07:00 Uhr) am Samstag (14.11.) & Sonntag (15.11.) in KW 47**: Weder Anjali noch Karuna einteilen.
  - Speziell für **KW 48 (20.11. – 27.11.2026)**:
    - **Yoga und Pilates / Yogilates (Carina van Anken, 20.–22.11.)**: Findet im **Tripura-Raum (`room-5`)** statt (nur orangene Slots übernommen). Am Samstagmorgen (21.11., 09:15 Uhr) weicht die Mittelstufe daher auf den **Sitaram-Raum (`room-4`)** aus. Am Sonntagmorgen (22.11., 09:15 Uhr) bleibt die offene Stunde **Yogilates** (für Anfängerinnen) im **Tripura-Raum (`room-5`)**, während die parallele Mittelstufenstunde im **Radha Krishna Raum (`room-2`)** stattfindet.
    - **Yoga Ferienwoche (Beate Menkarski, 22.–27.11.)**: Findet im **Radha Krishna Raum (`room-2`)** statt (nur orangene Slots aus dem Standard-Ferienwochenplan übernommen).
    - **Schweigeretreat an der Nordsee (Pranava, 22.–27.11.)**: Ist dem **Hanuman-Raum (`room-3`)** zugewiesen (konkrete Slots bleiben zunächst offen und können später nachgepflegt werden).
    - **Tanja in KW 48**: Übernimmt am Freitag (20.11., 09:15 Uhr Anfänger) und am Samstag (21.11., 16:15 Uhr Mittelstufe) jeweils eine Yogastunde.
    - **Narayani in KW 48**: Übernimmt am Freitag (20.11., 20:00 Uhr) den Abend-Satsang sowie am Sonntag (22.11., 16:30 Uhr) die Mittelstufe Ankommensstunde.
  - Speziell für **KW 50 (04.12. – 10.12.2026) & KW 51 (11.12. – 12.12.2026)**:
    - **2-Jahres-YLA Praktische Prüfung, Samyama, Wiederholung Sanskrit (Narayani & Sarada, 04.–06.12.)**: Findet im **Radha Krishna Raum (`room-2`)** statt (ausschließlich seminarinterne Einheiten übernommen: Fr 16:30–18:00 Yogastunde mit Samyama [YLA-intern, ab 16:30 statt 16:15] & nach dem Satsang Begrüßung/Gruppeneinteilung; Sa 08:15–08:45 Vortrag Samyama, 09:00–11:15 Praktische Prüfung, 14:30–16:00 Sanskrit Wiederholung, 16:00–18:00 Praktische Prüfung; So 08:15–09:15 Sanskrit Wiederholung & Abschluss, 09:30–11:00 Yogastunde Chakra Konzentration/Blütenblätter, 12:30–14:30 Abschlussworkshop).
    - **Raumausweichungen offener Yogastunden (04.–06.12.)**: Die durch die YLA im Radha Krishna Raum blockierten offenen Anfängerstunden (Fr 16:30, Sa 09:15, Sa 16:15, So 09:15) weichen automatisch auf den **Sitaram-Raum (`room-4`)** aus. Ab Sonntag 14:30 Uhr ist der Radha Krishna Raum wieder frei für die 16:30 Uhr Ankommensstunde.
    - **Spezialplanung 07.12. – 12.12.2026 (Mo 07.12., Di 08.12., Do 10.12. in KW 50; Fr 11.12., Sa 12.12. in KW 51)**:
      - An jedem dieser Tage finden ausschließlich drei Formate im **Radha Krishna Raum (`room-2`)** statt: **13:00–14:30 Yogastunde**, **19:30–20:00 Om Namo Narayanaya**, **20:00 Satsang** (bis 21:00 Uhr; Samstag bis 22:00 Uhr).
      - **Mittwoch, 09.12.2026** ist komplett frei (keine Termine).
      - Alle Slots vom 07.12. bis 12.12. bleiben **ohne automatische Lehrkraft-Zuweisung** (`teacherId: null`, manuelle Besetzung).
  - Speziell für **KW 1 (01.01. – 07.01.2027) & Übergang KW 2 (08.01.2027)**:
    - **Bereits eingetragene Stunden unbedingt beachten & beibehalten**: Alle in KW 1 bereits manuell eingetragenen Stunden (u. a. Ute Prabhunivasa Sa 02.01. 16:15 Mittelstufe, So 03.01. 16:30 Anfänger Ankommensstunde, Mo 04.01. 16:15 Mittelstufe; Carina van Anken So 03.01. 09:15 Yoga mit Pilates Variationen Anfänger) müssen bei der Planung unbedingt erhalten und berücksichtigt werden.
    - **Dirk Roth (`02.01. – 08.01.2027`, inklusive beider Tage)**: Kann in diesem Zeitraum **täglich eine Yogastunde** geben (Sa 02.01. bis Do 07.01. in KW 1 sowie Fr 08.01. in KW 2).
    - **Monika Adele Camara / Camara (`03.01. – 07.01.2027`, inklusive beider Tage)**: Kann in KW 1 (So 03.01. bis Do 07.01.) für **Yogastunden** eingeteilt werden – **keine Mittelstufe**, sondern ausschließlich **Anfängerkurse, Rücken- oder yogatherapeutische Stunden** (max. 1 Yogastunde pro Tag).

# Sevaka-Regeln
- Teresa: Kann aktuell einmal wöchentlich für das Om Namo Narayanaya eingeteilt werden; ansonsten wird sie für nichts eingeteilt (donnerstags frei).
- Suryani: Wird bevorzugt am Samstag für das Om Namo Narayanaya eingeteilt (max. 1x/Woche ONN, montags frei, ansonsten keine Stunden/Dienste).
- Harishakti: Komplett herausgenommen (nicht mehr Teil des Teams, kann nicht mehr unterrichten und wird für keine Stunden oder Dienste eingeteilt).
- Ulrich: Komplett herausgenommen (nicht mehr Teil des Teams, kann nicht mehr unterrichten und wird für keine Stunden oder Dienste eingeteilt).
- Adam: Komplett herausgenommen (nicht mehr Teil des Teams / unterrichtet nicht mehr, spielt in der Wochenplanung keine Rolle mehr und wird für keine Stunden oder Dienste eingeteilt).
- Abha:
  - Hat ab sofort immer mittwochs und freitags ihren freien Tag (Seva-frei). An diesen beiden Tagen wird sie für keinerlei Stunden oder Dienste eingeteilt.
  - Sonntags hat sie dafür nicht mehr regulär frei.
  - Sie darf wöchentlich bis zu drei Anfänger-Yogastunden geben (an Tagen, an denen sie nicht frei hat).
  - Donnerstag Vormittag (09:15 Uhr): **Mittelstufe** – fest vereinbarte Stunde (Anfängerstunde am Do 09:15 ist NICHT fest für Abha).
  - In den 4 Wochen der Yogalehrerausbildung (YLA: 30.08.2026 – 27.09.2026) steht sie komplett nicht zur Verfügung.
  - Seva-freie Zeiten: 23.11.2026 – 06.12.2026 (Sevafrei).
- burnie:
  - Seva-freie Zeiten: 23.11.2026 – 06.12.2026 (Sevafrei).
- Nirmaya:
  - Seva-freie Zeiten: 26.11.2026 – 27.11.2026 (Sevafrei).
- Alexander Melior:
  - Seva-freie Zeiten: 28.10.2026 – 30.10.2026 (3 Kalendertage) sowie 19.11.2026 – 24.11.2026 (6 Kalendertage).
- Christopher Mader:
  - Seva-freie Zeiten: 31.10.2026 – 01.11.2026 sowie 13.12.2026 (1 Tag).
- Chandrashekara:
  - Hat ab sofort stets montags seinen freien Tag (Seva-frei). An Montagen wird er für keinerlei Stunden oder Dienste eingeteilt.
  - Soll wöchentlich zwei Yogastunden geben, immer nur Mittelstufe (keine Anfänger-Yogastunden).
  - Diese zwei Yogastunden von ihm dürfen nicht an zwei aufeinanderfolgenden Tagen sein (es muss immer mindestens ein freier Tag dazwischen liegen).
  - Fortgeschrittenes Pranayama am Samstagmorgen: Wechselt sich ab sofort immer ab.
  - Om Namo Narayana (ONN): Darf in einer Woche nur eingeteilt werden, wenn er in dieser Woche NICHT fortgeschrittenes Pranayama unterrichtet/gibt. Wenn er fortgeschrittenes Pranayama gibt, darf er in der Woche nicht für ONN eingeteilt werden.
  - Dienstags nachmittags kann er nicht eingeplant werden (12:00 – 18:30 Uhr).
  - Kann hin und wieder auch für die geführte Meditation sowie für Satsangs eingeplant werden.
- Karuna:
  - Freitag 16:30 Uhr: **Anfänger (Ankommensstunde)** – fest vereinbart / erste Wahl, **außer Chandrashekara steht nicht für die Mittelstufe am Freitag 16:30 Uhr zur Verfügung** (er gibt nur Mittelstufen) – dann übernimmt Karuna stattdessen die **Mittelstufe (Ankommensstunde)** am Freitag 16:30 Uhr.
  - Samstag Vormittag (09:15 Uhr): Mittelstufe – stets eingeplant / erste Wahl.
  - Sonntag 16:30 Uhr: Mittelstufe (Ankommensstunde) – stets eingeplant / erste Wahl.
  - Dienstag Vormittag (09:15 Uhr): Anfängerstunde – stets eingeplant / erste Wahl.
  - Abend-Satsangs (20:00 Uhr, Mi–So): fest vereinbarte Slots (bei Abwesenheit laut Seva-Frei-Kalender automatische Vertretung, Häkchen bleibt erhalten).
  - Seva-Frei-Bedingung & Fest vereinbarte Slots: Wenn sie im Seva-Frei-Kalender als abwesend / fehlend eingetragen ist (z. B. Seva-frei, Urlaub, krank, Seminartage, Seva außer Haus etc.), kann und darf sie für KEINEN Slot an diesem Tag eingeteilt werden – auch nicht für fest vereinbarte Stunden (z. B. am 07.11. Seva außer Haus -> keinerlei Einteilung). Der Seva-Frei-Kalender hat stets Vorrang. Ansonsten ist sie für diese 4 genannten Slots stets die erste Wahl.
- Narayani:
  - Dienstag Nachmittag (16:15 Uhr): **Mittelstufe** – fest vereinbarte Stunde (Anfängerstunde am Di 16:15 ist NICHT fest für Narayani).
  - Montag Abend (20:00 Uhr): **Satsang** – fest vereinbarter Slot (Häkchen bleibt erhalten).
- Hu:
  - Alle bisherigen nicht einplanbaren Slots und Zeiten bleiben unverändert bestehen (u. a. dienstags & freitags frei, montags ab 12:00 Uhr und mittwochs bis 12:00 Uhr nicht einplanbar).
  - Vom **12.12.2026 bis 27.12.2026** zusätzlich **Sonntag vormittags** (vor 12:00 Uhr) nicht einplanbar.
  - Vom **08.12.2026 bis 13.03.2027** zusätzlich **Dienstagabends** (ab 18:00 Uhr) nicht einplanbar.
- Anjali:
  - Darf automatisch **nie für Anfänger-Yogastunden** eingeplant werden.
  - Unterrichtet ausschließlich **Mittelstufen-Yogastunden** bzw. entsprechende Variationen (z. B. *Mittelstufe Mantrayogastunde* / *Mantra-Yogastunde* als Mittelstufe).
  - Ausnahmen sind ausschließlich zulässig, wenn sie manuell eingestellt werden.

# YL-Schulungen
- Termine finden donnerstags oder samstags jeweils von 15:00 bis 18:00 Uhr im Tripura-Raum statt.
- Steht in Harmonie mit parallelen Mittelstufen-Yogastunden im Tripura-Raum (die Teilnahme an der Mittelstunde ist inbegriffen, daher kein Raum- oder Lehrerkonflikt zwischen Schulung und Tripura-Mittelstufe).
- Besetzung: Werden von der KI-Planung nicht automatisch besetzt (bleiben standardmäßig offen), können aber manuell mit Personen belegt werden.
- Bei manueller Besetzung wird die zugewiesene Person für andere parallele Slots blockiert, um Terminkollisionen zu vermeiden.
