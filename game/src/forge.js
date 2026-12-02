// The forge's rules, kept pure (no DOM, no sound) so the same logic drives the game,
// the screenshot staging and the node play-tests.
//
// A run is 10 commissions. Each commission hides a compound word: the player is shown
// its definition and a rack of shuffled letter tiles (the two roots' letters, plus two
// decoy letters). The player spells words from the rack:
//   - a root word  -> the root is forged into its slot, points for its letters;
//   - the full compound word -> both roots at once, an instant forge with a bonus;
//   - anything else -> a wrong guess: points lost, the combo breaks.
// When both roots are forged, the forge fuses them into the compound word for a bonus
// scaled by the combo (consecutive commissions finished with no wrong guess).
import { WORDS } from './words.js';

export const RUN_LENGTH = 10;
export const TIMED_SECONDS = 150;
export const HINTS_PER_RUN = 3;
export const HINT_COST = 25;
export const WRONG_COST = 5;
export const ROOT_POINTS_PER_LETTER = 10;
export const FUSE_BASE = 50;
export const FUSE_POINTS_PER_LETTER = 10;
export const INSTANT_FORGE_BONUS = 40;
export const DECOYS = 2;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Two decoy letters that are not part of the compound word, drawn from `rng`. */
export function pickDecoys(word, rng) {
  const pool = [...ALPHABET].filter((letter) => !word.includes(letter));
  return rng.shuffle(pool).slice(0, DECOYS);
}

/** The rack for a commission: the roots' letters plus decoys, shuffled. */
export function buildRack(entry, rng) {
  const letters = [...(entry.roots[0] + entry.roots[1]), ...pickDecoys(entry.word, rng)];
  return rng.shuffle(letters).map((letter, index) => ({ id: index, letter, used: false, hinted: false }));
}

/**
 * One commission's live state. `revealed[i]` holds the letters of root i the player has
 * uncovered (by forging it, or by a hint); `found[i]` says the root is forged.
 */
export function startCommission(entry, rng) {
  return {
    entry,
    rack: buildRack(entry, rng),
    built: [], // rack tile ids, in the order the player picked them
    found: [false, false],
    revealed: ['', ''],
    wrongThisCommission: 0,
    message: '',
    messageKind: 'info',
  };
}

export function createRun({ seed, mode = 'timed', rng }) {
  const order = rng.shuffle(WORDS).slice(0, RUN_LENGTH);
  const run = {
    seed,
    mode,
    screen: 'title', // title | play | fuse | paused | end
    commissions: order,
    index: 0,
    current: null,
    score: 0,
    combo: 0,
    bestCombo: 0,
    forged: 0,
    correct: 0,
    wrong: 0,
    hintsUsed: 0,
    hintsLeft: HINTS_PER_RUN,
    timeLeft: mode === 'timed' ? TIMED_SECONDS : null,
    fuse: null, // { entry, points, comboAfter } while the fuse animation shows
    endReason: '',
    muted: false,
  };
  return run;
}

export function startRun(run, rng) {
  run.screen = 'play';
  run.index = 0;
  run.current = startCommission(run.commissions[0], rng);
  return run;
}

function builtWord(run) {
  return run.current.built.map((id) => run.current.rack[id].letter).join('');
}

/** Pick a rack tile into the word being built; returns false when the tile is spent. */
export function pickTile(run, tileId) {
  const tile = run.current.rack[tileId];
  if (!tile || tile.used || run.screen !== 'play') return false;
  tile.used = true;
  run.current.built.push(tileId);
  return true;
}

/** Take the last picked tile back off the word being built. */
export function unpickLast(run) {
  const id = run.current.built.pop();
  if (id === undefined) return false;
  run.current.rack[id].used = false;
  return true;
}

/** Take one picked tile back (clicking a built tile returns it). */
export function unpickTile(run, tileId) {
  const at = run.current.built.indexOf(tileId);
  if (at === -1) return false;
  run.current.built.splice(at, 1);
  run.current.rack[tileId].used = false;
  return true;
}

/** Clear every picked tile back to the rack. */
export function clearBuilt(run) {
  for (const id of run.current.built) run.current.rack[id].used = false;
  run.current.built = [];
}

/** Score for forging one root word. */
export function rootPoints(root) {
  return root.length * ROOT_POINTS_PER_LETTER;
}

function fusePoints(entry, combo) {
  const multiplier = Math.min(Math.max(combo, 1), 5);
  return (FUSE_BASE + entry.word.length * FUSE_POINTS_PER_LETTER) * multiplier;
}

