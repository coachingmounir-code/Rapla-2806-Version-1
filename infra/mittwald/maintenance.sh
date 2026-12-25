#!/bin/sh
set -eu
umask 077

q() { psql -XAtq -v ON_ERROR_STOP=1 "$@"; }

until pg_isready -q; do
  sleep 3
done

if [ "$(q -c "select count(*) from pg_roles where rolname='authenticator'")" = 0 ]; then
  q -1 -f bootstrap.sql
fi
echo 'Roles ready'

q -1 -f schema.sql
q -c "notify pgrst, 'reload schema';"
echo 'Schema ready'

# Verify least-privilege RLS isolation inside a rolled-back transaction
q -1 <<'SQL'
do $$
declare
  denied boolean := false;
begin
  set local role anon;
  begin
    perform 1 from public.app_state limit 1;
  exception when insufficient_privilege then
    denied := true;
  end;
  reset role;
  if not denied then
    raise exception 'Security check failed: anon role must not read public.app_state';
  end if;

  set local role rapla_service;
  insert into public.app_state (key, value) values ('rapla_self_test', '{"ok":true}')
    on conflict (key) do update set value = excluded.value;
  perform 1 from public.app_state where key = 'rapla_self_test';
  delete from public.app_state where key = 'rapla_self_test';
  reset role;
end
$$;
SQL
echo 'Verified RLS and role isolation'

# One-time verified import from Supabase Cloud export (only into an empty database)
if [ -f import.sql ]; then
  existing_receipt="$(q -c "select count(*) from private.migration_receipt")"
  existing_rows="$(q -c "select count(*) from public.app_state")"
  if [ "$existing_receipt" = 0 ] && [ "$existing_rows" = 0 ]; then
    q -1 -f import.sql
    imported_rows="$(q -c "select count(*) from public.app_state")"
    receipt_rows="$(q -c "select row_count from private.migration_receipt where id = 1")"
    test "$imported_rows" = "$receipt_rows"
    echo "Verified cloud migration ($imported_rows rows imported)"
  else
    echo "Cloud migration skipped (existing rows: $existing_rows, receipt: $existing_receipt)"
  fi
fi

# Restore on a separate scratch database to verify every backup before keeping it
backup() {
  pg_dump -Fc -f /backups/pending.tmp
  dropdb --if-exists rapla_restore_check
  createdb -T template0 rapla_restore_check
  pg_restore -e -d rapla_restore_check /backups/pending.tmp
  PGDATABASE=rapla_restore_check q -c "select 'Restored app_state rows '||count(*) from public.app_state;"
  dropdb rapla_restore_check
  mv /backups/pending.tmp "/backups/rapla-$(date -u +%Y%m%d).dump"
  find /backups -maxdepth 1 -type f -name 'rapla-????????.dump' -mtime +14 -delete
  echo 'Verified backup'
}

while :; do
  backup
  sleep 86400
done
