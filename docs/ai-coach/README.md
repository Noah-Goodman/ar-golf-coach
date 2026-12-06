# Chip, the golf coach

<img src="art/chip_idle.png" width="120" align="right" alt="Chip">

Chip is a cartoon golfer who stands across the ball in AR and coaches every shot: what the ball did, why (from the R10 numbers), what to fix, and what to do on the next swing. His tip and the numbers behind it also show in a speech bubble. If he is hard to see, point the controller ray at him and hold the trigger to walk him to a better spot (drag him with the mouse in the editor); he keeps that spot relative to the ball.

Everything Chip says comes from one file, [`connector/coaching/iron-coaching.json`](../../connector/coaching/iron-coaching.json), chosen the same way for the same shots every time; the Mac's Grandpa voice speaks it. No API key or network is needed. The advice is written for irons. Any other club gets the same advice, and the connector logs a warning saying so.

## How Chip decides

- [`connector/src/shotReading.js`](../../connector/src/shotReading.js) reads the shot for the golfer's hand: where it started (`pull`, `onLine`, `push`), how it curved (`none`, `draw`, `hook`, `fade`, `slice`), and what the swing path did (`outToIn`, `slightOutToIn`, `square`, `slightInToOut`, `inToOut`). A launch well below the iron window with a big loss of smash is `topped`. Anything the R10 didn't measure is `unknown` or `unmeasured`.
- The coaching file says, for each goal and each of those shots, whether it met the goal, which miss it is (by path, where the fix depends on it), or that Chip can't judge it and asks for another.
- [`connector/src/coachPlan.js`](../../connector/src/coachPlan.js) puts the line together. A good shot gets praise that credits the fix in progress; three in a row and the fix is done. A miss gets the shot's name, why it happened and the first fix in that miss's ladder. The same miss again gets the idea behind the fix explained, then the next fix in the ladder. Each line has two or three phrasings, used in turn so Chip doesn't repeat himself word for word.

### What's in `iron-coaching.json`

| Section | What it holds |
|---|---|
| `thresholds` | On-line start (2°), face-to-path for a gentle or big curve (1.5° / 5°), the same from sidespin when face and path weren't measured (300 / 1000 rpm), square and well-off path (1° / 3°), the iron's typical smash and launch window, and the topped test |
| `progression` | Good shots before a fix is done (3), the miss that gets the explanation (2nd) and the one that moves to the next fix (3rd), and when Chip asks the golfer to call the shot before he tells them |
| `outcomes` | For each start/curve, the shot's name and how to describe its flight |
| `goals` | For each goal, its praise lines and an entry for every outcome: `met`, `miss` (one miss, or one per path class), or `observe` |
| `misses` | Why it happened, the idea to teach (`concepts`) and the ladder of fixes to try |
| `ladders`, `fixes` | The fixes in the order to try them. Each has what to set up and do, the next-swing cue, and its basis: a card from [the research](../ai-coach-research.md) (with its PGA source in `sources`), or `general` range instruction |
| `lines` | The framing for each kind of reply (coach, explain, switch, stay, remind, praise, observe) |

Text is written for the golfer's hand with `{drawSide}` and `{fadeSide}`, filled in as left or right. Lines also use `{called}`, `{flight}` and numbers such as `{ftp}` (face-to-path) in whole degrees. A spoken line must stay within 40 words. `npm test` checks that every goal has an entry for every shot, every reference resolves, every placeholder fills in, and every line Chip can say fits.

The fixes are a draft: have a PGA professional review them before relying on them.

## Setup (once, on a Mac)

1. In `connector/`:
   ```
   npm install
   cp config.example.json config.json
   ```
2. Set the golfer's `handedness` and `club` in `coach.player`, and what they're practicing in `coach.goal` (see below).

## Choosing what to practice

`coach.goal` in `config.json` sets what Chip judges every shot against. Restart the connector after changing it.

| Goal | `coach.goal` | A good shot |
|---|---|---|
| Direction (the default) | `{ "type": "direction" }` | Starts on the target line and finishes near it; a gentle curve back to the target counts |
| A shot shape | `{ "type": "shape", "targetShape": "draw" }` | The chosen shape: `straight`, `draw`, `fade`, `hook` or `slice` |

