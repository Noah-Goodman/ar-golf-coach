// Turns each shot into a coaching plan, the way a range coach works: name the shot, say why it happened,
// check the most likely cause, say what to do on the next swing, and move to the next likely cause or a drill if it doesn't help.
// Chip can't see the golfer, so body and setup causes are things to check, never claims.

const CLUBS = {
  driver: { smash: 1.44, launch: [10, 16] },
  wood: { smash: 1.42, launch: [10, 16] },
  hybrid: { smash: 1.38, launch: [11, 17] },
  iron: { smash: 1.32, launch: [14, 22] },
  wedge: { smash: 1.2, launch: [24, 34] },
};

const ON_LINE = 2; // degrees of start direction
const STRAIGHT = 3; // degrees of face-to-path; a small fade or draw that starts on line is a good shot
const ACROSS = 3; // degrees of path before the path is the fix rather than the face

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const deg = (v) => `${Math.round(Math.abs(v))} degree${Math.round(Math.abs(v)) === 1 ? '' : 's'}`;
const side = (v) => (v > 0 ? 'right' : 'left');
const other = (s) => (s === 'right' ? 'left' : 'right');

function clubType(name = '') {
  const n = name.toLowerCase();
  if (n.includes('driver')) return 'driver';
  if (n.includes('wood')) return 'wood';
  if (n.includes('hybrid')) return 'hybrid';
  if (/wedge|pw|sw|gw|lw/.test(n)) return 'wedge';
  return 'iron';
}

// Coaching points in teaching order for each kind of goal.
export function priorities(goal = '') {
  const g = goal.toLowerCase();
  if (/distance|far|long|speed|power/.test(g)) return ['contact', 'launch', 'direction'];
  if (/height|high|low|launch|trajectory/.test(g)) return ['launch', 'contact', 'direction'];
  return ['direction', 'contact', 'launch'];
}

// What a coach tries, in order, for each pattern, in a coach's own words. label is what Chip credits when it works.
// check: the one thing to look at or try; next: what to do on the next swing.
// t: { miss, curve, path } are world sides; driver is true for a driver or wood.
const SPOT = 'pick a spot a foot in front of the ball and start it right over that spot';
const TEE_GAME = { label: 'aim spot', check: 'Let\'s make a game of it: stick a tee in the ground a foot in front of the ball, right on your target line, and see if you can start five in a row over it.', next: 'start it right over that tee' };

