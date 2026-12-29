# SCRUM-5: Animated onboarding

**Story:** As someone opening HUSH for the first time, I want a short, animated walkthrough of the game idea and the main mechanics, so that I know what to do in my first match without reading the Guide.

## Context

- `client/main.js` (boot, end of file): with `hush_token` in `localStorage` and a valid session the app opens the home screen, otherwise the login screen. Nothing marks a first visit.
- Rules are explained only after login and only as text: the "How to play" list on the home screen (`client/index.html`) and the long Guide (`renderGuide()` in `client/main.js`).
- Dialogs are `.modal` elements in `client/index.html`, toggled with `.hidden`. While one is open, `modalOpen()` in `client/game.js` blocks game input.
- `localStorage` keys start with `hush_`, and every access is wrapped in `try/catch`.
- The client is vanilla ES modules, CSS and Canvas 2D, with no build step or UI library. Avatars come from `client/faces.js`; numbers used in rules are in `shared/constants.js`.
- `test/` has no browser tests, so the criteria below are checked in a browser. "Fresh browser" means empty `localStorage`.

## Acceptance criteria

1. **First visit:** opening `/` in a fresh browser shows the onboarding on top of the login screen, before any login.
2. **Content:** it has exactly five steps, in this order. Each has a title, at most 25 words of text and its own animation of what the text says:
   1. *The idea:* hiders are invisible in the dark; seekers only see what their flashlight shows.
   2. *Noise:* steps make ripples the other side sees. `Shift` sneaks quietly, `Space` sprints loudly (`WASD` moves).
   3. *Heartbeat:* staying in one spot for 20 s makes your heartbeat visible to seekers, so keep moving.
   4. *Tools:* pick up items from glowing pads and use them with `E`; hiders block doorways with `Q`.
   5. *Winning:* caught hiders become seekers. Seekers win if everyone is caught, hiders if anyone survives the timer.
3. **Animation:** each animation starts by itself when its step opens and loops until the step is left. It needs no input and plays no sound.
4. **Navigation:** *Next* and *Back* move one step, and the current position is visible (such as "2 / 5"). Step 1 has no usable *Back*; the last step has *Let's play* instead of *Next*.
5. **Leaving:** *Skip* on every step, `Esc`, and *Let's play* close the onboarding and show the login screen, ready to use. Clicking outside the dialog does not close it.
6. **Only once:** closing it in any of these ways sets `hush_onboarding_done` to `1` in `localStorage`. With that key set, reloading, logging in or logging out never shows the onboarding again. Removing the key and `hush_token` and reloading shows it again.
7. **Left midway:** reloading or closing the tab before finishing or skipping does not set the key; the next visit starts at step 1.
8. **Existing players:** if `hush_token` is in `localStorage` on load, even an expired one, the onboarding does not show and `hush_onboarding_done` is set.
9. **Invite link:** opening `/?join=CODE` in a fresh browser shows the onboarding first. After closing it and logging in, the player joins that lobby, as today.
10. **Storage blocked:** if `localStorage` throws, the onboarding shows on every load, can still be closed, and login works, with no uncaught error in the console.
11. **Reduced motion:** with `prefers-reduced-motion: reduce`, each step shows a still picture that makes the same point; nothing moves.
12. **Keyboard and screen reader:** it is a labelled modal dialog. Focus starts inside, `Tab` stays inside, all buttons work by keyboard, and each step's text is real text, not drawn into the picture.
13. **Small screens:** at 360 × 640 px, text, animation and buttons are all reachable, without horizontal scrolling.
14. **No regressions:** the "How to play" list and the Guide are unchanged, `npm test` passes, and `CHANGELOG.md` mentions the onboarding.

## Out of scope

- A playable tutorial or practice match, and hints during a match.
- Explaining every item, rune, level, or the ranked rating; the Guide does that.
- A button to replay the onboarding.
- Remembering it per account or on the server; it is per browser. No server or API change.
- Translations; the app is in English only.

## Open questions

| Question | Assumed answer |
|---|---|
| The ticket says "hustle app". Which app is that? | HUSH, the only app in this repository; read as a typo. |
| Before or after login? | Before: the ticket says "when opening up the app". |
| Should existing players see it once after the release? | No. A stored `hush_token` shows it is not their first visit. Those who logged out before the release see it once and can skip it. |
| Which mechanics count as the basics? | The five steps above; the rest stays in the Guide. |
| Does skipping count as seen? | Yes. "How to play" and the Guide remain available on the home screen. |
| Animations as video/GIF or drawn in code? | Drawn in code (CSS, SVG or Canvas) in the game's look, with no new dependency. |
