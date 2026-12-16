# Self-hosting

You need a Linux host with Docker and Docker Compose, a domain name pointing to it, and a reverse proxy that terminates TLS. HTTPS is required in practice: browsers only allow the service worker and "Add to Home Screen" on secure origins (and `localhost`), and login cookies are marked `Secure` for an `https://` address.

## Install

There is no published image yet: build it from a copy of this repository.

```bash
git clone <this repository> vorzimma && cd vorzimma
cp .env.example .env
# set PUBLIC_URL, and SECRETS_KEY from: openssl rand -base64 32 | tr '+/' '-_'
docker compose up -d --build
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

Then add the household's apps under *Administration → Apps* (see [The apps and their keys](sources.md)) and invite the others with a link (*Administration → Invitations*). Everyone gets their own login; invitation links are valid for 7 days and can be used once.

The overview reads the apps from the server, not from the browser. If they run on the same host, the server can reach them on a shorter way than through the internet: put the container into their Docker network (see the end of `compose.yaml`) and enter the internal address (e.g. `http://kochma:8000`) for each app.

The container listens on `127.0.0.1:8000` only. Put one of the following reverse proxies in front.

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
git pull                       # or check out the version you want
docker compose up -d --build
docker compose logs --tail=50 app
```

Database migrations run automatically when the container starts. Read the [changelog](../CHANGELOG.md) before updating.

Going back to an older release is only possible by restoring a backup.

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

Instance admins find a security log on the administration page (tab *Security*): logins and failed logins, wrong passwords when confirming a change, blocks by the rate limits (login, setup token, invitation links, forgotten password, provider login, registration), new and deleted accounts, changed, set and removed passwords, confirmed and removed e-mail addresses, devices logged out, links with the OpenID Connect provider, roles, deactivations, invitations, password-reset links, and the apps of the household and their keys (added, changed, removed; never the key itself). Changes from the command line are marked as such. Filter by account or to failed attempts only.

- IP addresses are stored only shortened (IPv4 /24, IPv6 /48), and only for failed attempts and blocks. A block is logged once, not every refused request.
- Passwords, tokens and links are never stored, nor usernames that do not exist.
- The usernames involved are copied, so entries stay readable after an account is deleted.
- Entries are kept for `SECURITY_LOG_DAYS` (default 180) and then removed.
- Everyone sees the entries about their own account on the profile page (*Recent security events*), without the names of instance admins, and finds them in *My data*.

### Deleting accounts

Deleting an account removes its login, devices, name and keys for the apps. Nothing changes in the apps themselves; revoke the key there as well if it should stop working.

## Monitoring

`GET /api/health` returns `{"status": "ok", "version": "…"}` when the app and its database work, otherwise HTTP 503. The image also defines a Docker health check.
