// A small seeded generator (mulberry32): the same seed always deals the same run, so a
// daily seed plays the same commissions for everyone that day, and a screenshot seed
// always stages the same frame.
export function createRandom(seed) {
  let state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    /** An integer from 0 (inclusive) to `max` (exclusive). */
    int(max) {
      return Math.floor(next() * max);
    },
    /** A new array with `items` in a shuffled order (Fisher-Yates). */
    shuffle(items) {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** Today's seed: the date as YYYYMMDD, so every player forges the same commissions today. */
export function dailySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
