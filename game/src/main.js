// Boot and the one loop: the run's state is painted by render.js, input arrives as
// clicks and keystrokes, and a one-second clock drives the timed mode. The fuse screen
// moves on by itself after a short pause, or at once when the player asks.
//
// ?seed=N fixes the run's commissions and racks. ?shot=title|play|fuse|end (with
// &seed=N) stages that scene instead of running the loop and sets window.__shotReady
// once it is painted, for screenshots.
import { createRandom, dailySeed } from './random.js';
import {
  RUN_LENGTH, TIMED_SECONDS, clearBuilt, createRun, nextCommission, pickTile,
  startRun, submitBuilt, tick, unpickLast, unpickTile, useHint,
} from './forge.js';
import { render } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const BEST_KEY = 'wordsmiths-forge-best';
const FUSE_WAIT_MS = 2600;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const today = dailySeed();

const app = document.getElementById('app');
const status = document.getElementById('status');
const audio = createAudio();
let run = createRun({ seed, mode: 'timed', rng: createRandom(seed) });
let fuseTimer = null;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best score then lasts this visit only.
  }
}

function paint() {
  render(app, run, readBest(), today);
  window.__forgeRun = run; // debug handle for headless play-tests
  status.textContent = run.screen === 'play' && run.current
    ? `Commission ${run.index + 1} of ${RUN_LENGTH}. ${run.current.entry.def} Score ${run.score}.`
    : '';
}

function clearFuseTimer() {
  if (fuseTimer !== null) {
    clearTimeout(fuseTimer);
    fuseTimer = null;
  }
}

function armFuseTimer() {
  clearFuseTimer();
  fuseTimer = setTimeout(() => {
    if (run.screen !== 'fuse') return;
    advanceFromFuse();
  }, FUSE_WAIT_MS);
}

function advanceFromFuse() {
  clearFuseTimer();
  const rng = createRandom(run.seed + run.index + 1);
  const more = nextCommission(run, rng);
  if (!more) {
    audio.end();
    if (run.score > readBest()) saveBest(run.score);
  }
  paint();
}

function beginRun(mode, fresh = false) {
  clearFuseTimer();
  const runSeed = fresh || mode !== 'timed' ? Math.floor(Math.random() * 4294967296) : today;
  run = createRun({ seed: runSeed, mode, rng: createRandom(runSeed) });
  startRun(run, createRandom(runSeed + 1));
  audio.unlock();
  paint();
}

function pickLetter(letter) {
  if (run.screen !== 'play') return;
  const tile = run.current.rack.find((t) => !t.used && t.letter === letter);
  if (tile && pickTile(run, tile.id)) {
    audio.click();
    paint();
  }
}

function submit() {
  if (run.screen !== 'play') return;
  const rng = createRandom(run.seed + run.index + 1);
  const result = submitBuilt(run, rng);
  if (result === 'root') audio.root();
  else if (result === 'wrong') audio.wrong();
  if (run.screen === 'fuse') {
    audio.fuse();
    armFuseTimer();
  }
  paint();
}

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  audio.unlock();
  if (action === 'start') beginRun(target.dataset.mode);
  else if (action === 'again') beginRun(run.mode, true);
  else if (action === 'title') {
    clearFuseTimer();
    run = createRun({ seed, mode: 'timed', rng: createRandom(seed) });
    paint();
  } else if (action === 'tile') {
    if (run.screen === 'play' && pickTile(run, Number(target.dataset.tile))) {
      audio.click();
      paint();
    }
  } else if (action === 'unpick') {
    if (unpickTile(run, Number(target.dataset.tile))) {
      audio.click();
      paint();
    }
  } else if (action === 'submit') submit();
  else if (action === 'clear') {
    clearBuilt(run);
    audio.click();
    paint();
  } else if (action === 'hint') {
    if (useHint(run)) {
      audio.click();
      paint();
    }
  } else if (action === 'mute') {
    audio.setMuted(!audio.isMuted());
    run.muted = audio.isMuted();
    paint();
  } else if (action === 'pause' && run.screen === 'play') {
    run.screen = 'paused';
    paint();
  } else if (action === 'resume' && run.screen === 'paused') {
    run.screen = 'play';
    paint();
  } else if (action === 'next' && run.screen === 'fuse') advanceFromFuse();
});

window.addEventListener('keydown', (event) => {
  if (shot) return; // staged scenes take no input
  audio.unlock();
  if (run.screen === 'play') {
    if (event.shiftKey && (event.key === 'H' || event.key === 'h')) {
      // Shift+H is the hint: plain H is a letter the player may need to type.
      if (useHint(run)) {
        audio.click();
        paint();
      }
    } else if (/^[a-zA-Z]$/.test(event.key)) pickLetter(event.key.toUpperCase());
    else if (event.key === 'Enter') submit();
    else if (event.key === 'Backspace') {
      if (unpickLast(run)) {
        audio.click();
        paint();
      }
      event.preventDefault();
    } else if (event.key === 'Escape' && run.mode === 'timed') {
      run.screen = 'paused';
      paint();
    }
  } else if (run.screen === 'paused' && event.key === 'Escape') {
    run.screen = 'play';
    paint();
  } else if (run.screen === 'fuse' && event.key === 'Enter') advanceFromFuse();
  else if (run.screen === 'title' && event.key === 'Enter') beginRun('timed');
  else if (run.screen === 'end' && event.key === 'Enter') beginRun(run.mode);
});

// The timed clock: one second at a time, only while a run is really playing.
setInterval(() => {
  if (shot) return;
  if (run.screen !== 'play' && run.screen !== 'fuse') return;
  if (tick(run)) {
    audio.end();
    if (run.score > readBest()) saveBest(run.score);
    paint();
    return;
  }
  const timer = document.getElementById('timer');
  if (timer && run.timeLeft !== null) {
    timer.textContent = `${Math.floor(run.timeLeft / 60)}:${String(run.timeLeft % 60).padStart(2, '0')}`;
    if (run.timeLeft <= 15) timer.classList.add('low');
  }
}, 1000);

if (shot) {
  // A staged scene for screenshots: no loop, no clock, no input. Stage it as a
  // returning player would see it (a best score already on the shelf).
  try {
    window.localStorage.setItem(BEST_KEY, '4200');
  } catch {
    // Storage can be off: the best score then reads 0 in the frame.
  }
  stageShot(shot, run, createRandom(seed));
  paint();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.__shotReady = true;
    });
  });
} else {
  paint();
}
