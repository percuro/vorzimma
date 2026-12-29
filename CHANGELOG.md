# Changelog

## 1.0.0 (2026-12-29)

The first stable release. Tried as 1.0.0-rc.1 in the author's household; since then only the version and the docs have changed.

- **One invitation for vorzimma and its apps:** when inviting somebody, tick the apps they should get. They make one account, then *First steps* leads them through the apps, each with one confirmation there. An admin allows it once per app; needs kochma 1.9.0, pomale 1.7.0 and 1.0.0 of the others. See [Inviting people to the apps as well](docs/sources.md#inviting-people-to-the-apps-as-well).
- **Today is about you first:** what is somebody else's turn waits folded below the day (needs a connection of your own to machma), what can be done now stands before what comes in the evening, tiles with nothing to say shrink to a line, and the first thing to tick off is on the first screen of a phone.
- **Search:** the magnifier leads to pages, functions and appointments, in vorzimma and in the apps. It does not search what is inside the apps.
- **A message in the morning,** off until switched on per device in the profile: what is on today, at an hour you choose. No amounts, no habits, nothing on an empty day. For it the server needs outgoing HTTPS to the push services of the browsers; `PUSH=off` switches it off. See [The message in the morning](docs/configuration.md#the-message-in-the-morning).
- **"+" starts with the shopping list:** its line is right there. The forms take the day one is looking at.
- Weekly goals from pomale are said in the language of vorzimma, not in that of the pomale account.
- **Connect all apps in one go,** in the profile under *Connected with*.
- **Invitations are easier to pass on:** the link can be shared straight from the page or scanned as a QR code; so can the link for a new password.
- **A long press on the app's icon** offers *Add* and the shopping list.
- **Habits with a limit** (*at most 2 cups*, pomale 1.7.0) stand below the habits of the day and are counted up, not ticked off.
- **An expense is shared the way the group usually does it** (teilma 1.0.0), and the form starts with the group most people are in.
- **Stable until 2.0:** settings, data, the login for other apps and how apps are connected; see [What stays until 2.0](docs/self-hosting.md#what-stays-until-20).
- New in the API: `at_most` and `limits` for habits, `usual_split` for the groups of teilma.
- New in the API: `GET /api/v1/admin/invitations/apps`, `GET` and `PUT /api/v1/admin/users/<number>/apps`, `source_ids` for a new invitation, `invite` and `own_access` for *Connect*.
- New in the API: `mine` for tasks, the week's numbers for habits, `GET` and `PUT /api/v1/account/notifications`, `/api/v1/account/push-subscription`, `/api/v1/account/push-test`.
- New settings, all optional: `PUSH`, `VAPID_SUBJECT`, `VAPID_PRIVATE_KEY_FILE`, `PUSH_ALLOWED_HOSTS`, `PUSH_DIR`.
- Fixed: when somebody else logs in on a shared device, the notifications of the person before no longer arrive there.
- Two migrations (0008, 0009); they only add. Going back to an older version needs the backup from before.

## 0.1.0-rc.21 (2026-12-28)

The everyday things of the apps are now done in vorzimma. The apps stay on their own; what is rare is still done there.

- **Connecting instead of copying keys:** each person chooses *Connect* in the profile, the app opens and says in words what vorzimma may do, one confirmation, done. The key goes from server to server and reaches only what is used here. A connection can be ended in vorzimma, which tells the app, or in the app. Needs `VORZIMMA_URL` in the apps and kochma 1.8.0, pomale 1.6.0, fahrma 0.20.0, machma 0.1.0-rc.12, rennma 0.1.0-rc.7, leistma 0.1.0-rc.3, teilma 0.1.0-rc.2. Keys entered by hand go on working and can do what they could.
- **Food:** the week's plan and the whole shopping list; plan, swap and cancel meals.
- **Car:** reserve, change and cancel; set off and come back with the km.
- **Tasks:** machma's board with ticking off, postponing, skipping, handing over and new tasks; next to it the habits, also for the six days before today.
- **Money:** what is free until payday, and the shared costs with the balance per person and a form for an expense.
- **Training** on a page of its own, as before only to look at.
- **Navigation:** *Today*, *Calendar*, *Tasks*, *Areas* and a **+** that asks what is to be entered: shopping, a meal, a reservation, a task or an expense. Week and month are one place now; the old addresses lead there.
- **Today:** the day stands right below the arc, what is open first. The tiles are smaller, say only what the day does not, and open their area.
- **A display for the wall** (*Administration → Displays on the wall*): a tablet shows meals, tasks and appointments in large type, without an account, and nothing can be changed there. The link that sets it up works once; a display can be removed from afar.
- **vorzimma as the login for other apps** (OpenID Connect), off unless `LOGIN_PROVIDER=on`; see [docs/login-provider.md](docs/login-provider.md).
- Fixed: with a calendar above an app in the order of the apps, ticking off in that app failed.
- Fixed: in Safari, a tap on a link that leads out of the app could be undone by the app loading itself again.
- Fixed: with light or dark chosen in the profile, pages opened later could keep parts of the other one.
- New in the API: `/api/v1/account/keys/…/connect`, the pages and changes of the areas under `/api/v1/sources/…`, `/api/v1/admin/displays`, `/api/v1/display`, `/api/v1/admin/clients`, `/api/v1/oauth/…`.
- **The first version to install without building it:** the image is `ghcr.io/percuro/vorzimma`, for amd64 and arm64, signed; see [Installation](docs/self-hosting.md). New: [all eight apps together](docs/suite.md).
- Updated packages, among them FastAPI 0.168, SQLAlchemy 2.1.10, cryptography 51, Python 3.13.18, Vite 8.4 and React Query 5.109.
- Three migrations (0005 to 0007). Going back to an older version needs the backup from before.

## 0.1.0-rc.20

- **rennma's balance of the day on the tile *Training*:** with a plan, whether today's session is better done easier or left out; without one, how intense the day may be, in which sport and for how long. The challenge one has chosen stands below. rennma sends neither the reason nor anything it measured.
- As long as rennma has not heard how one feels, the tile says that the morning balance is open and leads there; the recovery is not shown until then.
- Needs rennma 0.1.0-rc.5; with an older one the tile stays as it was.
- The tile *Training* is loaded right after the start, like the ones about money.
- Fixed: from late morning to early afternoon the light around the sun lay over the row of days on a phone, and some of them did not react to a tap.
- New in the API: in `GET /api/v1/today` a source's `training` has `balance`.
- No migration.

## 0.1.0-rc.19

- **Shared costs from teilma,** the eighth app: a tile with what you get or owe over all your groups. The details list every open amount by currency; groups are added up, not offset against each other. Each person enters their own key (teilma 0.1.0-rc.1, *Profile → Keys for other apps*, *Read my own balance*), and only they see it.
- With *Amounts* hidden the tile says only that something is open, neither how much nor which way.
- The tiles about money are loaded right after the start, which makes the start a little smaller than before.
- New in the API: in `GET /api/v1/today` a source can have `shared`.
- No migration. Before going back to an older version, remove teilma under *Administration → Apps*: the older version does not know it.
- There is no 0.1.0-rc.18.

## 0.1.0-rc.17 (2026-12-24)

- **Money from leistma,** the seventh app: a tile with what is free until payday, how much that is a day and what is due next, with a stroke for each day until then. The details list what is due, and a row opens the contract in leistma. Each person enters their own key (leistma 0.1.0-rc.1, *Profile → Keys for other apps*); nobody sees another person's money, admins included.
- **Amounts can be hidden,** for a screen others can see: in the details behind *Money* or under *Profile → Amounts*. *Today* and the list of apps then show no amounts, the share in the car from fahrma included; the details behind a tile still do.
- An app that says nothing is still named on *Today*; the code for it is loaded right after the start, which keeps the start as small as it was.
- New in the API: in `GET /api/v1/today` a source can have `money`; `hide_amounts` in `GET` and `PATCH /api/v1/auth/me`.
- Migration 0004 adds one column and changes nothing else. As always, going back to an older version needs the backup from before the update. Before going back, also remove leistma under *Administration → Apps*: the older version does not know it.

## 0.1.0-rc.16 (2026-12-23)

- **A rounder arc on *Today*:** on a phone the way of the sun was narrow at the top and almost straight at its sides. It is now the top of an ellipse and lower, so the tiles begin a little further up.
- The hour of the next thing stands on a line of its own where its name does not fit beside it. Until now a long word was broken in the middle instead.
- pomale has its former sign back, the ring with the check; pomale 1.5.0 keeps it too.
- No migration.

## 0.1.0-rc.15 (2026-12-23)

- **Today, ordered anew:** the dial is gone. An arc shows the way of the sun from six in the morning to ten at night with what the day brings along it, and inside it stands the next thing and how long it is until then. The tile of what is on soon comes first, what is over folds away, and what an app cannot say is one line with the one button that helps.
- **A picture behind it, of your choice:** mountains, a lake, a forest, dunes, a city or the bare sky, under *Profile → Background*. It belongs to the account and shows on all its devices; the light of the hour falls on each of them, by day and by night, light and dark.
- **Week:** in a wide window a table with a row for each area (events, meals, car, tasks, training, habits) and a column for each day. What goes on for several days is one strip across them. On a phone it is a list of days, with the numbers of the week on top.
- **Planner:** in a wide window the month carries names, with the chosen day and *Coming up* beside it; on a phone it keeps its dots.
- **Profile and administration in rows:** each setting says what it is set to, and a tap opens a sheet to change it. Deleting an account, an app or a person is found only there. Every sheet has an address of its own, so *back* closes it. Nothing has been taken away.
- A race of rennma's plan (0.1.0-rc.3) is understood; until now a day with one would have made the whole tile unreadable.
- **A new app icon:** the window now shows what is behind it, a low sun over the hills, and pomale has its new sign. On an iPhone the icon on the home screen only changes when the app is added again.
- The typeface is sent with its proper type, which some browsers insist on.
- New in the API: `backdrop` in `GET` and `PATCH /api/v1/auth/me`.
- Migration 0003 adds one column and changes nothing else. As always, going back to an older version needs the backup from before the update.

## 0.1.0-rc.14 (2026-12-21)

- **The training galaxy:** all workouts of a person as a spiral of stars, a turn for each year, the oldest inside and today at the rim. The colour is how hard it was (blue, silver, gold, orange, red; grey without a heart rate), the size how long. A finger turns it in all directions, two fingers zoom, a tap shows the workout with the way to it in rennma; it can be filtered by sport, year and intensity, and the years play in fifteen seconds. The same workouts are there as a list, also where a device cannot draw it.
- The way there: the tile *Training* on *Today* has the galaxy small behind it, as a still picture, and its details have a larger one that opens it.
- With *Reduce motion* it stands still until it is touched.
- Needs rennma 0.1.0-rc.2; the keys stay the same. Only the person's own workouts are read, and without their title, place or heart rate.
- The page for setting up an instance is no longer part of every start, which makes the start a little smaller.
- New in the API: `GET /api/v1/workouts`.
- No migration.

## 0.1.0-rc.13 (2026-12-21)

- **Light and dark:** the sky of the hour also by daylight, with four skies of its own. *Profile → Appearance* chooses *Like the device*, *Light* or *Dark*, for this device. The page is no longer always dark.
- **Chores are ticked off here:** a tap marks a task of the household as done in machma, for whose turn it is; for a task open to anyone the page asks who did it. It can be undone like a habit, and the arrow beside it opens the task in machma. This needs machma 0.1.0-rc.10 and a new household key with *May also tick off*, entered by an admin under *Administration → Apps*. With the old key everything shows as before and only ticking off is refused; with an older machma a row opens the task, as until now.
- **Training from rennma,** the sixth app: a tile with what is planned and done today and four weeks as small strokes, the details with the days until the next goal and how well rested one is, and the training in the day, the week and the planner. Each person enters their own key (rennma 0.1.0-rc.2, *Profile → Keys for other apps*); nobody sees another person's training.
- Shares version 8 of the family's design language: the same panes, sheets and tiles as in the other apps.
- New in the API: `PUT /api/v1/sources/{id}/chores/{task}`; in `GET /api/v1/today` a chore names its `id` and `due_on`, `chores` the `people`, and a source can have `training`; in `GET /api/v1/days` a source can have `sessions`.
- No migration.

## 0.1.0-rc.12 (2026-12-21)

- **A new look, the light of the hour:** *Today* stands under the sky of the hour, from morning to night, with a dial for how much of the day is done: an arc for each habit and chore. Each app has a tile with an instrument of its own. The page is always dark now, and the typeface is Instrument Sans, served by vorzimma itself.
- **Ticking off:** a tap on a habit ticks it off in pomale, or counts one more of an amount; the shopping list is ticked off and added to in kochma, with the new **+** from every page. It shows at once and can be undone; if the app refuses, the entry goes back and the message says why.
- **Details behind every tile,** in a sheet that can be pulled down again, with the button into the app.
- **Leafing through:** two days back and four ahead on *Today*, and the weeks, with a swipe or a tap.
- What is tapped answers: tiles give way, rings and figures run to their new value. With *Reduce motion* everything stays still.
- **New keys are needed for ticking off:** pomale with *Read* and *Check off* (each person, in the profile), kochma with *read* and *write the shopping list* (an admin, under *Administration → Apps*). With the old keys everything shows as before and only ticking off is refused. See [docs/sources.md](docs/sources.md#ticking-off).
- The events of the calendars stand in the day; their own pane is gone. A calendar that cannot be read still says so.
- New in the API: `PUT /api/v1/sources/{id}/habits/{habit}`, `PUT` and `POST /api/v1/sources/{id}/shopping`. In `GET /api/v1/today` the shopping list names its lines (`id`, `text`) and the habits have `date` and `items`.
- No migration.

## 0.1.0-rc.11 (2026-12-21)

- **Fixed: the car is no longer called free while a trip is open.** *Apps* looked only at reservations that begin today. Now a trip without end km comes first (who is out with which car, since when), then a reservation that is running, also one that began on a day before, then what is still to come today; only without any of them is the car free. A reservation that is over no longer counts.
- The sentence on top of *Today* says when someone else is out with a car, and until when the car is yours while your reservation runs.
- No migration, no change to the API.

## 0.1.0-rc.10 (2026-12-21)

- **Week:** a new place with the seven days from Monday to Sunday: meals, tasks, reservations and events, each with the icon of its app; what is done steps back, what is overdue says so. Below it the week in numbers: tasks, habits, trips. The weeks before and after are one tap away.
- **Planner:** a month with a dot per entry, the chosen day in full, and *Coming up*: the next tasks, reservations and events of the coming 60 days.
- Both are read only, like everything here: a row opens the entry in its app.
- This needs apps that answer for several days: kochma 1.5.0, machma 0.1.0-rc.9 and fahrma 0.17.0 (pomale always has). An older app is left out, and the page names the version it needs. The keys stay the same.
- New in the API: `GET /api/v1/days?from=&to=`.
- No migration.

## 0.1.0-rc.9 (2026-12-21)

- **Calendars (ICS):** an admin enters the address of a calendar under *Administration → Apps*: the refuse collection, the school holidays, a shared Nextcloud calendar. Its events of today and tomorrow stand in *The day*, in a pane *Events* and, in the evening, under *Tomorrow*. Repeating events, exceptions and time zones are worked out; see [docs/sources.md](docs/sources.md#calendars).
- **The address is a secret:** stored encrypted like a key, never shown again; the administration names only the server. It no longer lands in the log either: the library vorzimma asks other servers with wrote every address into it.
- A calendar that does not answer is replaced by its last copy for up to a day.
- No migration. Before going back to an older version, remove the calendars: older versions do not know them.

## 0.1.0-rc.8 (2026-12-21)

- **The day in its parts:** a pane *The day* holds everything the apps say about today in morning, afternoon and evening, with what has no time (chores, habits) below; the part of the current hour is marked *Now*. Each row carries the icon of its app and opens its entry as before. A meal stands in the part kochma names (kochma 1.4.0); with an older kochma it stands under *No time set*.
- **Smaller panes with charts:** the panes of the apps keep their number and no longer repeat the lists of the day. The habits pane shows the seven days up to today as columns (pomale 1.3.0), the chores pane the week as segments (machma 0.1.0-rc.8). Screen readers hear each chart as a sentence.
- **Tomorrow in the evening:** from 18:00 on, a pane *Tomorrow* shows kochma's meals, the tasks falling due in machma and fahrma's reservations of the next day. The hour is set with `TOMORROW_FROM_HOUR` (`off`: never); see [docs/configuration.md](docs/configuration.md). An app that cannot answer for tomorrow (kochma before 1.4.0) is left out of it.
- With older apps nothing breaks: what they do not send is left out.
- No migration.

## 0.1.0-rc.7 (2026-12-20)

- **A row opens the entry itself:** on *Today* and under *Tasks*, a reservation and a trip without end km open in fahrma, a task in machma, a meal's recipe and the shopping list in kochma, each on its own page and logged in like the app itself. Before, only the head of a pane was a link, and a row under *Tasks* opened the app's page.
- This needs apps that name their entries: fahrma 0.16.0 and machma 0.1.0-rc.8 (kochma always has). With an older version nothing breaks: the row stays as it was. pomale has no page per habit; its rows are read, the head of the pane opens its today.
- The address of an entry is built by vorzimma from the number the app sends and the household's number, never taken from the app.
- No migration.

## 0.1.0-rc.6 (2026-12-20)

- **Today as panes:** the board stays, below it each app has a pane that starts with its number: how many chores are open today and how many of them are overdue, how many habits are done (with one segment per habit), the own balance with its sign. In a wide window the panes stand side by side in a grid; on a phone they follow one another as before.
- **Places instead of the dock:** the navigation now holds *Today*, *Tasks* and *Apps*. *Tasks* lists everything the apps call open in one list, the overdue first, with a filter per app; a row opens the app, where it is ticked off. *Apps* opens the apps themselves, each with its day in a line. The head of a pane still opens its app.
- Design language v6 (panes, small charts); before, v4.
- No migration, no change to the API; nothing changes for the apps.

## 0.1.0-rc.5 (2026-12-18)

- **The state of the apps:** *Administration → Apps* says for each app whether it can be reached, and in which version it runs. vorzimma asks the app's health check (`/api/health`, without a key) at the address it reads the app from, waits three seconds at most and keeps the answer a minute. An app that does not answer says why: no answer in time, no connection, or something else answering at that address.
- **Too old for the provider:** an app marked as *Logs in through the same provider* that runs a version from before it could do that (kochma before 1.2.0, pomale before 1.1.0, fahrma before 0.13.0, machma before 0.1.0-rc.2) gets a warning that names the version it needs. Until it is updated, people would land on its own login page.
- No migration; nothing changes for the apps.

## 0.1.0-rc.4 (2026-12-18)

- **Cards and the dock open the page they show:** kochma's week (`/g/<household>/plan`), machma's due tasks (`/g/<household>/today`), fahrma's dashboard of the household (`/g/<household>`) and pomale's today (`/today`). Without the household's number, the app's start as before.
- This also avoids a blank page: kochma up to 1.2, machma up to rc.2, fahrma up to 0.14 and pomale up to 1.1 lost their start's redirect, for people already signed in, when they took `?via=provider` off the address.
- **The way back:** in a browser tab the address carries `from=home`. Apps that know it show a link back to the overview they are configured with, as long as the tab stays in them. Not in the installed app: on a phone it opens other apps in a browser window whose *Done* already leads back. Apps that do not know it yet ignore it.
- No migration.

## 0.1.0-rc.3 (2026-12-17)

- **Chores from machma:** an admin enters machma's household number and a household key (machma 0.1.0-rc.2 and later). The card shows what is due today or overdue, the oldest first, with the list and whose turn it is, and how many were done today.
- **The car from fahrma:** an admin enters fahrma's group number; each person enters their own key in the profile (fahrma 0.14.0 and later). The card shows the reservations of today and tomorrow with the person's own marked, trips still without end km, and the person's own balance, never another member's.
- The sentence on top names the chores still open and how many of them are overdue, and the person's own reservation today or their own trip without end km.
- machma and fahrma can now also be read through an internal address, like kochma and pomale.
- No migration.

## 0.1.0-rc.2 (2026-12-16)

- **Opening the apps logged in:** an admin marks an app as *Logs in through the same provider*. For people whose account is linked to the provider, its card and its icon in the dock then open it with `?via=provider`, and the app logs them in at the provider at once instead of showing its login page (pomale 1.1.0, kochma 1.2.0, fahrma 0.13.0 and later). People who log in with a password keep the plain address. See [docs/oidc.md](docs/oidc.md#opening-the-apps-logged-in).
- Database: migration 0002 adds the mark; apps of 0.1.0-rc.1 start without it.

## 0.1.0-rc.1 (2026-12-16)

- The skeleton, taken over from machma: accounts, sessions, login through an OpenID Connect provider, invitation and password reset links, optional e-mail, the instance administration and the security log. One instance is one household: no groups, no tasks, no push.
- The apps of the household: an admin adds kochma, pomale, machma or fahrma with the address people open and, if the server reaches it on a shorter way, an internal one; sets their order, hides one, and enters kochma's household number and key. Each person enters their own key for pomale in the profile. Keys are stored encrypted with `SECRETS_KEY` and never sent back; the profile shows their last four characters.
- Today: one card per app, read at once from all of them with a timeout of 3 seconds, kept for a minute (an error for 15 seconds). kochma shows today's meals, the shopping list and what runs out soon; pomale the habits still open. A card that cannot speak says why and where to fix it; trying again asks the app again at once.
- The dock with the apps' icons; the window title says "Today" while the page greets the person.
