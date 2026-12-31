# SCRUM-5: The onboarding is its own client module with its own drawn scenes

**Status:** proposed

## Context

The [story](../stories/scrum-5.md) asks for five animated steps on top of the login screen, shown once per browser, drawn in code, with no new dependency and no server change. It leaves open where this lives and how the animations are made.

- `client/main.js` is the app shell and already holds the look, runes and Guide dialogs (579 lines).
- `client/render.js` draws matches. It needs a full map, a server snapshot and a followed player, and fills the whole screen.

## Decision

1. **Own component.** `client/onboarding.js` holds the steps, navigation, animations and the `hush_onboarding_done` key. The app shell only calls it once at page load and says whether a `hush_token` was stored. With a token, the onboarding sets its key without showing, before the session check, so an expired token counts too. Without one, it shows over the login screen unless the key is set. Logging out never calls it.
2. **Own small scenes on Canvas 2D.** Each step is a schematic scene in the game's look, drawn from its position in the loop. Reduced motion draws the same scene at one chosen moment, so there is no second set of pictures. The avatars come from `client/faces.js`.
3. **Rule numbers come from `shared/`,** such as the 20 s of the heartbeat, so the onboarding changes with the rules.
4. **An existing-style `.modal` dialog** in `client/index.html`, with the login screen behind it `inert` while it is open. That keeps focus inside; today's dialogs do not do this.

## Options not taken

| Option | Why not |
|---|---|
| Put it in `client/main.js`, like the Guide | The scenes are a lot of drawing code that nothing else in the shell needs. |
| Reuse the match renderer with made-up snapshots | Shows the real game, but needs an invented map and snapshots for every step, is hard to read at 360 px, and ties the onboarding to the match protocol. |
| CSS or SVG animations | Good for simple motion, but light cones, ripples and the avatars already exist as Canvas drawing in this client. |
| Native `<dialog>` | Keeps focus inside by itself, but would be the only one, and `client/game.js` finds open dialogs by `.modal`. |

## Consequences

- The game server, its API and the database do not change.
- The scenes only resemble the match. If the look of ripples, light or items changes, they must be changed by hand.
- The animation loop must stop when the onboarding closes.
- **Invite links need a fix for criterion 9.** They do not work today: `goHome()` sends `lobby:join` right after `net.connect()`, but `client/net.js` drops messages until the socket is open, and the code is then forgotten. The app shell must keep the code and send it after the server's `welcome` message. This also repairs links for players who are already logged in.
