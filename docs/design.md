# Design notes

Why vorzimma works the way it does. The parts every household app needs (accounts, links, the administration, the security log) come from its sibling machma.

## What it is for

One look in the morning, or in passing: what is on in the household today. The household already uses apps for its kitchen, its habits, its chores and its car; vorzimma gathers what each of them says about today on one page and opens the app for everything else. It never does an app's work itself, so it can never get out of step with it.

## One instance, one household

vorzimma has no groups. The people on an instance share one set of apps; each person still has their own login, their own keys for personal apps and their own security log. A second household runs a second instance.

## Reading on the server, not in the browser

The browser asks vorzimma only, never the apps. That keeps the keys off the devices, works when an app is only reachable inside the home network, and needs no change to the apps' CORS or cookies. The server asks all apps at once with a short timeout, so the slowest app decides how long the page takes, and an app that is down costs three seconds, not a broken page.

An answer is kept for a minute: switching between pages and coming back does not ask the apps again, and a minute is short enough for a shopping list. An error is kept for 15 seconds, so an app that is down is not asked on every page view, and *Try again* asks at once.

## Keys: who enters which

What an app shows decides whose key it needs. pomale's habits belong to a person, so each person enters their own key and sees their own habits. kochma's plan and machma's chores belong to the household, so an admin enters one key for everybody. fahrma's reservations belong to the group, but its money does not: the card shows the person's own balance, and a household key would show one person's balance to everybody. So fahrma takes a key per person, and fahrma answers only with that person's balance. Keys can only read: vorzimma never writes, so a key that could would only be a risk.

Keys are stored encrypted with a key that is not in the database (`SECRETS_KEY`): a lost backup gives away nothing. They never come back to a browser, not even to the person who entered them; the last four characters are enough to tell which key it was.

## Only what the cards show

The answers of the apps are checked against the fields vorzimma uses, and only those are passed on, lists cut to eight entries with the number of the rest. A new field in an app changes nothing here; a missing one makes the card say *unexpected answer* instead of showing something half.

## Apps without a preview

A kind of app that offers nothing to read still gets a pane that opens it and a row under *Apps*: the page is where the household starts. Since 0.1.0-rc.3 every app of the household has a preview; the case stays for the next one.

## Opening an app logged in

Every app of the household has its own login, and on an iPhone the home-screen app does not share cookies with Safari, where the apps open. When the apps use the same provider as vorzimma, their links carry `?via=provider`, and the app goes to the provider at once instead of showing its login page. The app removes the parameter before anything else, so a login that fails ends on its login page once and never loops.

Only people whose account here is linked to the provider get these links: someone who logs in with a password would otherwise land at a provider they do not use. Whether an app is on the same provider is the admin's choice per app, because vorzimma cannot see it. A second step, vorzimma as the provider itself, would make one login enough for password accounts too.

## The page a card opens, and the way back

A card opens the page it shows, not the app's start: kochma's week, machma's due tasks, fahrma's dashboard of the household, pomale's today. The app's start would pick a household of its own (the one last opened), which can be another than the card's. Up to kochma 1.2, machma rc.2, fahrma 0.14 and pomale 1.1 the start also stayed blank for someone already signed in when the address carried `?via=provider`: taking the parameter off undid the start's redirect.

In a browser tab the address also carries `from=home`. The app keeps that for the tab and shows a link back to the overview its operator configured; the address of that link never comes from the request, so a link from elsewhere cannot point it somewhere else. Opened on its own, the app shows no such link. The installed app leaves the mark off: a phone opens other apps from it in a browser window whose *Done* already leads back, and a link from there would load the overview in that window, logged out, because the installed app and the browser keep their cookies apart. A plain link and not the browser's *back*: after a login at the provider, *back* leads there and not here.

## A row opens the entry, the head the app

The head of a pane opens the page the pane is about. A row goes further where the app has a page for that one thing: a reservation or a running trip in fahrma, a task in machma, a recipe or the shopping list in kochma. Someone who sees "trip without end km" wants to enter the km, not look for the trip again. pomale has no page per habit, so its rows are only read.

The app names the entry with its number, and vorzimma builds the address from that number, the household's number and a fixed pattern per kind of entry (`source_kinds.py`). An address sent by an app is never used: an app that is wrong, or something else answering at its address, can then send people nowhere but into that app. A number that is no positive whole number makes the pane say *unexpected answer*. Apps from before they named their entries (fahrma up to 0.15, machma up to rc.7) leave the number out; their rows stay text, and nothing else changes.

The address of an entry carries the same marks as the app's: `via=provider` for people linked to the provider, so the entry opens logged in, and `from=home` in a browser tab for the way back.

## One sentence first

The dark card at the top says the day in a sentence: what is still open, what is cooked next, and whether an app could not say anything. The cards below have the details. The page greets the person, but the window title says *Today*: that is what a list of windows should show.

## Panes, and a number first

Below the board every app has a pane, and a pane starts with the one number that answers "how much is left": chores open today, habits done of those due, the own balance. A small picture may stand beside the number (a segment per habit), never instead of it; lists come after. In a wide window the panes form a grid and the board is the widest of them, on a phone they follow one another in the order the admin gave the apps. The look comes from the shared design language (version 6); nothing here is drawn by a chart library.

