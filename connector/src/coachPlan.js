// What Chip says about each shot, worked out the way a range coach works, with every word taken from
// coaching/iron-coaching.json. A shot that meets the goal gets praise, crediting the fix that is working. A miss gets
// its name, why it happened and one fix with a next-swing cue. If the same miss repeats, Chip explains the idea behind
// the fix, then moves to the next fix in that miss's ladder. Each line has a few phrasings, used in turn.
import { COACHING, fill, sidesFor } from './coaching.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const side = (v) => (v > 0 ? 'right' : 'left');
const deg = (v) => {
  const n = Math.round(Math.abs(v));
  return `${n} degree${n === 1 ? '' : 's'}`;
};
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}°`;

// The numbers behind the call, for the speech bubble.
function evidence({ shot, derived }, reading, focus) {
  const { ball, club } = shot;
  const parts = [];
  if (focus === 'contact') {
    if (num(ball.launchAngleDeg)) parts.push(`Launch ${ball.launchAngleDeg.toFixed(1)}°`);
    if (num(derived.smashFactor)) parts.push(`smash ${derived.smashFactor.toFixed(2)} (solid ≈ ${reading.contact.typicalSmash.toFixed(2)})`);
    return parts.join(' · ');
  }
  const d = ball.launchDirectionDeg;
  if (num(d)) parts.push(reading.start === 'onLine' ? 'Start on line' : `Start ${Math.abs(d).toFixed(1)}° ${side(d)}`);
  if (focus === 'start line' && num(club.faceAngleDeg)) parts.push(`face ${Math.abs(club.faceAngleDeg).toFixed(1)}° ${side(club.faceAngleDeg)}`);
  if (focus === 'path' && num(club.pathAngleDeg)) parts.push(`path ${Math.abs(club.pathAngleDeg).toFixed(1)}° ${side(club.pathAngleDeg)}`);
  if (num(derived.faceToPathDeg)) parts.push(`face-to-path ${signed(derived.faceToPathDeg)}`);
  else if (num(ball.sidespinRpm)) parts.push(`sidespin ${Math.round(ball.sidespinRpm)} rpm`);
  return parts.join(' · ');
}

// Keeps the fix in progress and the good-shot streak across shots, like a coach standing at the range.
// goalKey: direction, straight, draw, fade, hook or slice.
export function createPlanner(player = {}, goalKey = 'direction', lib = COACHING) {
  const sides = sidesFor(player);
  const { masteredAfter, explainOnMiss, switchOnMiss, selfAssess } = lib.progression;
  const goal = lib.goals[goalKey];
  const turns = new Map(); // phrasing rotation, per line
  const taught = new Set();
  let fix = null; // { ladder, step, misses }
  let goodStreak = 0;
  let lastType = null;
  let shots = 0;

  // The next phrasing of a line, in turn, so Chip doesn't repeat himself word for word.
  const pick = (key, phrasings) => {
    const n = turns.get(key) ?? 0;
    turns.set(key, n + 1);
    return phrasings[n % phrasings.length];
  };

  return function plan(facts, reading) {
    shots += 1;
    const { club, ball } = facts.shot;
    const outcome = lib.outcomes[reading.outcomeKey];
    const vars = {
      ...sides, masteredAfter, shotName: outcome.shotName, called: outcome.called,
      start: num(ball.launchDirectionDeg) ? deg(ball.launchDirectionDeg) : null,
      ftp: num(facts.derived.faceToPathDeg) ? deg(facts.derived.faceToPathDeg) : null,
      path: num(club.pathAngleDeg) ? deg(club.pathAngleDeg) : null,
    };
    vars.flight = fill(outcome.flight, vars);
    const say = (...parts) => parts.map(([key, phrasings, extra]) => fill(pick(key, phrasings), { ...vars, ...extra })).join(' ');
    const fixAt = (f) => (f ? lib.fixes[lib.ladders[f.ladder][f.step]] : null);
    const cueOf = (step) => (step ? fill(step.cue, vars) : null);
    const base = { shotName: outcome.shotName, goalMet: reading.goalMet };

    if (reading.goalMet === null) {
      lastType = 'observe';
      const current = fixAt(fix);
      return { ...base, feedbackType: 'observe', focus: '', cue: cueOf(current), workingOn: current?.label ?? null,
        mastered: null, askSelfAssess: false, mood: 'encourage', evidence: evidence(facts, reading, null),
        message: say([`observe.${reading.observeReason}`, lib.lines.observe[reading.observeReason]]) };
    }

    if (reading.goalMet) {
      goodStreak += 1;
      const current = fixAt(fix);
      const label = current?.label ?? null;
      const mastered = fix && goodStreak >= masteredAfter;
      if (mastered) fix = null;
      const feedbackType = !mastered && goodStreak >= masteredAfter ? 'quiet' : 'praise';
      const askSelfAssess = feedbackType === 'praise' && goodStreak >= selfAssess.minStreak && shots % selfAssess.everyNthShot === 0;
      lastType = feedbackType;
      let message;
      if (feedbackType === 'quiet') message = say(['quiet', lib.lines.quiet]);
      else if (askSelfAssess) message = say(['selfAssess', lib.lines.selfAssess]);
      else if (mastered) message = say([`praise.${goalKey}`, goal.praise], ['mastered', lib.lines.mastered, { label }]);
      else if (current) {
        message = say([`praise.${goalKey}`, goal.praise], ['credit', lib.lines.credit, { label }], [`cueLine.${current.label}`, current.cueLine]);
      } else message = say([`praise.${goalKey}`, goal.praise]);
      return { ...base, feedbackType, focus: '', cue: fix ? cueOf(current) : null, workingOn: label,
        mastered: mastered ? `${label} has done its job: ${masteredAfter} good ones in a row` : null,
        askSelfAssess, mood: 'cheer', evidence: evidence(facts, reading, null), message };
    }

    goodStreak = 0;
    const miss = lib.misses[reading.missId];
    const slipped = ['praise', 'quiet'].includes(lastType) && fix?.ladder === miss.ladder;
    if (fix?.ladder !== miss.ladder) fix = { ladder: miss.ladder, step: 0, misses: 0 };
    fix.misses += 1;

    let feedbackType;
    if (slipped) feedbackType = 'remind';
    else if (fix.misses === 1) feedbackType = 'coach';
    else if (fix.misses === explainOnMiss && !taught.has(miss.concept)) feedbackType = 'explain';
    else if (fix.misses >= switchOnMiss && fix.step < lib.ladders[fix.ladder].length - 1) {
      fix.step += 1;
      fix.misses = 1;
      feedbackType = 'switch';
    } else feedbackType = 'stay';
    if (feedbackType === 'explain') taught.add(miss.concept);
    lastType = feedbackType;

    const step = fixAt(fix);
    const fixId = lib.ladders[fix.ladder][fix.step];
    const label = { label: step.label };
    const parts = {
      coach: [['coach', lib.lines.coach], [`cause.${reading.missId}`, miss.cause], [`say.${fixId}`, step.say]],
      explain: [['explain', lib.lines.explain], [`concept.${miss.concept}`, lib.concepts[miss.concept]], [`say.${fixId}`, step.say]],
      switch: [['switch', lib.lines.switch], [`say.${fixId}`, step.say]],
      stay: [['stay', lib.lines.stay, label], [`cueLine.${fixId}`, step.cueLine]],
      remind: [['remind', lib.lines.remind], [`cueLine.${fixId}`, step.cueLine]],
    }[feedbackType];
    return {
      ...base, feedbackType, focus: miss.focus, cue: cueOf(step), workingOn: step.label, mastered: null,
      askSelfAssess: false, mood: 'encourage', evidence: evidence(facts, reading, miss.focus), message: say(...parts),
    };
  };
}
