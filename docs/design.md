# Design notes

Why vorzimma works the way it does. The parts every household app needs (accounts, links, the administration, the security log) come from its sibling machma.

## What it is for

One look in the morning, or in passing: what is on in the household today, and the everyday things done on the spot. The household uses apps for its kitchen, its habits, its chores, its car and its money; vorzimma gathers what each of them says about today, and does in them what one does every day. It keeps nothing of its own about a day, so it can never get out of step with the apps: what it changes (see [Everyday things here](#everyday-things-here-the-rest-in-the-apps)), it changes in them.

## One instance, one household

vorzimma has no groups. The people on an instance share one set of apps; each person still has their own login, their own keys for personal apps and their own security log. A second household runs a second instance.

## Reading on the server, not in the browser

The browser asks vorzimma only, never the apps. That keeps the keys off the devices, works when an app is only reachable inside the home network, and needs no change to the apps' CORS or cookies. The server asks all apps at once with a short timeout, so the slowest app decides how long the page takes, and an app that is down costs three seconds, not a broken page.

An answer is kept for a minute: switching between pages and coming back does not ask the apps again, and a minute is short enough for a shopping list. An error is kept for 15 seconds, so an app that is down is not asked on every page view, and *Try again* asks at once.

## Keys: who enters which

What an app shows decides whose key it needs. pomale's habits belong to a person, so each person enters their own key and sees their own habits. kochma's plan and machma's chores belong to the household, so an admin enters one key for everybody. fahrma's reservations belong to the group, but its money does not: the card shows the person's own balance, and a household key would show one person's balance to everybody. So fahrma takes a key per person, and fahrma answers only with that person's balance. A key gets the rights that are used and no more: kochma's reaches the plan and the shopping list but not the recipes or the pantry, leistma's and rennma's only read. With a key that may only read everything still shows.

That is about keys made by hand. Connecting is always each person's own, also for kochma and machma: planning a meal or adding a task should stand there under the name of who did it, and only the person can say yes to that. The household's key stays for whoever has not connected, and for reading it is enough.

Keys are stored encrypted with a key that is not in the database (`SECRETS_KEY`): a lost backup gives away nothing. They never come back to a browser, not even to the person who entered them; the last four characters are enough to tell which key it was.

## Connecting instead of copying keys

Up to 0.1.0-rc.20 every key was made in the app, copied and pasted here: eight times for a household of two, with a list of rights to tick correctly. Now the app is asked, says in words what is wanted, and one tap gives it. It is the shape of an OAuth login without its generality: one asker per app, set by the app's operator, so an address in the request never decides where the answer goes. The code in the browser is worth nothing without the secret on the server, so neither the history nor a log can hold a key.

The rights that only connecting gives are not on offer for keys made by hand. Such a key lies in a note or a mail sooner or later; one that can cancel reservations should not. Keys from before keep exactly what they could.

## Only what the cards show

The answers of the apps are checked against the fields vorzimma uses, and only those are passed on, lists cut to eight entries with the number of the rest. A new field in an app changes nothing here; a missing one makes the card say *unexpected answer* instead of showing something half.

## Apps without a preview

A kind of app that offers nothing to read still gets a pane that opens it and a row under *Apps*: the page is where the household starts. Since 0.1.0-rc.3 every app of the household has a preview; the case stays for the next one.

## Opening an app logged in

Every app of the household has its own login, and on an iPhone the home-screen app does not share cookies with Safari, where the apps open. When the apps use the same provider as vorzimma, or [vorzimma itself](login-provider.md), their links carry `?via=provider`, and the app goes to the provider at once instead of showing its login page. The app removes the parameter before anything else, so a login that fails ends on its login page once and never loops.

Only people whose account here is linked to the provider get these links: someone who logs in with a password would otherwise land at a provider they do not use. Whether an app is on the same provider is the admin's choice per app, because vorzimma cannot see it. Where vorzimma is the provider, one login is enough for accounts with a password too, and it knows by itself which apps those are.

## The page a card opens, and the way back

A link into an app opens the page it is about, not the app's start: kochma's week, machma's due tasks, fahrma's dashboard of the household, pomale's today. The app's start would pick a household of its own (the one last opened), which can be another than the card's. Up to kochma 1.2, machma rc.2, fahrma 0.14 and pomale 1.1 the start also stayed blank for someone already signed in when the address carried `?via=provider`: taking the parameter off undid the start's redirect.

In a browser tab the address also carries `from=home`. The app keeps that for the tab and shows a link back to the overview its operator configured; the address of that link never comes from the request, so a link from elsewhere cannot point it somewhere else. Opened on its own, the app shows no such link. The installed app leaves the mark off: a phone opens other apps from it in a browser window whose *Done* already leads back, and a link from there would load the overview in that window, logged out, because the installed app and the browser keep their cookies apart. A plain link and not the browser's *back*: after a login at the provider, *back* leads there and not here.

## Everyday things here, the rest in the apps

Up to 0.1.0-rc.11 vorzimma only read, then it ticked off. Everything else meant opening an app, waiting, and coming back; with seven apps that is seven doors in one hall. The line now runs between the everyday and the rare: planning tonight's meal, reserving the car, handing over a chore, entering what the shopping cost happens here. Writing a recipe, setting up a habit, changing what repeats when, settling up happens in the app, where there is room for it. leistma and rennma are only shown: money is looked after with a clear head, and training is recorded by the watch.

It is not the apps in a frame. A frame would bring their logins, their navigation and their look into the page, and on a phone two of everything. And it is not one big app: each app works alone, for people who only want that one, and keeps the rules of its own field. vorzimma sends what somebody entered and shows what the app says to it; whether the car is free is decided where the reservations are.

For a tick the page changes at once and the app is told in the background. If it refuses, only that entry goes back, and the message says why. A form waits for the answer, because there something can be wrong that the person has to see. What is sent for a tick is the state ("done", "12 pages"), never the step ("one more"): a request that arrives twice changes nothing twice, and *Undo* is simply the state from before. What creates something has no such state, so it carries a key of its own, and the app adds it once however often it arrives. The day a tick counts for is the one the page showed, not the one the server is in: just after midnight that is a difference.

## A tile opens its area, a row the entry

A tile stands for an area and opens it: the week's plan, the car, the money. A row in the day goes further where the app has a page for that one thing: a reservation or a running trip in fahrma, a recipe in kochma. Someone who sees "trip without end km" wants to enter the km, not look for the trip again. A habit or a chore is ticked off by a tap on its row.

The app names the entry with its number, and vorzimma builds the address from that number, the household's number and a fixed pattern per kind of entry (`source_kinds.py`). An address sent by an app is never used: an app that is wrong, or something else answering at its address, can then send people nowhere but into that app. A number that is no positive whole number makes the pane say *unexpected answer*. Apps from before they named their entries (fahrma up to 0.15, machma up to rc.7) leave the number out; their rows stay text, and nothing else changes.

The address of an entry carries the same marks as the app's: `via=provider` for people linked to the provider, so the entry opens logged in, and `from=home` in a browser tab for the way back.

## What comes next, first

Up to 0.1.0-rc.14 a dial stood at the top and said how much of the day was done. It was the largest thing on the page and answered a question hardly anybody asks at seven in the morning. What one wants to know in passing is what comes next, so that stands there now, in words, with how long it is until then. The arc around it is the way of the sun from six to ten with a mark for everything that has a time; it repeats what the page says and is hidden from screen readers. It is the top of an ellipse and not a parabola, which comes to a point when it is squeezed to the width of a phone; the drawn line and the places of the sun and the marks come from one formula (`arcMarks.ts`). How much is still open is a small line below; the sun shines the more, the more is done.

Below it stands the day, what is still open first, because that is what one came for: to see it and to tick it off. The tiles under it are small and only say what the day does not: how much is on the shopping list, whether the car is free, how the week's training stands, what is open among friends. An app that cannot say anything is one line with one button, not a tile among tiles: it has no number to show, and whoever can do something about it finds the way there.

The page greets the person, but the window title says *Today*: that is what a list of windows should show.

The row of days above it shows two days back and four ahead. Another day has the same shape: what was done, or what is coming, from the same answers as the week. A habit somebody forgot to tick off yesterday is filled in under *Tasks*, where the days of the week stand above the habits.

## A picture everybody chooses

The landscape behind *Today* is a matter of taste, so it is a choice, of six. It is kept with the account and not on the device, unlike light or dark: that depends on the screen and the room, this on the person. The light of the hour is the same in all of them, because it is what the page is about.

## Tiles, and a number first

A tile starts with the one thing it is asked for: how many lines are on the list, who has the car, what somebody owes. A small instrument stands beside it, never instead of it. A calendar has a tile only when it cannot be read; its events stand in the day. The look is described in the [design language](design-language.md); nothing here is drawn by a chart library.

## Money that others may see

*Today* stands open on the kitchen table, so amounts can be hidden there. Only the amount goes: when the electricity is due is worth knowing with others around, too. The area *Money* keeps the amounts, because opening it is a decision, and that is where the switch is. A missing amount in leistma is a sentence, never a zero, and "too little" is said in words, not in red. *Shared costs* is about other people: hidden, it does not even say which way the money goes. Shown, words say it ("you get", "you owe"), never a colour alone, and the beer mat beside them only repeats it.

## One search, for places and not for contents

Eight apps have more pages than anybody remembers, and the question is rarely "which app?" but "where do I enter the mileage?". The magnifier takes such words, also with a slip of the finger, and leads to the page of the app, to the sheet here, or right to the form if it can be done here. It offers only what the person's apps have. It does not search the contents of the apps: a recipe or an expense is found in the app that keeps it, and vorzimma would have to read everything of everybody to do it here. What is on in the next weeks is found, because the calendar has read it anyway.

## A message in the morning, and only one

A start page that pushes would be one more thing that wants something, on top of the apps that remind of their own. So there is one message, off at first, once a day at an hour of one's own choosing, and it says what is on instead of how much is left. It names no amounts and no habits, and a day without anything has none.

## The training galaxy

One picture for something no app shows well: years of training at once. A turn is a year, so the same season lies in the same direction, and a pause is a dark gap in the arm. Colour and size carry two numbers (how hard, how long); everything else stands on the card a tap opens. It is the only page that is always dark, because it is a sky.

It is drawn with WebGL and a few hundred lines of our own instead of a library, loads only when it is opened, and draws only while something moves. The small one on *Today* is drawn once and then a still picture: a page people open many times a day should not keep the graphics chip busy. A star keeps its place when new ones come, because its small shift within the arm comes from its number.

A picture is never the only way: the list beside it has the same workouts, for screen readers and for devices without WebGL.

## The day in its parts

Everything the apps say about today stands together in one pane, *The day*, in the parts of the day the greeting also knows: morning (until noon), afternoon (until five) and evening. What has no time, *During the day*, stands behind the part of the current hour: it can be done now, while the evening cannot. The part of the current hour is marked *Now*. Each row carries the icon of its app, so the pane reads as one day and not as four lists. Nothing is given a time it does not have: a reservation stands at its hour, a meal in the part kochma names (breakfast, the main meals), a chore and a habit, which have a day but no hour, under *During the day*. A meal kochma does not place (a snack, or a kochma before 1.4.0) stands there as well.

Done habits stay in the list, struck through: a tick can be taken back where it was made, and a day that empties itself shows nothing of what was achieved. A chart is never the only way to say it: the number stands beside it, and for screen readers the seven days are a sentence ("Mon 2 of 3, …").

One's own things come first. What only somebody else has to do waits folded below the day, *For the others*, with its number; it can be ticked off there all the same, and it does not count in the headline: a page that says "overdue" about somebody else's chore is a reproach to the wrong person. Who looks is known only through a person's own connection. With the household's key machma cannot say it, so everything stands in the day, with the name beside it.

The head says one thing: what comes next, or what is left. The numbers and the small instruments stand where the thing itself stands. A tile that has nothing to say (the car is free, the list is empty) becomes a line with its name, still in its place and still a way in; a page of eight tiles that all say "nothing" hides the one that does not.

## Tomorrow from the evening on

In the evening the next day matters more than what is left of this one. From `TOMORROW_FROM_HOUR` on (18:00 by default) a pane *Tomorrow* shows what the apps already know about the day after: kochma's meals, what falls due in machma, fahrma's reservations. It is left out while nobody knows anything, and an app that cannot say anything about tomorrow is simply not in it: why an app is silent is said once, on its own pane. The hour comes from the instance's time zone, the same that decides what *today* is.

## The calendar

The week answers "who does what when", the month "what is on that day, and what is coming". They were two places until 0.1.0-rc.20 and are one now, with a switch: both are a look at the days, and which one suits depends on the question and the screen. Both show the same entries as *Today*, from the same apps, and are read only: a row opens the entry in its app. In a wide window the week is a table: a row for each area, a column for each day. Seven narrow columns of mixed entries, as until 0.1.0-rc.14, had to be read one by one; in a table the eye follows the row it came for (who has the car, what is for dinner), and an empty stretch says something too. What goes on for several days is one strip and not the same entry seven times. A phone has no room for that and gets a list of days, never a strip to push sideways. What is over or done steps back, what is overdue says so in words.

The month carries names where there is room for them, and dots where there is not: a dot says that something is on, and the day beside or below says what.

Each app is asked once for the whole range, not once per day: a month would otherwise be thirty questions per app. For that every app got an endpoint of its own (`…/days`), because the answers for a day also carry what only makes sense now: the shopping list, the balance, what runs out.

What nobody knows is not made up. A task that repeats shows its further dates as machma works them out, but in the numbers of the week and under *Coming up* it counts once. Habits have no hour and are there every day, so a day has their number and not their names. The numbers of the week are only there when an app counts something, and a week that is over does not pretend to know what was left undone.

The week and the chosen day stand in the address. The browser's *back* goes back a week; choosing days in the month leaves no trail, or *back* would have to be pressed for each of them.

## A calendar is a key, not an app

Much of what is on in a household stands in no app: when the bins go out, when school is off, the dentist. All of it is offered as an ICS address, so vorzimma reads those and no calendar service's own interface. It has no calendar of its own; whoever wants to enter something does it where the calendar lives.

The address is treated as a key because it is one: a shared Nextcloud calendar is protected by nothing else. It is stored in the field for the household's key, encrypted, and shows only its host. The library that asks for addresses writes each of them into the log by default; vorzimma turns that off, and a test makes sure.

Calendars have no tile. One each would fill the page with three that say "nothing today", and what matters is what is on, not in which file it stands: the events stand in the day, the name of the calendar in the line below each. Only a calendar that cannot be read gets a tile, which says why.

An app is asked every minute, a feed every quarter of an hour: it is large, comes from someone else's server and hardly changes. A feed that is down for an hour is no reason to forget the bins, so the last copy stands in for a day.

## Places, not the apps, in the navigation

Four places and a **+**: *Today*, *Calendar*, *Tasks*, *Areas*. A thumb reaches five things on a phone, and nobody should have to know which app a thing lives in to find it: the shopping list is under food, not under kochma. *Areas* is where the apps are, by what they are for: food, car, tasks, habits, money, training, each with its day in a line. On *Tasks* chores and habits stand together, because in the evening it is one question.

**+** asks what is to be entered, not where: shopping, a meal, a reservation, a task, an expense. It is the same on every page and only offers what the household's apps can take.

## A display on the wall

The one place in the hall where a board used to hang. It is no login that never ends: a tablet by the door can be taken along or used by a guest, so what it gets is a cookie that opens a single page without anything private or anything to change. No money, no habits, no car. The link that sets it up works once, and the administration ends it from afar. Large type, everything on one screen, no scrolling: it is read from three steps away. Today stands large, the next days small beside or below it.

## A login for the other apps

Someone who hosts these apps for a household of three should not need a separate login server to log in once. vorzimma can be one, off by default and as narrow as the apps need it: registered clients, one flow, PKCE, no consent page, no refresh tokens. It is written on the cryptography that was already there rather than with a server framework, because the parts left out are the parts that go wrong. Whoever wants passkeys, groups or a second factor runs a real provider, and vorzimma uses that one.

## Settings in rows

The profile and the administration were stacks of open forms: one had to read past the fields for a new password to find the language. Most visits only look something up, so each setting is a row that says what it is set to, and the form for changing it stands in a sheet. What cannot be undone is at the end of that sheet and nowhere else. Each sheet has its address, so *back* closes it, a link leads to it, and the way back from the login provider ends where it began.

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
