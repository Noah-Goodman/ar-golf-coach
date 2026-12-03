import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoach } from '../src/coach.js';

const player = { club: 'driver', goal: 'straighter drives' };
const shot = {
  shotId: 1,
  ball: { speedMph: 130, launchAngleDeg: 12, launchDirectionDeg: -2.9 },
  club: { speedMph: 97, faceAngleDeg: -3, pathAngleDeg: -4.3, attackAngleDeg: -0.4 },
};

test('no key means no coach; an empty config key falls back to GEMINI_API_KEY', () => {
  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  assert.equal(createCoach({ apiKey: '' }), null);
  process.env.GEMINI_API_KEY = 'from-terminal';
  assert.notEqual(createCoach({ apiKey: '' }), null);
  if (saved === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = saved;
});

test('the model phrases the plan and the voice is attached', async () => {
  let body;
  const fetchImpl = async (url, init) => {
    body = JSON.parse(init.body);
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: ' That one is a pull. ' }] } }] }) };
  };
  const sayImpl = async (text) => `voice:${text}`;
  const msg = await createCoach({ apiKey: 'k', fetchImpl, sayImpl, player }).coachShot(shot);

  assert.equal(msg.message, 'That one is a pull.');
  assert.equal(msg.audio, process.platform === 'darwin' ? 'voice:That one is a pull.' : ''); // voice is Mac-only
  assert.equal(msg.focus, 'direction');
  assert.match(msg.evidence, /Start 2\.9° left/);
  assert.equal(JSON.parse(body.contents[0].parts[0].text).plan.shotName, 'pull');
});

test('an API error is reported, not replaced with a canned line', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, text: async () => 'rate limited' });
  await assert.rejects(createCoach({ apiKey: 'k', fetchImpl, speak: false, player }).coachShot(shot), /Gemini 429/);
});


test('a gemini: voice uses the Gemini voice and sends its audio', async () => {
  let ttsBody;
  const fetchImpl = async (url, init) => {
    if (url.includes('-tts:')) {
      ttsBody = JSON.parse(init.body);
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { data: 'UklGRg==' } }] } }] }) };
    }
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Nice one.' }] } }] }) };
  };
  const msg = await createCoach({ apiKey: 'k', fetchImpl, player, speak: true, voice: 'gemini:Algenib' }).coachShot(shot);
  assert.equal(msg.audio, 'UklGRg==');
  assert.equal(ttsBody.generationConfig.speechConfig.voiceConfig.voice, 'Algenib');
});
