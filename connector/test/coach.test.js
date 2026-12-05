import test from 'node:test';
import assert from 'node:assert/strict';
import { attachCoach, createCoach, normalizeGoal } from '../src/coach.js';

const player = { handedness: 'right', club: '7-iron' };
const shot = {
  shotId: 1,
  ball: { speedMph: 120, launchAngleDeg: 16, launchDirectionDeg: -2.9, backspinRpm: 6800, sidespinRpm: 250, spinMeasured: false },
  club: { speedMph: 90, faceAngleDeg: -3, pathAngleDeg: -4.3, attackAngleDeg: -4 },
};

test('the goal defaults to direction; a shape goal needs one of the five shapes', () => {
  assert.deepEqual(normalizeGoal(undefined), { type: 'direction' });
  assert.deepEqual(normalizeGoal({ type: 'shape', targetShape: 'draw' }), { type: 'shape', targetShape: 'draw' });
  assert.throws(() => normalizeGoal({ type: 'shape', targetShape: 'banana' }), /straight, draw, fade, hook, slice/);
  assert.throws(() => normalizeGoal({ type: 'distance' }), /coach.goal/);
});

test('the coach needs no key and sends the line from the coaching file with the app\'s fields', async () => {
  const msg = await createCoach({ sayImpl: async (t, v) => `${v}:${t}`, player }).coachShot(shot);
  assert.deepEqual(
    { type: msg.type, shotId: msg.shotId, feedbackType: msg.feedbackType, focus: msg.focus, cue: msg.cue, mood: msg.mood, shotName: msg.shotName, goalMet: msg.goalMet },
    { type: 'coach', shotId: 1, feedbackType: 'coach', focus: 'start line', cue: 'toes parallel to the club', mood: 'encourage', shotName: 'pull', goalMet: false },
  );
  assert.match(msg.message, /^A pull: it started left and flew straight\./);
  assert.match(msg.evidence, /Start 2.9° left/);
  assert.equal(msg.audio, process.platform === 'darwin' ? `Grandpa:${msg.message}` : ''); // voice is Mac-only
});

test('the fix carries from shot to shot', async () => {
  const coach = createCoach({ speak: false, player });
  await coach.coachShot(shot);
  const second = await coach.coachShot({ ...shot, shotId: 2 });
  assert.equal(second.feedbackType, 'explain');
  assert.equal(second.audio, '');
});

test('a voice failure is reported, and the next shot still gets coached', async () => {
  let calls = 0;
  const sayImpl = async () => { calls += 1; if (calls === 1) throw new Error('say failed'); return 'wav'; };
  const coach = createCoach({ speak: true, sayImpl, player });
  if (process.platform !== 'darwin') return;
  await assert.rejects(coach.coachShot(shot), /say failed/);
  assert.equal((await coach.coachShot({ ...shot, shotId: 2 })).audio, 'wav');
});

test('attaching says the coach is on, and warns once per club that only iron advice exists', async () => {
  const logs = [];
  const sent = [];
  const server = { sendShot: (m) => sent.push(m) };
  const config = { coach: { speak: false, player: { handedness: 'right', club: 'driver' }, goal: { type: 'shape', targetShape: 'fade' } } };
  const coachShot = attachCoach(server, config, (m, level) => logs.push([level ?? 'info', m]));
  await coachShot({ ...shot, clubName: 'PW' });
  await coachShot({ ...shot, shotId: 2, clubName: 'PW' });
  assert.deepEqual(logs.slice(0, 3), [
    ['info', 'Coach on (goal: hit a fade)'],
    ['warn', 'Chip only has iron advice so far; coaching the driver with it.'],
    ['warn', 'Chip only has iron advice so far; coaching the PW with it.'],
  ]);
  assert.equal(logs.filter(([level]) => level === 'warn').length, 2);
  assert.deepEqual(sent.map((m) => m.mood), ['thinking', 'encourage', 'thinking', 'encourage']);
});

test('a bad goal turns the coach off with the reason', () => {
  const logs = [];
  attachCoach({ sendShot() {} }, { coach: { goal: { type: 'shape', targetShape: 'banana' } } }, (m) => logs.push(m));
  assert.match(logs[0], /^Coach off: coach.goal.targetShape must be one of/);
});
