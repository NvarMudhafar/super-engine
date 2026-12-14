# Putting Folio online

This folder sets up Folio on one Linux server with HTTPS, nightly encrypted
backups that leave the server, and a `folio` command for everyday care. It
takes about an hour, most of it waiting for DNS.

You need three things that only you can get:

| | What | Roughly |
|---|---|---|
| A server | Ubuntu 24.04, 1 GB memory or more, 20 GB disk or more | $5–12 a month |
| A domain | e.g. `app.folio.iq`, or a subdomain of one you own | a few dollars a year |
| Backup storage | a private bucket on Backblaze B2 (or Cloudflare R2, Wasabi, AWS S3) | cents a month at Folio's size |

Where the server and the backups sit is also a legal question (the
"Terms of service and a privacy policy" item on the launch checklist): if
agencies' data must stay in Iraq, choose a provider there.

## 1. Rent the server

Any provider that gives you an Ubuntu 24.04 server with root access works.
For the pilot: **Hetzner Cloud** in Germany (Nuremberg or Falkenstein), or
**DigitalOcean** in Frankfurt if Hetzner's sign-up checks or your card get in
the way. Europe is where most of Iraq's internet traffic is exchanged, and
both are mature, cheap, and outside the region where data centres were hit in
2026. If Iraq makes keeping personal data inside the country binding, move to
an Iraqi provider: a new server plus `sudo folio restore offsite-latest` is
the whole move.

Pick **Ubuntu 24.04** and at least **1 GB** memory (Hetzner's CPX02 or CX23 are
both fine; Folio itself uses about 150 MB, and the setup adds swap on small
servers), and add your SSH key if the provider offers that.

**The easy way: Folio installs itself on first boot.** In the server form,
open the **Cloud config** box (Hetzner) or **User data** (DigitalOcean),
paste [`cloud-config.yaml`](cloud-config.yaml) from this folder, change its
two `CHANGE` lines (your domain and email), and create the server. About
five minutes after it starts, Folio is running; skip step 3. The setup's log
is in `/var/log/folio-setup.log` on the server.

Note the server's IP address.

## 2. Point the domain at it

At the company where you bought the domain, add an **A record**: the name
you want (e.g. `app`) pointing to the server's IP address. Wait until it
works; this command should print the server's IP:

```bash
dig +short app.example.iq
```

## 3. Run the setup (unless you used the cloud config)

Log in to the server (`ssh root@SERVER_IP`, or with `sudo` in front of each
command if you log in as another user) and run:

```bash
apt-get update && apt-get install -y git
```

```bash
git clone --depth 1 --branch claude/nice-ritchie-51cj56 https://github.com/NvarMudhafar/super-engine.git /root/folio-setup
```

```bash
bash /root/folio-setup/agency-ledger/deploy/setup-server.sh app.example.iq --email you@example.com
```

It installs Node 22, Caddy (which gets and renews the HTTPS certificate by
itself), rclone and the firewall; builds Folio; starts it; and schedules the
nightly backup. The email is only for certificate notices. When it finishes
it prints `folio status`. Open `https://app.example.iq` to see Folio.

The server follows the `claude/nice-ritchie-51cj56` branch of the
repository; `sudo folio update` fetches whatever is newest there. To follow
another branch later, change `BRANCH` in `/etc/folio/deploy.env`.

## 4. Your account and settings

1. Open your Folio address and **sign up** with your own email. That creates
   your own agency account.
2. Make that account the platform admin (the page where you record
   agencies' payments):
   ```bash
   sudo folio make-admin you@example.com
   ```
3. Put in your payment details and WhatsApp number. This opens the settings
   file; uncomment `PAYMENT_INSTRUCTIONS` and `SUPPORT_CONTACT`, save, and
   Folio restarts:
   ```bash
   sudo folio env
   ```

## 5. Backups that leave the server

Every night at 02:30 Erbil time Folio makes a consistent copy of the books,
checks it (it must open, be sound, and every ledger entry must balance),
compresses it and keeps 14 days of copies on the server. Copies on the same
server don't survive the server, so turn on off-site copies:

**Backblaze B2**

1. Create an account at backblaze.com, then **Buckets → Create a Bucket**:
   a unique name such as `folio-backups-yourname`, **Private**.
2. **Application Keys → Add a New Application Key**: name it `folio-server`,
   allow access to **that bucket only**, **Read and Write**. Copy the
   `keyID` and `applicationKey`; the key is shown only once.
3. On the server:
   ```bash
   sudo folio offsite b2 KEY_ID APPLICATION_KEY folio-backups-yourname
   ```
4. It prints a **backup passphrase**. Save it in your password manager now.
   Backups are encrypted on the server before they leave, so the bucket only
   ever holds unreadable files; without the passphrase nobody can read them,
   you included.
5. Make the first off-site backup and prove it can be restored:
   ```bash
   sudo folio backup
   ```
   ```bash
   sudo folio restore-drill
   ```
   The drill downloads the newest off-site backup, decrypts it and checks it,
   without touching the live books. Do it again every few months.

Off-site, every night's copy is kept for 35 days and the copy from the 1st
of each month is kept for good. In the bucket's **Lifecycle Settings**,
"Keep prior versions for this number of days: 30" also protects you if
something on the server deletes files by mistake.

**Cloudflare R2, Wasabi or AWS S3 instead:** create a private bucket and an
access key limited to it, then

```bash
sudo folio offsite s3 https://ACCOUNT_ID.r2.cloudflarestorage.com ACCESS_KEY SECRET_KEY bucket-name
```

**Hear when a backup fails:** create a free check at healthchecks.io (period
1 day, grace 2 hours), copy its ping URL into `BACKUP_PING_URL` with
`sudo folio env`. It emails you if a night's backup fails or doesn't run.
A second check (or UptimeRobot) on `https://app.example.iq/api/health`
tells you when Folio itself is down.

## Everyday

```bash
sudo folio status
```

Shows whether Folio is answering, the newest backup, the next backup run,
the off-site copies, the last restore drill and free disk space.

```bash
sudo folio update
```

Fetches the newest code and builds it while the current version keeps
running, backs up, then switches. If the new version doesn't start, it
switches back by itself. `sudo folio rollback` goes back one version by hand.

Other commands: `sudo folio logs`, `sudo folio backups`, `sudo folio site`
(below), `sudo folio help`.

Once a month, install the server's own updates (security updates already
install by themselves every night):

