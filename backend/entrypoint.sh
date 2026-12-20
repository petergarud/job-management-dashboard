#!/bin/sh
set -e

echo "Waiting for PostgreSQL..."
python - <<'EOF'
import os
import sys
import time
import psycopg

host = os.environ.get("POSTGRES_HOST", "db")
port = int(os.environ.get("POSTGRES_PORT", "5432"))
dbname = os.environ["POSTGRES_DB"]
user = os.environ["POSTGRES_USER"]
password = os.environ["POSTGRES_PASSWORD"]

for attempt in range(30):
    try:
        with psycopg.connect(
            host=host,
            port=port,
            dbname=dbname,
            user=user,
            password=password,
            connect_timeout=3,
        ):
            print("PostgreSQL is ready.")
            sys.exit(0)
    except Exception:
        time.sleep(1)

print("Timed out waiting for PostgreSQL.", file=sys.stderr)
sys.exit(1)
EOF

echo "Running migrations..."
python manage.py migrate --noinput

echo "Starting Django server..."
exec python manage.py runserver 0.0.0.0:8000 --noreload
