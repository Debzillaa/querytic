#!/bin/sh
set -e

RO_USER="${POSTGRES_READONLY_USER:-querytic_readonly}"
RO_PASSWORD="${POSTGRES_READONLY_PASSWORD:-querytic_ro_dev}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v ro_user="$RO_USER" -v ro_password="$RO_PASSWORD" <<-'EOSQL'
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user')\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'ro_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user')\gexec
SELECT format('ALTER ROLE %I SET statement_timeout = %L', :'ro_user', '5s')\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT ON TABLES TO %I',
  current_user,
  :'ro_user'
)\gexec
EOSQL