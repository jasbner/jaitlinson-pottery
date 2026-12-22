// Bucket vote's counting rule. Pure: no Firebase, no DOM, so it can be unit-tested
// (npm run test:vote) and shared by the page.
//
// Each ballot is a list of 0–10 scores, one per choice. A ballot is worth 100 "drops",
// split between the choices still in the running in proportion to its scores, so a voter
// who maxes every slider gets no more say than anyone else. If no choice holds more than
// half the drops, the emptiest is knocked out and every ballot is poured again over what's
// left. A ballot that scores everything left at 0 sits that round out.
//
// Ties: the higher total score across all ballots wins a tie for first; the lower total is
// knocked out first. If that's tied too, the later choice in the list goes first.

const EPS = 1e-9;

/**
 * @param {number[][]} ballots  one array of scores per voter, each `k` long
 * @param {number} k            number of choices
 * @returns {{act: boolean[], pct: number[], win?: number, out?: number, tie?: boolean, spilt: number}[]}
 *   one entry per round; the last has `win`, every earlier one has `out`.
 */
export function tally(ballots, k) {
  const act = Array(k).fill(true);
  const raw = Array(k).fill(0);
  for (const s of ballots) s.forEach((v, i) => (raw[i] += v));
  const rounds = [];

  for (;;) {
    const t = Array(k).fill(0);
    let poured = 0;
    let spilt = 0;
    for (const s of ballots) {
      let sum = 0;
      for (let i = 0; i < k; i++) if (act[i]) sum += s[i];
      if (!sum) {
        spilt++;
        continue;
      }
      poured++;
      for (let i = 0; i < k; i++) if (act[i]) t[i] += s[i] / sum;
    }
    const pct = t.map((x) => (poured ? (x / poured) * 100 : 0));
    const live = [...act.keys()].filter((i) => act[i]);

    let best = live[0];
    for (const i of live) {
      if (pct[i] > pct[best] + EPS || (Math.abs(pct[i] - pct[best]) < EPS && raw[i] > raw[best])) best = i;
    }
    if (live.length === 1 || pct[best] > 50 + EPS || !poured) {
      rounds.push({ act: [...act], pct, win: best, spilt });
      return rounds;
    }

    let low = live[0];
    for (const i of live) {
      if (pct[i] < pct[low] - EPS || (Math.abs(pct[i] - pct[low]) < EPS && raw[i] <= raw[low])) low = i;
    }
    const tie = live.some((i) => i !== low && Math.abs(pct[i] - pct[low]) < EPS);
    rounds.push({ act: [...act], pct, out: low, spilt, tie });
    act[low] = false;
  }
}

/** Clean a ballot read from the database: `k` whole numbers from 0 to 10, or null. */
export function cleanScores(s, k) {
  if (!Array.isArray(s) || s.length !== k) return null;
  return s.map((v) => Math.max(0, Math.min(10, Math.round(+v) || 0)));
}
