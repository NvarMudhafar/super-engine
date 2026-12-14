#!/usr/bin/env bash
# The `folio` command on the server, installed as /usr/local/bin/folio by
# setup-server.sh. Run `sudo folio help` for the list.
set -euo pipefail

CONF=/etc/folio
ENV_FILE=$CONF/folio.env
DEPLOY_ENV=$CONF/deploy.env
export RCLONE_CONFIG=$CONF/rclone.conf
BASE=/opt/folio
RELEASES=$BASE/releases
CURRENT=$BASE/current
DATA=/var/lib/folio
BACKUPS=$DATA/backups
NODE=(/usr/bin/node --disable-warning=ExperimentalWarning)
KEEP_RELEASES=3

say() { printf '%s\n' "$*"; }
die() { printf 'folio: %s\n' "$*" >&2; exit 1; }
need_root() { [ "$(id -u)" = 0 ] || die "run it with sudo: sudo folio ${1:-}"; }

# One value from folio.env (quotes removed), or the default given.
setting() {
  local v
  v=$(sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | tail -1 | sed -e "s/^'\(.*\)'\$/\1/" -e 's/^"\(.*\)"$/\1/')
  printf '%s' "${v:-${2:-}}"
}
db_file() { setting DATABASE_FILE "$DATA/ledger.db"; }
remote() { setting BACKUP_REMOTE; }

# Run a command as the folio user with exactly the app's settings, the way
# systemd gives them to the app.
as_app() {
  systemd-run --quiet --pipe --wait --collect --uid=folio --gid=folio \
    -p EnvironmentFile="$ENV_FILE" -p Environment=HOME="$DATA" -p WorkingDirectory="$CURRENT/agency-ledger" "$@"
}

healthy() {
  local port
  port=$(setting PORT 3000)
  for _ in $(seq 1 30); do
    curl -fsS -m 2 "http://127.0.0.1:$port/api/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

# Unpack a backup (.db or .db.gz) into a temporary .db and check it.
prepare() {
  local src=$1 out=$2
  case $src in
    *.gz) gunzip -c "$src" >"$out" ;;
    *) cp "$src" "$out" ;;
  esac
  "${NODE[@]}" "$CURRENT/agency-ledger/scripts/check-backup.ts" "$out"
}

# The newest backup on this server (the names sort by time).
newest_local() { find "$BACKUPS" -maxdepth 1 -name 'ledger-*.db.gz' | sort | tail -1; }

newest_offsite() {
  local r
  r=$(remote)
  [ -n "$r" ] || die "off-site backups are not set up yet (see: sudo folio offsite)"
  rclone lsf --files-only "$r/daily" | grep '^ledger-.*\.db\.gz$' | sort | tail -1
}

cmd_status() {
  local r last drill
  say "App        $(systemctl is-active folio 2>/dev/null || true), version $(basename "$(readlink -f "$CURRENT" 2>/dev/null || echo none)")"
  if healthy; then say "           answering on this server"; else say "           NOT ANSWERING: see sudo folio logs"; fi
  say "Address    https://$(sed -n 's/^DOMAIN=//p' "$DEPLOY_ENV" 2>/dev/null)"
  local site
  site=$(sed -n 's/^SITE=//p' "$DEPLOY_ENV" 2>/dev/null)
  [ -z "$site" ] || say "Home page  https://$site"
  local terminal
  terminal=$(sed -n 's/^TERMINAL=//p' "$DEPLOY_ENV" 2>/dev/null)
  [ -z "$terminal" ] || say "Terminal   https://$terminal ($(systemctl is-active folio-terminal 2>/dev/null || true))"
  last=$(newest_local)
  if [ -n "$last" ]; then say "Backups    newest here: $(basename "$last") ($(du -h "$last" | cut -f1))"; else say "Backups    none yet"; fi
  local ran
  ran=$(systemctl show folio-backup.service -p ExecMainStartTimestamp --value 2>/dev/null || true)
  if [ -n "$ran" ]; then
    say "           last run: $ran, $(systemctl show folio-backup.service -p Result --value)"
  else
    say "           last run: not since the server started"
  fi
  say "           next run: $(systemctl show folio-backup.timer -p NextElapseUSecRealtime --value 2>/dev/null || echo '?')"
  r=$(remote)
  if [ -n "$r" ]; then
    say "Off-site   $r ($(rclone lsf --files-only "$r/daily" 2>/dev/null | grep -c '\.db\.gz$' || true) daily, $(rclone lsf --files-only "$r/monthly" 2>/dev/null | grep -c '\.db\.gz$' || true) monthly)"
  else
    say "Off-site   NOT SET UP: backups stay on this server only (sudo folio offsite ...)"
  fi
  drill=$(cat "$DATA/last-restore-drill" 2>/dev/null || true)
  say "Drill      ${drill:-no restore drill yet (sudo folio restore-drill)}"
  say "Disk       $(df -h "$DATA" | awk 'NR==2 {print $4 " free of " $2}')"
}

