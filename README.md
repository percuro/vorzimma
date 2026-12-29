# vorzimma

> **vorzimma** (FOR-tsim-mah): Austrian for the hall by the front door, where the board with today on it hangs.

A small, self-hosted start page for a household: what is on today, and the everyday things done on the spot, across the apps the household already uses. Plan a meal and tick off the shopping list ([kochma](https://github.com/percuro/kochma)), reserve the car and enter the km ([fahrma](https://github.com/percuro/fahrma)), do the chores and the habits ([machma](https://github.com/percuro/machma), [pomale](https://github.com/percuro/pomale)), enter what somebody paid ([teilma](https://github.com/percuro/teilma)). The apps stay on their own; for everything that is not everyday, a tap opens them.

> Status: **1.0.0-rc.1**, the last trial before 1.0.0, in the author's household. Everything on this page works and is tested. What other apps build on, the settings, the export and the data volume stay compatible until 2.0; see [Stability](docs/self-hosting.md#what-stays-until-20).

## What it does

- **Today on one page:** what comes next and how long it is until then, on the way of the sun over a landscape you choose; below it the day, what is still open first, to be ticked off with a tap; then small tiles for the rest: the shopping list, the car, the training, the money. From the evening on, tomorrow as well.
- **Food, car, tasks, money:** the everyday things of the apps, without opening them. Plan, swap or cancel a meal and keep the shopping list; reserve the car, set off, come back with the km; tick off a chore, postpone it, hand it over; fill in yesterday's habit; enter an expense and see who owes whom. What is free until payday ([leistma](https://github.com/percuro/leistma)) and the training with its plan ([rennma](https://github.com/percuro/rennma)) are shown.
- **One + for all of it,** on every page: shopping, a meal, a reservation, a task, an expense.
- **Connected with a tap:** *Connect* opens the app, the app says in words what vorzimma may do, one confirmation and it is done. The key goes from server to server, is stored encrypted, reaches exactly what is used here, and can be ended on both sides; see [docs/sources.md](docs/sources.md).
- **Calendar:** the week as a table of areas and days with its numbers; a month at a glance, each day in full, and what is coming up. With the refuse collection, school holidays or a shared Nextcloud calendar, read from their address (ICS).
- **A search for places:** type "mileage", "pantry" or "invitation" and land on the right page of the right app, or in the form for it.
- **One message in the morning,** if you like: what is on today, at an hour you choose, without amounts. Off until you switch it on.
- **A display for the wall:** a tablet in the kitchen shows meals, tasks and appointments in large type, without an account and without anything to change; ended from the administration.
- **The training galaxy:** all your workouts as a spiral of stars to turn, zoom and play back, a turn for each year; the same as a list.
- **One app failing never hides the others:** a line says why (no answer, key refused, not connected) and where to fix it, with a button to try again. The administration says for each app whether it can be reached and which version it runs.
- **Opened logged in:** when the apps use the same login provider, every link into them opens without their login page ([how](docs/oidc.md#opening-the-apps-logged-in)). Without a provider of your own, [vorzimma can be it](docs/login-provider.md) (off by default).
- **Amounts can be hidden** where others can see the screen.
- **Every person has their own login;** admins invite others with a one-time link.
- **Login through your own provider** (optional): Authelia, Authentik, Pocket ID, Keycloak or any other OpenID Connect provider, next to passwords or instead of them. See [docs/oidc.md](docs/oidc.md).
- **Optional e-mail:** forgot password, confirmed addresses, invitations by mail. Without it, everything works with links.
- **Your data stays yours:** see and log out your devices, download what is stored about your account, or delete it.
- **German and English**, installable on iPhone, Android and desktop.
- **Small footprint:** one container, one SQLite file, no external services besides the apps it reads (and, for those who switch on the message in the morning, the push service of their browser).

## Roadmap

- **1.0** accounts and login, one invitation that leads through all the apps, the apps of the household connected with a tap, the everyday things of kochma, pomale, machma, fahrma and teilma, a look at rennma and leistma, events from calendars (ICS), the week and the month, the search for places, the message in the morning, a display for the wall, one login for all apps
- **later** searching what is in the apps (a recipe, a task), and what the household misses once it has lived with this

## Documentation

- [Self-hosting](docs/self-hosting.md): install, reverse proxy, updates, backup and restore
- [All eight apps together](docs/suite.md): one host, one login, one start page
- [Configuration](docs/configuration.md): all environment variables
- [The apps and their keys](docs/sources.md): which key to create where, and what the overview reads
- [Login through your own provider](docs/oidc.md), and [vorzimma as the login for your apps](docs/login-provider.md)
- [Development](docs/development.md): running and testing from source
- [Design notes](docs/design.md): why it works the way it does
- [Design language](docs/design-language.md): the look, and the rules behind it
- [Accessibility](docs/accessibility.md)
- [Manual checks](docs/manual-checks.md): what is tried by hand on an iPhone before a release
- [Renaming](docs/renaming.md)

## Sibling projects

[kochma](https://github.com/percuro/kochma) (kitchen), [pomale](https://github.com/percuro/pomale) (habits), [machma](https://github.com/percuro/machma) (chores), [fahrma](https://github.com/percuro/fahrma) (shared cars), [rennma](https://github.com/percuro/rennma) (training), [leistma](https://github.com/percuro/leistma) (money and pension) and [teilma](https://github.com/percuro/teilma) (shared expenses) are by the same author: hosted the same way, under the same license, and built with the same [design language](docs/design-language.md) in a different character. Each works on its own; [how to set them up together](docs/suite.md). vorzimma started from the accounts of machma.

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE) with an [addendum](LICENSE-ADDENDUM.md):

- **Free** for personal use and for non-profit organisations, including clubs and associations, also when they host it for their members.
- **Commercial use requires a license**: for example offering it as a paid hosted service or using it inside a company. See [COMMERCIAL.md](COMMERCIAL.md).

Contributions are welcome under the [Contributor License Agreement](CLA.md); see [CONTRIBUTING.md](CONTRIBUTING.md).
