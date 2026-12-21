# Manual checks

The automated tests (see [Development](development.md)) run in Chromium and in WebKit on an iPhone screen, against stand-ins for the apps. What they cannot do is done by hand on a real iPhone, against the real apps, before every release that is not a release candidate: installing to the home screen, the real pomale, kochma, machma and fahrma, and a screen reader. Note the date, the iOS version and what failed; a failure is fixed in another release candidate.

Two people are needed for some steps, or one person with a second device and a second account.

## Installed app

1. **Install:** open the address in Safari, Share → Add to Home Screen. The icon and the name are right; the app opens without Safari's bars and stays logged in after closing it.
2. **The sky:** *Today* shows the sky of the hour (morning from 5, day from 11, evening from 17, night from 21), up to the top edge behind the clock, which stays readable. Switch the phone between light and dark: the sky follows, each hour in both. Then choose *Light* and *Dark* under *Profile → Appearance*: the choice wins over the phone and is still there after a restart.
3. **Touch:** scrolling is smooth, also while the dial still runs. A tile gives way under the finger and opens its details; pulling them down by their head closes them, pulling a little springs back. A swipe leads to the next day and the next week; scrolling up and down never does. **+** opens the list with the keyboard up.
4. **Reduce motion** (Settings → Accessibility → Motion): nothing glides, runs or sparks, and everything still works.
5. **Text size:** Settings → Display → Text Size to the largest step. *Today*, the profile and *Administration → Apps* stay usable, nothing is cut off.

## The real apps

1. **kochma:** create a key with *read* and *write the shopping list* in kochma, enter it and the household number under *Administration → Apps*. *Today* shows the same meals and shopping list as kochma's own *Today*.
2. **pomale:** create a key with *Read* and *Check off* in pomale and enter it in the profile. *The day* shows the same habits as pomale, and ticking one off in pomale shows here within a minute.
3. **machma:** create a key in machma (*Profile → Keys for other apps*, the household), enter it and the household number under *Administration → Apps*. The card shows what machma's board shows as due today and overdue, with whose turn it is; ticking a task off in machma shows here within a minute.
4. **fahrma:** enter the group number under *Administration → Apps*, create a key in fahrma (*Profile → Keys for other apps*) and enter it in the profile. The card shows today's and tomorrow's reservations with your own marked, a trip without end km, and the same balance as fahrma's start page. While a trip is open, neither *Today* nor *Apps* calls the car free, also with an empty calendar.
5. **Second person:** with their own pomale and fahrma keys, they see their own habits and their own balance, not yours; your reservation shows with your name. Without keys, their cards say the key is missing; machma shows for them without a key.
6. **The day and tomorrow:** *The day* shows kochma's breakfast under *Morning*, lunch under *Afternoon*, dinner under *Evening*, your reservation at its hour, chores and habits under *No time set*; the part of the current hour is marked *Now*. The seven columns in the details of the habits match pomale's week; a habit that was not due on a day has a fainter field there. From 18:00 (or `TOMORROW_FROM_HOUR`) a pane *Tomorrow* shows kochma's plan and machma's tasks of the next day and tomorrow's reservations.
7. **A calendar:** share a Nextcloud calendar by link and enter its subscription address under *Administration → Apps*. *Today* shows its events of today and tomorrow at the same times as Nextcloud, a repeating one on the right day; the address itself is shown nowhere. End the share: within a quarter of an hour the administration says the calendar cannot be reached.
8. **Revoked key:** revoke the pomale key in pomale. Within a minute the card says *key refused*.
9. **An app down:** stop kochma's container. The kochma card says *no answer*, pomale still shows; start it again and *Try again* brings the card back. While it is stopped, *Administration → Apps* says *Not reachable* under kochma and *Reachable* with the version under the others; within a minute after the start it says *Reachable* again.
10. **A row opens its entry:** on *Today*, tap your reservation in *The day*: fahrma opens on that reservation, logged in; *Done* (or the link back in a browser tab) leads back. The same for a trip without end km, a task, and a meal with a recipe. Under *Tasks*, a task opens the task, not machma's list.
11. **Week and Planner:** the week shows the same meals as kochma's plan, the tasks machma shows for these days and the reservations of fahrma's calendar; the numbers below match the apps. *Back* in the browser goes back a week. In the planner, tap a day: its entries show below (on the phone) or beside the month; *Coming up* names the next refuse collection once.
12. **Ticking off:** tick off a habit: pomale shows it. *Undo* takes it back there too. The same for an amount (one more, one less, *All*) and for a line of the shopping list; add one with **+** and find it in kochma, once. Tap quickly several times: the number ends where it should. In airplane mode the tick springs back with a message.
13. **Tasks and Apps:** *Tasks* lists what the panes show as open, the overdue first, and the filter leaves one app; under *Apps* each row opens its app; on the phone, from the home-screen app.
14. **Opened logged in:** mark every app as *Logs in through the same provider*, log in to vorzimma through the provider. From the home-screen app, each card and icon opens its app without its login page; with no session at the provider, its login comes once, then the app. A person without an account in one of the apps lands on that app's login page with a message, and nothing reloads by itself. A person who logs in to vorzimma with a password sees the apps' login pages as before.

## VoiceOver

Settings → Accessibility → VoiceOver on. Swipe right and left to move, double-tap to act. A step passes when everything can be reached by swiping, every control says what it is and its state, and nothing is read twice or without meaning.

1. **Log in.** The name of the page is read after every change of page; *Today* is read as *Today*, the greeting as the heading.
2. **Today:** the days (each with its date and how much is done, the chosen one as selected), how much is done, the greeting and the sentence, then each tile: its title, its number, the button for its details, or why it shows nothing. The habits' chart is read as one sentence with each day's count, not as a field of pictures. In *The day* the parts are headings; a habit is a button that says whether it is ticked off, an eaten meal says so in words, an overdue task says *overdue*, and a row that is a link ends with the app it opens.
3. **Details:** opening them reads their title; nothing behind them can be reached; the message with *Undo* can. Closing leads back to the tile.
4. **Week and Planner:** each day of the week is a heading with its date in words, each entry says its app and, if so, that it is done or overdue. In the month each day is a button that says its date and how many entries it has; after choosing one, the heading of the day beside it is read.
5. **Profile → Keys:** each app reads its name and state (connected, key missing, for the household); the field for a key says which app it is for.
6. **Administration → Apps:** moving an app up and down says which app; the forms read their hints.
7. **The navigation:** *Today*, *Week*, *Planner*, *Tasks* and *Apps* are read by name, the current one as current, and **+** as putting something on the shopping list; under *Apps* each app is read by name with its line.