```bash
sudo apt update && sudo apt upgrade
```

## The home page (optional)

The public home page, `site/` in the code (made by `npm run site`), can live
on the same server at the bare domain, while the app stays on its own
address. For `folioiraq.com` with the app at `app.folioiraq.com`:

1. At the domain's DNS (Namecheap: Domain List → Manage → Advanced DNS),
   remove the parking-page records for `@` and `www`, and add two
   **A records**, `@` and `www`, both to the server's IP address.
2. On the server:

```bash
sudo folio site folioiraq.com
```

Caddy gets the HTTPS certificates by itself once the DNS answers, usually
within minutes. `www.folioiraq.com` sends people on to `folioiraq.com`. The
page is served straight from the current version, so every
`sudo folio update` publishes changes to it too.

**Visitors.** The page counts its visits on this server, without cookies:
which page, and which site or shared link sent the visitor. The numbers are on
**Platform admin → Website visitors**. To see your own campaigns there, share
links with a `ref`, e.g. `folioiraq.com/?ref=whatsapp` or
`folioiraq.com/ckb/?ref=facebook`. The counter goes through `/hit`, which
`sudo folio site` sets up; if the home page was put on before December 2026,
run `sudo folio site folioiraq.com` once more after updating.

## An email when an agency signs up (optional)

Folio can email you each time a new agency signs up, sent through a Gmail
account. Gmail needs an **app password** for it, not the account's own
password: turn on 2-Step Verification at myaccount.google.com → Security,
then App passwords → create one called Folio. Then:

```bash
sudo folio email you@gmail.com
```

It asks for the app password (typing is hidden), sends a test email and
turns the notices on. `sudo folio email off` stops them.

## A terminal that doesn't drop (optional)

A terminal on the server in any browser, the iPhone's included, at its own
address, for example `terminal.folioiraq.com`:

1. At the DNS (Namecheap: Domain List → Manage → Advanced DNS), add an
   **A record** `terminal` to the server's IP address.
2. On the server:

```bash
sudo folio terminal on terminal.folioiraq.com
```

It prints the address, the username (`folio`) and a long random password,
shown that once: save it in your Passwords app. Anyone with it has full
control of the server, so never send it in a message; `sudo folio terminal
password` makes a new one (the old one stops working), and `sudo folio
terminal off` takes the terminal down.

Everyone who opens it lands in the same session, `folio` (tmux). Closing the
tab, the laptop sleeping or the connection dropping doesn't stop what's
running there (an update, say): open it again and it's where you left it.
The command also tells SSH to keep idle sessions open, and the same session
is one command away over SSH. To make `ssh folio` go straight into it, with
keep-alives, run this once on your Mac:

```bash
printf '\nHost folio\n  HostName SERVER_IP\n  User root\n  ServerAliveInterval 30\n  ServerAliveCountMax 6\n  RequestTTY yes\n  RemoteCommand tmux new-session -A -s folio\n' >> ~/.ssh/config
```

In the session, scroll with the trackpad; to select text to copy, hold Fn
(Terminal) or Option (browser) while you drag. `Ctrl+B` then `D` leaves it
running and closes the window.

## When something goes wrong

**Put the books back to an earlier backup** (after a big mistake, say). The
current books are saved aside first:

```bash
sudo folio restore latest
```

`sudo folio restore offsite-latest` uses the newest off-site copy, and
`sudo folio restore daily/<name>` a particular one (`sudo folio backups`
lists them).

**The server is gone.** Rent a new one, point the domain at it, and run steps
3 and 5 again, giving the passphrase you saved so the new server can read
the old backups:

```bash
sudo folio offsite b2 KEY_ID APPLICATION_KEY folio-backups-yourname --passphrase 'THE SAVED PASSPHRASE'
```

```bash
sudo folio restore offsite-latest
```

## What is where on the server

| | |
|---|---|
| `/var/lib/folio/ledger.db` | the books (one SQLite file for every agency) |
| `/var/lib/folio/backups/` | the last 14 days of backups, and copies saved before a restore |
| `/etc/folio/folio.env` | settings (`sudo folio env`) |
| `/etc/folio/rclone.conf` | the off-site storage keys |
| `/opt/folio/releases/` | the last three versions of the code; `/opt/folio/current` is the running one |
| `/etc/caddy/Caddyfile` | HTTPS for your domain |

Folio runs as its own `folio` user, can write only to `/var/lib/folio`, and
listens only on the server itself; Caddy is the only thing the internet
reaches, on ports 80 and 443. The firewall allows SSH, HTTP and HTTPS.
