# vorzimma

> **vorzimma** (FOR-tsim-mah): Austrian for the hall by the front door, where the board with today on it hangs.

A small, self-hosted start page for a household: one look at what is on today, gathered from the apps the household already uses. What is cooked and what is still to buy comes from [kochma](https://github.com/percuro/kochma), the habits still open from [pomale](https://github.com/percuro/pomale). Habits and the shopping list are ticked off right here; for everything else a tap opens the app itself.

> Status: **0.1.0-rc.20**, in trial in the author's household. The first release follows after it.

## What it does

- **Today on one page:** what comes next and how long it is until then, on the way of the sun over a landscape you choose, then a tile per app, each with its number first and its details behind a tap: meals and the shopping list from kochma, habits from pomale, chores and whose turn it is from machma, the car's reservations and your own balance from fahrma, your training from rennma, what is free until payday from leistma, what you get and owe among friends from teilma. Amounts can be hidden.
- **The training galaxy:** all your workouts as a spiral of stars to turn, zoom and play back, a turn for each year; the same as a list.
- **The day in its parts:** morning, afternoon, evening and what has no time, every entry with the icon of its app; the panes keep their number with a small chart (the week of the habits, the week of the chores). From the evening on, tomorrow as well.
- **Week and Planner:** a table of areas and days with the week in numbers; a month at a glance, each day in full, and what is coming up.
- **Calendars:** the refuse collection, school holidays or a shared Nextcloud calendar, read from their address (ICS); today's and tomorrow's events stand in the day. The address is kept like a key.
- **One app failing never hides the others:** a pane that cannot speak says why (no answer, key refused, key missing) and where to fix it, with a button to try again.
- **Tasks and Apps:** everything the apps call open in one list, the overdue first; and the apps themselves, each with its icon and its day in a line. A row opens the app.
- **A row opens its entry:** a reservation or a running trip in fahrma, a task in machma, a recipe or the shopping list in kochma open on their own page, not on the app's start.
- **Opened logged in:** when the apps use the same login provider, every link into them opens without their login page ([how](docs/oidc.md#opening-the-apps-logged-in)).
- **The state of the apps:** the administration says for each app whether it can be reached and which version it runs, and warns when one is too old to log in through the same provider.
- **Keys stay on the server:** each person enters their own key for pomale, fahrma, rennma, leistma and teilma in the profile, an admin enters the household's key for kochma and machma once. Keys are stored encrypted and never shown again; see [docs/sources.md](docs/sources.md).
- **Ticking off:** a habit or a line of the shopping list with one tap, with *Undo*, and a **+** for what is missing. Nothing else is changed in the apps, and with keys that may only read, nothing at all.
- **Every person has their own login;** admins invite others with a one-time link.
- **Login through your own provider** (optional): Authelia, Authentik, Pocket ID, Keycloak or any other OpenID Connect provider, next to passwords or instead of them. See [docs/oidc.md](docs/oidc.md).
- **Optional e-mail:** forgot password, confirmed addresses, invitations by mail. Without it, everything works with links.
- **Your data stays yours:** see and log out your devices, download what is stored about your account, or delete it.
- **German and English**, installable on iPhone, Android and desktop.
- **Small footprint:** one container, one SQLite file, no external services besides the apps it reads.

## Roadmap

- **0.1** accounts and login, the apps of the household with their keys, today from kochma, pomale, machma, fahrma, rennma, leistma and teilma, events from calendars (ICS), the week and the month
- **later** a display for the hallway; one login for all apps of the household

## Documentation

- [Self-hosting](docs/self-hosting.md): install, reverse proxy, updates, backup and restore
- [Configuration](docs/configuration.md): all environment variables
- [The apps and their keys](docs/sources.md): which key to create where, and what the overview reads
- [Login through your own provider](docs/oidc.md)
- [Development](docs/development.md): running and testing from source
- [Design notes](docs/design.md): why it works the way it does
- [Design language](docs/design-language.md): the look, and the rules behind it
- [Accessibility](docs/accessibility.md)
- [Manual checks](docs/manual-checks.md): what is tried by hand on an iPhone before a release
- [Renaming](docs/renaming.md)

## Sibling projects

[kochma](https://github.com/percuro/kochma) (recipes, meal plan, shopping and pantry), [pomale](https://github.com/percuro/pomale) (habits), machma (chores), [fahrma](https://github.com/percuro/fahrma) (shared cars), rennma (training), leistma (money and pension) and teilma (shared expenses) are by the same author: hosted the same way, under the same license, and built with the same [design language](docs/design-language.md) in a different character. vorzimma started from the accounts of machma.

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE) with an [addendum](LICENSE-ADDENDUM.md):

- **Free** for personal use and for non-profit organisations, including clubs and associations, also when they host it for their members.
- **Commercial use requires a license**: for example offering it as a paid hosted service or using it inside a company. See [COMMERCIAL.md](COMMERCIAL.md).

Contributions are welcome under the [Contributor License Agreement](CLA.md); see [CONTRIBUTING.md](CONTRIBUTING.md).
