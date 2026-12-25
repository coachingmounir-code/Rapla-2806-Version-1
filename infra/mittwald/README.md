# Rapla 2.0 bei Mittwald (`https://yvn-orga.de/rapla/`)

Dieses Verzeichnis enthält das vollständige, eigenständige Mittwald-Deployment für **Rapla 2.0** unter der Unterseite [yvn-orga.de/rapla/](https://yvn-orga.de/rapla/) (inklusive `www.yvn-orga.de/rapla/`).

Die Hauptseite `/` (Nordsee-Strandvideo) sowie die Sevafrei-Installationen (`/sevafrei/` und `/sevafrei-offiziell/`) bleiben komplett unabhängig und unverändert.

---

## Architektur im Projekt `yvn-orga`

Rapla läuft in einem eigenen Container-Stack **Rapla** mit vier internen Diensten — nach demselben Sicherheits- und Backup-Muster wie `Sevafrei offiziell`:

1. **`rapla-db`** (`postgres:17-alpine`, intern `5432/tcp`, Volume `rapladb`)
   - Eigene PostgreSQL-17-Datenbank direkt auf dem Mittwald-Server für `public.app_state` (Wochenpläne, Lehrkräfte, Seminare, Räume, YLA usw.).
   - Keine externe Verbindung zu `supabase.co`.
2. **`rapla-rest`** (`postgrest/postgrest:v14.18`, intern `3000/tcp`)
   - Supabase-kompatible PostgREST-Schicht ausschließlich im internen Container-Netz.
   - Row-Level Security (`force row level security`) erzwingt Zugriff ausschließlich über ein intern signiertes JWT für die Rolle `rapla_service`; die Rolle `anon` hat keinerlei Lese- oder Schreibrechte.
3. **`rapla-ops`** (`postgres:17-alpine`, Volume `raplabackup`)
   - Installiert beim ersten Start idempotent Rollen (`bootstrap.sql`) und Schema (`schema.sql`).
   - Prüft bei jedem Start in einer zurückgerollten Transaktion, dass `anon` gesperrt ist und `rapla_service` funktioniert.
   - Importiert beim allerersten Start (nur wenn `public.app_state` leer ist) die exportierten Bestandsdaten aus der Supabase Cloud atomar in einer Transaktion und dokumentiert den Import in `private.migration_receipt` (spätere Neustarts überschreiben niemals Live-Daten).
   - Erstellt beim Start und danach alle 24 Stunden ein vollständiges Backup (`pg_dump -Fc`), prüft es durch eine Test-Wiederherstellung in der temporären Datenbank `rapla_restore_check` und behält die letzten 14 Tagesstände in `/backups/rapla-YYYYMMDD.dump`.
4. **`rapla-app`** (`node:24-bookworm`, `8080/tcp`, Volume `rapladata:/data`)
   - Der kompilierte SvelteKit-Node-Server mit Unterpfad `/rapla` (`RAPLA_BASE_PATH=/rapla`) und 10 MB Upload-Limit (`BODY_SIZE_LIMIT=10485760`).
   - Alle Browser-Lese- und Schreibzugriffe laufen ausschließlich über den Same-Origin-Proxy `/rapla/api/cloud-state` direkt an `http://rapla-rest:3000`.
   - Statusprüfung unter [https://yvn-orga.de/rapla/api/health](https://yvn-orga.de/rapla/api/health).
   - Persistente Konfigurationsdateien (z. B. geänderte Passwörter aus den Einstellungen) liegen im Volume `/data` (`RAPLA_DATA_DIR=/data`).

---

## Erstinstallation (einmalig)

### 1. Mittwald-Build, Cloud-Export & Stack-Paket lokal erzeugen

Im Projekt-Root ausführen:

```sh
cd rapla-frontend && npm run check && npm run build:mittwald && cd ..
release=$(mktemp -d /tmp/rapla-priv.XXXXXXXX)
chmod 700 "$release"
node infra/mittwald/export-cloud.mjs "$release"
node infra/mittwald/compose.mjs "$release" --init --with-cloud-export
```

Dabei entstehen in `$release`:
- `rapla-app-<hash>/` (geprüftes App-Paket `app.tgz`)
- `rapla-ops-<hash>/` (geprüftes DB-, Migrations- und Backup-Paket `app.tgz`)
- `stack.yml` (fertige Container-Stack-Konfiguration für mStudio)
- `credentials.json` & `cloud-export.json` (nur lokal als Backup aufbewahren, **niemals** in Git oder öffentliche Verzeichnisse legen)

### 2. Pakete per Cyberduck hochladen

1. In **Cyberduck** das bestehende Mittwald-SFTP-Lesezeichen für `yvn-orga` öffnen.
2. Falls noch nicht vorhanden, unter `/html/` den Ordner **`rapla-2`** anlegen (`/home/p-kgnqd7/html/rapla-2`).
   - **Wichtig:** Diesen Ordner niemals als Document Root einer Website freigeben — er dient ausschließlich als privater Paket-Ablageort für die Container.
3. Beide erzeugten Ordner **`rapla-app-<hash>`** und **`rapla-ops-<hash>`** vollständig in `/html/rapla-2/` hochladen.

### 3. Container-Stack in mStudio anlegen

1. In **mStudio** im Projekt `yvn-orga` den Bereich **Container** öffnen und einen neuen Stack **Rapla** anlegen.
2. Die lokal erzeugte Datei `stack.yml` übernehmen (enthält die vier Services `rapla-db`, `rapla-ops`, `rapla-rest`, `rapla-app` sowie die drei Volumes `rapladb`, `raplabackup`, `rapladata`).
3. Stack starten und die Logs von **`rapla-ops`** prüfen. Erwartete Meldungen:
   - `Roles ready`
   - `Schema ready`
   - `Verified RLS and role isolation`
   - `Verified cloud migration (9 rows imported)`
   - `Verified backup`

### 4. Pfad `/rapla` auf `yvn-orga.de` verknüpfen

1. In **mStudio → Domains → `yvn-orga.de` → Pfade** (und analog für `www.yvn-orga.de`) einen neuen Pfad anlegen:
   - **Pfad:** `/rapla`
   - **Ziel:** Container `rapla-app` (Port `8080`)
2. Den bisherigen Pfad `/` sowie `/sevafrei` und `/sevafrei-offiziell` unverändert lassen.

### 5. Funktionsprüfung

1. [https://yvn-orga.de/rapla/api/health](https://yvn-orga.de/rapla/api/health) öffnen → muss HTTP `200` und `{"status":"ok","backend":"mittwald-postgrest","ready":true,...}` liefern.
2. [https://yvn-orga.de/rapla/](https://yvn-orga.de/rapla/) und `https://www.yvn-orga.de/rapla/` öffnen → automatische Weiterleitung zur Anmeldung `/rapla/login`.
3. Nach dem Login prüfen:
   - Alle übernommenen Wochenpläne, Seminare, Lehrkräfte und Räume sind vorhanden.
   - Eine kleine Änderung speichern, Browser neu laden → Änderung bleibt erhalten (kommt aus der Mittwald-Datenbank).
   - Im Netzwerk-Tab des Browsers prüfen, dass keine Anfragen mehr an `aogwygeeapwsjgvppnpz.supabase.co` gehen.

---

## Zukünftige Rapla-Updates (Standard-Ablauf)

Sobald der Stack läuft, bleiben Datenbank, Geheimnisse und Volumes bei allen weiteren Updates unangetastet:

```sh
cd rapla-frontend && npm run check && npm run build:mittwald && cd ..
release=$(mktemp -d /tmp/rapla-priv.XXXXXXXX)
chmod 700 "$release"
node infra/mittwald/compose.mjs "$release" --release
```

1. **Nur** den neu erzeugten Ordner `rapla-app-<hash>` per Cyberduck neben die bisherigen Ordner in `/html/rapla-2/` hochladen.
2. In **mStudio → Container → Rapla** ausschließlich beim Service **`rapla-app`** die beiden Felder `volumes` und `command` aus der lokalen Datei `$release/release.json` übernehmen und speichern.
   - Die bisherigen Werte als Rollback-Option notieren und ältere Ordner in `/html/rapla-2/` kurz aufbewahren.
3. Nach dem Neustart `https://yvn-orga.de/rapla/api/health` und die Oberfläche prüfen.

*(Falls sich irgendwann Schema oder Backup-Skript ändern, zusätzlich `--ops` übergeben und analog `rapla-ops` anhand von `ops.json` aktualisieren.)*

---

## Passwörter & Sicherheit

- Optional können die Zugangs-Passwörter direkt in mStudio als Umgebungsvariablen bei `rapla-app` hinterlegt werden:
  - `RAPLA_ADMIN_PASSWORD`
  - `RAPLA_TEAM_PASSWORD`
  - `RAPLA_VIEW_PASSWORD`
- Änderungen über die Rapla-Oberfläche (*Einstellungen*) werden im persistenten Volume `/data/auth_config.json` gespeichert (solange keine Umgebungsvariable sie überschreibt).
- **`stack.yml` und `credentials.json` enthalten Datenbank- und JWT-Schlüssel** — niemals in Git committen, niemals in öffentliche Ordner legen und niemals im Klartext teilen.

---

## Sicherung & Wiederherstellung

- `rapla-ops` prüft jedes Tages-Backup sofort gegen eine frische Datenbank (`rapla_restore_check`) und schreibt nur erfolgreich geprüfte Dumps nach `/backups/rapla-YYYYMMDD.dump` (Aufbewahrung: 14 Tage).
- Für eine Wiederherstellung im Notfall:
  1. Neue PostgreSQL-17-Instanz mit leerer Datenbank starten.
  2. Rollen gemäß `bootstrap.sql` auf Instanzebene anlegen.
  3. `pg_restore --exit-on-error -d postgres /backups/rapla-YYYYMMDD.dump` ausführen.
  4. Zeilenanzahl in `public.app_state` und Login prüfen.