const FIXES = {
  pull: (t) => [
    { label: 'alignment', check: `A lot of the time that comes from aiming ${t.miss} without realizing it. Lay a club on the ground along your toes and make sure it points right at the target.`, next: SPOT },
    { label: 'ball position', check: `Your aim looks fine, so let's look at ball position. If the ball is too far forward, the club is already swinging ${t.miss} by the time it gets there. ${t.driver ? 'Keep it just inside your front heel.' : 'Move it back about a ball-width.'}`, next: SPOT },
    TEE_GAME,
  ],
  push: (t) => [
    { label: 'alignment', check: `A lot of the time that comes from aiming ${t.miss} without realizing it. Lay a club on the ground along your toes and make sure it points right at the target.`, next: 'swing all the way through and finish with your belt buckle facing the target' },
    { label: 'ball position', check: `Your aim looks fine, so let's look at ball position. If the ball is too far back, you catch it before the club has come back around to the target. ${t.driver ? 'Play it off your front heel.' : 'Move it forward about a ball-width.'}`, next: 'swing all the way through and finish with your belt buckle facing the target' },
    TEE_GAME,
  ],
  outToIn: (t) => [
    { label: 'setup', check: `That's the classic slice swing, where the club comes across the ball from the outside. First, make sure your shoulders and feet aren't aimed ${t.path} of the target.`, next: `swing out toward ${t.curve} field, like you're trying to start it a little ${t.curve}` },
    { label: 'headcover drill', check: 'Let\'s try a drill. Set a headcover just outside the ball and a few inches behind it, and swing without hitting it. That makes the club come from the inside.', next: `swing out toward ${t.curve} field and miss the headcover` },
    { label: 'grip', check: 'Let\'s check your grip. Look down at your front hand; you want to see two or three knuckles. If you only see one, the face stays open and you end up swinging across it to make up for it.', next: `swing out toward ${t.curve} field` },
  ],
  openFace: () => [
    { label: 'grip', check: 'Your swing path was actually good, so this one is all clubface: it was still open when it got to the ball. Look down at your front hand; you want to see two or three knuckles. Fewer than that and the face tends to stay open.', next: 'let the toe of the club turn over and pass the heel through the ball' },
    { label: 'toe-up drill', check: 'Let\'s do the toe-up drill: small hip-high swings where the toe of the club points at the sky on the way back and again on the way through. It teaches the face to square up on time.', next: 'toe up on the way back, toe up on the way through' },
  ],
  inToOut: (t) => [
    { label: 'setup', check: `The club is swinging too much from the inside, out to the ${t.path}. Make sure your feet and shoulders aren't aimed ${t.path} of the target.`, next: `swing through toward ${t.curve} field` },
    { label: 'headcover drill', check: 'Let\'s try a drill. Set a headcover just inside the ball and a few inches behind it, and swing without hitting it.', next: `swing through toward ${t.curve} field and miss the headcover` },
    { label: 'ball position', check: 'If the ball is sitting back in your stance, the club catches it while it is still swinging out. Move it forward about a ball-width.', next: `swing through toward ${t.curve} field` },
  ],
  closedFace: () => [
    { label: 'grip', check: 'Your path was fine, so it is the clubface shutting down too fast. Look at your front hand: if you can see four knuckles, the grip is too strong. Turn it until you see two or three.', next: 'hold the clubface looking at the target a little longer through the ball' },
    { label: 'hold-off finish', check: 'Try a few three-quarter swings where you finish with the clubface pointing up at the sky instead of rolled over.', next: 'finish with the clubface looking at the sky' },
  ],
  contact: (t) => [
    { label: 'smooth tempo', check: 'Let\'s find out where you are hitting it. Spray the clubface with foot powder or draw on it with a dry-erase marker, and look at the mark after the next one.', next: 'make a smooth, 80 percent swing and hold your finish' },
    { label: 'strike', check: `Check the mark: if it is out on the toe, stand a little closer; if it is in the heel, back up a touch.${t.driver ? ' If it is high or low on the face, adjust your tee height.' : ''}`, next: 'make a smooth, 80 percent swing and hold your finish' },
    { label: 'gate drill', check: 'Here\'s a good drill: put two tees just wider than the clubhead, one outside the toe and one inside the heel, and swing through without touching either.', next: 'swing right through the middle of the gate' },
  ],
  thin: () => [
    { label: 'staying down', check: 'Check the ball is in the middle of your stance, and keep your chest over the ball through impact instead of lifting up to see where it went.', next: 'brush the grass just after the ball' },
    { label: 'line drill', check: 'Try the line drill: draw a line on the mat, set the ball on it, and make the club touch down just after the line.', next: 'brush the grass just after the line' },
  ],
  lowDriver: () => [
    { label: 'tee height', check: 'Let\'s tee it up higher, so about half the ball sits above the top of the driver, and play it off your front heel.', next: 'sweep it off the tee instead of hitting down on it' },
    { label: 'setup tilt', check: 'At address, tilt so your back shoulder sits a little lower than your front one. That sets you up to catch it on the way up.', next: 'sweep it off the tee instead of hitting down on it' },
    { label: 'tee drill', check: 'Stick a second tee in the ground a few inches in front of the ball and try to clip it just after you hit the ball.', next: 'clip that second tee' },
  ],
  highDriver: () => [
    { label: 'tee height', check: 'Let\'s tee it a touch lower and make sure the ball is not sitting past your front heel.', next: 'swing level through the ball' },
    { label: 'strike', check: 'Draw on the face with a dry-erase marker. Hits low on the face add spin, and that is what makes it balloon.', next: 'swing level through the ball' },
  ],
  lowIron: () => [
    { label: 'ball position', check: 'Check that the ball is in the middle of your stance, not back by your back foot.', next: 'trust the loft and brush the grass just after the ball' },
    { label: 'line drill', check: 'Try the line drill: draw a line on the mat, set the ball on it, and make the club touch down just after the line.', next: 'brush the grass just after the line' },
  ],
  highIron: () => [
    { label: 'hands ahead', check: 'At address, set your hands just ahead of the ball so the shaft leans a little toward the target.', next: 'hit down and through and keep the finish a bit lower' },
    { label: 'ball position', check: 'If the ball is up by your front foot, move it back toward the middle of your stance.', next: 'hit down and through and keep the finish a bit lower' },
  ],
};

