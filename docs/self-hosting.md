# Self-hosting

You need a Linux host with Docker and Docker Compose, a domain name pointing to it, and a reverse proxy that terminates TLS. HTTPS is required in practice: browsers only allow the service worker and "Add to Home Screen" on secure origins (and `localhost`), and login cookies are marked `Secure` for an `https://` address.

## Install

```bash
mkdir vorzimma && cd vorzimma
curl -fsSLO https://raw.githubusercontent.com/percuro/vorzimma/main/compose.yaml
curl -fsSL https://raw.githubusercontent.com/percuro/vorzimma/main/.env.example -o .env
# set PUBLIC_URL, and SECRETS_KEY from: openssl rand -base64 32 | tr '+/' '-_'
docker compose up -d
docker compose logs app
```

`SECRETS_KEY` encrypts the keys for the other apps. Keep a copy of it somewhere else than the backup of the data (a password manager will do); see [The apps and their keys](sources.md).

The log shows a block like this while no account exists:

```
No account exists yet. Open https://home.example.org/setup and enter this setup token:

    3pX…

```

Open that address, enter the token, your name, a username and a password (at least 12 characters). The token is only valid until the first account exists. A restart without an account issues a new token; use the most recent one. Alternatively create the account on the command line:

```bash
docker compose exec app python -m app.cli.create_user alex --name "Alex"
```

Then add the household's apps under *Administration → Apps* and connect them (see [The apps and their keys](sources.md)), and invite the others with a link (*Administration → Invitations*); it can bring them [into the apps as well](sources.md#inviting-people-to-the-apps-as-well). Everyone gets their own login; invitation links are valid for 7 days and can be used once.

The overview reads the apps from the server, not from the browser. If they run on the same host, the server can reach them on a shorter way than through the internet: put the container into their Docker network (see the end of `compose.yaml`) and enter the internal address (e.g. `http://kochma:8000`) for each app.

The container listens on `127.0.0.1:8000` only. Put one of the following reverse proxies in front.

## A display on the wall

A tablet in the kitchen can show what is on without anybody logging in: meals, tasks and appointments of today, and the next days. Nothing can be changed there, and it shows no money, no car, no habits and no training.

1. *Administration → Displays on the wall → Add a display*, with the place where it hangs.
2. Open the link on the device, or open `…/display` there and type the code. The link works for one device and 24 hours.

- The display shows what the admin who set it up sees of these three. It has no account and no key, only a cookie that opens this one page.
- *New link* moves it to another device; *Remove* ends it at once, even if the device is out of reach. A display that was off for 90 days needs a new link.
- It reads itself again every five minutes and shows when it last could. It keeps the screen on where the browser allows it (over `https`); otherwise set the device not to sleep. A browser in kiosk mode, or *Guided Access* on an iPad, keeps other pages away.
- At most 20 displays.

## Reverse proxy

### Caddy (simplest, automatic certificates)

On the host, `/etc/caddy/Caddyfile`:

```
home.example.org {
    reverse_proxy 127.0.0.1:8000
}
```

Or as part of the same Compose project – remove the `ports:` section of the app and add:

```yaml
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    command: caddy reverse-proxy --from home.example.org --to app:8000
    volumes:
      - caddy_data:/data
volumes:
  caddy_data:
```

### Traefik

Labels on the `app` service (remove `ports:`; the app must share a network with Traefik):

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.vorzimma.rule=Host(`home.example.org`)
      - traefik.http.routers.vorzimma.entrypoints=websecure
      - traefik.http.routers.vorzimma.tls.certresolver=letsencrypt
      - traefik.http.services.vorzimma.loadbalancer.server.port=8000
```

### Nginx Proxy Manager

Add a proxy host for `home.example.org` → scheme `http`, forward host `127.0.0.1` (or the app's container name if NPM shares a Docker network with it), port `8000`; request a Let's Encrypt certificate and enable "Force SSL". To share a network, add a `compose.override.yaml` next to `compose.yaml`:

```yaml
services:
  app:
    networks: [default, proxy]
networks:
  proxy:
    external: true
    name: <the network of your NPM container>
