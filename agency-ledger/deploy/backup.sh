#!/usr/bin/env bash
# One backup run, started every night by folio-backup.timer (or `folio backup`).
#
#   1. a consistent copy of the live database (safe while the app runs)
#   2. checked: opens, is sound, every ledger entry balances
#   3. compressed, kept here for BACKUP_KEEP_DAYS days
#   4. sent off the server, encrypted, to BACKUP_REMOTE (set up with
#      `folio offsite`): every night into daily/, on the 1st of each month
#      also into monthly/. Off-site dailies older than 35 days are removed;
#      monthlies are kept.
#   5. if BACKUP_PING_URL is set (e.g. a healthchecks.io check), it is told
#      the run succeeded or failed, so you hear when backups stop.
#
# Runs as the folio user with /etc/folio/folio.env loaded.
set -euo pipefail

APP=${FOLIO_APP:-/opt/folio/current/agency-ledger}
DIR=${BACKUP_DIR:-/var/lib/folio/backups}
KEEP_DAYS=${BACKUP_KEEP_DAYS:-14}
RCLONE_CONFIG=${RCLONE_CONFIG:-/etc/folio/rclone.conf}
export RCLONE_CONFIG

ping() {
  if [ -n "${BACKUP_PING_URL:-}" ]; then curl -fsS -m 10 --retry 3 -o /dev/null "${BACKUP_PING_URL}$1" || true; fi
}
trap 'ping /fail' ERR

mkdir -p "$DIR"
stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
db="$DIR/ledger-$stamp.db"

cd "$APP"
node --disable-warning=ExperimentalWarning scripts/backup.ts "$db" >/dev/null
node --disable-warning=ExperimentalWarning scripts/check-backup.ts "$db"
gzip -9 "$db"
file="$db.gz"
echo "Saved $file ($(du -h "$file" | cut -f1))"

offsite=ok
if [ -n "${BACKUP_REMOTE:-}" ]; then
  rclone copyto "$file" "$BACKUP_REMOTE/daily/$(basename "$file")"
  if [ "$(date -u +%d)" = "01" ]; then
    rclone copyto "$file" "$BACKUP_REMOTE/monthly/$(basename "$file")"
  fi
  rclone delete --min-age 35d "$BACKUP_REMOTE/daily"
  echo "Sent off the server to $BACKUP_REMOTE"
else
  offsite=missing
  echo "WARNING: off-site backups are not set up (run: folio offsite ...). This copy is on this server only." >&2
fi

find "$DIR" -maxdepth 1 -name 'ledger-*.db.gz' -mtime +"$KEEP_DAYS" -delete

# A backup that never leaves the server doesn't count.
if [ "$offsite" = ok ]; then ping ""; else ping /fail; fi