// Each check returns null when its data is missing, or { ok, pattern, ... } describing the shot.
const CHECKS = {
  direction({ ball, club }, player) {
    const d = ball.launchDirectionDeg;
    if (!num(d)) return null;
    const rh = player.handedness !== 'left';
    const { faceAngleDeg: face, pathAngleDeg: path } = club;
    const hasClub = num(face) && num(path);
    const ftp = hasClub ? face - path : 0;
    const startOk = Math.abs(d) <= ON_LINE;
    const curvesBack = startOk && Math.abs(ftp) <= 5 && Math.sign(ftp) !== Math.sign(d); // starts on line, bends toward the target
    const curveOk = Math.abs(ftp) <= STRAIGHT || curvesBack;
    const evidence = `Start ${Math.abs(d).toFixed(1)}° ${side(d)}` + (hasClub ? ` · face-to-path ${ftp > 0 ? '+' : '−'}${Math.abs(ftp).toFixed(1)}°` : '') + ` (target: within ±${ON_LINE}°)`;

    if (startOk && curveOk) {
      const shape = Math.abs(ftp) > 1 ? ((ftp > 0) === rh ? 'fade' : 'draw') : 'straight shot';
      const gentle = shape === 'straight shot' ? ' and flew straight' : ` with a gentle ${shape}`;
      return { ok: true, label: 'direction', evidence, shotName: shape, outcome: `the ball started on line${gentle}` };
    }

    if (!curveOk) {
      const openToPath = (ftp > 0) === rh;
      const big = Math.abs(ftp) > 5;
      const shape = openToPath ? (big ? 'slice' : 'fade') : (big ? 'hook' : 'draw');
      const across = Math.abs(path) > ACROSS && Math.sign(path) !== Math.sign(ftp);
      const pattern = openToPath ? (across ? 'outToIn' : 'openFace') : (across ? 'inToOut' : 'closedFace');
      const start = startOk ? 'started on line' : `started ${side(d)}`;
      return {
        ok: false, pattern, label: 'direction', evidence, shotName: shape,
        outcome: `it ${start} and curved ${side(ftp)}, so that's a ${shape}`,
        cause: across
          ? `your club was swinging about ${deg(path)} to the ${side(path)}, and the face was ${deg(ftp)} ${openToPath ? 'open' : 'closed'} to that swing, which puts ${side(ftp)} spin on the ball`
          : `the clubface was about ${deg(ftp)} ${openToPath ? 'open' : 'closed'} compared to the direction you were swinging, and that puts ${side(ftp)} spin on the ball`,
        sides: { miss: side(d), curve: side(ftp), path: side(path), shape },
        concept: 'think of the clubface as a steering wheel and your swing as the road; when the wheel is turned away from the road, the ball curves',
      };
    }

    const pull = (d < 0) === rh;
    return {
      ok: false, pattern: pull ? 'pull' : 'push', label: 'direction', evidence, shotName: pull ? 'pull' : 'push',
      outcome: `it started about ${deg(d)} ${side(d)} and stayed there, so that's a ${pull ? 'pull' : 'push'}`,
      cause: num(face)
        ? `your clubface was pointing about ${deg(face)} ${side(face)} when it hit the ball, and the ball starts where the face points`
        : `your clubface was pointing ${side(d)} when it hit the ball, and the ball starts where the face points`,
      sides: { miss: side(d), fix: other(side(d)) },
      concept: 'think of the clubface as a flashlight: wherever it is shining when you hit the ball is where the ball starts',
    };
  },

  contact({ ball, club }, player) {
    if (!num(ball.speedMph) || !num(club.speedMph) || club.speedMph <= 0) return null;
    const smash = ball.speedMph / club.speedMph;
    const type = clubType(player.club);
    const target = CLUBS[type].smash;
    // Very low launch plus a big loss of speed is the classic thin or topped shot.
    if (num(ball.launchAngleDeg) && ball.launchAngleDeg < CLUBS[type].launch[0] - 4 && smash < target - 0.15) {
      return {
        ok: false, pattern: 'thin', label: 'contact', shotName: 'topped shot',
        evidence: `Launch ${ball.launchAngleDeg.toFixed(1)}° · smash ${smash.toFixed(2)} (solid ≈ ${target.toFixed(2)})`,
        outcome: `it came off really low, at ${Math.round(ball.launchAngleDeg)} degrees, and lost a lot of speed, so that's a thin or topped shot`,
        cause: 'the club caught the top half of the ball instead of the back of it, so it got almost no loft and little speed',
        concept: 'you want the club to hit the ball first and then the grass, so the loft on the face can get it up in the air',
      };
    }
    return {
      ok: smash >= target - 0.05, pattern: 'contact', label: 'contact',
      evidence: `Smash ${smash.toFixed(2)} (solid ${player.club ?? 'contact'} ≈ ${target.toFixed(2)})`,
      outcome: `the ball came off at ${Math.round(ball.speedMph)} miles an hour from a ${Math.round(club.speedMph)} mile-an-hour swing`,
      cause: `a centered hit with a ${player.club ?? 'club like this'} sends the ball about ${target.toFixed(2)} times faster than the club, and this one was ${smash.toFixed(2)}, so some energy was lost, usually from missing the sweet spot`,
      concept: 'smash factor is how much of your swing speed actually makes it into the ball, and the sweet spot gives you the most',
    };
  },

  launch({ ball, club }, player) {
    const l = ball.launchAngleDeg;
    if (!num(l)) return null;
    const type = clubType(player.club);
    const [lo, hi] = CLUBS[type].launch;
    const low = l < lo;
    const wood = type === 'driver' || type === 'wood';
    return {
      ok: l >= lo && l <= hi, pattern: `${low ? 'low' : 'high'}${wood ? 'Driver' : 'Iron'}`, label: 'launch',
      evidence: `Launch ${l.toFixed(1)}° (${player.club ?? type} window ${lo}–${hi}°)`,
      outcome: `it came off ${low ? 'low' : 'high'}, at ${Math.round(l)} degrees`,
      cause: low && wood && num(club.attackAngleDeg) && club.attackAngleDeg < 0
        ? `you were hitting down on it by about ${deg(club.attackAngleDeg)}, and that takes loft off a driver`
        : 'how high it launches comes mostly from how much loft the clubface has when it hits the ball',
      concept: 'launch angle is how steeply the ball leaves the face, and the loft on the face at impact sets most of it',
    };
  },
};

