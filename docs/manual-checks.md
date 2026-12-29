# Manual checks

The automated tests (see [Development](development.md)) run in Chromium and in WebKit on an iPhone screen, against stand-ins for the apps. What they cannot do is done by hand on a real iPhone, against the real apps, before every release that is not a release candidate: installing to the home screen, the real pomale, kochma, machma and fahrma, and a screen reader. Note the date, the iOS version and what failed; a failure is fixed in another release candidate.

Two people are needed for some steps, or one person with a second device and a second account.

## Installed app

1. **Install:** open the address in Safari, Share → Add to Home Screen. The icon and the name are right; the app opens without Safari's bars and stays logged in after closing it.
2. **The sky:** *Today* shows the sky of the hour (morning from 5, day from 11, evening from 17, night from 21), up to the top edge behind the clock, which stays readable. Switch the phone between light and dark: the sky follows, each hour in both. Then choose *Light* and *Dark* under *Profile → Appearance*: the choice wins over the phone and is still there after a restart. Choose each picture under *Profile → Background*: the greeting stays readable in front of it, and a second device shows the same one.
3. **Touch:** scrolling is smooth, with every picture. A tile gives way under the finger and opens its area; pulling a sheet down by its head closes it, pulling a little springs back. A swipe leads to the next day and the next week; scrolling up and down never does. **+** opens the choice, and each form comes with the keyboard up.
4. **Reduce motion** (Settings → Accessibility → Motion): nothing glides, runs or sparks, and everything still works.
5. **Text size:** Settings → Display → Text Size to the largest step. *Today*, the profile and *Administration → Apps* stay usable, nothing is cut off.

## The real apps

1. **Connecting:** *Connect* kochma and machma under *Administration → Apps*, the personal apps in the profile. From the home-screen app too: the app opens, asks once in words, and leads back; the row then says *Connected*. *Cancel* leads back without a connection. In the app the connection stands under *Keys for other apps*. Remove one here: it is gone there as well. Revoke one there: within a minute the page here says *key refused*, and *Connect* mends it.
2. **Food:** *Areas → Food* shows the same week as kochma's plan. Plan a meal, swap it, cancel it; kochma shows each. Tick lines off the list, add one, take one off.
3. **Car:** make a reservation, change it, cancel it; fahrma shows it under your name. One that overlaps another is refused with fahrma's reason, and the form keeps what was entered. *Set off* and *End the trip* with the km: the trip stands in fahrma with your name and the right distance.
4. **Tasks and habits:** *Tasks* shows machma's board, the overdue first. Tick off, undo, postpone, skip, hand over, add one; machma follows. Fill in a habit of yesterday: pomale shows it on that day. A habit with an amount: one more, one less, *All*. Tap quickly several times: the number ends where it should. In airplane mode the tick springs back with a message.
5. **Money:** the free amount matches leistma. Enter an expense in a group of two and of more people; teilma shows it, paid by you, split evenly, and the balances match.
6. **Second person:** with their own connections they see their own habits, balance and training, not yours; your reservation shows with your name, and they cannot change it unless fahrma lets them.
7. **The day and tomorrow:** *The day* shows what is open first, kochma's breakfast under *Morning*, lunch under *Afternoon*, dinner under *Evening*, your reservation at its hour, chores and habits under *During the day*; the part of the current hour is marked *Now*. From 18:00 (or `TOMORROW_FROM_HOUR`) tomorrow follows.
8. **A calendar:** share a Nextcloud calendar by link and enter its subscription address under *Administration → Apps*. *Today* shows its events of today and tomorrow at the same times as Nextcloud, a repeating one on the right day; the address itself is shown nowhere. End the share: within a quarter of an hour the administration says the calendar cannot be reached.
9. **An app down:** stop kochma's container. *Today* says so in one line, everything else still shows; start it again and *Try again* brings it back. While it is stopped, *Administration → Apps* says *Not reachable* under kochma and *Reachable* with the version under the others; within a minute after the start it says *Reachable* again.
10. **A row opens its entry:** on *Today*, tap your reservation in *The day*: fahrma opens on that reservation, logged in; *Done* (or the link back in a browser tab) leads back. The same for a trip without end km and a meal with a recipe.
11. **Calendar:** the week shows the same meals as kochma's plan, the tasks machma shows for these days and the reservations of fahrma's calendar; its numbers match the apps. A reservation over two days is one strip on the computer and stands on both days on the phone. *Back* in the browser goes back a week. In the month, tap a day: its entries show below (on the phone) or beside the month; *Coming up* names the next refuse collection once.
12. **Opened logged in:** mark every app as *Logs in through the same provider*, log in to vorzimma through the provider. From the home-screen app, each link opens its app without its login page; with no session at the provider, its login comes once, then the app. A person without an account in one of the apps lands on that app's login page with a message, and nothing reloads by itself. A person who logs in to vorzimma with a password sees the apps' login pages as before.
13. **The display on the wall:** set one up on the tablet it is for. It shows today's meals, tasks and appointments, stays on for a night, shows the new day in the morning, and turns with the tablet. Remove it in the administration: within five minutes it shows nothing any more.
14. **vorzimma as the login** (only where `LOGIN_PROVIDER` is on): register an app, log out everywhere, open the app and choose *Log in with vorzimma*: vorzimma's login comes and leads on to the app. Open a second app: no login. From the home-screen app and in Safari.

## The message in the morning

1. **Switch on:** in the home-screen app, *Profile → Morning notification*, switch it on, allow, then *Send a test*. It arrives with the app closed, and a tap opens *Today*.
2. **At its hour:** set the hour to the next full one, with an event or a task today. The message arrives within a few minutes, names it, and names no amount. On a day with nothing on, none comes.
3. **Off:** switch it off, or log out: no further message on this device. If the phone's settings forbid notifications, the sheet says where to allow them.

## VoiceOver

Settings → Accessibility → VoiceOver on. Swipe right and left to move, double-tap to act. A step passes when everything can be reached by swiping, every control says what it is and its state, and nothing is read twice or without meaning.

1. **Log in.** The name of the page is read after every change of page; *Today* is read as *Today*, the greeting as the heading.
2. **Today:** the days (each with its date and how much is done, the chosen one as selected), the greeting, what comes next and in how long, what is still open, then *The day*: the parts are headings; a habit or a chore is a button that says whether it is ticked off, an eaten meal says so in words, an overdue task says *overdue*, and a row that is a link ends with the app it opens. Then each tile as a link with its title and its number. With the amounts hidden, *Money* says so instead of reading dots.
3. **Forms:** opening one reads its title; nothing behind it can be reached; the message with *Undo* can. A refusal is read when it comes, and the field it is about is named. Closing leads back to where it was opened.
4. **Calendar:** on the phone each day of the week is a heading with its date in words, on the computer each cell is read with its day and its area; each entry says its app and, if so, that it is done or overdue. In the month each day is a button that says its date and how many entries it has; after choosing one, the heading of the day beside it is read.
5. **Profile and administration:** each row reads its name and what it is set to; the sheet behind it reads its title, and closing it leads back to the row. An app reads its state (connected, key missing, for the household); *Connect* says which app it is for.
6. **Administration → Apps:** moving an app up and down in the sheet for the order says which app; the forms read their hints.
7. **The navigation:** *Today*, *Calendar*, *Tasks* and *Areas* are read by name, the current one as current, and **+** as entering something; under *Areas* each is read by name with its line.
