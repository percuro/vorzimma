# Accessibility

vorzimma aims at [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA: usable with a keyboard alone, with a screen reader, with large text and at 320 px width.

## What is built in

- **Keyboard:** every action works without a mouse. The focus ring is 3 px wide and has a contrast of at least 3 : 1. A "Skip to content" link leads past the navigation. Choices of one among several move with the arrow keys.
- **Changing pages:** after a change of page the focus moves to the start of the content, as after a page load, and screen readers announce the new page's heading. The window title names the page ("Heute · vorzimma", also where the heading greets the person).
- **State in words:** whether a meal was eaten, why a card shows nothing, or a failed login are said in text, not only shown by colour or an icon. The apps' icons are decoration: the name always stands beside them. Messages and errors are live regions.
- **The week** in a wide window is a real table: every cell is read with its day and its area, and a strip over several days says until when it goes. The arc on *Today* is decoration; what it shows stands in words inside it and in the day below.
- **Dialogs** (confirmations, the details behind a tile, the form behind a setting) are native modal dialogs: the focus stays inside, Escape closes them, and the focus returns to the button that opened them.
- **Text size:** on iPhone and iPad the text follows the system text size, because an installed web app has no browser zoom; elsewhere the browser's zoom and font size work without sideways scrolling down to 320 px.
- **Touch targets** are at least 44 px high.
- **Gestures** are extras: whatever a swipe or a pull does, a button does as well (the row of days, the arrows of the week, *Close*).
- **Forms** say what is wrong at the field it is about, keep what was entered, and work with the return key.
- **The display on the wall** has large type and the same contrast; it is a plain page with headings, so a screen reader reads it too.
- **Ticking off** says its state (pressed or not) and its result in a message; a habit is a button, not only a coloured circle.
- **Motion:** animations and transitions only run when the system does not ask for reduced motion.
- **Colour:** text and controls meet the WCAG contrast minimum under each of the four skies, light and dark (computed for all eight in `frontend/src/styles/light.test.ts`).

The rules behind this are part of the [design language](design-language.md).

## How it is checked

Automatically, for every change (see [Development](development.md)):

- `npm test` checks the colour pairs of the theme, and text and controls on every surface under each of the four skies, against the contrast minimum.
- The end-to-end tests run [axe](https://github.com/dequelabs/axe-core) with the WCAG 2.2 AA rules in Chromium and in WebKit on an iPhone screen, by day and by night, on:
  - *Today* with every kind of tile (with data, without a preview, a key missing), the calendar, the tasks, every area and every form behind **+**, the profile, the administration and the login page as they load (`e2e/tests/design.spec.ts`);
  - the display on the wall in four sizes (`e2e/tests/display.spec.ts`), and the login for other apps (`e2e/tests/provider.spec.ts`);
  - the sheets of the administration and the profile, the forms for adding and changing an app, a key being replaced, the confirmation dialog, the pages without an account (registration, forgotten password, an invalid invitation link) and the English interface (`e2e/tests/accessibility.spec.ts`);
- The same tests check that no page scrolls sideways at 320 px and that after a change of page the focus is at the content and the page is announced. Keyboard paths are tested with keys, not clicks: opening and closing a sheet, choosing a day.

Automated tests find only part of all problems; see the known limits below.

## Known limits

- The interface is in German and English only.
- Not yet checked by hand with screen readers (VoiceOver on iPhone and macOS, NVDA on Windows); that happens before 1.0, starting with *Today* and the keys in the profile.

## Reporting a problem

If something does not work for you with a keyboard, a screen reader, a magnifier or another aid, please open an issue on GitHub and name the page, the device, the browser and the aid. Problems that block use are treated like bugs.
