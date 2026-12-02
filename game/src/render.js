// The forge's face: builds the whole page from the run's state. Every screen is plain
// DOM (crisp tiles and text, readable in a screenshot), restyled by styles.css.
// The renderer only paints; main.js owns input and the clock.
import { RUN_LENGTH, accuracy, rankTitle } from './forge.js';

const COMBO_NAMES = ['', '', 'Warming up', 'Hot streak', 'Blazing', 'White-hot'];

/** The letter boxes of one root: forged letters glow gold, hinted ones show dimmed. */
function rootSlot(root, revealed, found) {
  const boxes = [...root].map((letter, i) => {
    const shown = found || i < revealed.length;
    const cls = found ? 'box forged' : shown ? 'box hinted' : 'box';
    return `<span class="${cls}">${shown ? letter : '\u00b7'}</span>`;
  }).join('');
  return `<div class="root-slot">${boxes}<span class="root-len">${root.length}</span></div>`;
}

function header(run, best) {
  const progress = run.screen === 'title' || run.screen === 'end' ? '' : `Commission ${run.index + 1} of ${RUN_LENGTH}`;
  const inRun = run.screen === 'play' || run.screen === 'fuse' || run.screen === 'paused';
  const timer = run.mode === 'timed' && run.timeLeft !== null && inRun
    ? `<span class="timer ${run.timeLeft <= 15 ? 'low' : ''}" id="timer">${Math.floor(run.timeLeft / 60)}:${String(run.timeLeft % 60).padStart(2, '0')}</span>`
    : `<span class="timer relaxed">${run.mode === 'timed' ? 'Timed Forge' : 'Relaxed Forge'}</span>`;
  const combo = run.combo >= 2 ? `<span class="combo">\u{1F525} x${Math.min(run.combo, 5)} ${COMBO_NAMES[Math.min(run.combo, 5)]}</span>` : '';
  return `<header class="topbar">
    <div class="brand">WORDSMITH&rsquo;S <span>FORGE</span></div>
    <div class="progress">${progress}</div>
    <div class="stats">
      ${combo}
      <span class="score">Score <b id="score">${run.score}</b></span>
      ${timer}
      <span class="best">Best ${best}</span>
    </div>
  </header>`;
}

function titleScreen(run, best, dailySeed) {
  return `<main class="screen title-screen">
    <p class="eyebrow">A word game of fire &amp; letters</p>
    <h1>WORDSMITH&rsquo;S<br><span>FORGE</span></h1>
    <p class="tagline">Every great word is forged from two smaller ones.<br>Find the roots. Fuse the word.</p>
    <section class="howto" aria-label="How to play">
      <h2>How to play</h2>
      <ol>
        <li><b>1 &middot; Read</b><span>Each commission hides one compound word &mdash; its definition is your only clue.</span></li>
        <li><b>2 &middot; Find the roots</b><span>Click tiles (or type) to spell the word&rsquo;s two root words from the rack.</span></li>
        <li><b>3 &middot; Fuse</b><span>Forge both roots and the forge fuses them into the compound word for a big bonus. Clean commissions raise your combo up to &times;5.</span></li>
      </ol>
      <p class="howto-note">Spell the whole compound word at once for an instant-forge bonus. A wrong guess costs 5 points and breaks the combo. Hints cost 25.</p>
    </section>
    <section class="modes" aria-label="Choose a mode">
      <button class="mode-card" data-action="start" data-mode="timed">
        <b>&#9201; Timed Forge</b><span>150 seconds &middot; 10 commissions &middot; race the clock</span>
      </button>
      <button class="mode-card" data-action="start" data-mode="relaxed">
        <b>&#127793; Relaxed Forge</b><span>No clock &middot; 10 commissions &middot; forge at your pace</span>
      </button>
    </section>
    <p class="daily">Timed Forge plays today&rsquo;s forge (seed ${dailySeed}) &mdash; the same ten commissions for every player, every day. Relaxed Forge deals a fresh random run.</p>
    <p class="best-line">Best score yet: <b>${best}</b> &middot; 120 compound words &middot; 8 themes</p>
  </main>`;
}

