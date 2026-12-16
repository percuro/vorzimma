# Changelog

## 0.1.0-rc.2 (2026-12-16)

- **Opening the apps logged in:** an admin marks an app as *Logs in through the same provider*. For people whose account is linked to the provider, its card and its icon in the dock then open it with `?via=provider`, and the app logs them in at the provider at once instead of showing its login page (pomale 1.1.0, kochma 1.2.0, fahrma 0.13.0 and later). People who log in with a password keep the plain address. See [docs/oidc.md](docs/oidc.md#opening-the-apps-logged-in).
- Database: migration 0002 adds the mark; apps of 0.1.0-rc.1 start without it.

## 0.1.0-rc.1 (2026-12-16)

- The skeleton, taken over from machma: accounts, sessions, login through an OpenID Connect provider, invitation and password reset links, optional e-mail, the instance administration and the security log. One instance is one household: no groups, no tasks, no push.
- The apps of the household: an admin adds kochma, pomale, machma or fahrma with the address people open and, if the server reaches it on a shorter way, an internal one; sets their order, hides one, and enters kochma's household number and key. Each person enters their own key for pomale in the profile. Keys are stored encrypted with `SECRETS_KEY` and never sent back; the profile shows their last four characters.
- Today: one card per app, read at once from all of them with a timeout of 3 seconds, kept for a minute (an error for 15 seconds). kochma shows today's meals, the shopping list and what runs out soon; pomale the habits still open. A card that cannot speak says why and where to fix it; trying again asks the app again at once.
- The dock with the apps' icons; the window title says "Today" while the page greets the person.
