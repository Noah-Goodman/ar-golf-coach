import test from 'node:test';
import assert from 'node:assert/strict';
import { readShot, shotFacts } from '../src/shotReading.js';
import { createPlanner } from '../src/coachPlan.js';

const RH = { handedness: 'right' };
const LH = { handedness: 'left' };
const shapeGoal = (targetShape) => ({ type: 'shape', targetShape });

// dir: launch direction; face, path: club angles; side: sidespin. A solid 7-iron unless overridden.
function shot({ dir, face = null, path = null, side = null, launch = 16, ballMph = 120, clubMph = 90, club = '7-iron' }) {
  return {
    shotId: 1, clubName: club,
    ball: { speedMph: ballMph, launchAngleDeg: launch, launchDirectionDeg: dir, sidespinRpm: side },
    club: face === null ? {} : { speedMph: clubMph, faceAngleDeg: face, pathAngleDeg: path },
  };
}
// A planner that takes shot options and returns its plan.
function coachFor(player = RH, goal = { type: 'direction' }) {
  const plan = createPlanner(player, goal.type === 'shape' ? goal.targetShape : 'direction');
  return (s) => {
    const facts = shotFacts(shot(s));
    return plan(facts, readShot(facts, player, goal));
  };
}
const PULL = { dir: -3.2, face: -3, path: -2 };
const STRAIGHT = { dir: 0.3, face: 0.2, path: 0 };
const PATH_SLICE = { dir: -1, face: 1, path: -7 }; // path well left: out-to-in
const FACE_SLICE = { dir: 4.5, face: 6, path: -2 };
const TOPPED = { dir: 1, face: 1, path: 0.5, launch: 4, ballMph: 70, clubMph: 85 };

test('a first miss is coached: the shot, why, and one fix ending on its cue', () => {
  const p = coachFor()(PULL);
  assert.deepEqual([p.feedbackType, p.shotName, p.focus, p.workingOn, p.mood], ['coach', 'pull', 'start line', 'alignment check', 'encourage']);
  assert.equal(p.message, 'A pull: it started left and flew straight. It started 3 degrees left: the clubface pointed left at impact. '
    + 'Lay a club along your toes, aimed at the target, toes parallel to it.');
  assert.equal(p.cue, 'toes parallel to the club');
  assert.match(p.evidence, /Start 3.2° left · face 3.0° left/);
});

test('the same miss is explained, then the next fix is tried; phrasings take turns', () => {
  const next = coachFor();
  next(PULL);
  const second = next(PULL);
  assert.equal(second.feedbackType, 'explain');
  assert.match(second.message, /^Another pull\. The ball starts close to where the clubface points/);
  const third = next(PULL);
  assert.deepEqual([third.feedbackType, third.workingOn, third.cue], ['switch', 'aim spot', 'start it over the spot']);
  assert.match(third.message, /^Still a pull, so let's try something new\. Pick a spot/);
  assert.equal(next(PULL).feedbackType, 'stay'); // the idea was taught already
  const fifth = next(PULL);
  assert.equal(fifth.feedbackType, 'switch');
  assert.match(fifth.message, /^That fix hasn't taken yet/); // the second switch phrasing
});

test('a good shot is praised and credits the fix; three in a row drops it', () => {
  const next = coachFor();
  next(PULL);
  const good = next(STRAIGHT);
  assert.deepEqual([good.feedbackType, good.workingOn, good.mood, good.cue], ['praise', 'alignment check', 'cheer', 'toes parallel to the club']);
  assert.equal(good.message, 'Good one. It started on line and flew straight. The alignment check is helping. Toes parallel to the club.');
  const asks = next(STRAIGHT); // second good shot on the third shot: ask before telling
  assert.equal(asks.askSelfAssess, true);
  assert.match(asks.message, /^Before you look/);
  const third = next(STRAIGHT);
  assert.match(third.mastered, /alignment check has done its job/);
  assert.match(third.message, /3 in a row, so we can put the alignment check away\.$|3 good ones in a row/);
  const fourth = next(STRAIGHT);
  assert.deepEqual([fourth.feedbackType, fourth.workingOn, fourth.cue], ['quiet', null, null]);
});

test('slipping back after a good shot is a reminder with the cue, not a new fix', () => {
  const next = coachFor();
  next(PULL);
  next(STRAIGHT);
  const p = next(PULL);
  assert.equal(p.feedbackType, 'remind');
  assert.equal(p.message, 'That one slipped back to a pull. Toes parallel to the club.');
});

test('a slice with the path well left gets path fixes; with a usable path, face fixes', () => {
  const pathSlice = coachFor()(PATH_SLICE);
  assert.equal(pathSlice.focus, 'path');
  assert.match(pathSlice.message, /Your path went 7 degrees left, out-to-in/);
  assert.equal(pathSlice.cue, 'swing out to the right');
  const faceSlice = coachFor()(FACE_SLICE);
  assert.deepEqual([faceSlice.shotName, faceSlice.focus, faceSlice.cue], ['push slice', 'face', 'face first, then grip']);
  assert.match(faceSlice.message, /The clubface was 8 degrees open to your swing path\./);
});

test('a topped iron is coached on contact', () => {
  const p = coachFor()(TOPPED);
  assert.deepEqual([p.shotName, p.focus, p.cue], ['topped', 'contact', 'chest over the ball']);
  assert.match(p.evidence, /Launch 4.0° · smash 0.82/);
});

test('fade goal: a draw gets the fade setup, with the right sides', () => {
  const p = coachFor(RH, shapeGoal('fade'))({ dir: 2, face: 1, path: 4 });
  assert.deepEqual([p.shotName, p.feedbackType, p.focus, p.cue], ['draw', 'coach', 'path', 'swing along your toe line']);
  assert.match(p.message, /A fade needs a path out to the left, not 4 degrees right\. Aim your feet a little left/);
});

test('left-handed lines use mirrored sides', () => {
  const p = coachFor(LH, shapeGoal('draw'))({ dir: 1, face: -1, path: 3 }); // lefty: curves left = fade; path right = out-to-in
  assert.equal(p.shotName, 'fade');
  assert.match(p.message, /A draw needs a path out to the left, not 3 degrees right\. Aim your feet a little left/);
  assert.equal(p.cue, 'swing out to the left');
});

test('a shot the app cannot judge is observed, with no fix', () => {
  const p = coachFor(RH, shapeGoal('draw'))({ dir: 0.5 });
  assert.deepEqual([p.feedbackType, p.goalMet], ['observe', null]);
  assert.equal(p.message, "It started on line, but I couldn't read the curve. Hit another.");
});

test('every line is the same for the same shots: no randomness', () => {
  const run = () => { const next = coachFor(RH, shapeGoal('hook')); return [PULL, STRAIGHT, PATH_SLICE, TOPPED, PULL].map((s) => next(s).message); };
  assert.deepEqual(run(), run());
});