function playScreen(run) {
  const current = run.current;
  const entry = current.entry;
  const built = current.built.map((id) => current.rack[id].letter).join('');
  const rack = current.rack.map((tile) =>
    `<button class="tile ${tile.used ? 'used' : ''} ${tile.hinted ? 'hinted' : ''}" data-action="tile" data-tile="${tile.id}" ${tile.used ? 'disabled' : ''}>${tile.letter}</button>`,
  ).join('');
  const builtTiles = current.built.map((id) =>
    `<button class="tile built-tile" data-action="unpick" data-tile="${id}">${current.rack[id].letter}</button>`,
  ).join('');
  return `<main class="screen play-screen">
    <section class="commission">
      <div class="commission-head">
        <span class="theme-chip">${entry.theme}</span>
        <span class="commission-meta">${entry.word.length} letters &middot; two root words</span>
      </div>
      <p class="definition">&ldquo;${entry.def}&rdquo;</p>
      <div class="roots">
        <div class="root-row"><span class="root-label">Root 1</span>${rootSlot(entry.roots[0], current.revealed[0], current.found[0])}</div>
        <div class="root-row"><span class="root-label">Root 2</span>${rootSlot(entry.roots[1], current.revealed[1], current.found[1])}</div>
      </div>
    </section>
    <section class="forge-table">
      <div class="built-row" aria-label="Word you are building">
        ${builtTiles || `<span class="built-empty">Click tiles or type to build a word</span>`}
      </div>
      <p class="message ${current.messageKind}" id="message">${current.message || '&nbsp;'}</p>
      <div class="actions">
        <button class="btn primary" data-action="submit" ${current.built.length < 2 ? 'disabled' : ''}>Forge it &#8629;</button>
        <button class="btn" data-action="clear" ${current.built.length === 0 ? 'disabled' : ''}>Clear &#9003;</button>
        <button class="btn hint" data-action="hint" ${run.hintsLeft === 0 ? 'disabled' : ''}>&#128161; Hint (&minus;25, ${run.hintsLeft} left)</button>
        <button class="btn icon" data-action="mute" title="Sound on/off">${run.muted ? '&#128263;' : '&#128266;'}</button>
        ${run.mode === 'timed' ? '<button class="btn icon" data-action="pause" title="Pause">&#9208;</button>' : ''}
      </div>
      <div class="rack" aria-label="Letter rack">${rack}</div>
      <p class="keys">Type letters &middot; Enter to forge &middot; Backspace to take a tile back &middot; Shift+H for a hint</p>
    </section>
  </main>`;
}

function fuseScreen(run) {
  const { entry, points, comboAfter, instant } = run.fuse;
  const letters = [...entry.word].map((letter, i) =>
    `<span class="fuse-letter" style="animation-delay:${0.05 * i}s">${letter}</span>`,
  ).join('');
  return `<main class="screen fuse-screen">
    <p class="fuse-kicker">${instant ? 'INSTANT FORGE!' : 'FUSED!'}</p>
    <div class="fuse-word">${letters}</div>
    <p class="fuse-roots">${entry.roots[0]} + ${entry.roots[1]}</p>
    <p class="fuse-def">&ldquo;${entry.def}&rdquo;</p>
    <p class="fuse-points">+${points} points ${comboAfter >= 2 ? `&middot; combo &times;${Math.min(comboAfter, 5)}` : ''}</p>
    <button class="btn primary big" data-action="next">${run.index + 1 >= RUN_LENGTH ? 'See the results' : 'Next commission'} &rarr;</button>
    <p class="fuse-auto">or wait a moment &mdash; the forge moves on by itself</p>
  </main>`;
}

function pausedScreen(run) {
  return `<main class="screen paused-screen">
    <h2>Paused</h2>
    <p>The forge holds its breath. Your clock is stopped.</p>
    <button class="btn primary big" data-action="resume">Resume &#9654;</button>
  </main>`;
}

function endScreen(run, best) {
  const title = rankTitle(run.score, run.forged);
  const reason = run.endReason === 'time' ? 'The clock ran out &mdash; the forge cools.' : 'All ten commissions are done. The forge cools.';
  const forgedList = run.commissions.slice(0, run.forged).map((entry) =>
    `<li><b>${entry.word}</b><span>${entry.roots[0]} + ${entry.roots[1]}</span><i>${entry.theme}</i></li>`,
  ).join('');
  return `<main class="screen end-screen">
    <p class="eyebrow">The forge cools</p>
    <h2>${title}</h2>
    <p class="end-reason">${reason}</p>
    <p class="final-score">${run.score}<span>points</span></p>
    <p class="best-line">${run.score >= best && run.score > 0 ? 'A new best score!' : `Best score: ${best}`}</p>
    <div class="stat-grid">
      <div><b>${run.forged}</b><span>words forged</span></div>
      <div><b>${accuracy(run)}%</b><span>accuracy</span></div>
      <div><b>&times;${Math.min(run.bestCombo, 5)}</b><span>best combo</span></div>
      <div><b>${run.hintsUsed}</b><span>hints used</span></div>
    </div>
    ${forgedList ? `<section class="forged-list"><h3>Words you forged</h3><ul>${forgedList}</ul></section>` : '<p class="no-forge">No words forged this run &mdash; the forge is patient. Try again.</p>'}
    <div class="end-actions">
      <button class="btn primary big" data-action="again">Forge again &#8635;</button>
      <button class="btn big" data-action="title">Change mode</button>
    </div>
  </main>`;
}

/** Paint the whole page for the run's current screen. */
export function render(app, run, best, dailySeedValue) {
  let screen = '';
  if (run.screen === 'title') screen = titleScreen(run, best, dailySeedValue);
  else if (run.screen === 'play') screen = playScreen(run);
  else if (run.screen === 'fuse') screen = fuseScreen(run);
  else if (run.screen === 'paused') screen = pausedScreen(run);
  else screen = endScreen(run, best);
  app.innerHTML = `${header(run, best)}${screen}<footer class="foot">Wordsmith&rsquo;s Forge &middot; an original word game &middot; 120 compound words, 8 themes &middot; no network, no account</footer>`;
}
