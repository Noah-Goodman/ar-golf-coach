// What a shot did, worked out the same way every time: where it started, how it curved, which part of the swing
// caused it, and what coaching/iron-coaching.json says about that shot for the golfer's goal. The thresholds come
// from that file too.
import { COACHING, sidesFor } from './coaching.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const orNull = (v) => (num(v) ? v : null);
const side = (v) => (!num(v) ? null : v > 0 ? 'right' : v < 0 ? 'left' : 'center');
const round = (v, places) => Number(v.toFixed(places));

export function clubType(name = '') {
  const n = String(name).toLowerCase();
  if (n.includes('driver')) return 'driver';
  if (n.includes('wood')) return 'wood';
  if (n.includes('hybrid')) return 'hybrid';
  if (/wedge|\bpw\b|\bsw\b|\bgw\b|\blw\b/.test(n)) return 'wedge';
  return 'iron';
}

// The goal's key in the coaching file: direction, or the shape (straight, draw, fade, hook, slice).
export const goalKey = (goal) => (goal.type === 'shape' ? goal.targetShape : 'direction');

// The shot with null for anything the R10 didn't measure, plus the values the app works out for it.
export function shotFacts(shot) {
  const b = shot.ball ?? {};
  const c = shot.club ?? {};
  const ball = {
    speedMph: orNull(b.speedMph), launchAngleDeg: orNull(b.launchAngleDeg), launchDirectionDeg: orNull(b.launchDirectionDeg),
    backspinRpm: orNull(b.backspinRpm), sidespinRpm: orNull(b.sidespinRpm),
    spinMeasured: typeof b.spinMeasured === 'boolean' ? b.spinMeasured : null,
  };
  const club = {
    speedMph: orNull(c.speedMph), faceAngleDeg: orNull(c.faceAngleDeg),
    pathAngleDeg: orNull(c.pathAngleDeg), attackAngleDeg: orNull(c.attackAngleDeg),
  };
  const faceToPathDeg = num(club.faceAngleDeg) && num(club.pathAngleDeg) ? round(club.faceAngleDeg - club.pathAngleDeg, 1) : null;
  return {
    shot: { shotId: shot.shotId ?? null, ...(shot.clubName ? { clubName: shot.clubName } : {}), ball, club },
    derived: {
      faceToPathDeg,
      smashFactor: num(ball.speedMph) && club.speedMph > 0 ? round(ball.speedMph / club.speedMph, 2) : null,
    },
  };
}

// Curve from face-to-path when the club was measured, else from sidespin: none, draw, hook, fade, slice or unknown.
function curveOf(faceToPathDeg, sidespinRpm, sides, t) {
  let value;
  let gentle;
  let big;
  if (num(faceToPathDeg)) [value, gentle, big] = [faceToPathDeg, t.faceToPath.gentleDeg, t.faceToPath.bigDeg];
  else if (num(sidespinRpm)) [value, gentle, big] = [sidespinRpm, t.sidespin.gentleRpm, t.sidespin.bigRpm];
  else return 'unknown';
  const a = Math.abs(value);
  if (a < gentle) return 'none';
  const drawWay = side(value) === sides.drawSide;
  return a > big ? (drawWay ? 'hook' : 'slice') : (drawWay ? 'draw' : 'fade');
}

// The swing path for the golfer's hand. Out-to-in points to the draw side, in-to-out to the fade side.
// Unmeasured unless face and path both were, since the advice for a path class leans on the face-to-path as well.
function pathClassOf(club, faceToPathDeg, sides, t) {
  if (!num(faceToPathDeg)) return 'unmeasured';
  const p = club.pathAngleDeg;
  const a = Math.abs(p);
  if (a < t.path.squareDeg) return 'square';
  const outToIn = side(p) === sides.drawSide;
  if (a > t.path.wellOffDeg) return outToIn ? 'outToIn' : 'inToOut';
  return outToIn ? 'slightOutToIn' : 'slightInToOut';
}

// facts: from shotFacts. player: { handedness, club }. goal: a normalized coach.goal.
export function readShot({ shot, derived }, player = {}, goal = { type: 'direction' }, lib = COACHING) {
  const t = lib.thresholds;
  const { ball, club } = shot;
  const sides = sidesFor(player);

  const d = ball.launchDirectionDeg;
  const start = !num(d) ? 'unknown' : Math.abs(d) <= t.onLineDeg ? 'onLine' : side(d) === sides.fadeSide ? 'push' : 'pull';
  const curve = curveOf(derived.faceToPathDeg, ball.sidespinRpm, sides, t);
  const pathClass = pathClassOf(club, derived.faceToPathDeg, sides, t);

  // Every club is read as an iron: the coaching file only has iron advice so far.
  const l = ball.launchAngleDeg;
  const smash = derived.smashFactor;
  const [lo, hi] = t.iron.launchWindowDeg;
  const contact = {
    club: shot.clubName ?? player.club ?? 'iron',
    smashFactor: smash,
    typicalSmash: t.iron.typicalSmash,
    launch: num(l) ? (l < lo ? 'low' : l > hi ? 'high' : 'in window') : null,
    // Very low launch plus a big loss of speed: the classic thin or topped strike. Low launch alone isn't one.
    topped: num(l) && num(smash) && l < lo - t.topped.degBelowLaunchWindow && smash < t.iron.typicalSmash - t.topped.belowTypicalSmash,
  };

  const outcomeKey = contact.topped ? 'topped' : `${start}/${curve}`;
  const outcome = lib.outcomes[outcomeKey];
  const variation = lib.goals[goalKey(goal)].variations[outcomeKey];
  const missId = variation.result !== 'miss' ? null : typeof variation.miss === 'string' ? variation.miss : variation.miss[pathClass];

  return {
    start, curve, pathClass, outcomeKey,
    shotName: outcome.shotName,
    goalMet: variation.result === 'met' ? true : variation.result === 'miss' ? false : null,
    missId,
    observeReason: variation.result === 'observe' ? variation.reason : null,
    contact,
  };
}
