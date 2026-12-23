# Design language

vorzimma shares its design language with [fahrma](https://github.com/percuro/fahrma), a cost tracker for shared cars, [pomale](https://github.com/percuro/pomale), a habit tracker, [kochma](https://github.com/percuro/kochma), a kitchen app, and machma, a chore app, by the same author. All five are web apps that have to feel right in a browser tab and as an installed app on a phone's home screen. They share spacing, type, components and behaviour; colours, shapes and one signature element belong to each app alone.

The apps follow the ergonomic rules of iOS and Android (target sizes, navigation at the bottom, safe areas, the system font) but imitate neither system's look.

## Principles

1. **Entered in seconds.** The most frequent action is the largest area within reach of the thumb. One primary button per view.
2. **Calm and honest.** Colour stands for meaning (a state, the primary action). A state is always a word or a symbol; colour only supports it.
3. **Numbers are exact.** Digits of equal width, right-aligned in lists, and one large figure per view (`.figure`, `.stat.hero`).
4. **Content before frame.** Groups of rows are quiet panes of glass with an edge of light at the top; only what reacts or lies on top of the page casts a real shadow: tile, sheet, toast.
5. **At home everywhere.** One layout for the tab, the home-screen app and a desktop window, driven by the window's width and the safe areas.
6. **One system, two characters.** The same anatomy, a different colour world, shape and signature.

## Foundation

| Topic | Rule |
|---|---|
| Spacing | 4 px steps, `--space-1` to `--space-7` (4 to 48 px) |
| Type | Instrument Sans, served by the app itself, the system font until it is there. Sizes 12 / 14 / 16 / 18 / 24 px and a 32 px figure; nothing below 12 px. On iPhone and iPad the base size follows the system text size |
| Touch targets | At least 44 × 44 px (`--tap`), 8 px apart |
| Window classes | Compact below 600 px, medium up to 839 px, wide from 840 px. The navigation sits at the bottom up to 839 px and in the top bar from 840 px; content may use columns from 600 px |
| Content width | 46 rem, wide pages 64 rem |
| App frame | Top bar with the name and the account, opaque up to the edges (browsers take the colour of their own bars from it). Navigation with three to five places, each an icon and a short word, the active one with a pill. Safe areas on every side |
| Icons | One set (`components/Icons.tsx`): 24 px grid, 2 px stroke, round ends, colour from the text. No Unicode characters as icons |
| Contrast | Text 4.5 : 1, edges of controls and the focus ring 3 : 1, in the light and the dark scheme |
| Motion | 120 / 200 / 320 ms, one curve, feedback only, behind `prefers-reduced-motion` |

### Colour roles

Every colour in the interface is a role. Both apps define the same roles in their `styles/theme.css`, once for the light and once for the dark scheme:

- Surfaces: `--bg`, `--surface`, `--surface-2`, `--border` (hairline), `--border-strong` (edge of fields and buttons, at least 3 : 1)
- Text: `--text`, `--muted`
- Brand: `--accent` (links), `--accent-fill` / `--on-accent-fill` (primary button), `--accent-soft` / `--on-accent-soft`, `--highlight` / `--on-highlight` (the active place, "now")
- Frame: `--chrome`, `--on-chrome`, `--chrome-muted`, `--chrome-brand`, `--chrome-border`, `--chrome-focus`
- The featured card: `--feature-*` (at most one per view)
- Meaning: `--plus`, `--minus`, `--danger` / `--on-danger`, `--danger-text` / `--danger-bg`, `--warn-*`, `--info-*`, `--ok-*`
- Other: `--focus`, `--shadow`, the radii `--radius-s/m/l`, `--radius-button`, `--radius-field`, `--radius-pill`, and `--font-display`

`styles/tokens.test.ts` checks 40 pairs of these roles against the contrast minimum in both schemes, and that the theme defines exactly this set.

### Components

App frame (`.topbar`, `.brand`, `.appnav`, `.content`), button (`.button` with `.primary`, `.quiet`, `.danger`, `.small`, `.icon`), `.icon-button`, `.link-button`, field (`.field`, `.hint`, `.error`), `.chips` / `.chip`, `.stepper`, `.card` (and `.card.feature`), `.list` / `.row`, `.badge`, `.stats` / `.stat`, `.notice`, `.dialog` (a sheet from the bottom on a phone), `.toast`, `.banner`, tables.

## The character of vorzimma: the light of the hour

| | |
|---|---|
| Idea | The hall by the front door, lit by the sky outside |
| Colour world | Dark warm glass. One light for everything: the sky of the hour (morning, day, evening, night) gives two tones, and rings, charts, buttons and glows are made of them |
| Scheme | The sky of the hour, by daylight or by lamplight: light and dark, each with its own four skies. Like the device, or chosen in the profile for this device |
| Frame | On a phone a floating bar of glass with the places and, in its middle, **+** for the shopping list; the header stands on the sky |
| Primary button | The light itself, with dark text; in the light scheme a deep tone of it with white text |
| Headings | Instrument Sans (SIL Open Font License), served by vorzimma, also for the text; figures large and light |
| Shape | Radii 8 / 16 / 26 px, buttons and fields round |
| Signature | The way of the sun over a landscape, with what the day brings along it and the next thing inside |
| Landscape | Six to choose from: mountains (at the start), a lake, a forest, dunes, a city, the bare sky. Drawn, not photographed, in three to five layers that take their tones from the hour |
| Instruments | Each tile shows its number with its own small instrument: a field of seven days, capsules, steam over the meal, the car's day in quarters of an hour |
| App icon | The window of the hall with a low sun over two ranges of hills |

The colour of an app appears in one place only, the small sign beside its name; on the pages with the apps' own icons it is the icon. Red, yellow and green keep their meaning from all the apps (errors and deleting, warnings, "in order"). An app that cannot speak uses the warning colours, never red, because an app that is down is not the household's fault.

This is where vorzimma leaves the shared rules, on purpose: the sky, the landscape and the roles that move with the hour belong to it alone. The other apps are for entering things; this one is looked at many times a day.

**The four skies** are in `styles/light.css` (`[data-sky]`), set by `lib/sky.ts` from the clock of the device: morning from 5, day from 11, evening from 17, night from 21. `styles/light.test.ts` computes the contrast of text, marks and controls on every surface in all four. A new surface or tone goes into that test.

**The landscapes** are paths in `lib/scenes.ts`, always the same ones, made from fixed seeds. The words of *Today* stand on the nearer layers, never on the bare sky; `scenes.test.ts` checks that every picture is closed where they begin. A new one needs its name in `BACKDROPS` on both sides and in the two language files, and nothing else.

**Movement answers a finger.** What is tapped gives way a little and the light follows the finger; rings and figures run to their new value; a sheet can be pulled down again; days and weeks can be leafed through. Everything a gesture does, a button does too. With *Reduce motion* none of it moves. The sky and the landscape are drawn once and only shifted while scrolling.

## Files

```
frontend/src/index.css               the five layers, in order
frontend/src/styles/tokens.css       spacing, type, sizes, motion     shared
frontend/src/styles/base.css         element defaults                 shared
frontend/src/styles/components.css   components                       shared
frontend/src/styles/utilities.css    helper classes, topmost layer    shared
frontend/src/styles/tokens.test.ts   contrast test of the theme       shared
frontend/src/components/Icons.tsx    the icon set                     shared
frontend/scripts/design-pull.sh      takes the shared files in        shared
frontend/design-language.lock        the version they come from
frontend/src/styles/theme.css        colour roles, radii of vorzimma
frontend/src/styles/app.css          what only vorzimma has
frontend/src/styles/light.css        the look: skies, landscapes, instruments, movement
frontend/src/styles/days.css         the week and the month, loaded with their pages
frontend/src/lib/scenes.ts           the six landscapes
frontend/src/styles/light.test.ts    contrast test of the four skies
frontend/src/assets/fonts/           Instrument Sans and its licence
frontend/src/app/icon.svg            app icon; `node scripts/icons.mjs` writes public/
```

The files marked *shared* are identical in fahrma, pomale, kochma, machma and vorzimma; `theme.css` is the theme of vorzimma there. They come from the maintainer's design language, a private repository: `frontend/scripts/design-pull.sh` takes a tagged version of it, `frontend/design-language.lock` names that version, and `frontend/scripts/design-pull.sh --check` shows whether the copies still match it. The copies are checked in, so building never needs that repository. If a change to them is needed, make it here and say so in the pull request; the maintainer carries it into the design language and on to the other projects.

Checks: `npm test` (contrast of the theme and of the four skies), and in `e2e/tests/design.spec.ts` an automatic WCAG 2.2 AA scan of the main pages by day and by night, no sideways scrolling at 320 px, the window title and the position of the navigation.

## Sources

- Apple Human Interface Guidelines: [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- Material 3 and Android: [Window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes), [Navigation bar](https://developer.android.com/develop/ui/compose/components/navigation-bar), [Touch target size](https://support.google.com/accessibility/android/answer/7101858)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- web.dev: [PWA app design](https://web.dev/learn/pwa/app-design)
- [GOV.UK Design System: Layout](https://design-system.service.gov.uk/styles/layout/), [Nielsen Norman Group: 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
