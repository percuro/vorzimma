# Manual checks

The automated tests (see [Development](development.md)) run in Chromium and in WebKit on an iPhone screen, against stand-ins for the apps. What they cannot do is done by hand on a real iPhone, against the real apps, before every release that is not a release candidate: installing to the home screen, the real pomale and kochma, and a screen reader. Note the date, the iOS version and what failed; a failure is fixed in another release candidate.

Two people are needed for some steps, or one person with a second device and a second account.

## Installed app

1. **Install:** open the address in Safari, Share → Add to Home Screen. The icon and the name are right; the app opens without Safari's bars and stays logged in after closing it.
2. **Light and dark:** switch the appearance of the phone. Both are readable; the top bar, the dock and the area around the notch follow.
3. **Text size:** Settings → Display → Text Size to the largest step. *Today*, the profile and *Administration → Apps* stay usable, nothing is cut off.

## The real apps

1. **kochma:** create a key with *read* in kochma, enter it and the household number under *Administration → Apps*. *Today* shows the same meals and shopping list as kochma's own *Today*.
2. **pomale:** create a key with *Read* in pomale and enter it in the profile. The card shows the same habits as pomale, and ticking one off in pomale shows here within a minute (or at once after reloading the page a minute later).
3. **Second person:** with their own pomale key, they see their own habits, not yours. Without one, their card says the key is missing.
4. **Revoked key:** revoke the pomale key in pomale. Within a minute the card says *key refused*.
5. **An app down:** stop kochma's container. The kochma card says *no answer*, pomale still shows; start it again and *Try again* brings the card back.
6. **The dock:** each icon opens its app; on the phone, from the home-screen app.
7. **Opened logged in:** mark every app as *Logs in through the same provider*, log in to vorzimma through the provider. From the home-screen app, each card and icon opens its app without its login page; with no session at the provider, its login comes once, then the app. A person without an account in one of the apps lands on that app's login page with a message, and nothing reloads by itself. A person who logs in to vorzimma with a password sees the apps' login pages as before.

## VoiceOver

Settings → Accessibility → VoiceOver on. Swipe right and left to move, double-tap to act. A step passes when everything can be reached by swiping, every control says what it is and its state, and nothing is read twice or without meaning.

1. **Log in.** The name of the page is read after every change of page; *Today* is read as *Today*, the greeting as the heading.
2. **Today:** the sentence on the dark card, then each card: its title, the link that opens the app, the entries (an eaten meal says so in words), and why a card shows nothing.
3. **Profile → Keys:** each app reads its name and state (connected, key missing, for the household); the field for a key says which app it is for.
4. **Administration → Apps:** moving an app up and down says which app; the forms read their hints.
5. **The dock:** each app is read by name.
