// Chip, the golf coach. Everything he says comes from coaching/iron-coaching.json, chosen the same way every time,
// and the Mac's built-in Grandpa voice speaks it.
//   shotReading.js  what the shot did and which entry in the coaching file it is for this goal
//   coachPlan.js    what to say about it: praise, or the miss, why, the fix and the next-swing cue
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { clubType, goalKey, readShot, shotFacts } from './shotReading.js';
import { createPlanner } from './coachPlan.js';
import { createSessionRecorder } from './userTesting.js';

const run = promisify(execFile);
const SHAPES = ['straight', 'draw', 'fade', 'hook', 'slice'];

// coach.goal from config.json: { "type": "direction" } (the default) or { "type": "shape", "targetShape": "draw" }.
export function normalizeGoal(goal) {
  if (goal === undefined || goal === null) return { type: 'direction' };
  if (typeof goal !== 'object' || Array.isArray(goal) || !['direction', 'shape'].includes(goal.type)) {
    throw new Error('coach.goal must be { "type": "direction" } or { "type": "shape", "targetShape": "draw" }');
  }
  if (goal.type === 'shape' && !SHAPES.includes(goal.targetShape)) {
    throw new Error(`coach.goal.targetShape must be one of: ${SHAPES.join(', ')}`);
  }
  return goal;
}

export function describeGoal(goal) {
  return goal.type === 'shape' ? `hit a ${goal.targetShape}` : goal.type;
}

// options: { voice, speak, player, goal }
export function createCoach({
  voice = 'Grandpa', // any Mac voice from `say -v '?'`
  speak = process.platform === 'darwin', // the voice uses macOS `say`; elsewhere Chip shows text only
  player = {},
  goal,
  sayImpl = say,
} = {}) {
  const theGoal = normalizeGoal(goal);
  const golfer = { ...player };
  const plan = createPlanner(golfer, goalKey(theGoal));
  let queue = Promise.resolve();

  // Coaches shots one at a time, in order, so the fix in progress carries from one shot to the next.
  function coachShot(shot) {
    const job = queue.then(async () => {
      const facts = shotFacts(shot);
      const p = plan(facts, readShot(facts, golfer, theGoal));
      const audio = speak && process.platform === 'darwin' ? await sayImpl(p.message, voice) : '';
      return {
        v: 1, type: 'coach', shotId: shot.shotId, message: p.message, audio,
        mood: p.mood, feedbackType: p.feedbackType, focus: p.focus, cue: p.cue ?? '', evidence: p.evidence,
        askSelfAssess: p.askSelfAssess, shotName: p.shotName ?? '', goalMet: p.goalMet,
      };
    });
    queue = job.catch(() => {});
    return job;
  }

  return { coachShot, goal: theGoal };
}

// Speaks text with macOS `say` and returns it as base64 WAV.
async function say(text, voice) {
  const file = path.join(os.tmpdir(), `chip-${process.pid}.wav`);
  await run('say', [...(voice ? ['-v', voice] : []), '-o', file, '--file-format=WAVE', '--data-format=LEI16@22050', text]);
  return fs.readFileSync(file).toString('base64');
}

// Wires a coach to a bridge server: "thinking" right away, then Chip's reply.
// With options.user, every shot and its reply is also saved for user testing (see userTesting.js);
// options.rootDir and options.now are for tests.
export function attachCoach(server, config, log, { user, rootDir, now } = {}) {
  let coach = null;
  try {
    coach = createCoach(config.coach);
    log(`Coach on (goal: ${describeGoal(coach.goal)})`);
  } catch (err) {
    log(`Coach off: ${err.message}`, 'warn');
  }

  let recorder = null;
  if (user !== undefined) {
    recorder = createSessionRecorder({
      user,
      context: { goal: coach?.goal ?? config.coach?.goal ?? null, player: config.coach?.player ?? null },
      onError: (message) => log(message, 'error'),
      ...(rootDir ? { rootDir } : {}),
      ...(now ? { now } : {}),
    });
    log(`User testing: saving every shot to ${recorder.dir}`);
  }

  if (!coach) return async (shot) => { recorder?.recordShot(shot); };

  const warned = new Set();
  const warnClub = (name) => {
    if (!name || clubType(name) === 'iron' || warned.has(name)) return;
    warned.add(name);
    log(`Chip only has iron advice so far; coaching the ${name} with it.`, 'warn');
  };
  warnClub(config.coach?.player?.club);
  return async (shot) => {
    const saved = recorder?.recordShot(shot);
    warnClub(shot.clubName);
    server.sendShot({ v: 1, type: 'coach', shotId: shot.shotId, mood: 'thinking', message: '' });
    try {
      const msg = await coach.coachShot(shot);
      log(`Chip [${msg.feedbackType}]: ${msg.message}`);
      server.sendShot(msg);
      saved?.recordFeedback(msg);
    } catch (err) {
      log(`Coach failed: ${err.message}`, 'warn');
      saved?.recordFailure(err);
    }
    if (saved) log(`Saved shot ${saved.shotNumber} of the session: ${saved.file}`);
  };
}
