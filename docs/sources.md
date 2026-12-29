# The apps and their keys

vorzimma shows what the household's apps say about today, and does the everyday things in them: tick off, plan a meal, reserve the car, add a task, enter an expense. The apps stay what they are, each with its own address, its own accounts and its own data. vorzimma talks to them from the server with a key per app; the key comes from [connecting](#connecting-an-app) the app.

| App | What vorzimma shows | What it can do, once connected | Connected by |
|---|---|---|---|
| kochma | today's meals in their part of the day, the shopping list, what runs out soon, the week's plan; in the evening tomorrow's meals | plan, swap and cancel a meal; the whole shopping list | each person |
| machma | what is due today or overdue, whose turn it is, the whole board, how many were done; in the evening what falls due tomorrow | tick off, add, postpone, skip, hand over | each person |
| pomale | the habits due today, how many are done, each one's seven days as a row of a small chart | tick off, today and the six days before | each person |
| fahrma | reservations (the person's own marked), trips without end km, the person's own balance | reserve, change, cancel; set off and come back with the km | each person |
| teilma | what the person gets and owes over all their groups, by currency, and with whom; [can be hidden](#hiding-amounts) | enter an expense | each person |
| leistma | what is free until payday or the end of the month, and what is due until then; the amounts [can be hidden](#hiding-amounts) | nothing, it only shows | each person |
| rennma | today's training, planned and done, how much of the week is done, four weeks as a small chart, the days until the next goal, the balance of the day and the challenge one has chosen | nothing, it only shows | each person |
| calendars | the events of today and tomorrow, of every calendar together | nothing, it only shows | an admin enters the calendar's address (ICS); see [Calendars](#calendars) |

For kochma and machma an admin can also enter one key for the whole household, see [Entering a key by hand](#entering-a-key-by-hand). It shows the plan and the chores to whoever has not connected the app, and does not do what only connecting allows.

Everything else is done in the app: recipes and the pantry, the habits themselves, what repeats when, settlements, the settings. A tile or a row leads there.

## Connecting an app

1. An admin adds the app under *Administration → Apps*, with its address (see [Adding an app](#adding-an-app)).
2. Each person: *Connect* in the profile under *Connected with*. The app opens in the same window and says in words what vorzimma may do and for which account; who belongs to several households there chooses one. People who are not logged in there log in first.
3. *Connect* there leads back, and it is done. *Cancel* leads back as well and changes nothing.

The app has to know which vorzimma it may answer: its operator sets `VORZIMMA_URL` to vorzimma's `PUBLIC_URL`. Without it the app says that connecting is switched off. The app only ever leads back to that address, never to one from the request.

What happens behind it: the app hands the browser a code that is good once, for two minutes, and only together with a secret that stays on vorzimma's server. The server swaps the code for the key directly with the app. The key is never in the browser, in an address or in a log.

**Ending a connection:** in vorzimma (*Remove* in the same place; vorzimma then tells the app to revoke the key and says whether it did) or in the app (*Profile → Keys for other apps*, where the connection stands with vorzimma's name). Both ends are enough on their own.

| App | Can be connected from |
|---|---|
| kochma | 1.8.0 |
| pomale | 1.6.0 |
| fahrma | 0.20.0 |
| machma | 0.1.0-rc.12 |
| rennma | 0.1.0-rc.7 |
| leistma | 0.1.0-rc.3 |
| teilma | 0.1.0-rc.2 |

With an older version vorzimma says which one is needed, and a key can still be entered by hand.

## Inviting people to the apps as well

One link is enough for vorzimma and its apps: the new person makes their account here, then vorzimma leads them through the apps one after the other. Each app shows its own page once (*Join and connect*): the name and the username are filled in, the person chooses a password or continues with the login provider, and is connected. Nobody needs an invitation from each app any more.

1. **Allow it once per app** (an admin of vorzimma): under *Administration → Invitations → Invite*, vorzimma asks for each app. The app's page then has one more line, that vorzimma may invite people there. Only somebody who may do that in the app itself can agree to it: in kochma, machma and fahrma for the household or group that is chosen on that page, in the other apps an admin of the instance.
2. **Invite:** the apps that are ready are ticked; take out what the person should not get. For somebody who has an account here already: *People → the person → Apps*.
3. **The new person** opens the link, makes the account and lands on *First steps*. *Connect all* goes through the apps; what is declined or fails stays open there and in the profile, for 30 days. Whoever has an account in an app already says so and connects that one.

| App | People can be invited from |
|---|---|
| kochma | 1.9.0 |
| pomale | 1.7.0 |
| fahrma, machma, rennma, leistma, teilma | 1.0.0 |

What keeps this safe:

- The invitation of vorzimma contains no link into an app. An app is asked for one only at the moment the person taps *Connect*; it works once, for 30 minutes, and gives an ordinary account, never an admin.
- vorzimma asks the app with the key of the admin who invited. If that connection is ended, or the admin loses their role here or there, the open invitations into the app stop working.
- An app gives out at most 20 such links a day, and vorzimma asks at most five times for each person and app. Asking again ends the link from before, so nobody ever holds two; whoever already came in with theirs gets no other one and logs in there.
- The person always confirms on the app's own page. Nobody is connected, and no account is made, without that.
- Both sides write it into their security log.

**A key entered by hand** keeps working and can do what it could before: show, tick off, and with kochma add to the shopping list. What goes beyond that (meals, reservations, trips, tasks, expenses, the balance with each person) needs the connection, and the page says so where it is missing.

Some parts need a newer version than the first one with keys; with an older one they are left out and everything else stays:

| App | Part | From version |
|---|---|---|
| pomale | the chart of the last seven days (`last_days`) | 1.3.0 |
| kochma | a meal in its part of the day (`daytime`); without it the meal stands under *During the day*. Tomorrow's meals (`?date=`) | 1.4.0 |
| machma | how the week is going (`week`), in the details | 0.1.0-rc.8 |
| machma | ticking off from here (`people`); before, a row opens the task in machma | 0.1.0-rc.10 |
| kochma, machma, fahrma | their part of [the calendar](#the-calendar-week-and-month) (`…/days`) | 1.5.0, 0.1.0-rc.9, 0.17.0 |
| rennma | the balance of the day; before, how well rested one is | 0.1.0-rc.5 |

## Tomorrow, in the evening

From `TOMORROW_FROM_HOUR` on (18:00 unless [configured](configuration.md) otherwise) vorzimma asks kochma and machma once more, with `?date=` set to tomorrow, and shows the answer in a pane of its own. fahrma's answer already holds tomorrow's reservations; pomale has no tomorrow. An app that does not know the parameter answers for today, and its answer names that day: vorzimma sees the difference and leaves the app out of tomorrow rather than show today twice. An app whose day could not be read says so on its pane once; tomorrow leaves it out without a word. The second question is kept like the first, a minute, and *Try again* asks it again too.

## The calendar: week and month

*Calendar* asks each app once for the whole range, `…/days?from=…&to=…`, with the same keys as for today:

| App | What it says about several days | From version |
|---|---|---|
| kochma | the planned meals, past ones too | 1.5.0 |
| machma | what was ticked off and what falls due, with the further dates of what repeats | 0.1.0-rc.9 |
| fahrma | the reservations, and how many trips were recorded | 0.17.0 |
| rennma | the training planned and done | 0.1.0-rc.2 |
| pomale | how many habits were due and done, in this week up to today; only in the week, where they are counted | any |
| calendars | their events | |

An older app does not have that address and is left out, and the page names the version it needs; everything else shows as usual. Other apps that say nothing are named there, too; why stands on *Today*. The answers are kept like today's, a minute per person, app and range. At most 62 days are asked for at once, and nothing further than about two years from today.

*Coming up* beside the month looks 60 days ahead: tasks with their next date, reservations and events, of an event that repeats only the next one. Meals are not in it.

leistma has no part in the calendar: what is due until payday stands behind its tile. Neither has teilma, whose balances have no day.

## The training galaxy

The area *Training* leads to all workouts of the person since the first one, drawn as a galaxy or shown as a list. They come from rennma (from 0.1.0-rc.2) in one answer, `…/overview/workouts`, with the same key as the day: the number, the day, the sport, minutes, kilometres, how hard it was from 0 to 4 and the load. Neither title nor place nor heart rate is asked for or sent. The server keeps the answer a minute, an open page for ten; it leaves the page when the person logs out.

The picture needs WebGL; without it the page shows the list. It is a separate part of the app that loads when it is opened.

## Hiding amounts

Someone who opens *Today* where others can see the screen can hide the amounts: in the area *Money*, or under *Profile → Amounts*. The setting belongs to the account and holds on all its devices.

- Hidden are the amounts on *Today* and under *Areas*: what is free in leistma and the person's share in fahrma. What is due and when still shows, without its amount. Of teilma only that something is open shows, not even which way.
- The areas *Money* and *Car* show the amounts all the same, because they are opened on purpose.
- It is a matter of looks: the server still sends the amounts to the person's own browser. Nobody else gets them in any case.

## What a row opens

A tile on *Today* opens its area in vorzimma: food, car, money or training. From there a link leads into the app. A row in *The day* and in the calendar opens the entry in its app, where the app has a page for it:

| App | Row | Opens | From version |
|---|---|---|---|
| fahrma | a reservation | `/g/<group>/reservation/<number>` | 0.16.0 |
| fahrma | a trip without end km | `/g/<group>/trip/<number>` | 0.16.0 |
| machma | a task | `/g/<household>/tasks/<number>` | 0.1.0-rc.8 |
| rennma | a training that was done | `/activities/<number>` | 0.1.0-rc.2 |
| rennma | a planned training | `/plan` | 0.1.0-rc.2 |
| leistma | something due | `/fixed?open=contract-<number>` | 0.1.0-rc.1 |
| kochma | a meal with a recipe | `/g/<household>/recipes/<number>` | any |
| kochma | the shopping list | `/g/<household>/shopping` | any |

With an older fahrma or machma the rows are only read, as before; update the app to get the links. A habit has no page of its own: a tap on its row ticks it off. The same holds in the calendar, where a row without a page of its own opens the page of its app.

## Adding an app

*Administration → Apps → Add an app*:

- **Address:** where people open the app in the browser, e.g. `https://kochma.example.org`. Links into the app lead there, and *Connect* opens it.
- **Address for the server** (under *More*): where the server reaches the app on a shorter way, e.g. `http://kochma:8000` when both containers share a Docker network. Without it, the server uses the address above.
- **Number of the household** (kochma, machma) or **of the group** (fahrma), under *More*: only needed for a key [entered by hand](#entering-a-key-by-hand), which reads only that one. Whoever connects chooses it on the app's page. kochma and fahrma show it in their address while it is open (`…/g/<number>/…`); machma and fahrma also show it next to a new key.
- **Logs in through the same provider** (only with [login through your own provider](oidc.md)): the app uses the same provider as vorzimma. People whose vorzimma account is linked to the provider then open it logged in; see [Opening the apps logged in](oidc.md#opening-the-apps-logged-in).

Addresses are `http` or `https` with a host and nothing else (no path, no login, no query). The order of the list is the order on *Today* and under *Areas*; an app can be hidden without removing it. Removing an app deletes the keys and connections it had here.

Changing an app's address keeps them: vorzimma goes on with the same keys at the new address. That is meant for a move. If another installation runs there, remove the app and add it anew, or it is sent keys that were made for the old one.

## Calendars

Anything that offers its dates as an address to subscribe to (ICS, also called iCal): the refuse collection, the school holidays, a shared Nextcloud calendar. *Administration → Apps → Add an app*, choose *Calendar*, give it a name and paste the address (`https://`, `http://` or `webcal://`).

- **In Nextcloud:** in the calendar's settings, share it by link and copy the subscription address (it ends in `?export`).
- **What it shows:** the events of today and tomorrow, for everyone on the instance, in *The day* (with a time in its part of the day, the whole day under *During the day*), in the row of days, and in the evening under *Tomorrow*. Repeating events, moved and cancelled dates are worked out. Times are converted to `DEFAULT_TIMEZONE`; a time without a zone is taken as it stands. An event that only shares that something is on is called *Event*.
- **The address is a secret.** Whoever has it can usually read the calendar, so it is stored encrypted like a key and never shown again, not even to admins: the page only says which server it comes from. To change it, paste the new one.
- **When it is read:** at most every quarter of an hour. If the server does not answer, vorzimma goes on with the last copy for up to a day, and the administration says that the calendar cannot be reached; after that a tile on *Today* says so too. The copy is kept in memory only, so it is gone after a restart.
- **Limits:** 6 seconds, 3 MB, 20 events for the two days (the rest is counted). Redirects are not followed: the page then asks for the address it leads to. Events that repeat every hour or more often are left out. To-dos in a calendar are not shown.
- A calendar is no app: it has no row under *Areas* and nothing to open.

**Going back to a version before 0.1.0-rc.9** with a calendar entered breaks *Today* there, because the older version does not know the kind. Remove the calendars first.

## The state of the apps

*Administration → Apps* shows under each app whether it can be reached and which version it runs. For this vorzimma asks the app's health check, `GET /api/health`, at the address it reads the app from (the address for the server, else the public one), without a key. It waits three seconds at most, does not follow redirects, and keeps an answer for a minute (a failure for a quarter of a minute), so the page can be opened as often as you like.

| It says | Meaning |
|---|---|
| Reachable · version … | the app answers and reports itself healthy |
| Not reachable: no answer within three seconds | the address is right but the app is slow or hangs, or a firewall swallows the request |
| Not reachable: no connection, or the app reports an error | nothing listens at that address (container stopped, wrong port or network), or the app answers with a server error, e.g. because its database is missing |
| Not reachable: something other than the app answers | a login page, a proxy's page or a redirect: check the address |

An app marked as *Logs in through the same provider* must be new enough to do so: kochma 1.2.0, pomale 1.1.0, fahrma 0.13.0, machma 0.1.0-rc.2, rennma 0.1.0-rc.2, leistma 0.1.0-rc.1, teilma 0.1.0-rc.1. With an older version the page warns and names the version needed; until the app is updated, people land on its own login page.

A calendar has no health check and no version; it counts as reachable when its address could be read.

*Not connected yet* stands beside an app that nobody has connected and that has no key. The state is for admins only and says nothing about whether a key works: whether a key is accepted shows on *Today* and in the app's area.

## Entering a key by hand

Needed when an app cannot be connected (an older version, or `VORZIMMA_URL` is not set there). For kochma and machma the household's key also serves whoever has not connected the app. What such a key can do is in the lines below; for more, connect the app.

**kochma** (once, by someone in the household): *Profile → Keys for other apps → Create a new key*, with the permissions **read** and **write the shopping list**. Copy the key (it starts with `ak_`) and paste it under *Administration → Apps*, next to kochma. kochma shows a key once; if it is lost, create a new one and revoke the old one.

**machma** (once, by someone in the household): *Profile → Keys for other apps*, choose the household and the validity, tick *May also tick off*, create. Copy the key (it starts with `ak_`) and paste it under *Administration → Apps*, next to machma. The key reads only that household's day, where whose turn a task is shows by name, and ticks off its tasks; it changes nothing else.

**fahrma** (each person, for their own car day): *Profile → Keys for other apps*, choose the group, create, and paste the key in vorzimma's profile under *Connected with*. The key answers for its person: their reservations are marked, and the balance is theirs, never another member's. That is why fahrma has a key per person and not one for the household.

**rennma** (each person, for their own training): *Profile → Keys for other apps*, create, and paste the key in vorzimma's profile under *Connected with*. It reads and changes nothing. Training and recovery are nobody else's business: without a key of their own, others see nothing of it.

The balance of the day arrives in short: with a plan whether today's session is better done easier or left out, without one how intense the day may be. rennma never says why, and nothing it measured: an illness, an injury or the period does not appear here. In the morning rennma first asks how one feels. Until that is answered or skipped, the tile says *Morgenbilanz offen* and leads there, and it does not show the recovery either.

**leistma** (each person, for their own money): *Profile → Keys for other apps*, create, and paste the key in vorzimma's profile under *Connected with*. It reads this one summary and nothing else: no balance, no booking, no account number. Without a key of their own, others see nothing of it, admins included.

**teilma** (each person, for their own balance): *Profile → Keys for other apps*, create a key *Read my own balance*, and paste it in vorzimma's profile under *Connected with*. It reads two sums for each currency, what the person gets and what they owe, and nothing else: no group, no name, no expense. teilma adds the groups up without offsetting them, so there can be something to get and something to owe at the same time. A key for adding expenses cannot read and is refused here. With the connection, which also reads the person's groups and enters expenses in their name, the area *Money* shows who owes whom in each group and has a form for an expense.

**pomale** (each person, for their own habits): *Account → API keys*, with the permissions **Read** and **Check off**. Copy the key (it starts with `pm_`) and paste it in vorzimma's profile under *Connected with*. A card without a key says so and links to the profile.

Give a key no more than named here. With **read** alone everything still shows, and only ticking off is refused: the message then says which permission is missing. A key cannot be changed afterwards in the apps: create a new one, replace it here, and revoke the old one.

## What is changed in the apps

| What | Sent to | Needs |
|---|---|---|
| a habit done or open again, or an amount, for today and the six days before | pomale, `PUT /api/v1/habits/<number>/days/<day>` | connected, or a key with *Check off* |
| a task done or open again | machma, `…/groups/<number>/tasks/<number>/ticks/<date due>` | connected, or a key with *May also tick off* |
| a task added, postponed, skipped, handed over | machma, `…/groups/<number>/tasks…` | connected |
| a line of the shopping list added, bought or back on it | kochma, `…/groups/<number>/shopping…` | connected, or a key with *write the shopping list* |
| a line taken off the shopping list; a meal planned, changed, swapped, cancelled | kochma, `…/groups/<number>/shopping…`, `…/plan…` | connected |
| a reservation made, changed, cancelled; a trip started and ended | fahrma, `…/groups/<number>/reservations…`, `…/trips…` | connected |
| an expense | teilma, `…/key/groups/<number>/expenses` | connected |

- **Who did it:** each person connects for themselves, so meals, lines of the shopping list, reservations, trips and expenses stand in the apps under that person's name. With the household's key they stand under the name of whoever made that key. A task counts for whose turn it is, whoever taps it; for a task open to anyone vorzimma asks who did it.
- **Rules stay in the apps:** whether the car is free, whether the km can be right, who may change a reservation is decided by the app. If it refuses, the form stays open and says why.
- A tap on a habit with an amount counts one more; when it is done, a tap takes the last one back.
- Ticking off changes the page at once. If the app does not answer or refuses, the entry goes back to what it was, and a message says why. After a timeout the app is asked again, because the change may have arrived all the same.
- What creates something carries a key of its own, so a request that arrives twice does not make two tasks or two expenses.
- Training is recorded by the watch and money looked after in leistma: vorzimma changes nothing there, and the connection could not.
- Only people who are logged in to vorzimma can do this, and each only with the connections that count for them. A [display on the wall](self-hosting.md#a-display-on-the-wall) can change nothing.

## How the keys are kept

- Keys are stored in the database encrypted with `SECRETS_KEY` (Fernet: AES with an authentication code). A database dump or backup holds them only in that form.
- No answer of the server ever contains a key. A person sees only the last four characters of their own key and when it was entered. Admins see how many people have a key for an app and, where they invite somebody to the apps, which of them that person has connected; never the key or anything read with it.
- Keys are sent only to the address entered for their app, in the `Authorization` header.
- *My data* in the profile lists the apps a person is connected with, without the keys. Deleting an account deletes its keys here; end the connections first, or revoke them in the apps as well.
- Every change to the apps and to keys is in the [security log](self-hosting.md#security-log), never the key itself.

**`SECRETS_KEY` lost or changed:** the stored keys can no longer be read. The cards then say so; nothing else breaks. To change the key on purpose, set the new one, restart, and connect every app again: each person in their profile, and an admin enters the household's keys and the addresses of the calendars again. The old connections stay in the apps until they are revoked there.

## How *Today* is read

When someone opens *Today*, the server asks every app that is shown and has what it needs, all at once:

- **kochma:** `GET <address>/api/v1/groups/<number>/today` with the person's own connection, else with the household's key.
- **machma:** `GET <address>/api/v1/groups/<number>/today` in the same way.
- **fahrma:** `GET <address>/api/v1/groups/<number>/today` with the person's own key.
- **pomale:** `GET <address>/api/v1/today` with the person's own key, and `…/days?from=…&to=…` for the seven days of each habit. Without the second answer the tile shows only what the first one knows.
- **rennma:** `GET <address>/api/v1/overview/today` with the person's own key, `…/overview/days?from=…&to=…` for several days and `…/overview/workouts` for the galaxy.
- **leistma:** `GET <address>/api/v1/overview/today` with the person's own key.
- **teilma:** `GET <address>/api/v1/key/balance` with the person's own key.
- **calendars:** `GET` on the address, unless it was read in the last quarter of an hour; without any login besides what the address holds.

Each app gets 3 seconds. Answers larger than 512 KB, redirects and anything that does not look like the expected answer count as an error. Only the fields the cards show are passed on to the browser, lists cut to 8 entries (habits and the shopping list to 60) with the number of the rest.

An answer is kept in memory for a minute per person and app (an error for 15 seconds), so moving between pages does not ask the apps again. *Try again* on a card asks at once. Connecting or removing an app, changing one or changing something in it forgets what was kept. The pages of the areas (the board, the week's plan, the car, the groups) are asked for when they are opened and not kept on the server.

## What a card says when it cannot show anything

| The card says | Why | What to do |
|---|---|---|
| *key missing* | the person has not connected the app | *Connect* in the profile; for kochma and machma an admin can enter a key for the household instead |
| *household missing* | the app was connected or a key entered without saying for which household | connect it again, or an admin enters the number under *Administration → Apps* |
| *key refused* | the app answered 401 or 403: the connection was ended there, or a key entered by hand lacks *read* | connect it again, or replace the key |
| *enter the key again* | the key cannot be decrypted: `SECRETS_KEY` changed | connect it again, or enter the key again |
| *no answer* | timeout, the app is down, the address is wrong, or the app answered with a server error | check the app; *Try again* |
| *cannot be read* (a calendar) | the pane says which calendar and why: no answer, no longer shared, moved to another address, no calendar at the address | *Try again*, or an admin enters the new address |
| *unexpected answer* | the address points to something that is not the app, or a version with a different answer | check the address |

One app failing never hides the others.
