# Changelog

## Unreleased
- **Onboarding:** the first visit starts with a short animated walkthrough on top of the login screen: hiding and flashlights, noise, heartbeat, tools and how to win. It shows once per browser and can be skipped. Players who are logged in already don't see it.
- Fix: invite links (`/?join=CODE`) join the lobby again. The join was sent before the connection was ready and got lost.

## 0.3.0
- **Runes:** every player picks one hider rune and one seeker rune (🔮 *Runes* next to your name or in the lobby). The hider rune works while you hide, the seeker rune while you seek, also as a Shade. Every rune gives something and costs something. Passive runes always work, active runes use `F` with a cooldown. There are 25 runes (13 hider, 12 seeker), all listed in the Guide and in `docs/runes.md`.
- **Levels (1–24):** ranked matches give XP (55 for finishing, up to 45 for how well you did, 25 for a win, nothing for leaving). Every level up unlocks the next rune, alternating hider and seeker. Each level takes longer, about 900 ranked games to reach level 24.
  - Everyone starts with the basic runes 🌬️ Second Wind (hider) and 🐾 Bloodhound (seeker).
  - Existing accounts got XP for the ranked games they had already played.
  - Your level shows next to your name, in lobbies, on the leaderboard and on the scoreboard, which also shows everyone's runes.
  - After a ranked match the results show your XP, level-ups and newly unlocked runes.
- AI players have levels and runes too. They pick runes that suit their personality and use active runes on their own.
- Admin dashboard: pick rate and win rate of every rune in ranked matches.

## 0.2.0
- **Barricades:** every hider can block a doorway or a 1-tile-wide passage. Aim at it and press `Q`, and a dashed square shows where it will go.
  - Costs 30 stamina. You can have one standing at a time, with a 25 s cooldown after building. It falls apart after 45 s.
  - It blocks movement and sight for everyone, including the flashlight and catches through it.
  - Building it makes a noise ripple. Seekers break it by walking into it for 2 s, which also makes ripples, so hiders hear them coming.
  - AI players use it too: hiders block the way behind them when a seeker is close, and seekers break through barricades on their path.
- **Seekers "eat":** every catch refills the seeker's stamina and gives 25 % more speed for 3 s.
- The Guide, the how-to-play box and the in-game controls hint explain both.

## 0.1.5
- Ranked points for caught hiders:
  - The later you are caught, the fewer points you lose (equal ratings: about −12 when caught right away, −3 after 4 minutes). It's always a minus, Shade catches only soften it.
  - The last 2 hiders caught get a small plus (about +3 for the last one, +2 for the one before), but only if they were caught in the last 2 minutes of the round.

## 0.1.4
- **Ranked as a group:** create a lobby with up to 4 friends, everyone gets ready, and the host clicks *🏆 Ranked as group*. The group searches together, always lands in the same match, and returns to its lobby afterwards.
  - Groups are matched at a rating between their average and their best player, so a strong player can't pull friends into easy games.
  - Solo players start as seekers before group members, so nobody seeks their own friends and goes easy on them.
  - If any member stops the search, un-readies, leaves or is kicked, the search stops for the whole group.

## 0.1.3
- Item help in game: picking up an item shows a short card (what it does, how to use it, a tip) above the item slot. It shrinks to a small label after a few seconds, and stays longer the first time you see an item. `I` shows the full card again.
- New **Guide** (start page and in-game menu): how item pads work, every hider and seeker item with range, duration and tips, and all controls.
- Fix: in the first game after loading the page, every key press could be handled twice. `Esc` did nothing and quick-chat messages went out twice.

## 0.1.2
- Pick your color and one of 16 hand-drawn faces (happy, grin, wink, cool, in love, silly, shocked, nervous, sleepy, meh, sad, angry, furious, evil, dizzy, smug). Faces show in game, lobby, leaderboard, online list and scoreboard.
- Colors are unique within every lobby and game. Whoever was there first keeps their color, later players with the same color get a free one (with a notice), and taken colors can't be picked in the lobby.

## 0.1.1
- Idle-time bot training only runs in production (`NODE_ENV=production`, set by the Docker image). `TRAINING=on|off` still overrides it, and the dev Docker stack keeps it off.

## 0.1.0
First release of HUSH, a Noise & Shadow hide'n'seek party game for 6–16 players.
- Real-time server-authoritative game: flashlight cones, noise ripples, heartbeats, Final Hush, fixed item pads (4 hider and 4 seeker items).
- Ranked queue with ELO and leaderboard, custom lobbies with invites, pause/save/resume.
- Disconnect grace with AI stand-in, crash snapshots and recovery.
- AI players with their own personalities, learning from human games and idle-time self-play. Owner-only `/admin` dashboard.
- Live deployment: release workflow (image on ghcr.io for amd64 + arm64) and `deploy/` (compose stack, auto-updater, S3 backups). See `docs/deploy.md`.
