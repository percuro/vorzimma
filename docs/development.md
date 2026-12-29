# Development

```
backend/    FastAPI, SQLAlchemy 2, Alembic, unittest   (Python 3.13)
frontend/   React 19, TypeScript, Vite, TanStack Query, Vitest
e2e/        Playwright end-to-end tests against a running instance
Dockerfile  single image: builds the frontend, serves it and the API (/api) with uvicorn
```

| Where | What |
|---|---|
| `backend/app/services/today_service.py` | Reads the apps for *Today*: in parallel, with a timeout, checked against `app/schemas/today.py`, kept a minute |
| `backend/app/services/app_state.py` | Asks each app's health check for the administration: reachable or not, the version, and the warning for an app too old for `?via=provider` (first versions in `source_kinds.py`) |
| `backend/app/services/connect_service.py` | [Connecting an app](sources.md#connecting-an-app): the way there and back, the swap of the code for the key |
| `backend/app/services/area_service.py`, `app_call.py` | The pages of the areas and what is changed in the apps: who may do it, the request, the app's refusal in words |
| `backend/app/services/provider_service.py`, `provider_clients.py`, `signing_keys.py` | vorzimma as a [login for other apps](login-provider.md) |
| `backend/app/services/display_service.py` | The display on the wall |
| `backend/app/services/source_service.py`, `secret_box.py` | The apps of the household and their keys, encrypted with `SECRETS_KEY` (see [sources.md](sources.md)) |
| `backend/app/errors.py` | `AppError`: every intended error has a stable `code` and `params` |
| `frontend/src/pages/TodayPage.tsx` | The start page: what comes next, the day, the tiles |
| `frontend/src/pages/areas/`, `TasksPage.tsx`, `hooks/useArea.ts` | The areas and their forms. A connected app is asked for its own page's data, otherwise they show what Today knows (`hooks/useToday.ts`) |
| `frontend/src/pages/ConnectedPage.tsx`, `SigninPage.tsx`, `DisplayPage.tsx` | The way back from an app that was connected; the login for another app; the wall |
| `e2e/stubs/apps.py`, `areas.py` | Stand-ins for the apps and a calendar in the end-to-end tests (standard library only) |
| `frontend/src/i18n/de.ts`, `en.ts` | The interface texts, including those for error codes. `areas.ts`, `display.ts`, `provider.ts`, `security.ts` hold those of pages that load on their own |
| `frontend/src/lib/format.ts` | Formatting by language |
| `brand.json` | Product name, read by the interface, the server and the tests (see [renaming.md](renaming.md)) |
| `frontend/src/styles/`, `frontend/src/components/Icons.tsx` | Styles in five layers and the icon set (see [design-language.md](design-language.md)) |
| `frontend/src/app/icon.svg` | App icon; `node scripts/icons.mjs` in `frontend/` writes the files in `public/` (needs `rsvg-convert`) |

One instance is one household; there are no groups. The apps are `Source` in the code and `/admin/apps` in the API; the interface says apps.

## Backend

```bash
python3.13 -m venv .venv && .venv/bin/pip install -r backend/requirements-dev.txt
cd backend
export DATABASE_URL=sqlite:///./app.db PUBLIC_URL=http://localhost:5173 DEFAULT_TIMEZONE=Europe/Vienna
export SECRETS_KEY=$(openssl rand -base64 32 | tr '+/' '-_')   # keep it, or the keys entered are lost
../.venv/bin/alembic upgrade head
../.venv/bin/uvicorn app.web:application --reload --port 8000   # prints a setup token
```

Set `API_DOCS=true` to get the OpenAPI documentation at `http://localhost:8000/api/docs`. To try e-mail without a mail server, set `MAIL_FROM=App <noreply@example.org>` and `MAIL_DIR=/tmp/mail`: every mail lands there as an `.eml` file.

Tests and checks:

```bash
../.venv/bin/python -m unittest discover -s tests -v
../.venv/bin/ruff check . && ../.venv/bin/ruff format --check .
```

To see *Today* with data without the real apps, start the stand-ins (`python3 e2e/stubs/apps.py` from the top of the repository: pomale on port 5601, kochma on 5602, a calendar on 5606) and add them under *Administration → Apps* with the keys in that file.

Database changes: edit the models in `app/models/`, then `../.venv/bin/alembic revision --autogenerate -m "…"` and review the generated file in `alembic/versions/`. `alembic check` must report that the migrations match the models.

## Frontend

```bash
cd frontend
npm ci
npm run dev      # http://localhost:5173, proxies /api to the backend on :8000
npm test         # Vitest
npm run lint
npm run build
npm run check:bundle   # size budget of the app start (after the build)
```

`PUBLIC_URL` must be the address in the browser (`http://localhost:5173` with the Vite dev server), otherwise changes are rejected by the CSRF protection.

## End-to-end tests

Against the built image (`e2e/local.sh` below does all of this in one go):

```bash
docker build -t app:dev .
docker run -d --name app-e2e -p 8000:8000 -e PUBLIC_URL=http://localhost:8000 \
  -e SECRETS_KEY=$(openssl rand -base64 32 | tr '+/' '-_') app:dev
export E2E_SETUP_TOKEN=$(docker logs app-e2e 2>&1 | grep -E '^    [A-Za-z0-9_-]{20,}$' | tail -1 | tr -d ' ')
cd e2e && npm ci && npx playwright install chromium webkit
E2E_BASE_URL=http://localhost:8000 npx playwright test
```

The mail tests need an instance that writes its mails to a directory the tests can read: start the container with `-e "MAIL_FROM=App <noreply@example.org>" -e MAIL_DIR=/mail -v /tmp/mail:/mail` (the directory writable for the container, e.g. `mkdir -m 777 /tmp/mail`) and set `E2E_MAIL_DIR=/tmp/mail`. Without it they are skipped. The same goes for the message in the morning: `-e PUSH_DIR=/push -v /tmp/push:/push` and `E2E_PUSH_DIR=/tmp/push`.

The tests of *Today* (`today.spec.ts`) need the stand-ins for the apps where the instance reaches them: `python3 e2e/stubs/apps.py 5601` on the host network, and `E2E_APPS=http://localhost:5601`; start the instance with `TOMORROW_FROM_HOUR=0`, so the pane for tomorrow is there at any hour. Without `E2E_APPS` they are skipped, and the design tests check *Today* without apps.

The tests of the login through a provider (`oidc.spec.ts`) need Dex next to the instance, both on the host network so browser and backend reach the issuer at the same address:

```bash
docker run -d --name dex --network host -v "$PWD/e2e/oidc/dex.yaml:/etc/dex/config.yaml:ro" \
  ghcr.io/dexidp/dex:v2.46.1 dex serve /etc/dex/config.yaml
docker run -d --name app-e2e --network host -e PUBLIC_URL=http://localhost:8000 -e REGISTRATION=open \
  -e TERMS_URL=https://example.org/terms -e OIDC_ISSUER=http://localhost:5556/dex -e OIDC_CLIENT_ID=app \
  -e OIDC_CLIENT_SECRET=app-e2e-secret -e OIDC_LABEL=Dex -e SECRETS_KEY=$(openssl rand -base64 32 | tr '+/' '-_') app:dev
E2E_OIDC=1 E2E_BASE_URL=http://localhost:8000 npx playwright test
```

Without `E2E_OIDC=1` they are skipped. The backend unit tests use an in-process fake provider (`backend/tests/oidc_fake.py`).

What the specs in `e2e/tests/` cover:

| Spec | What |
|---|---|
| `today` | the day in its parts, the tiles, tomorrow (and an app left out of it that does not know `?date=`), ticking off, one app down and trying again, a slow app, a second person with their own key, the amounts hidden |
| `apps`, `connect` | adding the apps and entering a key by hand; connecting an app and ending it on both sides |
| `areas` | food, car, tasks, habits and shared costs: everything that can be changed, refusals, and what a key that only reads leaves |
| `display`, `provider` | the display on the wall; logging in to another app with the account here |
| `mail` | messages, against an instance that writes them to a directory (see above) |
| `days`, `galaxy` | the week as a table and as a list, the month with names and with dots, one app down; the training galaxy |
| `accounts`, `settings`, `oidc` | accounts and invitations, the settings and their sheets, login through a provider |
| `design`, `accessibility` | axe on every page and dialog, 320 px, focus and titles |

Accessibility: `design.spec.ts` and `accessibility.spec.ts` scan pages and dialogs with axe (WCAG 2.2 AA); see [Accessibility](accessibility.md).

## All of it locally

`e2e/local.sh` builds the image, starts it with Dex and the stand-ins for the apps on the host network, and runs both browser projects against it: Chromium directly, WebKit inside the Playwright container (so it also works where WebKit cannot start on the host). It uses Podman, or Docker with `ENGINE=docker`. Run it before opening a pull request. CI (`.github/workflows/ci.yml`) runs the same script with Chromium for every pull request; WebKit runs on a maintainer's machine before a release.

Without Docker, run `uvicorn app.web:application` with `FRONTEND_DIST=../frontend/dist` (after `npm run build`) and a fresh database instead. The first run creates the account through the setup page; later runs log in (`E2E_USERNAME`/`E2E_PASSWORD`, defaults in `e2e/global-setup.ts`). Tests that need apps remove all apps first and add their own, so they do not depend on each other.

## The login provider against the conformance suite

[vorzimma as the login for your apps](login-provider.md) is a profile of OpenID Connect written by hand, so it is held against the [conformance suite](https://gitlab.com/openid/conformance-suite) of the OpenID Foundation as well, by hand and before a release that changes it. The suite runs in Podman beside vorzimma, in one pod, both behind TLS; nothing of it is published on the internet.

- Plan `oidcc-basic-certification-test-plan` with `server_metadata=discovery` and `client_registration=static_client`.
- Three registered apps (`client`, `client2`, and one for `client_secret_post`) with the suite's callback as address. The basic plan sends no PKCE, so these three have `"requires_pkce": false`.
- A browser logs in where the suite asks for it.

Result for 0.1.0-rc.21, 35 modules: 23 passed, none failed.

| | Modules | Why |
|---|---|---|
| warning | `oidcc-scope-profile` | the profile holds the name, the user name and the language; there is nothing else to pass on |
| warning | `oidcc-ensure-request-with-acr-values-succeeds` | no `acr` in the ID token: there is one way of logging in |
| warning | `oidcc-claims-essential` | the `claims` parameter is not supported, and not announced |
| to be looked at | `oidcc-prompt-login`, `oidcc-max-age-1`, `oidcc-ensure-registered-redirect-uri`, `oidcc-ensure-request-object-with-redirect-uri` | the suite wants a picture: the login is shown a second time, a wrong address is refused on a page of vorzimma. Both are so |
| skipped | addresses, phone numbers, all scopes at once, unsigned request objects, refresh tokens | not offered |

This is no certification.

## Conventions

- English for code, comments, docs and commit messages.
- Interface texts live in `frontend/src/i18n/de.ts` (the reference) and `en.ts`; TypeScript and `i18n.test.ts` report missing keys. No text in components.
- Errors the API raises on purpose use `AppError(status, code, english_message, **params)`. Add a text for every new code to both language files.
- Formatting goes through `useFormat()` (by language), never through hard-coded locales.
- Keys for the apps never leave the server: no schema that goes to a browser has a field for one, and `test_sources.py` checks the answers and a database dump for them.
- "Today" comes from `DEFAULT_TIMEZONE` through the `Clock` dependency (`app/api/dependencies/clock.py`), never from the server clock. Tests replace it with `FixedClock`.
