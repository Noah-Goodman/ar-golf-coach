// The coaching library, connector/coaching/iron-coaching.json: thresholds, progression rules, and every line Chip
// says for every goal and shot variation. Code only classifies the shot and looks its advice up here.
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT } from './config.js';

export const COACHING_PATH = path.join(PROJECT_ROOT, 'coaching', 'iron-coaching.json');
export const GOALS = ['direction', 'straight', 'draw', 'fade', 'hook', 'slice'];
export const STARTS = ['pull', 'onLine', 'push', 'unknown'];
export const CURVES = ['none', 'draw', 'hook', 'fade', 'slice', 'unknown'];
export const PATH_CLASSES = ['outToIn', 'slightOutToIn', 'square', 'slightInToOut', 'inToOut', 'unmeasured'];
export const OUTCOMES = [...STARTS.flatMap((s) => CURVES.map((c) => `${s}/${c}`)), 'topped'];
const FOCUS = ['start line', 'face', 'path', 'contact'];
const OBSERVE = ['noStart', 'noCurve', 'noData'];

// Left and right for the golfer's hand: a draw curves to drawSide, a fade to fadeSide.
export function sidesFor(player = {}) {
  return player.handedness === 'left' ? { drawSide: 'right', fadeSide: 'left' } : { drawSide: 'left', fadeSide: 'right' };
}

// Fills {name} from vars; {Name} capitalizes the value. An unknown name is an error, never left in Chip's line.
export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, name) => {
    const key = name[0].toLowerCase() + name.slice(1);
    if (!(key in vars) || vars[key] === null || vars[key] === undefined) throw new Error(`no value for {${name}} in "${template}"`);
    const value = String(vars[key]);
    return name[0] === name[0].toUpperCase() ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  });
}

const isPhrasings = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string' && s.trim());

// Throws on the first broken reference or missing entry, naming where it is.
export function validateCoaching(lib) {
  const fail = (where, what) => { throw new Error(`iron-coaching.json ${where}: ${what}`); };
  for (const key of ['thresholds', 'progression', 'lines', 'outcomes', 'goals', 'misses', 'concepts', 'ladders', 'fixes']) {
    if (!lib[key] || typeof lib[key] !== 'object') fail(key, 'is missing');
  }
  for (const key of ['coach', 'explain', 'switch', 'stay', 'remind', 'credit', 'mastered', 'quiet', 'selfAssess']) {
    if (!isPhrasings(lib.lines[key])) fail(`lines.${key}`, 'needs at least one phrasing');
  }
  for (const r of OBSERVE) if (!isPhrasings(lib.lines.observe?.[r])) fail(`lines.observe.${r}`, 'needs at least one phrasing');
  for (const o of OUTCOMES) {
    const e = lib.outcomes[o];
    if (!e || typeof e.shotName !== 'string' || typeof e.called !== 'string' || typeof e.flight !== 'string') {
      fail(`outcomes.${o}`, 'needs shotName, called and flight');
    }
  }
  for (const g of GOALS) {
    const goal = lib.goals[g];
    if (!goal) fail(`goals.${g}`, 'is missing');
    if (!isPhrasings(goal.praise)) fail(`goals.${g}.praise`, 'needs at least one phrasing');
    for (const o of OUTCOMES) {
      const v = goal.variations?.[o];
      const where = `goals.${g}.variations.${o}`;
      if (!v) fail(where, 'is missing');
      if (v.result === 'observe') { if (!OBSERVE.includes(v.reason)) fail(where, `reason must be one of ${OBSERVE.join(', ')}`); continue; }
      if (v.result === 'met') continue;
      if (v.result !== 'miss') fail(where, 'result must be met, miss or observe');
      const ids = typeof v.miss === 'string' ? [v.miss] : PATH_CLASSES.map((p) => v.miss?.[p] ?? fail(where, `miss has no ${p}`));
      for (const id of ids) if (!lib.misses[id]) fail(where, `names unknown miss "${id}"`);
    }
  }
  for (const [id, m] of Object.entries(lib.misses)) {
    if (!FOCUS.includes(m.focus)) fail(`misses.${id}.focus`, `must be one of ${FOCUS.join(', ')}`);
    if (!isPhrasings(m.cause)) fail(`misses.${id}.cause`, 'needs at least one phrasing');
    if (!isPhrasings(lib.concepts[m.concept])) fail(`misses.${id}.concept`, `"${m.concept}" is not in concepts`);
    if (!lib.ladders[m.ladder]) fail(`misses.${id}.ladder`, `"${m.ladder}" is not in ladders`);
  }
  for (const [id, ladder] of Object.entries(lib.ladders)) {
    if (!Array.isArray(ladder) || !ladder.length) fail(`ladders.${id}`, 'needs at least one fix');
    for (const f of ladder) if (!lib.fixes[f]) fail(`ladders.${id}`, `names unknown fix "${f}"`);
  }
  for (const [id, f] of Object.entries(lib.fixes)) {
    if (typeof f.label !== 'string' || typeof f.cue !== 'string') fail(`fixes.${id}`, 'needs label and cue');
    if (!isPhrasings(f.say) || !isPhrasings(f.cueLine)) fail(`fixes.${id}`, 'needs say and cueLine phrasings');
    if (f.basis === 'research' ? !lib.sources?.[f.card] : f.basis !== 'general') fail(`fixes.${id}`, 'basis must be general, or research with a card in sources');
  }
  return lib;
}

export function loadCoaching(file = COACHING_PATH) {
  return validateCoaching(JSON.parse(fs.readFileSync(file, 'utf8')));
}

export const COACHING = loadCoaching();