```

### Any other proxy

Forward everything to port 8000 and pass `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`. No path rewriting, no special routes: the app serves both `/api` and the web interface.

## Updates

```bash
docker compose exec -T app python -m app.cli.dump_sql > backup-$(date +%F).sql   # backup first
# raise the version of the image in compose.yaml, then:
docker compose pull
docker compose up -d
docker compose logs --tail=50 app
```

Database migrations run automatically when the container starts. Up to 1.0.0 there are only pre-releases, and `compose.yaml` names one of them exactly: nothing changes until you raise it. From 1.0.0 on, the tag `:1` follows all 1.x releases, and [what you can build on](#what-stays-until-20) stays until 2.0. Read the [changelog](../CHANGELOG.md) before updating.

Going back to an older release is only possible by restoring a backup.

### What stays until 2.0

From 1.0 on, vorzimma follows [Semantic Versioning](https://semver.org/) for everything you or your apps can build on. **Stable until 2.0** are:

- **The settings** in [configuration](configuration.md): names, meaning and defaults.
- **The data volume:** every 1.x starts on the data of an earlier one, also of a 0.1.0-rc, and migrates it.
- **The [login for other apps](login-provider.md):** its addresses, what the description under `/.well-known/openid-configuration` offers, and the claims an app gets about a person.
- **How an app is connected:** what vorzimma sends to the app's `/connect`, where the app sends people back (`/connected`), and the requests between the servers. An app that works with 1.0 works with every 1.x.
- **`GET /api/health`** for monitoring.
- **The export of an account** (JSON): it only gets new fields.

Within 1.x nothing of this is removed or renamed and nothing that was optional becomes required. What may be added: settings with a default, fields, claims, scopes and error codes. A test in every build compares the addresses with those of 1.0.0; in the API description they are marked `x-stability: stable`.

**Internal** is everything else under `/api/v1`. It serves the web app and may change in any release; vorzimma gives out no keys for it. Whoever wants to read or write from a script does it in the apps themselves, each has keys and a stable API for that.

### Verify the image

Release images are signed with [cosign](https://docs.sigstore.dev/) by the release workflow (keyless, no key to manage) and carry a build provenance attestation:

```bash
cosign verify ghcr.io/percuro/vorzimma:0.1.0-rc.21 \
  --certificate-identity-regexp '^https://github.com/percuro/vorzimma/.github/workflows/release.yml@refs/tags/v' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://ghcr.io/percuro/vorzimma:0.1.0-rc.21 --repo percuro/vorzimma
```

This needs cosign 3 or newer: the signatures are stored in the newer Sigstore bundle format, and cosign 2 answers "no signatures found".

## Backup and restore

All data is on the `data` volume: one SQLite file. The keys for the other apps are in it, encrypted with `SECRETS_KEY`; back that key up separately. Create a consistent plain-SQL dump of the database while the app is running:

```bash
docker compose exec -T app python -m app.cli.dump_sql > vorzimma.sql
```

The dump is uncompressed on purpose so that deduplicating backup tools such as restic or borg store only the changes. Example nightly cron job with restic:

```cron
30 3 * * * cd /srv/vorzimma && restic backup --stdin-filename vorzimma.sql --stdin-from-command -- docker compose exec -T app python -m app.cli.dump_sql
```

Restore into an empty data volume (the command refuses to overwrite an existing database):

```bash
docker compose stop app
docker compose run --rm --no-deps app sh -c 'mv /data/app.db /data/app.db.before-restore 2>/dev/null; rm -f /data/app.db-wal /data/app.db-shm'
docker compose run --rm --no-deps -T app python -m app.cli.restore_sql < vorzimma.sql
docker compose up -d
```

Test a restore now and then; a backup you never restored is a hope, not a backup.

## Account management

Accounts are normally created through invitation links: admins invite people and create password-reset links on the administration page (profile → *Instance administration*). With `REGISTRATION=open`, people can also register themselves. With your own OpenID Connect provider, people can log in there instead of with a vorzimma password: through an invitation, the registration, by linking their account on the profile page, or automatically; see [Login through your own provider](oidc.md). Everyone can change their password, see and log out their devices, download their data and delete their account on the profile page.

From the command line:

```bash
docker compose exec app python -m app.cli.create_user <name> --name "Display name" [--role admin]
docker compose exec app python -m app.cli.create_user <name> --reset-password   # new password, logs out all devices
docker compose exec app python -m app.cli.set_role <name> admin                 # emergency exit if no admin is left
```

### Security log

Instance admins find a security log on the administration page (tab *Security*): logins and failed logins, wrong passwords when confirming a change, blocks by the rate limits (login, setup token, invitation links, forgotten password, provider login, registration), new and deleted accounts, changed, set and removed passwords, confirmed and removed e-mail addresses, devices logged out, links with the OpenID Connect provider, roles, deactivations, invitations and the apps they bring along, password-reset links, the apps of the household and their keys (added, connected, changed, removed; never the key itself), displays on the wall, and logins of other apps through vorzimma ([if switched on](login-provider.md)). Changes from the command line are marked as such. Filter by account or to failed attempts only.

- IP addresses are stored only shortened (IPv4 /24, IPv6 /48), and only for failed attempts and blocks. A block is logged once, not every refused request.
- Passwords, tokens and links are never stored, nor usernames that do not exist.
- The usernames involved are copied, so entries stay readable after an account is deleted.
- Entries are kept for `SECURITY_LOG_DAYS` (default 180) and then removed.
- Everyone sees the entries about their own account on the profile page (*Recent security events*), without the names of instance admins, and finds them in *My data*.

### Deleting accounts

Deleting an account removes its login, devices, name, keys for the apps and the displays it set up. Nothing changes in the apps themselves; end the connections before, or revoke them there.

## Monitoring

`GET /api/health` returns `{"status": "ok", "version": "…"}` when the app and its database work, otherwise HTTP 503. The image also defines a Docker health check.