## The day in its parts, the apps in their panes

Since 0.1.0-rc.8 everything the apps say about today stands together in one pane, *The day*, in the parts of the day the greeting also knows: morning (until noon), afternoon (until five) and evening, and what has no time below them, under *No time set*. The part of the current hour is marked *Now*. Each row carries the icon of its app, so the pane reads as one day and not as four lists. Nothing is given a time it does not have: a reservation stands at its hour, a meal in the part kochma names (breakfast, the main meals), a chore and a habit, which have a day but no hour, under *No time set*. A meal kochma does not place (a snack, or a kochma before 1.4.0) stands there as well.

The panes of the apps keep their number and get smaller: the habits done of those due, with the seven days before as columns, today's set apart; the chores open today, with the week as segments. A chart is never the only way to say it: the number stands beside it, and for screen readers the columns are a sentence ("Mon 2 of 3, …"). Lists that the day already shows are not repeated in a pane; the kitchen keeps what is cooked next and the shopping list, the car its reservations and the balance.

## Tomorrow from the evening on

In the evening the next day matters more than what is left of this one. From `TOMORROW_FROM_HOUR` on (18:00 by default) a pane *Tomorrow* shows what the apps already know about the day after: kochma's meals, what falls due in machma, fahrma's reservations. It is left out while nobody knows anything, and an app that cannot say anything about tomorrow is simply not in it: why an app is silent is said once, on its own pane. The hour comes from the instance's time zone, the same that decides what *today* is.

## The week and the planner

The week answers "who does what when", the planner "what is on that day, and what is coming". Both show the same entries as *Today*, from the same apps, and are read only as well: a row opens the entry in its app. The week is seven columns in a wide window and a list of days on a phone, never a strip to push sideways. Each entry is one line with the icon of its app; what is over or done steps back, what is overdue says so in words.

Each app is asked once for the whole range, not once per day: a month would otherwise be thirty questions per app. For that every app got an endpoint of its own (`…/days`), because the answers for a day also carry what only makes sense now: the shopping list, the balance, what runs out.

What nobody knows is not made up. A task that repeats shows its further dates as machma works them out, but in the numbers of the week and under *Coming up* it counts once. Habits have no hour and are there every day, so they are a number below the week and not in the days. The numbers below the week are only there when an app counts something, and a week that is over does not pretend to know what was left undone.

The week and the chosen day stand in the address. The browser's *back* goes back a week; choosing days in the planner leaves no trail, or *back* would have to be pressed for each of them.

## A calendar is a key, not an app

Much of what is on in a household stands in no app: when the bins go out, when school is off, the dentist. All of it is offered as an ICS address, so vorzimma reads those and no calendar service's own interface. It has no calendar of its own; whoever wants to enter something does it where the calendar lives.

The address is treated as a key because it is one: a shared Nextcloud calendar is protected by nothing else. It is stored in the field for the household's key, encrypted, and shows only its host. The library that asks for addresses writes each of them into the log by default; vorzimma turns that off, and a test makes sure.

All calendars share one pane. A pane each would fill the page with three that say "nothing today", and what matters is what is on, not in which file it stands; the name of the calendar is in the line below each event. What cannot be read is said there per calendar.

An app is asked every minute, a feed every quarter of an hour: it is large, comes from someone else's server and hardly changes. A feed that is down for an hour is no reason to forget the bins, so the last copy stands in for a day.

## Places, not the apps, in the navigation

Up to 0.1.0-rc.5 the navigation was a dock with the apps' icons. It now holds the places of the overview itself: *Today*, *Tasks* and *Apps*. *Tasks* is the same answer of the apps read another way: everything open in one list, the overdue first, each row with the icon of its app. *Apps* is where the dock went: every app with its icon, its name and its day in a line. vorzimma still only reads; a row opens the app (since 0.1.0-rc.7 the entry itself, where the app has a page for it), and things are ticked off there. Since 0.1.0-rc.10 *Week* and *Planner* stand between them (see below).

## Languages and errors with codes

The interface is German and English. The API never sends interface text: an error carries a stable code and its parameters, and the app turns them into a sentence in the person's language. The texts for every code and every event of the security log are checked against the server by a test.

## E-mail is optional

Everything works with one-time links that people pass on themselves. With a mail server set up, the same links can be mailed, a forgotten password can be reset, and addresses are confirmed before they are used.

## Links that do not leak

The token of a one-time link sits in the URL fragment (`/invite#<token>`), which browsers never send to a server: it appears in no access log and no Referer header. The server stores only its hash, and the first use wins.

## No offline copy of the day

The app's files are kept by a service worker, so it starts quickly and installs to the home screen. What the apps say about today is not kept on the device: without a connection, today's shopping list from yesterday would be wrong, and the apps themselves are the place to look then.

## Accessibility

See [accessibility.md](accessibility.md): keyboard, screen readers, contrast and text size are part of every view, and checked automatically.
