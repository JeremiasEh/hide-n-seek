# SCRUM-5: Animated onboarding

**Story:** As someone opening HUSH for the first time, I want a short, animated walkthrough of the game idea and main mechanics, so that I know what to do in my first match.

## Context

- `client/main.js` (boot, end of file) opens the home screen if `localStorage` has a valid `hush_token`, otherwise the login screen. Nothing marks a first visit.
- Rules are explained only after login and only as text: "How to play" (`client/index.html`) and the long Guide (`renderGuide()` in `client/main.js`).
- Dialogs are `.modal` elements in `client/index.html`, toggled with `.hidden`. `localStorage` access is always wrapped in `try/catch`.
- The client is vanilla JS, CSS and Canvas 2D without a build step. Rule numbers are in `shared/constants.js`.
- There are no browser tests; check the criteria in a browser. "Fresh browser" means empty `localStorage`.

## Acceptance criteria

1. **First visit:** opening `/` in a fresh browser shows the onboarding on top of the login screen.
2. **Content:** exactly five steps, in this order, each with a title, at most 25 words of text and its own animation of what the text says:
   1. *Idea:* hiders are invisible in the dark; seekers only see what their flashlight shows.
   2. *Noise:* steps make ripples the other side sees. `WASD` moves, `Shift` sneaks quietly, `Space` sprints loudly.
   3. *Heartbeat:* staying in one spot for 20 s makes your heartbeat visible to seekers.
   4. *Tools:* pick up items from glowing pads, use them with `E`; hiders block doorways with `Q`.
   5. *Winning:* caught hiders become seekers. Seekers win if everyone is caught, hiders if anyone survives the timer.
3. **Animation:** starts by itself when its step opens and loops, without input or sound.
4. **Navigation:** *Next* and *Back* move one step, and the position is visible (such as "2 / 5"). Step 1 has no usable *Back*; the last step has *Let's play* instead of *Next*.
5. **Leaving:** *Skip* (on every step), `Esc` and *Let's play* close it and leave the login screen ready to use. Clicking outside does not close it.
6. **Only once:** closing it sets `hush_onboarding_done` to `1` in `localStorage`. While that is set, reloading, logging in or logging out never shows it again.
7. **Left midway:** reloading before closing it does not set the key; it starts again at step 1.
8. **Existing players:** if `hush_token` is stored on load, even an expired one, the onboarding does not show and the key is set.
9. **Invite link:** `/?join=CODE` in a fresh browser shows the onboarding first; after closing it and logging in, the player joins that lobby, as today.
10. **Storage blocked:** if `localStorage` throws, the onboarding shows on every load, can be closed, and login works, with no uncaught error.
11. **Reduced motion:** with `prefers-reduced-motion: reduce`, each step shows a still picture making the same point.
12. **Accessibility:** it is a labelled modal dialog; focus starts and stays inside, all buttons work by keyboard, and the step text is real text, not part of the picture.
13. **Small screens:** at 360 × 640 px everything is reachable without horizontal scrolling.
14. **No regressions:** "How to play" and the Guide are unchanged, `npm test` passes, and `CHANGELOG.md` mentions the onboarding.

## Out of scope

- A playable tutorial, hints during a match, or a button to replay the onboarding.
- Explaining every item, runes, levels or rating; the Guide does that.
- Remembering it per account; no server or API change.

## Open questions

| Question | Assumed answer |
|---|---|
| Which app is the "hustle app"? | HUSH, the only app in this repository; read as a typo. |
| Before or after login? | Before: the ticket says "when opening up". |
| Do existing players see it after the release? | No, a stored `hush_token` means it is not their first visit. Those logged out at that time see it once. |
| Which mechanics are the basics? | The five steps above. |
| Does skipping count as seen? | Yes; the Guide stays available after login. |
| Video/GIF or drawn in code? | Drawn in code, in the game's look, with no new dependency. |