function finishCommission(run, rng, instant) {
  const entry = run.current.entry;
  const clean = run.current.wrongThisCommission === 0;
  run.combo = clean ? run.combo + 1 : 0;
  run.bestCombo = Math.max(run.bestCombo, run.combo);
  const points = fusePoints(entry, run.combo) + (instant ? INSTANT_FORGE_BONUS : 0);
  run.score += points;
  run.forged += 1;
  run.fuse = { entry, points, comboAfter: run.combo, instant };
  run.screen = 'fuse';
  return points;
}

/**
 * Submit the word the player built. Returns 'root' | 'compound' | 'wrong' | 'short' |
 * 'done' (already in the fuse screen) — and moves the run forward.
 */
export function submitBuilt(run, rng) {
  if (run.screen !== 'play') return 'done';
  const word = builtWord(run);
  const entry = run.current.entry;
  if (word.length < 2) {
    run.current.message = 'Build a word from the rack first.';
    run.current.messageKind = 'info';
    return 'short';
  }
  // The whole compound at once: an instant forge, both roots and a bonus.
  if (word === entry.word) {
    run.current.found = [true, true];
    run.current.revealed = [...entry.roots];
    run.score += rootPoints(entry.roots[0]) + rootPoints(entry.roots[1]);
    run.correct += 1;
    clearBuilt(run);
    finishCommission(run, rng, true);
    return 'compound';
  }
  const rootIndex = entry.roots.findIndex((root, i) => root === word && !run.current.found[i]);
  if (rootIndex !== -1) {
    run.current.found[rootIndex] = true;
    run.current.revealed[rootIndex] = entry.roots[rootIndex];
    run.score += rootPoints(word);
    run.correct += 1;
    run.current.message = `Forged! ${word} is a root word.`;
    run.current.messageKind = 'good';
    clearBuilt(run);
    if (run.current.found[0] && run.current.found[1]) finishCommission(run, rng, false);
    return 'root';
  }
  run.wrong += 1;
  run.current.wrongThisCommission += 1;
  run.score = Math.max(0, run.score - WRONG_COST);
  run.combo = 0;
  run.current.message = `${word} is not one of this word's roots. Try again.`;
  run.current.messageKind = 'bad';
  clearBuilt(run);
  return 'wrong';
}

/** A hint reveals the next hidden letter of the shortest unforged root, for points. */
export function useHint(run) {
  if (run.screen !== 'play' || run.hintsLeft <= 0) return false;
  const entry = run.current.entry;
  const open = [0, 1].filter((i) => !run.current.found[i]);
  if (open.length === 0) return false;
  // The unforged root with the fewest letters still hidden.
  const target = open.sort(
    (a, b) => entry.roots[a].length - run.current.revealed[a].length - (entry.roots[b].length - run.current.revealed[b].length),
  )[0];
  const root = entry.roots[target];
  const next = root[run.current.revealed[target].length];
  run.current.revealed[target] += next;
  // Light the matching rack tile so the player can spot the letter.
  const tile = run.current.rack.find((t) => !t.used && !t.hinted && t.letter === next);
  if (tile) tile.hinted = true;
  run.hintsLeft -= 1;
  run.hintsUsed += 1;
  run.score = Math.max(0, run.score - HINT_COST);
  run.current.message = `Hint: ${root[0]}${'\u00b7'.repeat(root.length - 1)} \u2014 the ${target === 0 ? 'first' : 'second'} root starts with ${root[0]}.`;
  run.current.messageKind = 'info';
  return true;
}

/** Move on from the fuse screen: the next commission, or the end of the run. */
export function nextCommission(run, rng) {
  run.fuse = null;
  run.index += 1;
  if (run.index >= RUN_LENGTH) {
    run.screen = 'end';
    run.endReason = 'run';
    return false;
  }
  run.screen = 'play';
  run.current = startCommission(run.commissions[run.index], rng);
  return true;
}

/** One second of the timed clock; returns true when time runs out. */
export function tick(run) {
  if (run.mode !== 'timed' || run.screen === 'end' || run.timeLeft === null) return false;
  if (run.screen === 'paused' || run.screen === 'title') return false;
  run.timeLeft -= 1;
  if (run.timeLeft <= 0) {
    run.timeLeft = 0;
    run.screen = 'end';
    run.endReason = 'time';
    return true;
  }
  return false;
}

/** The smith's rank for a finished run, from the score. */
export function rankTitle(score, forged) {
  if (forged === RUN_LENGTH && score >= 4500) return 'Master Smith';
  if (score >= 3000) return 'Journeyman Smith';
  if (score >= 1800) return 'Skilled Smith';
  if (score >= 900) return 'Apprentice Smith';
  return 'New Smith';
}

/** Accuracy over the guesses a run made. */
export function accuracy(run) {
  const total = run.correct + run.wrong;
  return total === 0 ? 100 : Math.round((run.correct / total) * 100);
}
