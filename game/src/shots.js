// The screenshot scenes behind ?shot=title|play|fuse|end. Each one plays the real rules
// forward from a fresh run for a fixed seed, steered by a simple autopilot that always
// spells the right roots, so the frame is what a real game looks like and the same seed
// always gives the same frame.
import { RUN_LENGTH, nextCommission, pickTile, startRun, submitBuilt } from './forge.js';

/** Spell `word` from the rack (its letters are always there) and submit it. */
function spellAndSubmit(run, rng, word) {
  for (const letter of word) {
    const tile = run.current.rack.find((t) => !t.used && t.letter === letter);
    if (!tile) return false;
    pickTile(run, tile.id);
  }
  return submitBuilt(run, rng) !== 'wrong';
}

/** Solve one whole commission: both roots, in order. */
function solveCommission(run, rng) {
  const entry = run.current.entry;
  if (!spellAndSubmit(run, rng, entry.roots[0])) return false;
  if (run.screen !== 'play') return false;
  if (!spellAndSubmit(run, rng, entry.roots[1])) return false;
  return run.screen === 'fuse';
}

/** Spell the first `count` letters of a word without submitting, for a mid-play frame. */
function buildPartial(run, word, count) {
  for (const letter of word.slice(0, count)) {
    const tile = run.current.rack.find((t) => !t.used && t.letter === letter);
    if (!tile) return;
    pickTile(run, tile.id);
  }
}

/**
 * Set `run` to the named scene (title, play, fuse or end; any other name is title).
 * The run starts in timed mode, so the clock reads in every scene.
 */
export function stageShot(name, run, rng) {
  if (name === 'title') return;
  startRun(run, rng);
  if (name === 'play') {
    // One commission forged cleanly, the second in progress: its first root forged and
    // two letters of the second root already on the table.
    if (!solveCommission(run, rng)) return;
    nextCommission(run, rng);
    const entry = run.current.entry;
    spellAndSubmit(run, rng, entry.roots[0]);
    buildPartial(run, entry.roots[1], 2);
    return;
  }
  if (name === 'fuse') {
    solveCommission(run, rng);
    return;
  }
  if (name === 'end') {
    // A full run, forged cleanly to the end.
    for (let i = 0; i < RUN_LENGTH; i += 1) {
      if (!solveCommission(run, rng)) return;
      if (i < RUN_LENGTH - 1) nextCommission(run, rng);
    }
    nextCommission(run, rng);
  }
}
