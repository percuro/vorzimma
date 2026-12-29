# Configuration

All settings are environment variables (for Docker Compose: the `.env` file next to `compose.yaml`). Only `PUBLIC_URL` and `SECRETS_KEY` are required.

An empty variable means its default. Switches take `true`/`false`, `on`/`off`, `yes`/`no` or `1`/`0`; numbers are whole numbers above 0. Any other value stops the start with a message naming the variable (see `docker compose logs app`), so a typo never turns a protection off silently.

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_URL` | – (required) | Address users open, e.g. `https://home.example.org`. Must not contain a path. It is the only origin allowed to make changes (CSRF protection), it decides whether cookies are `Secure`, and invitation links are built from it. |
| `SECRETS_KEY` | – (required) | Encrypts the keys for the other apps in the database: 32 random bytes in url-safe base64, created with `openssl rand -base64 32 \| tr '+/' '-_'`. Keep a copy apart from the backup of `/data`: a backup without it holds the keys only as unreadable text, and with a new key every app has to be connected again (the cards say so). See [The apps and their keys](sources.md). |
| `SECRETS_KEY_FILE` | – | Read `SECRETS_KEY` from a file instead (e.g. a Docker secret). |
| `DEFAULT_TIMEZONE` | `UTC` | IANA time zone that defines "today" for the greeting and the date on the start page, and the clock the events of calendars are shown in, e.g. `Europe/Vienna` or `America/New_York`. What each app counts as today is up to the app. The server clock (usually UTC in containers) is never used for this. |
| `TOMORROW_FROM_HOUR` | `18` | From this hour of the day (in `DEFAULT_TIMEZONE`) on, *Today* also shows tomorrow: kochma's meals, machma's tasks falling due and fahrma's reservations and the calendars' events of the day after. An hour from `0` to `23`, or `off` to never show it. |
| `DATABASE_URL` | `sqlite:////data/app.db` | SQLite database file. Keep it on the `/data` volume. Other databases are not supported. |
| `SESSION_IDLE_MINUTES` | `43200` (30 days) | A login expires after this much inactivity. Long on purpose: the home-screen web app on iOS has its own cookie storage, and frequent logins would get in the way of a quick look. |
| `SESSION_ABSOLUTE_HOURS` | `2160` (90 days) | Maximum lifetime of a login. |
| `COOKIE_SECURE` | on for an `https://` `PUBLIC_URL` | Override only for special setups. |
| `COOKIE_SAMESITE` | `lax` | `lax`, `strict` or `none`. |
| `CSRF_PROTECTION` | `true` | Only disable for local experiments. |
| `CORS_ORIGINS` | – | Additional origins allowed to make changes, comma-separated. Rarely needed. |
| `FORWARDED_ALLOW_IPS` | `*` | Proxies whose `X-Forwarded-For`/`-Proto` headers are trusted. `*` is fine when the container port is only reachable through your reverse proxy (as in the provided `compose.yaml`). If the port is exposed, set it to your proxy's address. The login rate limit relies on the client address. |
| `REGISTRATION` | `invite` | `invite`: accounts only through invitation links from an admin (administration page). `open`: anyone can register at `/register`; only possible after the first-run setup. Registrations are limited to 5 per IP address and hour. |
| `SECURITY_LOG_DAYS` | `180` | How long the [security log](self-hosting.md#security-log) keeps an entry. |
| `INVITE_EXPIRY_DAYS` | `7` | How long invitation links stay valid. Password-reset links from an admin are valid for 24 hours, those requested by mail for 1 hour. |
| `IMPRINT_URL`, `PRIVACY_URL`, `TERMS_URL` | – | Links to the operator's imprint, privacy policy and terms of use, shown on the login, registration, invitation and profile pages. With `TERMS_URL` and open registration, new accounts must accept the terms. The texts themselves are yours to write and host. |
| `OIDC_ISSUER` | – (off) | Login through your own OpenID Connect provider (Authelia, Authentik, Pocket ID, Keycloak, …), in addition to passwords or instead of them. With `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (or `OIDC_CLIENT_SECRET_FILE`), `OIDC_SCOPES`, `OIDC_LABEL` and `OIDC_AUTO_CREATE`; see [Login through your own provider](oidc.md). |
| `LOGIN_PROVIDER` | `off` | `on`: the other way round, other apps can log people in with their vorzimma account. An admin registers each app; see [vorzimma as the login for your apps](login-provider.md). Not together with an `OIDC_ISSUER` that is vorzimma itself. |
| `PASSWORD_LOGIN` | `on` | `off`: no passwords; accounts log in, register and are set up only through the provider. Needs `OIDC_ISSUER`. |
| `MAIL_FROM` | – | Sender of e-mails, e.g. `vorzimma <noreply@example.org>`. E-mail is optional and off unless `MAIL_FROM` and `SMTP_HOST` are set; see [E-mail](#e-mail). |
| `SMTP_HOST` | – | Mail server that accepts the mails for delivery (your provider's SMTP relay). |
| `SMTP_PORT` | `587` (`465` with `tls`, `25` with `none`) | Port of the mail server. |
| `SMTP_SECURITY` | `starttls` | `starttls` (port 587), `tls` (implicit TLS, port 465) or `none` (only for a relay on the same host). |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | – | Login at the mail server, if it needs one. |
| `SMTP_PASSWORD_FILE` | – | Read the password from a file instead (e.g. a Docker secret); wins over `SMTP_PASSWORD`. |
| `MAIL_DIR` | – | Development and tests: write each mail as an `.eml` file into this directory instead of sending it. |
| `PUSH` | on | The message in the morning, by Web Push; `off` switches it off for everybody. Needs no account anywhere; see [The message in the morning](#the-message-in-the-morning). |
| `VAPID_SUBJECT` | `PUBLIC_URL` | How push services can reach you: `mailto:ops@example.org` or an `https://` address. Apple refuses `http://` subjects. |
| `VAPID_PRIVATE_KEY_FILE` | – | Your own VAPID key (PEM, EC P-256). Unset: generated on first use and kept in the database, encrypted with `SECRETS_KEY`. |
| `PUSH_ALLOWED_HOSTS` | – | Further push service hosts, comma-separated, besides those of Google, Mozilla, Apple and Microsoft. |
| `PUSH_DIR` | – | Development and tests: write each message as a `.json` file into this directory instead of sending it. |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`, `ERROR`. |
| `API_DOCS` | `false` | `true` serves the OpenAPI documentation at `/api/docs`. Meant for development. |
| `FRONTEND_DIST` | `/app/frontend` in the image | Directory with the built frontend. Unset: API only (development with Vite). |

## E-mail

Without e-mail everything works with links that admins copy and pass on. With `MAIL_FROM` and `SMTP_HOST` set:

- **Forgot password:** the login page offers a link by mail to the account's confirmed address (valid 1 hour; at most 3 mails per account and hour). The answer never reveals whether an account or address exists.
- **Addresses:** everyone can enter an address in the profile; it counts once the link in the confirmation mail is used. The previous address gets a notice when it is replaced. Other people never see addresses; admins do.
- **Links by mail:** invitations and password-reset links can also be sent by mail. Every account can send at most 20 such mails per hour.
- **Open registration** (`REGISTRATION=open`) then asks for an address and creates the account only when the link in the mail is used (valid 2 days). Registering with an address that already has an account sends that account a hint instead.

Mails are plain text in the recipient's language, sent after the response; a failure is logged without the address. Test the setup by requesting a confirmation link for your own address in the profile.

```env
MAIL_FROM=vorzimma <noreply@home.example.org>
SMTP_HOST=smtp.example.org
SMTP_USERNAME=noreply@home.example.org
SMTP_PASSWORD=…
```

## The message in the morning

One message a day that says what the day holds: events and one's own reservations by their time, the tasks, the training, the meals. It is **off until a person switches it on**, on each device that should show it (*Profile → Morning notification*), and works without configuration.

- **What it says:** what is on that day, in the words of the apps, for the person who gets it, read with their own connections. Never an amount of money, and no habits: pomale sends its own reminders. The text stands on a locked screen, so whoever sees the phone can read it. A day with nothing on gets no message.
- **When:** at the hour the person chose (7:00 unless changed), on the clock of `DEFAULT_TIMEZONE`. After a restart it still goes out within three hours, not later. If an app does not answer, vorzimma asks again for ten minutes and then sends the message without it.
- **Where:** per device and login. Logging out ends it on that device. On iPhone and iPad (iOS 16.4 or later) only the app added to the home screen can receive messages.
- **How:** on first use the instance creates a key pair (VAPID) and keeps it in the database, encrypted with `SECRETS_KEY`. With another `SECRETS_KEY` it creates a new pair, and everybody switches the message on again. Messages are encrypted for the device and only go to the push services of the browsers (`fcm.googleapis.com`, `push.services.mozilla.com`, `push.apple.com`, `notify.windows.com`), never to an address a client hands in. The server needs outgoing HTTPS to them, and only for this.

## Limits

- Run exactly **one** instance with **one** worker process. State such as the first-run setup token and the login rate limits lives in memory, and SQLite is not meant for several writers across containers. One instance serves one household.
- The app must be served at the root of its own (sub)domain; serving under a path like `/home` is not supported.
- A request body may be at most 64 KB and must come with a `Content-Length` (browsers, curl and reverse proxies send one). A larger body is refused with 413, one sent in chunks without a length with 411.
