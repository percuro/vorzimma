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
| `backend/app/services/source_service.py`, `secret_box.py` | The apps of the household and their keys, encrypted with `SECRETS_KEY` (see [sources.md](sources.md)) |
| `backend/app/errors.py` | `AppError`: every intended error has a stable `code` and `params` |
| `frontend/src/pages/TodayPage.tsx` | The start page: the board and one pane per app |
| `frontend/src/pages/TasksPage.tsx`, `AppsPage.tsx` | Everything open in one list; the apps themselves. Both read the same answer as Today (`hooks/useToday.ts`) |
| `e2e/stubs/apps.py` | Stand-ins for the apps and a calendar in the end-to-end tests (standard library only) |
| `frontend/src/i18n/de.ts`, `en.ts` | All interface texts, including those for error codes |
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

The mail tests need an instance that writes its mails to a directory the tests can read: start the container with `-e "MAIL_FROM=App <noreply@example.org>" -e MAIL_DIR=/mail -v /tmp/mail:/mail` (the directory writable for the container, e.g. `mkdir -m 777 /tmp/mail`) and set `E2E_MAIL_DIR=/tmp/mail`. Without it they are skipped.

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
| `today` | adding the apps and their keys, the day in its parts, the panes with their charts, tomorrow (and an app left out of it that does not know `?date=`), Tasks and Apps, one app down and trying again, a slow app, a second person with their own key, the amounts hidden |
| `mail` | messages, against an instance that writes them to a directory (see above) |
| `days`, `galaxy` | the week as a table and as a list, the month with names and with dots, one app down; the training galaxy |
| `accounts`, `settings`, `oidc` | accounts and invitations, the settings and their sheets, login through a provider |
| `design`, `accessibility` | axe on every page and dialog, 320 px, focus and titles |

Accessibility: `design.spec.ts` and `accessibility.spec.ts` scan pages and dialogs with axe (WCAG 2.2 AA); see [Accessibility](accessibility.md).

## All of it locally

`e2e/local.sh` builds the image, starts it with Dex and the stand-ins for the apps on the host network, and runs both browser projects against it: Chromium directly, WebKit inside the Playwright container (so it also works where WebKit cannot start on the host). It uses Podman, or Docker with `ENGINE=docker`. Run it before every commit that changes behaviour; there is no CI yet.

Without Docker, run `uvicorn app.web:application` with `FRONTEND_DIST=../frontend/dist` (after `npm run build`) and a fresh database instead. The first run creates the account through the setup page; later runs log in (`E2E_USERNAME`/`E2E_PASSWORD`, defaults in `e2e/global-setup.ts`). Tests that need apps remove all apps first and add their own, so they do not depend on each other.

## Conventions

- English for code, comments, docs and commit messages.
- Interface texts live in `frontend/src/i18n/de.ts` (the reference) and `en.ts`; TypeScript and `i18n.test.ts` report missing keys. No text in components.
- Errors the API raises on purpose use `AppError(status, code, english_message, **params)`. Add a text for every new code to both language files.
- Formatting goes through `useFormat()` (by language), never through hard-coded locales.
- Keys for the apps never leave the server: no schema that goes to a browser has a field for one, and `test_sources.py` checks the answers and a database dump for them.
- "Today" comes from `DEFAULT_TIMEZONE` through the `Clock` dependency (`app/api/dependencies/clock.py`), never from the server clock. Tests replace it with `FixedClock`.