// Keeps per-point state so feedback escalates when a fix doesn't help and fades when it does.
export function createAnalyzer(player = {}) {
  const order = priorities(player.goal);
  const history = Object.fromEntries(order.map((k) => [k, []])); // true = ok, newest last
  const state = {}; // per point: { pattern, step, missesOnStep, lastType }
  const taught = new Set();
  let shots = 0;
  let goodStreak = 0;
  let lastFocus = null;

  return function plan(shot) {
    shots += 1;
    const golfer = shot.clubName ? { ...player, club: shot.clubName } : player;
    const driver = ['driver', 'wood'].includes(clubType(golfer.club));
    const results = {};
    for (const key of order) {
      const r = CHECKS[key](shot, golfer);
      if (!r) continue;
      results[key] = r;
      history[key].push(r.ok);
      if (history[key].length > 5) history[key].shift();
    }
    goodStreak = Object.values(results).every((r) => r.ok) ? goodStreak + 1 : 0;

    // Work on the first point, in teaching order, that missed in the last 3 shots.
    const focus = order.find((k) => results[k] && history[k].slice(-3).includes(false));
    if (!focus) {
      const mastered = lastFocus;
      lastFocus = null;
      return {
        shot: shots, feedbackType: goodStreak >= 3 && !mastered ? 'quiet' : 'praise', focus: null, mood: 'cheer',
        club: golfer.club ?? null, shotName: Object.values(results)[0]?.shotName ?? null,
        mastered: mastered ? `${mastered} is fixed: three good ones in a row` : null,
        outcome: Object.values(results)[0]?.outcome ?? 'a good one', // praise the main thing, not every number
        evidence: Object.values(results)[0]?.evidence ?? '',
        askSelfAssess: goodStreak >= 2 && shots % 3 === 0,
      };
    }

    const r = results[focus];
    const s = (state[focus] ??= { pattern: null, step: 0, missesOnStep: 0, lastType: null });
    lastFocus = r.label;
    let feedbackType;

    if (r.ok) {
      feedbackType = history[focus].at(-2) === false ? 'praise' : 'confirm';
      s.missesOnStep = 0;
    } else {
      if (r.pattern !== s.pattern) Object.assign(s, { pattern: r.pattern, step: 0, missesOnStep: 0, lastType: null });
      s.missesOnStep += 1;
      const steps = FIXES[s.pattern]({ ...r.sides, driver });
      if (['praise', 'confirm'].includes(s.lastType)) feedbackType = 'remind';
      else if (s.missesOnStep === 1) feedbackType = 'correct';
      else if (s.missesOnStep === 2) feedbackType = taught.has(r.concept) ? 'repeat' : 'explain';
      else if (s.step < steps.length - 1) { s.step += 1; s.missesOnStep = 1; feedbackType = 'nextFix'; }
      else feedbackType = 'repeat';
      if (feedbackType === 'explain') taught.add(r.concept);
    }
    s.lastType = feedbackType;

    const fix = s.pattern ? FIXES[s.pattern]({ ...(r.sides ?? {}), driver })[s.step] : null;
    return {
      shot: shots,
      club: golfer.club ?? null,
      feedbackType,
      focus: r.label,
      mood: r.ok ? 'happy' : 'encourage',
      shotName: r.shotName ?? null,
      outcome: r.outcome,
      cause: r.ok ? null : r.cause,
      check: r.ok || feedbackType === 'repeat' || feedbackType === 'remind' ? null : fix?.check ?? null,
      cue: feedbackType === 'praise' ? null : fix?.next ?? null, // after a good one, keep the feel; don't push further
      workingOn: fix?.label ?? null,
      concept: feedbackType === 'explain' ? r.concept : null,
      evidence: r.evidence,
      askSelfAssess: false,
    };
  };
}
