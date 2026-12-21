# The apps and their keys

vorzimma shows what the household's apps say about today. It reads them from the server with a key per app, never changes anything in them, and links into each app for the rest.

| App | What the card shows | Key | Who enters it |
|---|---|---|---|
| kochma | today's meals in their part of the day, the shopping list, what runs out soon; in the evening tomorrow's meals | one for the household, permission **read** | an admin, under *Administration → Apps* |
| pomale | the habits still open today, how many are done, the seven days before as a small chart | one per person, permission **read** | each person, in the profile |
| machma | what is due today or overdue, whose turn it is, how many were done today and this week; in the evening what falls due tomorrow | one for the household, permission **read** | an admin, under *Administration → Apps* |
| fahrma | reservations of today and tomorrow (the person's own marked), trips without end km, the person's own balance | one per person, permission **read** | each person, in the profile |

machma 0.1.0-rc.2 and fahrma 0.14.0 are the first versions with keys and a preview; with an older version the card says *unexpected answer*.

Some parts need a newer version; with an older one they are left out and everything else stays:

| App | Part | From version |
|---|---|---|
| pomale | the chart of the last seven days (`last_days`) | 1.3.0 |
| kochma | a meal in its part of the day (`daytime`); without it the meal stands under *No time set* | 1.4.0 |
| kochma | tomorrow's meals (`?date=`) | 1.4.0 |
| machma | the week as segments (`week`) | 0.1.0-rc.8 |
| machma | what falls due tomorrow (`?date=`) | 0.1.0-rc.2 |

## Tomorrow, in the evening

From `TOMORROW_FROM_HOUR` on (18:00 unless [configured](configuration.md) otherwise) vorzimma asks kochma and machma once more, with `?date=` set to tomorrow, and shows the answer in a pane of its own. fahrma's answer already holds tomorrow's reservations; pomale has no tomorrow. An app that does not know the parameter answers for today, and its answer names that day: vorzimma sees the difference and leaves the app out of tomorrow rather than show today twice. An app whose day could not be read says so on its pane once; tomorrow leaves it out without a word. The second question is kept like the first, a minute, and *Try again* asks it again too.

## What a row opens

The head of a pane opens the app on the page the pane shows. A row opens the entry itself where the app has a page for it:

| App | Row | Opens | From version |
|---|---|---|---|
| fahrma | a reservation | `/g/<group>/reservation/<number>` | 0.16.0 |
| fahrma | a trip without end km | `/g/<group>/trip/<number>` | 0.16.0 |
| machma | a task | `/g/<household>/tasks/<number>` | 0.1.0-rc.8 |
| kochma | a meal with a recipe | `/g/<household>/recipes/<number>` | any |
| kochma | the shopping list | `/g/<household>/shopping` | any |

With an older fahrma or machma the rows are only read, as before; update the app to get the links. pomale has no page per habit. The same holds under *Tasks*, where a row without a page of its own opens the page of its app.

## Adding an app

*Administration → Apps → Add an app*:

- **Address:** where people open the app in the browser, e.g. `https://kochma.example.org`. The cards and the dock link there.
- **Address for the server** (optional): where the server reaches the app on a shorter way, e.g. `http://kochma:8000` when both containers share a Docker network. Without it, the server uses the address above.
- **Number of the household** (kochma, machma) or **of the group** (fahrma): the app reads only that one. kochma and fahrma show it in their address while it is open (`…/g/<number>/…`); machma and fahrma also show it next to a new key.
- **Logs in through the same provider** (only with [login through your own provider](oidc.md)): the app uses the same provider as vorzimma. People whose vorzimma account is linked to the provider then open it logged in; see [Opening the apps logged in](oidc.md#opening-the-apps-logged-in).

Addresses are `http` or `https` with a host and nothing else (no path, no login, no query). The order of the list is the order on *Today* and in the dock; an app can be hidden without removing it. Removing an app deletes the keys entered for it.

## The state of the apps

*Administration → Apps* shows under each app whether it can be reached and which version it runs. For this vorzimma asks the app's health check, `GET /api/health`, at the address it reads the app from (the address for the server, else the public one), without a key. It waits three seconds at most, does not follow redirects, and keeps an answer for a minute (a failure for a quarter of a minute), so the page can be opened as often as you like.

| It says | Meaning |
|---|---|
| Reachable · version … | the app answers and reports itself healthy |
| Not reachable: no answer within three seconds | the address is right but the app is slow or hangs, or a firewall swallows the request |
| Not reachable: no connection, or the app reports an error | nothing listens at that address (container stopped, wrong port or network), or the app answers with a server error, e.g. because its database is missing |
| Not reachable: something other than the app answers | a login page, a proxy's page or a redirect: check the address |

An app marked as *Logs in through the same provider* must be new enough to do so: kochma 1.2.0, pomale 1.1.0, fahrma 0.13.0, machma 0.1.0-rc.2. With an older version the page warns and names the version needed; until the app is updated, people land on its own login page.

The state is for admins only and says nothing about the keys: whether a key is accepted shows on the app's card on *Today*.

## Creating the keys

**kochma** (once, by someone in the household): *Profile → Keys for other apps → Create a new key*, with the permission **read** only. Copy the key (it starts with `ak_`) and paste it under *Administration → Apps*, next to kochma. kochma shows a key once; if it is lost, create a new one and revoke the old one.

**machma** (once, by someone in the household): *Profile → Keys for other apps*, choose the household and the validity, create. Copy the key (it starts with `ak_`) and paste it under *Administration → Apps*, next to machma. The key reads only that household's day; whose turn a task is shows by name.

**fahrma** (each person, for their own car day): *Profile → Keys for other apps*, choose the group, create, and paste the key in vorzimma's profile under *Keys for your apps*. The key answers for its person: their reservations are marked, and the balance is theirs, never another member's. That is why fahrma has a key per person and not one for the household.

**pomale** (each person, for their own habits): *Account → API keys*, with the permission **Read** only, not *Check off*. Copy the key (it starts with `pm_`) and paste it in vorzimma's profile under *Keys for your apps*. A card without a key says so and links to the profile.

Give these keys no more than *read*: vorzimma never writes, so a key that can do more is only a risk.

## How the keys are kept

- Keys are stored in the database encrypted with `SECRETS_KEY` (Fernet: AES with an authentication code). A database dump or backup holds them only in that form.
- No answer of the server ever contains a key. A person sees only the last four characters of their own key and when it was entered; admins see how many people have entered a key for an app, not whose or which.
- Keys are sent only to the address entered for their app, in the `Authorization` header.
- *My data* in the profile lists the apps a person has a key for, without the keys. Deleting an account deletes its keys here; revoke them in the apps as well.
- Every change to the apps and to keys is in the [security log](self-hosting.md#security-log), never the key itself.

**`SECRETS_KEY` lost or changed:** the stored keys can no longer be read. The cards then say *enter the key again*; nothing else breaks. To change the key on purpose, set the new one, restart, and enter every key again (kochma's under *Administration*, each person's in their profile).

## How *Today* is read

When someone opens *Today*, the server asks every app that is shown and has what it needs, all at once:

- **kochma:** `GET <address>/api/v1/groups/<number>/today` with the household's key.
- **machma:** `GET <address>/api/v1/groups/<number>/today` with the household's key.
- **fahrma:** `GET <address>/api/v1/groups/<number>/today` with the person's own key.
- **pomale:** `GET <address>/api/v1/today` with the person's own key.

Each app gets 3 seconds. Answers larger than 512 KB, redirects and anything that does not look like the expected answer count as an error. Only the fields the cards show are passed on to the browser, lists cut to 8 entries with the number of the rest.

An answer is kept in memory for a minute per person and app (an error for 15 seconds), so moving between pages does not ask the apps again. *Try again* on a card asks at once. Entering or removing a key, or changing an app, forgets what was kept.

## What a card says when it cannot show anything

| The card says | Why | What to do |
|---|---|---|
| *key missing* | the person has not entered a key for pomale or fahrma | enter one in the profile |
| *key missing* (kochma, machma), *household missing* | the household's key or number is not set | an admin enters it under *Administration → Apps* |
| *key refused* | the app answered 401 or 403: the key was revoked, or it lacks *read* | create a new key in the app and replace it |
| *enter the key again* | the key cannot be decrypted: `SECRETS_KEY` changed | enter the key again |
| *no answer* | timeout, the app is down, the address is wrong, or the app answered with a server error | check the app; *Try again* |
| *unexpected answer* | the address points to something that is not the app, or a version with a different answer | check the address |

One app failing never hides the others.
