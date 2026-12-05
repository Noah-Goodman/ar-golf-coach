import test from 'node:test';
import assert from 'node:assert/strict';
import { clubType, readShot, shotFacts } from '../src/shotReading.js';

// ball: launch direction, sidespin; club: face, path. Other values are a solid 7-iron.
function read({ dir, side = null, face = null, path = null, launch = 16, ballMph = 120, clubMph = 90, club = '7-iron' },
  player = { handedness: 'right' }, goal = { type: 'direction' }) {
  const s = {
    shotId: 1, clubName: club,
    ball: { speedMph: ballMph, launchAngleDeg: launch, launchDirectionDeg: dir, sidespinRpm: side },
    club: { speedMph: clubMph, faceAngleDeg: face, pathAngleDeg: path },
  };
  return readShot(shotFacts(s), player, goal);
}
const shape = (targetShape) => ({ type: 'shape', targetShape });
const LEFTY = { handedness: 'left' };

test('club names map to club types', () => {
  assert.equal(clubType('Driver'), 'driver');
  assert.equal(clubType('3 wood'), 'wood');
  assert.equal(clubType('PW'), 'wedge');
  assert.equal(clubType('7-iron'), 'iron');
  assert.equal(clubType(''), 'iron');
});

test('start and curve make the outcome; the shot name comes from the coaching file', () => {
  const cases = [
    [{ dir: 0.3, face: 0.2, path: 0 }, 'onLine/none', 'straight'],
    [{ dir: 1.5, face: 1, path: 4.5 }, 'onLine/draw', 'draw'],
    [{ dir: -1.5, face: 0.5, path: -2.5 }, 'onLine/fade', 'fade'],
    [{ dir: -1, face: 1, path: -7 }, 'onLine/slice', 'slice'],
    [{ dir: -3.2, face: -3, path: -2 }, 'pull/none', 'pull'],
    [{ dir: 4.5, face: 6, path: -2 }, 'push/slice', 'push slice'],
    [{ dir: -5, face: -8, path: 0.5 }, 'pull/hook', 'pull hook'],
    [{ dir: 4, face: 3, path: 6 }, 'push/draw', 'draw'],
  ];
  for (const [s, outcome, name] of cases) assert.deepEqual([read(s).outcomeKey, read(s).shotName], [outcome, name]);
});

test('left-handed shots are mirrored: a lefty draw curves right and a lefty push starts left', () => {
  assert.equal(read({ dir: -1.5, face: -1, path: -4 }, LEFTY).outcomeKey, 'onLine/draw');
  assert.equal(read({ dir: 1, face: 1, path: 4 }, LEFTY).outcomeKey, 'onLine/fade');
  assert.equal(read({ dir: -3, face: -3, path: -3 }, LEFTY).outcomeKey, 'push/none');
});

test('the path is classed for the golfer\'s hand, and unmeasured without face and path', () => {
  assert.equal(read({ dir: 0, face: 1, path: -7 }).pathClass, 'outToIn');
  assert.equal(read({ dir: 0, face: 1, path: -2 }).pathClass, 'slightOutToIn');
  assert.equal(read({ dir: 0, face: 1, path: 0.5 }).pathClass, 'square');
  assert.equal(read({ dir: 0, face: 1, path: 2 }).pathClass, 'slightInToOut');
  assert.equal(read({ dir: 0, face: 1, path: 7 }).pathClass, 'inToOut');
  assert.equal(read({ dir: 0, face: 1, path: 7 }, LEFTY).pathClass, 'outToIn');
  assert.equal(read({ dir: 0, side: 500 }).pathClass, 'unmeasured');
});

test('without face and path the curve comes from sidespin', () => {
  assert.equal(read({ dir: 0.5, side: -50 }).curve, 'none');
  assert.equal(read({ dir: 0.5, side: 600 }).curve, 'fade');
  assert.equal(read({ dir: 0.5, side: -1500 }).curve, 'hook');
  assert.equal(read({ dir: 0.5 }).curve, 'unknown');
});

