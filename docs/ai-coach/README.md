# Chip, the AI golf coach

<img src="art/chip_idle.png" width="120" align="right" alt="Chip">

Chip is a cartoon golfer who stands across the ball in AR and coaches every shot: what the ball did, why (from the R10 numbers), what to fix, and what to do on the next swing. His tip and the numbers behind it also show in a speech bubble.

The coaching logic is rule-based (`connector/src/analyze.js`); Gemini only turns it into a coach's words, and the Mac's Grandpa voice speaks it. It's free with a Google AI Studio key.

## Setup (once, on a Mac)

1. Get a free key: [Google AI Studio](https://aistudio.google.com) > **API Keys** > **Create API key**.
2. In `connector/`:
   ```
   npm install
   cp config.example.json config.json
   ```
3. In `config.json`, paste your key into `coach.apiKey` and set the golfer's `handedness`, `club` and `goal`. This file is git-ignored, so your key stays private.

## Test in the Unity editor

1. In `connector/`, run `npm run fake` and leave it running (it should say `Coach on`).
2. Open `GolfAR` in Unity and press **Play**. Chip appears on his own.
3. Click the Game view and press a number key to send a test shot. Chip replies in a second or two; **R** replays his last tip.

| Key | Test shot | Chip should |
|---|---|---|
| **1** | Straight 7-iron | Praise it |
| **2** | Push slice (driver) | Name the slice and suggest a grip check |
| **3** | Pull hook (driver) | Name the hook and suggest a grip check |
| **4** | Draw (7-iron) | Praise the draw |
| **5** | Fade (wedge) | Praise the fade |
| **6** | Topped 7-iron | Name the topped shot: "brush the grass after the ball" |

Press the same key a few times to hear him explain the idea, then switch to a different fix.

## Test on the headset with the R10

1. Install adb once: `brew install --cask android-platform-tools`.
2. Build to the Quest: **File > Build Profiles > Android > Build and Run**.
3. Turn on the R10 (close the Garmin Golf app on any phone), plug the Quest into the Mac, and run `npm start` in `connector/`.
4. Open GolfAR on the Quest, mark the ball and aim, then hit. **X** on the left controller replays his last tip.

The R10 doesn't report the club, so set `coach.player.club` in `config.json` and restart when the golfer switches clubs.

## Changing Chip's voice

Chip uses the Mac's free, instant **Grandpa** voice. For a more natural, raspy old-golfer voice, set `"voice": "gemini:Algenib"` in `config.json` (other Gemini voices: `gemini:Gacrux`, `gemini:Charon`). Trade-offs: it adds about 2–4 seconds per reply and uses your Gemini free quota (voice limits are tighter than text). If it fails or hits the limit, Chip falls back to Grandpa. Any Mac voice from `say -v '?'` also works.

## Troubleshooting

| Terminal says | Fix |
|---|---|
| `Coach off` | Add your key to `coach.apiKey` in `config.json` |
| `Gemini 400` / `403` | The key is wrong |
| `Gemini 404` | Model retired; set `model` to the one the error names |
| `Gemini 429` | Free limit reached; wait, or use another teammate's key |
| `Gemini 503` | Google is busy; try again |

No sound in the editor? Unmute the speaker icon at the top of the Game view.
