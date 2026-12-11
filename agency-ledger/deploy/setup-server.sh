#!/usr/bin/env bash
# Set up Folio on a fresh Ubuntu 24.04 server. Run once, as root:
#
#   sudo bash agency-ledger/deploy/setup-server.sh folio.example.com --email you@example.com
#
# It installs Node 22, Caddy (HTTPS from Let's Encrypt, renewed by itself)
# and rclone; creates a `folio` system user; builds the app; starts it with
# systemd; schedules the nightly backup; and turns on the firewall (SSH,
# HTTP, HTTPS only) and automatic security updates. Safe to run again.
#
# Point the domain's DNS (an A record) at this server first, so Caddy can
# get the certificate. Settings end up in /etc/folio/folio.env.
set -euo pipefail

DOMAIN=""
EMAIL=""
while [ $# -gt 0 ]; do
  case $1 in
    --email) EMAIL=${2:-}; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) DOMAIN=$1; shift ;;
  esac
done
[ -n "$DOMAIN" ] || { echo "usage: sudo bash setup-server.sh your.domain [--email you@example.com]" >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "run it as root: sudo bash $0 $DOMAIN" >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "Warning: written for Ubuntu 24.04; this is ${PRETTY_NAME:-unknown}." >&2

HERE=$(cd "$(dirname "$0")" && pwd)
# Deploy the branch this script came from, unless REPO / BRANCH say otherwise.
REPO=${REPO:-$(git -C "$HERE" remote get-url origin 2>/dev/null || echo https://github.com/NvarMudhafar/super-engine.git)}
BRANCH=${BRANCH:-$(git -C "$HERE" rev-parse --abbrev-ref HEAD 2>/dev/null || echo claude/nice-ritchie-51cj56)}
[ "$BRANCH" != HEAD ] || BRANCH=claude/nice-ritchie-51cj56
step() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive
# A new server often runs its own updates in its first minutes: wait for
# them instead of failing on the package lock.
pkg() { apt-get -o DPkg::Lock::Timeout=600 "$@"; }

step "Packages"
pkg update -q
pkg install -y -q ca-certificates curl gnupg git gzip ufw rclone caddy unattended-upgrades >/dev/null

if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null; then
  step "Node.js 22"
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" >/etc/apt/sources.list.d/nodesource.list
  pkg update -q
  pkg install -y -q nodejs >/dev/null
fi
echo "Node $(node --version)"

# Building the app needs about 1 GB of memory: small servers get some swap.
if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 1500 ] && [ -z "$(swapon --show --noheadings)" ]; then
  step "Swap (small server)"
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

step "User and folders"
id folio >/dev/null 2>&1 || useradd --system --home-dir /var/lib/folio --shell /usr/sbin/nologin folio
install -d -o folio -g folio -m 750 /var/lib/folio /var/lib/folio/backups
install -d -o root -g folio -m 750 /etc/folio
install -d -o folio -g folio -m 755 /opt/folio /opt/folio/releases

if [ ! -f /etc/folio/folio.env ]; then
  cat >/etc/folio/folio.env <<'EOF'
# Folio settings. Change them with: sudo folio env   (Folio restarts after you save)
# Put values with spaces in 'single quotes'. In PAYMENT_INSTRUCTIONS write \n for a new line.

NODE_ENV=production
HOST=127.0.0.1
PORT=3000
DATABASE_FILE=/var/lib/folio/ledger.db
TRUST_PROXY=true
COOKIE_SECURE=true

# What agencies see
APP_NAME=Folio
PRICE_USD=15
PRO_PRICE_USD=35
TRIAL_DAYS=14
ALLOW_SIGNUP=true
# PAYMENT_INSTRUCTIONS='Pay by FIB to 0750 000 0000 (your name), then send us the reference on WhatsApp.\nWe extend your subscription the same day.'
# SUPPORT_CONTACT='WhatsApp 0750 000 0000'

# The iPhone app (see ios/README.md)
# MIN_IOS_BUILD=1
# Push notifications: a .p8 key from your Apple developer account (Keys → APNs).
# APNS_KEY_FILE=/etc/folio/apns.p8
# APNS_KEY_ID=
# APNS_TEAM_ID=
# APNS_BUNDLE_ID=com.folioiraq.app

# Backups. Turn on off-site copies with: sudo folio offsite …
BACKUP_REMOTE=
BACKUP_KEEP_DAYS=14
# Optional: a healthchecks.io ping URL, to hear when a night's backup fails or doesn't run.
BACKUP_PING_URL=
EOF
fi
chown root:folio /etc/folio/folio.env
chmod 640 /etc/folio/folio.env
printf 'REPO=%s\nBRANCH=%s\nDOMAIN=%s\n' "$REPO" "$BRANCH" "$DOMAIN" >/etc/folio/deploy.env

step "HTTPS for $DOMAIN"
{
  echo "# Written by Folio's setup-server.sh: HTTPS for $DOMAIN, passed on to the app."
  if [ -n "$EMAIL" ]; then printf '{\n\temail %s\n}\n\n' "$EMAIL"; fi
  printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:3000\n}\n' "$DOMAIN"
} >/etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable --quiet caddy
systemctl reload-or-restart caddy

step "Firewall and security updates"
if [ "${FOLIO_SKIP_FIREWALL:-}" != 1 ]; then
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
  ufw status | sed -n '1p'
fi
echo 'APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";' >/etc/apt/apt.conf.d/20auto-upgrades

step "The app ($BRANCH)"
install -m 755 "$HERE/folio.sh" /usr/local/bin/folio
folio update --force

step "Done"
folio status
cat <<EOF

Next:
  1. Open https://$DOMAIN and sign up with your own email (this creates your agency account).
  2. sudo folio make-admin you@example.com     the Platform admin page, for recording payments
  3. sudo folio env                            your payment details and WhatsApp number
  4. sudo folio offsite b2 KEY_ID APPLICATION_KEY BUCKET   encrypted off-site backups
  5. sudo folio backup && sudo folio restore-drill
EOF
