// WORDSMITH'S FORGE — the entrypoint that hands this game in to make.fun.
//
// The game is a compound-word forging game: every commission hides one compound
// word behind its definition, and the player finds the word's two root words in
// a letter rack, forges them both, and watches the forge fuse them into the
// compound word. There are two modes — a timed forge (150 seconds, 10
// commissions, the same ten for every player each day) and a relaxed forge with
// no clock — plus hints, combos up to x5, and 120 compound words across 8
// themed sets of 15. The game itself is plain static files in game/ (an HTML
// page, a stylesheet, and ES modules, no library, no network), and this file
// only stages those files plus screenshots/ into the output directory and asks
// the vendored make.fun library to write the dossier the judge reads.
//
// Node 22, standard library only. Serve it locally with `node serve.ts`, then
// open http://localhost:8080. Outside the grader's container, MAKEFUN_OUTPUT_DIR
// stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The folder this file lives in, and the folder the entry goes to.
const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, from the bounty gate. Only text_max_bytes shapes the
// dossier's bytes; the other caps exist so this program refuses an entry the
// scorer would refuse — more than 4 screenshots, or one over 256 KiB; more than
// 993 entries in game/, or 48 MiB of game files in total, or a path under game/
// longer than 1000 bytes (game/ shares the platform's 1000-entry /output cap
// with screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

stageEntry();
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first thing it refuses; list every refusal
  // instead, each with the path and the cap it breaks, and exit 1. The grader
  // keeps whatever a run hands in, so a local run (above) is where this is read.
  console.error(refusalReport(outputDir, caps, err));
  process.exitCode = 1;
}

/** Copies game/ and screenshots/ from beside this file into the output directory. */
function stageEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(join(repoDir, 'screenshots'))) {
    cpSync(join(repoDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
  }
}

// ---- explaining a refusal: the same checks buildDossier makes, all of them ----

const fmt = (n: number): string => n.toLocaleString('en-US');

/** True when path exists and is a directory; false for anything else, including a missing path. */
function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** A directory's entries, or [] after recording that it cannot be read. */
function entriesOf(path: string, shown: string, problems: string[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    problems.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

/**
 * Every problem buildDossier would find in the staged game/ tree: a missing
 * tree, a link or special file, too many entries, too many bytes, a path past
 * the cap, or a missing, misplaced, or oversized index.html. Walks the tree the
 * same way buildDossier does — every file, directory, and link counts.
 */
function gameProblems(dir: string, caps: DossierCaps, problems: string[]): void {
  const treeDir = join(dir, 'game');
  const entryCap = caps.game_max_files ?? Infinity;
  const byteCap = caps.game_max_bytes ?? Infinity;
  const pathCap = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDir(treeDir)) {
    problems.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return;
  }
  const files: { path: string; bytes: number }[] = [];
  const dirs: string[] = [];
  const overlong: string[] = [];
  const perTop = new Map<string, number>();
  let entries = 0;
  const pending = [''];
  while (pending.length > 0) {
    const rel = pending.pop()!;
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const entry of entriesOf(rel === '' ? treeDir : join(treeDir, rel), shown, problems)) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > pathCap) overlong.push(`dossier cap: game/${path} is a path of ${fmt(pathBytes)} bytes (max ${fmt(pathCap)})`);
      entries++;
      const top = path.split('/')[0]!;
      const stat = lstatSync(join(treeDir, path));
      if (stat.isDirectory()) {
        dirs.push(path);
        pending.push(path);
      } else if (stat.isFile()) {
        files.push({ path, bytes: stat.size });
      } else {
        problems.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
      if (rel !== '') perTop.set(top, (perTop.get(top) ?? 0) + 1);
    }
  }
  problems.push(...overlong.slice(0, 5));
  if (overlong.length > 5) problems.push(`dossier cap: ... and ${fmt(overlong.length - 5)} more paths under game/ over ${fmt(pathCap)} bytes`);
  if (entries > entryCap) {
    const busiest = [...perTop]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
    problems.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max ${fmt(entryCap)})${busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''}`);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  if (totalBytes > byteCap) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((f) => `game/${f.path} (${fmt(f.bytes)} bytes)`);
    problems.push(`dossier cap: game/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(byteCap)}); the largest: ${largest.join(', ')}`);
  }
  const index = files.find((f) => f.path === 'index.html');
  if (dirs.includes('index.html')) problems.push('dossier: game/index.html is a directory, not the page');
  else if (index === undefined) problems.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  else if (index.bytes > INDEX_HTML_MAX_BYTES) problems.push(`dossier cap: game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
}

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The first 8 bytes of a file, for telling a PNG from a JPEG from anything else. */
function firstBytes(path: string): Buffer {
  const head = Buffer.alloc(8);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, head, 0, 8, 0);
  } finally {
    closeSync(fd);
  }
  return head;
}

/**
 * Every problem buildDossier would find in the staged screenshots/: a missing
 * folder, no image at all, too many images, a bad name, an oversized image, or
 * a file that is neither PNG nor JPEG. Only plain files whose names do not
 * start with '.' count, in name order, as buildDossier reads them.
 */
function screenshotProblems(dir: string, caps: DossierCaps, problems: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxCount = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const shots = entriesOf(shotsDir, 'screenshots/', problems)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxCount) problems.push(`dossier cap: screenshots/ has ${fmt(shots.length)} files (max ${fmt(maxCount)}): ${shots.join(', ')}`);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxBytes) problems.push(`dossier cap: screenshots/${name} is ${fmt(bytes)} bytes (max ${fmt(maxBytes)})`);
    const head = firstBytes(path);
    if (!head.equals(PNG_HEAD) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
}

/**
 * What main.ts prints on stderr when buildDossier refuses: every refusal the
 * checks above find, then buildDossier's own words for the first one it met.
 */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let problems: string[] = [];
  try {
    gameProblems(dir, caps, problems);
    screenshotProblems(dir, caps, problems);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
    problems = [];
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
