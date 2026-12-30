#!/usr/bin/env bash
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-/backups/bsi-procurement}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET_DIR="$BACKUP_DIR/$TIMESTAMP"

if ! [[ "$RETENTION_DAYS" =~ ^[1-9][0-9]*$ ]]; then
  echo "BACKUP_RETENTION_DAYS must be a positive whole number" >&2
  exit 2
fi

mkdir -p "$TARGET_DIR"
chmod 700 "$BACKUP_DIR" "$TARGET_DIR"
cd "$PROJECT_ROOT"

docker compose exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump --single-transaction --routines --triggers --user=root "$MYSQL_DATABASE"' \
  | gzip -c > "$TARGET_DIR/database.sql.gz"

docker compose exec -T backend tar -czf - -C /app uploads > "$TARGET_DIR/uploads.tar.gz"

gzip -t "$TARGET_DIR/database.sql.gz"
gzip -t "$TARGET_DIR/uploads.tar.gz"
tar -tzf "$TARGET_DIR/uploads.tar.gz" >/dev/null
test -s "$TARGET_DIR/database.sql.gz"
test -s "$TARGET_DIR/uploads.tar.gz"

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \
  -name '20????????_??????' -mtime "+$RETENTION_DAYS" -exec rm -rf -- {} +

echo "Backup completed and verified: $TARGET_DIR"
