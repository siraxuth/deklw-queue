#!/usr/bin/env bash
set -eu
: "${QUEUE_DB_USER:?Missing application database user}"
: "${QUEUE_DB_PASSWORD:?Missing application database password}"
if [ "$QUEUE_DB_USER" = "$POSTGRES_USER" ]; then
  echo "Application database user must differ from the PostgreSQL administrator" >&2
  exit 1
fi
psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=ON_ERROR_STOP=1 \
  --set=app_user="$QUEUE_DB_USER" --set=app_password="$QUEUE_DB_PASSWORD" \
  --set=db_name="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', :'app_user'::text, :'app_password'::text) \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', :'db_name'::text, :'app_user'::text) \gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'app_user'::text) \gexec
SQL
