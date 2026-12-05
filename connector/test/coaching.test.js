import test from 'node:test';
import assert from 'node:assert/strict';
import { COACHING as lib, GOALS, OUTCOMES, PATH_CLASSES, fill, sidesFor, validateCoaching } from '../src/coaching.js';

const words = (s) => s.split(/\s+/).filter(Boolean).length;
const NUMBERS = { start: '12 degrees', ftp: '12 degrees', path: '12 degrees' };
const HANDS = [sidesFor({ handedness: 'right' }), sidesFor({ handedness: 'left' })];

// Every phrasing of a line, filled for both hands; the longest one is what counts against the word limit.
function longest(phrasings, vars) {
  let max = 0;
  for (const sides of HANDS) {
    for (const p of phrasings) max = Math.max(max, words(fill(p, { ...sides, ...NUMBERS, masteredAfter: 3, ...vars })));
  }
  return max;
}
function outcomeVars(key) {
  const o = lib.outcomes[key];
  return { shotName: o.shotName, called: o.called, flight: fill(o.flight, HANDS[0]) };
}
function missesFor(variation) {
  if (variation.result !== 'miss') return [];
  return typeof variation.miss === 'string' ? [variation.miss] : PATH_CLASSES.map((p) => variation.miss[p]);
}

test('the coaching file is complete: every goal has an entry for every shot, and every reference resolves', () => {
  assert.doesNotThrow(() => validateCoaching(lib));
  for (const g of GOALS) assert.deepEqual(Object.keys(lib.goals[g].variations).sort(), [...OUTCOMES].sort());
  const broken = structuredClone(lib);
  broken.goals.draw.variations['push/slice'].miss.square = 'noSuchMiss';
  assert.throws(() => validateCoaching(broken), /goals.draw.variations.push\/slice: names unknown miss "noSuchMiss"/);
  const missing = structuredClone(lib);
  delete missing.goals.fade.variations.topped;
  assert.throws(() => validateCoaching(missing), /goals.fade.variations.topped: is missing/);
});

test('every fix from the research is tied to a source card', () => {
  for (const f of Object.values(lib.fixes)) {
    if (f.basis === 'research') assert.match(lib.sources[f.card].url, /^https:\/\//);
    else assert.equal(f.basis, 'general');
  }
});

test('each spoken line has two or three phrasings', () => {
  const lists = [
    ...Object.values(lib.lines).flatMap((v) => (Array.isArray(v) ? [v] : Object.values(v))),
    ...GOALS.map((g) => lib.goals[g].praise),
    ...Object.values(lib.misses).map((m) => m.cause),
    ...Object.values(lib.concepts),
    ...Object.values(lib.fixes).flatMap((f) => [f.say, f.cueLine]),
  ];
  for (const l of lists) assert.ok(l.length >= 2 && l.length <= 3, `needs 2-3 phrasings: ${JSON.stringify(l)}`);
});

test(`every line Chip can say fills in and fits in ${lib.meta.maxWords} words, for every goal, shot and cause`, () => {
  const limit = lib.meta.maxWords;
  const L = lib.lines;
  const fits = (n, what) => assert.ok(n <= limit, `${n} words: ${what}`);
  const allFixes = Object.values(lib.fixes);
  const maxCueLine = Math.max(...allFixes.map((f) => longest(f.cueLine)));
  const maxCredit = Math.max(...allFixes.map((f) => longest(L.credit, { label: f.label })));
  const maxMastered = Math.max(...allFixes.map((f) => longest(L.mastered, { label: f.label })));
  for (const g of GOALS) {
    const goal = lib.goals[g];
    for (const o of OUTCOMES) {
      const v = goal.variations[o];
      const ov = outcomeVars(o);
      const where = `${g} ${o}`;
      if (v.result === 'met') {
        const praise = longest(goal.praise, ov);
        fits(praise + maxCredit + maxCueLine, `${where} praise with a fix`);
        fits(praise + maxMastered, `${where} praise, mastered`);
      }
      if (v.result === 'observe') fits(longest(L.observe[v.reason], ov), `${where} observe`);
      for (const id of missesFor(v)) {
        const miss = lib.misses[id];
        const ladder = lib.ladders[miss.ladder].map((f) => lib.fixes[f]);
        fits(longest(L.coach, ov) + longest(miss.cause, ov) + longest(ladder[0].say), `${where} coach ${id}`);
        for (const [i, f] of ladder.entries()) {
          fits(longest(L.explain, ov) + longest(lib.concepts[miss.concept]) + longest(f.say), `${where} explain ${id} step ${i}`);
          if (i > 0) fits(longest(L.switch, ov) + longest(f.say), `${where} switch ${id} step ${i}`);
          fits(longest(L.stay, { label: f.label }) + longest(f.cueLine), `${where} stay ${id} step ${i}`);
          fits(longest(L.remind, ov) + longest(f.cueLine), `${where} remind ${id} step ${i}`);
        }
      }
    }
  }
});
