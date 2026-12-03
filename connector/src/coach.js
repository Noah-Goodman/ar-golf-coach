// Chip, the AI golf coach. analyze.js decides what to teach, Gemini (free Google AI Studio key) says it
// in a coach's words, and the Mac's built-in Grandpa voice speaks it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { PROJECT_ROOT } from './config.js';
import { createAnalyzer } from './analyze.js';

const run = promisify(execFile);
const PROMPT = fs.readFileSync(path.join(PROJECT_ROOT, 'coach-prompt.md'), 'utf8');
const API = 'https://generativelanguage.googleapis.com/v1beta/models';

// options: { apiKey, model, voice, speak, player }
export function createCoach({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  voice = 'Grandpa', // a Mac voice (say -v '?'), or "gemini:Algenib" for a Gemini voice
  speak = process.platform === 'darwin', // the voice uses macOS `say`; elsewhere Chip shows text only
  player = {},
  fetchImpl = fetch,
  sayImpl = say,
} = {}) {
  apiKey ||= process.env.GEMINI_API_KEY; // config.json first, then the terminal
  if (!apiKey) return null;
  const analyze = createAnalyzer(player);
  let queue = Promise.resolve();

  async function phrase(plan) {
    const res = await fetchImpl(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ player, plan }) }] }],
        generationConfig: { temperature: 0.4 }, // steadier wording that sticks to the plan
      }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const parts = (await res.json()).candidates?.[0]?.content?.parts ?? [];
    return parts.map((p) => p.text ?? '').join('').trim().replace(/^"|"$/g, '');
  }

  // A Gemini voice sounds more natural but adds a few seconds and uses free quota; if it fails, Grandpa reads the line.
  async function speakLine(text) {
    if (voice.startsWith('gemini:')) {
      try { return await geminiVoice(text, voice.slice(7)); } catch (err) { console.warn(`Gemini voice failed (${err.message}), using Grandpa`); }
    }
    return process.platform === 'darwin' ? sayImpl(text, voice.startsWith('gemini:') ? 'Grandpa' : voice) : '';
  }

  async function geminiVoice(text, name) {
    const res = await fetchImpl(`${API}/gemini-3.8-flash-tts:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: 'a raspy, gravelly old golf pro with a warm chuckle' } }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: name } } },
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const audio = (await res.json()).candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData.data;
    if (!audio) throw new Error('no audio');
    return audio;
  }

  // Coaches shots one at a time, in order.
  function coachShot(shot) {
    const job = queue.then(async () => {
      const plan = analyze(shot);
      const message = await phrase(plan);
      const audio = speak ? await speakLine(message) : '';
      return {
        v: 1, type: 'coach', shotId: shot.shotId, message, audio,
        mood: plan.mood, feedbackType: plan.feedbackType, focus: plan.focus ?? '', cue: plan.cue ?? '',
        evidence: plan.evidence, askSelfAssess: plan.askSelfAssess,
      };
    });
    queue = job.catch(() => {});
    return job;
  }

  return { coachShot };
}

// Speaks text with macOS `say` and returns it as base64 WAV.
async function say(text, voice) {
  const file = path.join(os.tmpdir(), `chip-${process.pid}.wav`);
  await run('say', [...(voice ? ['-v', voice] : []), '-o', file, '--file-format=WAVE', '--data-format=LEI16@22050', text]);
  return fs.readFileSync(file).toString('base64');
}

// Wires a coach to a bridge server: "thinking" right away, then Chip's reply.
export function attachCoach(server, config, log) {
  const coach = createCoach(config.coach);
  if (!coach) {
    log('Coach off: put your Google AI Studio key in "apiKey" in the coach section of config.json.');
    return () => {};
  }
  log(`Coach on (${config.coach?.model ?? 'gemini-3.5-flash-lite'})`);
  return async (shot) => {
    const started = Date.now();
    server.sendShot({ v: 1, type: 'coach', shotId: shot.shotId, mood: 'thinking', message: '' });
    try {
      const msg = await coach.coachShot(shot);
      log(`Chip [${msg.feedbackType}, ${((Date.now() - started) / 1000).toFixed(1)}s]: ${msg.message}`);
      server.sendShot(msg);
    } catch (err) {
      log(`Coach failed: ${err.message}`, 'warn');
    }
  };
}
