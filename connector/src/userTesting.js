// Saves every shot of a user-testing session, with Chip's feedback, under usertesting/<user>/session-<time>/.
// Each shot is written as shot-NNN.json the moment it arrives, then rewritten once its feedback is ready,
// so a crash or Ctrl+C mid-session keeps every shot taken so far.
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from './config.js';

export const USER_TESTING_DIR = path.resolve(PROJECT_ROOT, '..', 'usertesting');

// A participant name as a folder name: letters, digits, - and _ kept, anything else becomes -.
export function userFolderName(user) {
  const name = String(user ?? '').trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!name) throw new Error('--user needs a name with at least one letter or digit');
  return name;
}

const pad = (n, width = 2) => String(n).padStart(width, '0');

// Local time, so the folder reads like the clock in the room: session-2026-12-06_14-03-22
export function sessionFolderName(date) {
  return `session-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

// The coach reply as saved: everything Chip said and why, without the base64 voice audio.
function feedbackRecord(reply) {
  if (!reply) return null;
  const { v, type, audio, ...rest } = reply;
  return rest;
}

// Write to a temp file, then rename, so a shot file is never left half-written.
function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

// options: { user, context (goal, player: saved with every shot), onError (a failed write), rootDir, now }
// A failed write goes to onError and never throws, so saving can't interrupt coaching.
export function createSessionRecorder({
  user,
  context = {},
  onError = (message) => process.stderr.write(`${message}\n`),
  rootDir = USER_TESTING_DIR,
  now = () => new Date(),
}) {
  const folder = userFolderName(user);
  const started = now();
  const session = sessionFolderName(started);
  const dir = path.join(rootDir, folder, session);
  fs.mkdirSync(dir, { recursive: true });
  let count = 0;
  const save = (file, data) => {
    try {
      writeJson(file, data);
    } catch (err) {
      onError(`User testing: could not save ${file}: ${err.message}`);
    }
  };

  return {
    dir,

    // Saves the shot straight away and returns its number in the session, its file,
    // and recordFeedback(reply) / recordFailure(error) to add Chip's response to the same file.
    recordShot(shot) {
      count += 1;
      const shotNumber = count;
      const file = path.join(dir, `shot-${pad(shotNumber, 3)}.json`);
      const record = {
        shotNumber,
        user: folder,
        session,
        savedAt: now().toISOString(),
        ...context,
        shot,
        feedback: null,
      };
      save(file, record);
      return {
        shotNumber,
        file,
        recordFeedback(reply) {
          record.feedback = feedbackRecord(reply);
          record.feedbackAt = now().toISOString();
          save(file, record);
        },
        recordFailure(error) {
          record.feedbackError = String(error?.message ?? error);
          save(file, record);
        },
      };
    },
  };
}
