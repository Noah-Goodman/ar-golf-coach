import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyzer, priorities } from '../src/analyze.js';

const player = { handedness: 'right', club: 'driver', goal: 'Hit straighter drives that start on line' };
const shot = (start, face, path) => ({
  ball: { speedMph: 140, launchAngleDeg: 13, launchDirectionDeg: start },
  club: { speedMph: 97, faceAngleDeg: face, pathAngleDeg: path, attackAngleDeg: 1 },
});
const pull = () => shot(-4, -4, -4);
const good = () => shot(0, 0, 0);

test('the screenshot shot is a pull, and the first check is alignment', () => {
  const plan = createAnalyzer(player)({
    ball: { speedMph: 130.09, launchAngleDeg: 12.11, launchDirectionDeg: -2.9 },
    club: { speedMph: 97.18, faceAngleDeg: -2.99, pathAngleDeg: -4.29, attackAngleDeg: -0.44 },
  });
  assert.equal(plan.shotName, 'pull');
  assert.equal(plan.feedbackType, 'correct');
  assert.match(plan.check, /aiming left without realizing it/);
  assert.match(plan.outcome, /started about 3 degrees left and stayed there, so that's a pull/);
  assert.match(plan.cause, /clubface was pointing about 3 degrees left/);
});

test('goal sets the teaching order', () => {
  assert.equal(priorities('more distance')[0], 'contact');
  assert.equal(priorities('hit it higher')[0], 'launch');
  assert.equal(priorities('')[0], 'direction');
});

test('a coach moves to the next likely cause when a fix is not working', () => {
  const plan = createAnalyzer(player);
  assert.equal(plan(pull()).workingOn, 'alignment');
  const second = plan(pull());
  assert.equal(second.feedbackType, 'explain');
  assert.match(second.concept, /flashlight/);
  const third = plan(pull());
  assert.equal(third.feedbackType, 'nextFix');
  assert.equal(third.workingOn, 'ball position');
  assert.match(third.check, /inside your front heel/); // driver-specific advice
  assert.equal(plan(pull()).feedbackType, 'repeat');
  assert.equal(plan(pull()).workingOn, 'aim spot');
});

test('fixing it earns praise that credits the fix, then the coach fades out', () => {
  const plan = createAnalyzer(player);
  plan(pull());
  const fixed = plan(good());
  assert.equal(fixed.feedbackType, 'praise');
  assert.equal(fixed.workingOn, 'alignment');
  assert.equal(plan(good()).feedbackType, 'confirm');
  const done = plan(good());
  assert.equal(done.focus, null);
  assert.match(done.mastered, /direction is fixed/);
  assert.equal(plan(good()).feedbackType, 'quiet');
});

test('a slip after praise gets a reminder; a new miss gets a fresh correction', () => {
  const plan = createAnalyzer(player);
  plan(pull());
  plan(good());
  assert.equal(plan(pull()).feedbackType, 'remind');
  const slice = plan(shot(1, 4, -4));
  assert.equal(slice.feedbackType, 'correct');
  assert.equal(slice.shotName, 'slice');
});

test('slice: across-the-ball path gets the path fix, good path gets the grip check', () => {
  const overTheTop = createAnalyzer(player)(shot(-1, 3, -4));
  assert.match(overTheTop.check, /club comes across the ball from the outside/);
  assert.match(overTheTop.cue, /^swing out toward right field/);
  const openFace = createAnalyzer(player)(shot(1.5, 4.5, 0));
  assert.equal(openFace.shotName, 'fade');
  assert.match(openFace.check, /two or three knuckles/);
});

test('left-handers get the mirrored shot names', () => {
  const plan = createAnalyzer({ ...player, handedness: 'left' })(shot(4, 4, 4));
  assert.equal(plan.shotName, 'pull');
  assert.match(plan.check, /aiming right/);
});

test('missing club data skips the club checks instead of inventing them', () => {
  const plan = createAnalyzer(player)({ ball: { speedMph: 140, launchAngleDeg: 13, launchDirectionDeg: 0 }, club: {} });
  assert.equal(plan.focus, null);
});

test('a small fade that starts on line is a good shot', () => {
  assert.equal(createAnalyzer(player)(shot(0.5, 1.5, -1)).feedbackType, 'praise');
});

test('each new miss pattern gets its own explanation', () => {
  const plan = createAnalyzer(player);
  plan(pull());
  assert.equal(plan(pull()).feedbackType, 'explain');
  plan(shot(-1, 4, -4));
  assert.equal(plan(shot(-1, 4, -4)).feedbackType, 'explain');
});

test('a draw that starts on line and bends back to the target is a good shot', () => {
  const plan = createAnalyzer(player)(shot(1.5, -1, 2.5));
  assert.equal(plan.feedbackType, 'praise');
  assert.equal(plan.shotName, 'draw');
});

test('the shot\'s own club sets the targets: a solid 7-iron is not a driver mishit', () => {
  const sevenIron = { ...shot(0.3, 0.2, 0), clubName: '7-iron' };
  sevenIron.ball.speedMph = 120; sevenIron.club.speedMph = 90; sevenIron.ball.launchAngleDeg = 16.3;
  const plan = createAnalyzer(player)(sevenIron);
  assert.equal(plan.feedbackType, 'praise');
});

test('a very low, slow shot is named as topped and gets the stay-down fix', () => {
  const topped = { clubName: '7-iron', ball: { speedMph: 70, launchAngleDeg: 4, launchDirectionDeg: 1 }, club: { speedMph: 85, faceAngleDeg: 1, pathAngleDeg: 0.5, attackAngleDeg: 3 } };
  const plan = createAnalyzer(player)(topped);
  assert.equal(plan.shotName, 'topped shot');
  assert.equal(plan.cue, 'brush the grass just after the ball');
});

test('praise after a fix does not repeat the corrective cue', () => {
  const plan = createAnalyzer(player);
  plan(shot(1, 4.5, 0));
  const praise = plan(shot(1.5, -1, 2.5));
  assert.equal(praise.feedbackType, 'praise');
  assert.equal(praise.cue, null);
});