test('a topped shot fails any goal and names the topped miss', () => {
  for (const goal of [{ type: 'direction' }, shape('straight'), shape('slice')]) {
    const r = read({ dir: 1, face: 1, path: 0.5, launch: 4, ballMph: 70, clubMph: 85 }, undefined, goal);
    assert.deepEqual([r.outcomeKey, r.shotName, r.goalMet, r.missId], ['topped', 'topped', false, 'topped']);
  }
});

test('direction goal: on line without a big curve is met; a big curve is the face or the path', () => {
  assert.equal(read({ dir: 1.5, face: 1, path: 4.5 }).goalMet, true);
  assert.deepEqual([read({ dir: -3.2, face: -3, path: -2 }).goalMet, read({ dir: -3.2, face: -3, path: -2 }).missId], [false, 'pull']);
  assert.equal(read({ dir: -1, face: 1, path: -7 }).missId, 'outToInPath'); // path well left: the path is the fix
  assert.equal(read({ dir: 4.5, face: 6, path: -2 }).missId, 'openFace'); // path nearly fine: the face
  assert.equal(read({ dir: 4.5, face: 12, path: 5 }).missId, 'openFace'); // path already far right: never swing further right
  assert.equal(read({ dir: 0, side: 1500 }).missId, 'openFaceSpin');
});

test('straight goal: any curve is a miss, and a straight push is a start-line miss', () => {
  assert.equal(read({ dir: 1, face: -1, path: 2.5 }, undefined, shape('straight')).missId, 'closedFace');
  assert.equal(read({ dir: 1.5, face: 1, path: 4.5 }, undefined, shape('straight')).missId, 'inToOutPath');
  assert.equal(read({ dir: 3, face: 3, path: 3 }, undefined, shape('straight')).missId, 'push');
  assert.equal(read({ dir: 0.3, face: 0.2, path: 0 }, undefined, shape('straight')).goalMet, true);
});

test('shape goals: the named shape is met; misses depend on what the path did', () => {
  assert.equal(read({ dir: 1.5, face: 1, path: 4.5 }, undefined, shape('draw')).goalMet, true);
  assert.equal(read({ dir: -2.5, face: 0.5, path: -6.5 }, undefined, shape('slice')).goalMet, true);
  assert.equal(read({ dir: 2, face: 1, path: 4 }, undefined, shape('fade')).missId, 'fadePathInToOut');
  assert.equal(read({ dir: 0, face: 0.5, path: 0.2 }, undefined, shape('fade')).missId, 'fadePathSquare');
  assert.equal(read({ dir: 0, face: -2, path: -2.5 }, undefined, shape('fade')).missId, 'fadeFaceMatched');
  assert.equal(read({ dir: 0, face: -5, path: -2.5 }, undefined, shape('fade')).missId, 'fadeFaceClosed');
  assert.equal(read({ dir: 0.5, side: -50 }, undefined, shape('fade')).missId, 'fadeNoCurve');
  assert.equal(read({ dir: 0.5, side: -500 }, undefined, shape('fade')).missId, 'fadeWrongWay');
  assert.equal(read({ dir: 0, face: -2, path: 5 }, undefined, shape('draw')).missId, 'drawTooMuch');
  assert.equal(read({ dir: 0, face: 1, path: 4 }, undefined, shape('hook')).missId, 'hookTooLittle');
  const pullDraw = read({ dir: -3, face: -3, path: 0 }, undefined, shape('draw')); // draws, but starts left and keeps going
  assert.deepEqual([pullDraw.shotName, pullDraw.goalMet, pullDraw.missId], ['pull draw', false, 'pull']);
  assert.equal(read({ dir: -1.5, face: -1, path: -4 }, LEFTY, shape('draw')).goalMet, true);
});

test('missing data gives no verdict, with the reason', () => {
  assert.deepEqual([read({ dir: null, face: 1, path: 0 }).goalMet, read({ dir: null, face: 1, path: 0 }).observeReason], [null, 'noStart']);
  assert.equal(read({ dir: 0.5 }, undefined, shape('draw')).observeReason, 'noCurve');
  assert.equal(read({ dir: null }, undefined, shape('draw')).observeReason, 'noData');
});
