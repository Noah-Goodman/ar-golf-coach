import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSessionRecorder, sessionFolderName, userFolderName } from '../src/userTesting.js';
import { attachCoach } from '../src/coach.js';

const shot = {
  v: 1, type: 'shot', shotId: 41,
  ball: { speedMph: 120, launchAngleDeg: 16, launchDirectionDeg: -2.9, backspinRpm: 6800, sidespinRpm: 250, spinMeasured: false },
  club: { speedMph: 90, faceAngleDeg: -3, pathAngleDeg: -4.3, attackAngleDeg: -4 },
};
const at = new Date(2026, 11, 6, 14, 3, 22);
const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'usertesting-'));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('participant names become safe folder names', () => {
  assert.equal(userFolderName('  Alice Smith '), 'Alice-Smith');
  assert.equal(userFolderName('P07'), 'P07');
  assert.equal(userFolderName('../../etc'), 'etc');
  assert.throws(() => userFolderName('  / '), /--user/);
});

test('a session folder is named for its local start time', () => {
  assert.equal(sessionFolderName(at), 'session-2026-12-06_14-03-22');
});

test('each shot is saved as soon as it arrives, numbered in the session, then gets its feedback', () => {
  const rootDir = tmpRoot();
  const rec = createSessionRecorder({ user: 'P01', context: { goal: { type: 'direction' } }, rootDir, now: () => at });
  assert.equal(rec.dir, path.join(rootDir, 'P01', 'session-2026-12-06_14-03-22'));

  const first = rec.recordShot(shot);
  assert.equal(first.shotNumber, 1);
  assert.equal(path.basename(first.file), 'shot-001.json');
  const before = readJson(first.file);
  assert.equal(before.shotNumber, 1);
  assert.deepEqual(before.goal, { type: 'direction' });
  assert.deepEqual(before.shot, shot);
  assert.equal(before.feedback, null);

  first.recordFeedback({ v: 1, type: 'coach', shotId: 41, message: 'A pull.', audio: 'BASE64', cue: 'toes' });
  const after = readJson(first.file);
  assert.deepEqual(after.feedback, { shotId: 41, message: 'A pull.', cue: 'toes' }); // no audio
  assert.ok(after.feedbackAt);

  const second = rec.recordShot({ ...shot, shotId: 42 });
  second.recordFailure(new Error('say failed'));
  assert.equal(second.shotNumber, 2);
  assert.equal(readJson(second.file).feedbackError, 'say failed');
  assert.deepEqual(fs.readdirSync(rec.dir).sort(), ['shot-001.json', 'shot-002.json']);
});

test('a failed write is reported, not thrown', () => {
  const rootDir = tmpRoot();
  const errors = [];
  const rec = createSessionRecorder({ user: 'P02', rootDir, now: () => at, onError: (m) => errors.push(m) });
  fs.rmSync(rec.dir, { recursive: true });
  assert.doesNotThrow(() => rec.recordShot(shot));
  assert.match(errors[0], /could not save .*shot-001\.json/);
});

test('attachCoach with a user saves every shot with Chip\'s feedback', async () => {
  const rootDir = tmpRoot();
  const logs = [];
  const config = { coach: { speak: false, player: { handedness: 'right', club: '7-iron' } } };
  const coachShot = attachCoach({ sendShot() {} }, config, (m) => logs.push(m), { user: 'Bob', rootDir, now: () => at });
  await coachShot(shot);
  await coachShot({ ...shot, shotId: 42 });

  const dir = path.join(rootDir, 'Bob', 'session-2026-12-06_14-03-22');
  const saved = readJson(path.join(dir, 'shot-002.json'));
  assert.equal(saved.shotNumber, 2);
  assert.equal(saved.shot.shotId, 42);
  assert.deepEqual(saved.player, { handedness: 'right', club: '7-iron' });
  assert.deepEqual(saved.goal, { type: 'direction' });
  assert.equal(saved.feedback.feedbackType, 'explain');
  assert.match(saved.feedback.message, /\S/);
  assert.ok(logs.includes(`User testing: saving every shot to ${dir}`));
  assert.ok(logs.includes(`Saved shot 2 of the session: ${path.join(dir, 'shot-002.json')}`));
});