cmd_backup() {
  need_root backup
  local since
  since=$(date +%s)
  if systemctl start folio-backup.service; then
    journalctl -u folio-backup.service --since "@$since" -o cat --no-pager
  else
    journalctl -u folio-backup.service --since "@$since" -o cat --no-pager
    die "the backup failed (above)"
  fi
}

cmd_backups() {
  local r
  say "On this server ($BACKUPS):"
  # shellcheck disable=SC2012 # display only; the names are ours
  ls -1sh "$BACKUPS"/*.db.gz "$BACKUPS"/*.db 2>/dev/null | sed 's/^/  /' || say "  none"
  r=$(remote)
  if [ -n "$r" ]; then
    say "Off-site, daily:";   rclone lsl "$r/daily" 2>/dev/null | sort -k2,3 | sed 's/^/  /' || true
    say "Off-site, monthly:"; rclone lsl "$r/monthly" 2>/dev/null | sort -k2,3 | sed 's/^/  /' || true
  fi
}

cmd_restore_drill() {
  need_root restore-drill
  local name tmp
  name=$(newest_offsite)
  [ -n "$name" ] || die "no off-site backups yet: run sudo folio backup first"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' RETURN
  say "Fetching $name from $(remote)…"
  rclone copyto "$(remote)/daily/$name" "$tmp/$name"
  prepare "$tmp/$name" "$tmp/check.db"
  printf '%s: %s opened, sound and balanced\n' "$(date -u +%Y-%m-%d)" "$name" >"$DATA/last-restore-drill"
  say "Restore drill passed. The live books were not touched."
}

cmd_restore() {
  need_root restore
  local src=${1:-} yes=${2:-} tmp db stamp
  [ -n "$src" ] || die "which backup? sudo folio restore latest | offsite-latest | daily/<name> | /path/to/file.db.gz"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' RETURN
  case $src in
    latest) src=$(newest_local); [ -n "$src" ] || die "no backups on this server" ;;
    offsite-latest) local n; n=$(newest_offsite); rclone copyto "$(remote)/daily/$n" "$tmp/$n"; src=$tmp/$n ;;
    daily/*|monthly/*) rclone copyto "$(remote)/$src" "$tmp/$(basename "$src")"; src=$tmp/$(basename "$src") ;;
  esac
  [ -f "$src" ] || die "no such backup: $src"
  local chosen
  chosen=$(basename "$src")
  say "Checking $chosen…"
  prepare "$src" "$tmp/restore.db"
  if [ "$yes" != --yes ]; then
    say ""
    say "This puts the books back to that backup. Anything recorded after it will be gone"
    say "from the app (the current books are saved aside first). Type RESTORE to continue:"
    local answer
    read -r answer
    [ "$answer" = RESTORE ] || die "nothing changed"
  fi
  db=$(db_file)
  stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  if [ -f "$db" ]; then
    as_app "${NODE[@]}" scripts/backup.ts "$BACKUPS/before-restore-$stamp.db" >/dev/null
    gzip -9 "$BACKUPS/before-restore-$stamp.db"
    chown folio:folio "$BACKUPS/before-restore-$stamp.db.gz"
    say "Saved the current books as $BACKUPS/before-restore-$stamp.db.gz"
  fi
  systemctl stop folio
  install -o folio -g folio -m 640 "$tmp/restore.db" "$db.restoring"
  rm -f "$db-wal" "$db-shm"
  mv -f "$db.restoring" "$db"
  systemctl start folio
  healthy || die "the app did not come back after the restore: see sudo folio logs"
  say "Restored. The app is running on the books from $chosen."
}

# Fetch the code for $BRANCH into a new release folder and build it there,
# while the running version keeps serving.
cmd_update() {
  need_root update
  # shellcheck source=/dev/null
  . "$DEPLOY_ENV"
  local force=${1:-} tmp sha dir prev
  mkdir -p "$RELEASES"
  chown folio:folio "$RELEASES"
  tmp=$RELEASES/.incoming
  rm -rf "$tmp"
  say "Fetching $BRANCH…"
  runuser -u folio -- git clone --quiet --depth 1 --single-branch --branch "$BRANCH" "$REPO" "$tmp"
  sha=$(runuser -u folio -- git -C "$tmp" rev-parse --short=10 HEAD)
  prev=$(readlink -f "$CURRENT" 2>/dev/null || true)
  if [ -n "$prev" ] && [ "${prev##*-}" = "$sha" ] && [ "$force" != --force ]; then
    rm -rf "$tmp"
    say "Already on the latest version ($sha)."
    return
  fi
  dir=$RELEASES/$(date -u +%Y%m%d-%H%M%S)-$sha
  mv "$tmp" "$dir"
  say "Building $sha (the app keeps running meanwhile)…"
  runuser -u folio -- env HOME="$DATA" bash -c "cd '$dir/agency-ledger' && npm ci --include=dev --no-audit --no-fund --loglevel=error && npm run build --silent" \
    || { rm -rf "$dir"; die "the build failed; nothing changed"; }

  if [ -n "$prev" ] && systemctl is-active --quiet folio; then
    say "Backing up before switching…"
    cmd_backup >/dev/null || die "the backup before the update failed; nothing changed (sudo folio backup shows why)"
  fi

  ln -sfn "$dir" "$CURRENT.new" && mv -Tf "$CURRENT.new" "$CURRENT"
  install -m 755 "$dir/agency-ledger/deploy/folio.sh" /usr/local/bin/folio
  install -m 644 "$dir/agency-ledger/deploy/folio.service" "$dir/agency-ledger/deploy/folio-backup.service" "$dir/agency-ledger/deploy/folio-backup.timer" /etc/systemd/system/
  systemctl daemon-reload
  systemctl enable --quiet folio folio-backup.timer
  systemctl start folio-backup.timer
  systemctl restart folio

  if healthy; then
    say "Running $sha."
    # Keep the last few versions to roll back to.
    find "$RELEASES" -mindepth 1 -maxdepth 1 -type d ! -name '.*' | sort | head -n "-$KEEP_RELEASES" | xargs -r rm -rf
  elif [ -n "$prev" ]; then
    ln -sfn "$prev" "$CURRENT.new" && mv -Tf "$CURRENT.new" "$CURRENT"
    install -m 755 "$prev/agency-ledger/deploy/folio.sh" /usr/local/bin/folio
    systemctl restart folio
    rm -rf "$dir"
    if healthy; then die "$sha did not start, so Folio is back on the previous version. See: sudo folio logs"; fi
    die "$sha did not start, and neither did the previous version. See: sudo folio logs"
  else
    die "$sha did not start. See: sudo folio logs"
  fi
}

cmd_rollback() {
  need_root rollback
  local prev
  prev=$(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d ! -name '.*' | sort | grep -vx "$(readlink -f "$CURRENT")" | tail -1 || true)
  [ -n "$prev" ] || die "there is no earlier version on this server"
  ln -sfn "$prev" "$CURRENT.new" && mv -Tf "$CURRENT.new" "$CURRENT"
  systemctl restart folio
  healthy || die "the earlier version did not start either: see sudo folio logs"
  say "Back on $(basename "$prev")."
}

# Off-site storage, encrypted on this server before it leaves:
#   folio offsite b2 KEY_ID APPLICATION_KEY BUCKET [--passphrase P]
#   folio offsite s3 ENDPOINT ACCESS_KEY SECRET_KEY BUCKET [--passphrase P]
cmd_offsite() {
  need_root offsite
  local kind=${1:-} pass="" args=() tmpconf bucket
  shift || true
  while [ $# -gt 0 ]; do
    case $1 in
      --passphrase) pass=${2:-}; shift 2 ;;
      *) args+=("$1"); shift ;;
    esac
  done
  tmpconf=$(mktemp)
  trap 'rm -f "$tmpconf"' RETURN
  case $kind in
    b2)
      [ ${#args[@]} = 3 ] || die "usage: sudo folio offsite b2 KEY_ID APPLICATION_KEY BUCKET"
      RCLONE_CONFIG=$tmpconf rclone config create folio-store b2 account "${args[0]}" key "${args[1]}" --non-interactive >/dev/null
      bucket=${args[2]} ;;
    s3)
      [ ${#args[@]} = 4 ] || die "usage: sudo folio offsite s3 ENDPOINT ACCESS_KEY SECRET_KEY BUCKET"
      RCLONE_CONFIG=$tmpconf rclone config create folio-store s3 provider Other endpoint "${args[0]}" \
        access_key_id "${args[1]}" secret_access_key "${args[2]}" region auto no_check_bucket true --non-interactive >/dev/null
      bucket=${args[3]} ;;
    *)
      die "usage: sudo folio offsite b2 KEY_ID APPLICATION_KEY BUCKET   (Backblaze B2)
       sudo folio offsite s3 ENDPOINT ACCESS_KEY SECRET_KEY BUCKET   (Cloudflare R2, Wasabi, AWS…)
  add --passphrase '…' to connect to backups made before (a new server)" ;;
  esac
  local fresh=no
  if [ -z "$pass" ]; then pass=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32); fresh=yes; fi
  RCLONE_CONFIG=$tmpconf rclone config create folio-backup crypt remote "folio-store:$bucket/folio" password "$pass" --obscure --non-interactive >/dev/null

  say "Testing the connection…"
  echo "folio $(date -u +%FT%TZ)" | RCLONE_CONFIG=$tmpconf rclone rcat folio-backup:connection-test \
    || die "could not write to the bucket: check the keys and the bucket name. Nothing was changed."
  RCLONE_CONFIG=$tmpconf rclone deletefile folio-backup:connection-test
  if [ "$fresh" = no ] && ! RCLONE_CONFIG=$tmpconf rclone lsf --files-only folio-backup:daily 2>/dev/null | grep -q '\.db\.gz$'; then
    say "Note: no backups made with that passphrase were found in this bucket."
  fi

  install -o root -g folio -m 640 "$tmpconf" "$RCLONE_CONFIG"
  if grep -q '^BACKUP_REMOTE=' "$ENV_FILE"; then
    sed -i 's/^BACKUP_REMOTE=.*/BACKUP_REMOTE=folio-backup:/' "$ENV_FILE"
  else
    echo 'BACKUP_REMOTE=folio-backup:' >>"$ENV_FILE"
  fi
  say "Off-site backups are on: every night, encrypted on this server, into $bucket/folio."
  if [ "$fresh" = yes ]; then
    say ""
    say "  Backup passphrase:  $pass"
    say ""
    say "Save it in your password manager now. Without it nobody can read these backups,"
    say "you included: it is what you give a new server to restore from them."
  fi
  say "Next: sudo folio backup, then sudo folio restore-drill"
}