Draw, fade, hook and slice follow the golfer's hand: for a right-hander a draw curves left, for a left-hander it curves right. Left and right are only confirmed on hardware for right-handed golfers; a left-hander gets the mirrored advice, which hasn't been checked against real shots.

## Test in the Unity editor

1. In `connector/`, run `npm run fake` and leave it running (it should say `Coach on`).
2. Open `GolfAR` in Unity and press **Play**. Chip appears on his own.
3. Click the Game view and press a number key to send a test shot. Chip replies as soon as the voice is ready; **R** replays his last tip.

| Key | Test shot | With the direction goal, Chip should |
|---|---|---|
| **1** | Straight 7-iron | Praise it |
| **2** | Push slice (driver, coached as an iron): face 8° open to a path only 2° left | Name the push slice and work on the clubface, not the path |
| **3** | Pull hook (driver, coached as an iron): face 8° closed, path square | Name the pull hook and work on the clubface |
| **4** | Draw (7-iron) that curves back to the line | Praise it |
| **5** | Fade (wedge, coached as an iron) that curves back to the line | Praise it |
| **6** | Topped 7-iron | Name the topped shot and work on contact |

Press the same key a few times: the second time he explains the idea behind the fix, the third time he moves to the next fix. With a shape goal, key **4** is a success for `draw` and a miss for `fade`.

## Test on the headset with the R10

1. Install adb once: `brew install --cask android-platform-tools`.
2. Build to the Quest: **File > Build Profiles > Android > Build and Run**.
3. Turn on the R10 (close the Garmin Golf app on any phone), plug the Quest into the Mac, and run `npm start` in `connector/`.
4. Open GolfAR on the Quest, mark the ball and aim, then hit. **X** on the left controller replays his last tip.

The R10 doesn't report the club, so set `coach.player.club` in `config.json` and restart when the golfer switches clubs.

## Saving shots for user testing

Start the connector with the participant's name and every shot of the session is saved with Chip's feedback:

```
npm start -- --user P07
```

(`npm run fake -- --user P07` works the same way in the editor.)

Shots go to `usertesting/<name>/session-<date>_<time>/` at the top of the repo, one file per shot: `shot-001.json`, `shot-002.json`, and so on, numbered from 1 in each session. A new session folder starts every time the connector starts, so a participant who comes back keeps their earlier sessions. Names keep letters, digits, `-` and `_`; anything else becomes `-` (`"Alice Smith"` saves as `Alice-Smith`).

Each file is written the moment the shot arrives and rewritten when Chip's reply is ready, so stopping mid-session loses nothing. It holds:

| Field | What it is |
|---|---|
| `shotNumber` | The shot's number in this session |
| `user`, `session` | The participant's folder and the session's folder |
| `savedAt`, `feedbackAt` | When the shot arrived and when Chip replied |
| `goal`, `player` | `coach.goal` and `coach.player` from `config.json` |
| `shot` | The shot as the headset received it |
| `feedback` | What Chip said (`message`), the shot's name, whether it met the goal, the fix's focus and cue, and the numbers behind it. `null` until he replies |
| `feedbackError` | Only when coaching the shot failed |

Test shots sent from Unity with the number keys are saved too. `usertesting/` is in `.gitignore`, so participant data stays on this Mac.

## Changing Chip's voice

Chip uses the Mac's built-in **Grandpa** voice. Set `coach.voice` in `config.json` to any voice from `say -v '?'`, or `"speak": false` for text only.

## Troubleshooting

| Terminal says | Fix |
|---|---|
| `Coach off: coach.goal…` | Fix `coach.goal` in `config.json` as the message says |
| `Chip only has iron advice so far; coaching the driver with it.` | Expected for any club that isn't an iron |
| `Coach failed: …` | Usually the Mac voice; check `coach.voice` is a voice from `say -v '?'` |

No sound in the editor? Unmute the speaker icon at the top of the Game view.