# Caddy's settings for the home page: SITE and www.SITE (sent on to SITE),
# served as files from the current release's site/ folder, so each update
# publishes the page too.
site_caddy() {
  local site=$1 dir=$2
  cat <<CADDY
# Written by \`folio site $site\`: Folio's home page, from $dir.
www.$site {
	redir https://$site{uri} permanent
}

$site {
	encode zstd gzip
	root * $dir
	header {
		Content-Security-Policy "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		Permissions-Policy "camera=(), microphone=(), geolocation=()"
	}
	@assets path /fonts/* /img/* /og.png /favicon.svg /apple-touch-icon.png
	header @assets Cache-Control "public, max-age=604800"
	# Pages, the stylesheet and scripts: always ask whether there's a newer copy.
	@fresh path / /ckb/ /ar/ *.html *.css *.js
	header @fresh Cache-Control "no-cache"
	# The visit counter (site/count.js): counted by the app, no cookies.
	handle /hit {
		rewrite * /api/site/hit?{query}
		reverse_proxy 127.0.0.1:3000
	}
	file_server
	handle_errors {
		rewrite * /404.html
		file_server
	}
}
CADDY
}

# folio site DOMAIN: serve the home page at DOMAIN and www.DOMAIN.
cmd_site() {
  need_root site
  local site=${1:-} conf=/etc/caddy/folio-site.caddy main=/etc/caddy/Caddyfile backup
  site=${site#https://}; site=${site#http://}; site=${site%/}; site=${site#www.}
  [ -n "$site" ] || die "usage: sudo folio site folioiraq.com   (the home page at that address and at www.)"
  [[ $site =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || die "that doesn't look like a domain: $site"
  [ "$site" != "$(sed -n 's/^DOMAIN=//p' "$DEPLOY_ENV")" ] || die "$site is the app's own address; give the home page's, e.g. folioiraq.com"
  [ -f "$CURRENT/agency-ledger/site/index.html" ] || die "this version has no home page yet: run sudo folio update first"
  backup=$(mktemp)
  cp -a "$main" "$backup"
  site_caddy "$site" "$CURRENT/agency-ledger/site" >"$conf"
  grep -qxF "import $conf" "$main" || printf '\nimport %s\n' "$conf" >>"$main"
  if ! caddy validate --config "$main" --adapter caddyfile >/dev/null 2>&1; then
    cp -a "$backup" "$main"
    rm -f "$conf" "$backup"
    die "Caddy did not accept the settings; nothing changed"
  fi
  rm -f "$backup"
  systemctl reload caddy
  sed -i '/^SITE=/d' "$DEPLOY_ENV"
  echo "SITE=$site" >>"$DEPLOY_ENV"
  say "The home page is on at https://$site (and www.$site sends people there)."
  say "Its DNS must point here: A records for $site and www.$site to this server's address."
  say "HTTPS starts by itself within a minute of that; until then the address won't open."
}

# Standard input, percent-encoded for a URL (kept off the command line, where ps would show it).
uri_encode() {
  "${NODE[@]}" -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => process.stdout.write(encodeURIComponent(s)))'
}

# folio email ADDRESS: email ADDRESS when a new agency signs up, sent through
# that Gmail account with an app password (asked here, never shown or logged).
# folio email off: stop.
cmd_email() {
  need_root email
  local to=${1:-} pw url tmp
  if [ "$to" = off ]; then
    sed -i '/^NOTIFY_EMAIL=/d;/^SMTP_URL=/d' "$ENV_FILE"
    systemctl restart folio
    say "Sign-up emails are off."
    return
  fi
  [[ $to =~ ^[^@[:space:]]+@[^@[:space:]]+\.[A-Za-z]{2,}$ ]] || die "usage: sudo folio email you@gmail.com   (or: sudo folio email off)"
  say "Folio will email $to when a new agency signs up, sent from that Gmail account."
  say "It needs an app password for the account (not its usual password):"
  say "  myaccount.google.com → Security → 2-Step Verification → App passwords → create one called Folio."
  read -r -s -p "App password (typing is hidden): " pw
  echo
  pw=${pw// /}
  [ ${#pw} -ge 8 ] || die "that is too short for an app password; nothing changed"
  url="smtps://$(printf %s "$to" | uri_encode):$(printf %s "$pw" | uri_encode)@smtp.gmail.com:465"
  tmp=$(mktemp)
  grep -v -e '^NOTIFY_EMAIL=' -e '^SMTP_URL=' "$ENV_FILE" >"$tmp" || true
  printf 'NOTIFY_EMAIL=%s\nSMTP_URL=%s\n' "$to" "$url" >>"$tmp"
  cat "$tmp" >"$ENV_FILE"
  rm -f "$tmp"
  if as_app "${NODE[@]}" scripts/test-email.ts; then
    systemctl restart folio
    say "Done: check $to for the test email (and its spam folder)."
  else
    sed -i '/^NOTIFY_EMAIL=/d;/^SMTP_URL=/d' "$ENV_FILE"
    die "Gmail did not accept it, so emails stay off. Check the address and make a new app password."
  fi
}

# A web terminal at DOMAIN (its own address, so the app's pages can never
# reach it): ttyd on this machine only, behind Caddy, HTTPS and a long random
# password. Everyone lands in the same tmux session, "folio", which outlives
# lost connections. SSH is told to keep idle sessions open too.
TERMINAL_CADDY=/etc/caddy/folio-terminal.caddy
SSH_KEEPALIVE=/etc/ssh/sshd_config.d/05-folio-keepalive.conf
TMUX_CONF=/etc/tmux.conf

terminal_caddy() {
  local domain=$1 hash=$2 directive=basic_auth
  # Ubuntu's own Caddy (2.6) knows only the older name.
  caddy version 2>/dev/null | grep -qE '^v?2\.[0-7]\.' && directive=basicauth
  cat <<CADDY
# Written by \`folio terminal on $domain\`: a shell on this server, behind a password.
$domain {
	$directive {
		folio $hash
	}
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Frame-Options "DENY"
		X-Robots-Tag "noindex, nofollow"
		Referrer-Policy "no-referrer"
	}
	reverse_proxy 127.0.0.1:7682
}
CADDY
}

# A new password: 24 letters and digits (about 117 bits), never stored as is.
terminal_password() {
  local domain=$1 main=/etc/caddy/Caddyfile backup pw hash
  pw=$(head -c 4000 /dev/urandom | LC_ALL=C tr -dc 'a-hj-km-np-z2-9')
  pw=${pw:0:24}
  pw="${pw:0:6}-${pw:6:6}-${pw:12:6}-${pw:18:6}"
  hash=$(caddy hash-password --plaintext "$pw")
  backup=$(mktemp)
  cp -a "$main" "$backup"
  [ -f "$TERMINAL_CADDY" ] && cp -a "$TERMINAL_CADDY" "$backup.terminal"
  terminal_caddy "$domain" "$hash" >"$TERMINAL_CADDY"
  chown root:caddy "$TERMINAL_CADDY"
  chmod 640 "$TERMINAL_CADDY"
  grep -qxF "import $TERMINAL_CADDY" "$main" || printf '\nimport %s\n' "$TERMINAL_CADDY" >>"$main"
  if ! caddy validate --config "$main" --adapter caddyfile >/dev/null 2>&1; then
    cp -a "$backup" "$main"
    if [ -f "$backup.terminal" ]; then cp -a "$backup.terminal" "$TERMINAL_CADDY"; else rm -f "$TERMINAL_CADDY"; fi
    rm -f "$backup" "$backup.terminal"
    die "Caddy did not accept the settings; nothing changed"
  fi
  rm -f "$backup" "$backup.terminal"
  systemctl reload caddy
  say ""
  say "  Address:   https://$domain"
  say "  Username:  folio"
  say "  Password:  $pw"
  say ""
  say "It is shown this once. Save it in your Passwords app now (Safari offers to"
  say "when you sign in). Anyone with it has full control of this server, so never"
  say "send it in a message. A new one: sudo folio terminal password"
}

ssh_keepalive_on() {
  [ -d /etc/ssh/sshd_config.d ] || return 0
  cat >"$SSH_KEEPALIVE" <<'SSH'
# Written by `folio terminal on`: idle SSH sessions stay open (a quiet check
# every 30 seconds keeps routers from forgetting the connection).
ClientAliveInterval 30
ClientAliveCountMax 10
SSH
  if sshd -t 2>/dev/null; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
  else
    rm -f "$SSH_KEEPALIVE"
    say "(SSH settings left as they were: sshd did not accept the keep-alive.)"
  fi
}

# folio terminal on DOMAIN | password | off
cmd_terminal() {
  need_root terminal
  local action=${1:-} domain=${2:-} main=/etc/caddy/Caddyfile
  case $action in
    on)
      domain=${domain#https://}; domain=${domain#http://}; domain=${domain%/}
      [ -n "$domain" ] || die "usage: sudo folio terminal on terminal.folioiraq.com"
      [[ $domain =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || die "that doesn't look like a domain: $domain"
      [ "$domain" != "$(sed -n 's/^DOMAIN=//p' "$DEPLOY_ENV")" ] || die "$domain is the app's address; the terminal needs its own, e.g. terminal.folioiraq.com"
      [ "$domain" != "$(sed -n 's/^SITE=//p' "$DEPLOY_ENV")" ] || die "$domain is the home page's address; the terminal needs its own, e.g. terminal.folioiraq.com"
      [ -f "$CURRENT/agency-ledger/deploy/folio-terminal.service" ] || die "this version has no web terminal yet: run sudo folio update first"
      say "Installing the terminal (ttyd and tmux)…"
      DEBIAN_FRONTEND=noninteractive apt-get install -y -q ttyd tmux >/dev/null
      # Ubuntu's package starts a terminal of its own (a login prompt on 7681): not wanted.
      systemctl disable --now --quiet ttyd 2>/dev/null || true
      # Scrolling with the trackpad, and plenty of it, in the shared session.
      [ -f "$TMUX_CONF" ] || printf '%s\n' '# Written by `folio terminal on`.' 'set -g mouse on' 'set -g history-limit 50000' >"$TMUX_CONF"
      install -m 644 "$CURRENT/agency-ledger/deploy/folio-terminal.service" /etc/systemd/system/
      # ttyd before 1.7 is always writable and doesn't know the flag.
      ttyd --help 2>&1 | grep -q -- '--writable' || sed -i 's/ --writable//' /etc/systemd/system/folio-terminal.service
      systemctl daemon-reload
      systemctl enable --quiet folio-terminal
      systemctl restart folio-terminal
      sleep 2
      systemctl is-active --quiet folio-terminal || die "the terminal did not start; see: journalctl -u folio-terminal -n 20"
      ssh_keepalive_on
      terminal_password "$domain"
      sed -i '/^TERMINAL=/d' "$DEPLOY_ENV"
      echo "TERMINAL=$domain" >>"$DEPLOY_ENV"
      say ""
      say "Its DNS must point here: an A record for $domain to this server's address."
      say "HTTPS starts by itself within a minute of that; until then the address won't open."
      say "SSH now keeps idle sessions open too."
      ;;
    password)
      domain=$(sed -n 's/^TERMINAL=//p' "$DEPLOY_ENV")
      [ -n "$domain" ] || die "the web terminal is off; turn it on with: sudo folio terminal on terminal.folioiraq.com"
      terminal_password "$domain"
      ;;
    off)
      systemctl disable --now --quiet folio-terminal 2>/dev/null || true
      rm -f /etc/systemd/system/folio-terminal.service "$TERMINAL_CADDY"
      systemctl daemon-reload
      sed -i "\#^import $TERMINAL_CADDY\$#d" "$main"
      caddy validate --config "$main" --adapter caddyfile >/dev/null 2>&1 && systemctl reload caddy
      sed -i '/^TERMINAL=/d' "$DEPLOY_ENV"
      say "The web terminal is off, and its address no longer answers."
      say "(The tmux session and SSH keep-alive stay; they're harmless.)"
      ;;
    *) die "usage: sudo folio terminal on DOMAIN | password | off" ;;
  esac
}

cmd_env() {
  need_root env
  "${EDITOR:-nano}" "$ENV_FILE"
  systemctl restart folio
  if healthy; then say "Settings saved; Folio restarted."; else die "Folio did not restart with those settings: see sudo folio logs"; fi
}

cmd_help() {
  cat <<'EOF'
folio status                  is it running, last backups, off-site, disk
folio logs                    follow the app's log (Ctrl+C to stop)
folio backup                  back up now (and send off-site)
folio backups                 list the backups here and off-site
folio restore-drill           fetch the newest off-site backup and check it; the live books are not touched
folio restore latest          put back the newest backup on this server
folio restore offsite-latest  put back the newest off-site backup
folio restore daily/<name>    put back a particular off-site backup (names: folio backups)
folio update                  fetch the latest code, back up, switch; rolls back by itself if it won't start
folio rollback                go back to the version before
folio make-admin EMAIL        give an account the Platform admin page
folio review-account [--fresh] the sign-in for Apple's App Review: a demo agency, a new password
folio offsite b2|s3 …         set up encrypted off-site backups (run it alone for details)
folio email ADDRESS           email ADDRESS (a Gmail) when a new agency signs up; folio email off to stop
folio env                     change settings (prices, payment details, sign-up…) and restart
folio site DOMAIN             put the home page (site/) at DOMAIN and www.DOMAIN
folio terminal on DOMAIN      a web terminal at DOMAIN, behind a password; SSH stops dropping when idle
folio terminal password       a new password for the web terminal
folio terminal off            take the web terminal down
Run with sudo.
EOF
}

case ${1:-help} in
  status) cmd_status ;;
  logs) journalctl -u folio -f -n 100 ;;
  backup) cmd_backup ;;
  backups) cmd_backups ;;
  restore-drill) cmd_restore_drill ;;
  restore) shift; cmd_restore "$@" ;;
  update) shift; cmd_update "$@" ;;
  rollback) cmd_rollback ;;
  make-admin) need_root make-admin; shift; as_app "${NODE[@]}" scripts/make-platform-admin.ts "$@" ;;
  review-account) need_root review-account; shift; as_app "${NODE[@]}" scripts/review-account.ts "$@" ;;
  offsite) shift; cmd_offsite "$@" ;;
  email) shift; cmd_email "$@" ;;
  env) cmd_env ;;
  site) shift; cmd_site "$@" ;;
  terminal) shift; cmd_terminal "$@" ;;
  help|-h|--help) cmd_help ;;
  *) cmd_help; exit 1 ;;
esac
