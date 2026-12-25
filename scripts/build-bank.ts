// Offline build of the daily puzzle bank → src/server/bank.json.
// Deterministic (seed from a string), each case is verified by classify() for tier and uniqueness.
//
//   npx tsx scripts/build-bank.ts 260 --append   ← how the bank GROWS. Use this.
//   npx tsx scripts/build-bank.ts [N]            ← full rebuild; see the warning below first
//
// --append copies every existing entry verbatim - clues, solution AND `score` - and generates only
// the indices past the end. A full rebuild is deterministic and reproduces the clues byte for byte
// (verified 2026-09-25 across every tier), but it RECOMPUTES `score` for the whole bank, and the
// score orders the warm-up pool: a changed scoring function would reorder it under players whose
// per-user counter points into it. Growing the bank should never be able to touch a single byte of
// what is already published, and append is the mode where that is true by construction.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import type { Clue, Solution } from "../src/shared/types.js";
import { clueKey } from "../src/shared/types.js";
import {
  Puzzle, Grid, classify, generate, oneLevelSolvable, forcedWithoutWhatIf, GREEN, YELLOW, RED, RNG, seedFromString,
} from "../src/server/engine.js";
import { FLAIR_TOKENS, TIME_TOKENS, THEMES, HOLIDAY_THEMES } from "../src/shared/themes.js";
import { renderClue } from "../src/shared/render.js";
import { difficultyScore } from "./difficulty.js";

type Tier = "tutorial" | "green" | "yellow" | "red";

interface BankEntry {
  themeId: string;
  tier: Tier;
  suspects: string[];
  objectTokens: string[];
  clues: Clue[];
  solution: Solution;
  score?: number; // offline difficulty score (higher = harder); orders the warm-up pool at runtime
  // Which generation of the bank this case belongs to. Absent = the original bank (0..159). The
  // runtime serves each tier batch by batch, so a new batch is played AFTER the one before it
  // rather than being shuffled into it - see LEVEL_BUCKETS in src/server/index.ts.
  batch?: number;
}

// A tutorial case is weak-forced, so the engine classifies it 🟢 - the tier name records intent
// (over-clued, built for the warm-up lane), the tag records what the solver says about it.
const TIER_TAG: Record<Tier, string> = { tutorial: GREEN, green: GREEN, yellow: YELLOW, red: RED };
const N = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 160);
const APPEND = process.argv.includes("--append");

// ⚠️ Indices 0..119 are PINNED. A live post stores its bank index in postData, so changing what
// sits at an index swaps the puzzle under an open post and throws away every player's board
// (`gridMatchesCtx` drops a grid whose shape no longer matches). New tiers are therefore APPENDED,
// never interleaved - the first 120 entries must keep byte-identical clues on every rebuild.
const PINNED = 120;
function tierFor(i: number): Tier {
  if (i < PINNED) return i % 6 === 0 ? "green" : "yellow"; // the original layout: 20 🟢 / 100 🟡
  // Append 15 tutorial + 25 green -> bank totals 15 tutorial / 45 green / 100 yellow. The plan's
  // target was 15/45/60; yellow stays at 100 because shrinking it means deleting pinned indices.
  // 🔴 is still not generated here: brute-force on every minimization step, an order of magnitude
  // more expensive - it belongs to a separate hardcore build.
  if (i < 160) return i - PINNED < 15 ? "tutorial" : "green";
  // Batch 2 (2026-09-25): 100 more 🟢. The daily default is green and the bank held only 45 of them,
  // served in a loop - by case #56 the green bucket had gone round once and was repeating. Yellow is
  // served only when the sub votes Harder, so it is not the resource that runs out.
  if (i < WINTER_FROM) return "green";
  // Batch 3 (2026-12-23): the winter holiday packs. The live sub has sat on 🟡 since case #71, so
  // each pack gets three 🟡 for the days the vote keeps it there and three 🟢 for a sub that votes
  // itself back down - 21 days of window, 21 cases a tier.
  if (i < WINTER_TO) return Math.floor((i - WINTER_FROM) / WINTER.length) % 2 === 0 ? "yellow" : "green";
  // Batch 4 (2026-12-23): a year of daily cases at every level, and the first 🔴. The owner asked
  // for "real hard" cases (where you have to guess and assume) and for easy, medium and hard to last
  // a year whatever the vote does. First three 🔴 per winter pack, so a sub voted up to hard during
  // this season still gets holiday cases; then the regular year.
  if (i < B4.greenFrom) return "red";
  if (i < B4.yellowFrom) return "green";
  if (i < B4.redFrom) return "yellow";
  if (i < B4.to) return "red";
  const slot = B5[i - B4.to];
  if (slot) return slot.tier;
  throw new Error(`no tier planned for index ${i} - add a batch before growing the bank`);
}
const WINTER = HOLIDAY_THEMES.filter((t) => t.season === "winter");
const WINTER_FROM = 260;
const WINTER_TO = WINTER_FROM + WINTER.length * 6;
const B4 = { winterRedFrom: WINTER_TO, greenFrom: WINTER_TO + 21, yellowFrom: WINTER_TO + 21 + 180,
  redFrom: WINTER_TO + 21 + 180 + 220, to: WINTER_TO + 21 + 180 + 220 + 280 };
// Batch 5 (2026-12-23): the holidays the owner chose - «под каждый праздник, по сути, нужны свои
// кейсы, хотя бы на 1 год вперед» - and next winter's again. A sub plays one case a day at a level
// nobody can know in advance, so every day of a window gets a case at EVERY level: a window of 8
// days is 8 🟢, 8 🟡 and 8 🔴. A pack whose story names its day (`days` in themes.ts) only ever goes
// out on that day, so per level it gets exactly one case per day it names and the window's other
// days rotate over the season's other packs. April Fools' is planned for its full 8 days although
// Easter takes the first four of them in 2027: in 2028 it has the whole week.
const HOLIDAY_PLAN: { season: string; days: number }[] = [
  { season: "valentine", days: 8 }, { season: "piday", days: 8 }, { season: "easter", days: 8 },
  { season: "aprilfools", days: 8 }, { season: "halloween", days: 8 }, { season: "winter", days: 21 },
];
const B5: { tier: Tier; theme: (typeof HOLIDAY_THEMES)[number] }[] = [];
for (const { season, days } of HOLIDAY_PLAN) {
  const packs = HOLIDAY_THEMES.filter((t) => t.season === season);
  const dated = packs.filter((t) => t.days?.length);
  const open = packs.filter((t) => !t.days?.length);
  if (!open.length) throw new Error(`season ${season} has no undated pack to fill its window`);
  for (const tier of ["green", "yellow", "red"] as Tier[]) {
    const row: (typeof HOLIDAY_THEMES)[number][] = [];
    for (const t of dated) for (let d = 0; d < t.days!.length; d++) row.push(t);
    for (let k = 0; row.length < days; k++) row.push(open[k % open.length]);
    for (const theme of row) B5.push({ tier, theme });
  }
}
const batchFor = (i: number): number | undefined =>
  i < 160 ? undefined : i < WINTER_FROM ? 2 : i < WINTER_TO ? 3 : i < B4.to ? 4 : 5;
const themeFor = (i: number) =>
  i >= WINTER_FROM && i < WINTER_TO ? WINTER[(i - WINTER_FROM) % WINTER.length]
    : i >= B4.winterRedFrom && i < B4.greenFrom ? WINTER[(i - B4.winterRedFrom) % WINTER.length]
      : i >= B4.to && B5[i - B4.to] ? B5[i - B4.to].theme
        : THEMES[i % THEMES.length];

// 🔴 as generated stops minimizing the moment the clue set stops being grid-forced, so it keeps
// every clue it had left at that point - 15-16 on a median case, up to 26. A second pass strips on
// (unique AND still 🔴), which takes the median to 11 and the range to 8-13 in a quarter of a second
// (measured on 24 samples). Then two gates: no more than RED_MAX_CLUES clues - a hard case should be
// short to read and long to think - and one level of what-ifs must finish it (`oneLevelSolvable`),
// which is both what makes it fair and what the 🔴 hint rung (engine.ts `supposeAdvice`) teaches.
// Last, the board and the cross-references taken in turns must NOT finish it (`forcedWithoutWhatIf`):
// `grid_forced` runs the grid alone, and 21 of the first 362 🔴 gave in to the two together - a
// player could close them without one what-if. The gate comes after every other one, so a case
// that passes it is the case the index always built, and only those 21 were drawn again.
const RED_MAX_CLUES = 13;
function stripRed(pz: Puzzle, clues: Clue[], rng: RNG): Clue[] {
  const grid = new Grid(pz);
  const keep = (c: Clue[]) => pz.count(c)[0] === 1 && !grid.grid_forced(c);
  let cur = clues.slice();
  const order = clues.slice(); rng.shuffle(order);
  for (const c of order) {
    if (cur.length <= 4) break;
    const sub = cur.filter((x) => clueKey(x) !== clueKey(c));
    if (keep(sub)) cur = sub;
  }
  return cur;
}

// Batch 2 is HARDER by construction - the owner's call (2026-09-25): "потруднее бы побольше". The
// original 45 greens spread across the whole green range (score -2..54, median 28), and the players
// who stayed were closing them in one to two minutes. So batch 2 has no easy band at all: three in
// five come from the hard band (score >= 34) and two in five from the middle (24..33). Still 🟢 -
// every one is solvable on the board, 12/12 - which is the line decision 42 drew and this does not
// cross; "harder" here means fewer and more relational load-bearing clues, not a board that stops
// helping. The band is a deterministic function of the index, so a rebuild reproduces it.
function bandFor(i: number): [number, number] | null {
  if (i < 160) return null;
  if (i < WINTER_FROM) return (i - 160) % 5 < 3 ? [34, Infinity] : [24, 33];
  // The winter 🟡 come from the top of the yellow range. On the live sub (cases #71-#145) the
  // regulars brought the yellow median down from 7.7 to 3.2 minutes; the band that still held them
  // longest was score 96+ (4.9 min median against 3.9 for 60-85). Winter 🟢 take batch 2's hard band.
  if (i < WINTER_TO) return tierFor(i) === "yellow" ? [92, Infinity] : [34, Infinity];
  // Batch 4: 🟢 as batch 2 (three in five from the hard band); 🟡 three in five from the top band
  // the winter cases came from, two in five from just above the old median - never below it.
  // 🔴 has no band: its gates are the clue cap and the one-level what-if, not the score.
  const t = tierFor(i);
  // Batch 5's holiday cases are cut as the winter ones were: 🟢 from the hard band, 🟡 from the top.
  if (i >= B4.to) return t === "green" ? [34, Infinity] : t === "yellow" ? [92, Infinity] : null;
  if (t === "green") return (i - B4.greenFrom) % 5 < 3 ? [34, Infinity] : [24, 33];
  if (t === "yellow") return (i - B4.yellowFrom) % 5 < 3 ? [92, Infinity] : [84, 91];
  return null;
}

// In --append mode the existing file is the source of truth for every index it already holds.
const existing: BankEntry[] = APPEND
  ? JSON.parse(readFileSync(new URL("../src/server/bank.json", import.meta.url), "utf8"))
  : [];
// Append with an N below the bank's length used to write the first N entries back - a silent
// truncation of published cases, one stale `npm run build:bank` away. It is refused instead.
if (APPEND && N < existing.length) {
  console.error(`refusing: N=${N} is below the ${existing.length} cases already in the bank - nothing written`);
  process.exit(1);
}

// One index, built from nothing but the index: every seed is `logic-thread:v1:${i}:${attempt}`, so
// a case comes out the same whatever else is built alongside it, in whatever order. That is what
// lets --part build a range in a process of its own.
function buildEntry(i: number): BankEntry | null {
  const theme = themeFor(i);
  const tier = tierFor(i);
  const objectTokens = Object.keys(theme.objects);
  const cats = { flair: [...FLAIR_TOKENS], time: [...TIME_TOKENS], object: objectTokens };
  const band = bandFor(i);
  // 24 attempts for the original indices - that is what they were built with, and a rebuild must
  // reproduce them. A banded slot rejects most candidates on purpose, so it gets far more.
  const maxAttempts = band ? 800 : 24;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = new RNG(seedFromString(`logic-thread:v1:${i}:${attempt}`));
    const res = generate(tier, rng, theme.suspects, cats, tier === "red" ? 30 : 60);
    if (!res) continue;
    const [solution, generated] = res;
    let clues = generated;
    if (tier === "red") {
      const pz = new Puzzle(theme.suspects, cats, [], solution);
      clues = stripRed(pz, generated, new RNG(seedFromString(`logic-thread:v1:${i}:${attempt}:strip`)));
      if (clues.length > RED_MAX_CLUES || !oneLevelSolvable(pz, clues) || forcedWithoutWhatIf(pz, clues)) continue;
    }
    const info = classify(new Puzzle(theme.suspects, cats, clues, solution));
    if (info.tier !== TIER_TAG[tier] || info.solutions !== 1) continue;
    // sanity: rendering all clues must not fail (all tokens exist in the theme)
    for (const c of clues) renderClue(c, theme);
    const candidate: BankEntry = { themeId: theme.id, tier, suspects: theme.suspects, objectTokens, clues, solution };
    if (band) {
      const sc = difficultyScore(candidate);
      if (sc < band[0] || sc > band[1]) continue;
    }
    const batch = batchFor(i);
    if (batch !== undefined) candidate.batch = batch;
    return candidate;
  }
  return null;
}

// --part=FROM:TO builds [FROM, TO) into bank.part-FROM-TO.json and stops; --merge appends every
// part file, in order, to the bank. The batch-4 🔴 take ~37 s each, so a year of them is three hours
// in one process and a quarter of an hour in twelve. Merge refuses a gap, an overlap or a failed case.
const PART = process.argv.find((a) => a.startsWith("--part="))?.slice(7);
const partUrl = (from: number, to: number) => new URL(`../src/server/bank.part-${from}-${to}.json`, import.meta.url);
if (PART) {
  const [from, to] = PART.split(":").map(Number);
  const out: BankEntry[] = [];
  for (let i = from; i < to; i++) {
    const e = buildEntry(i);
    if (!e) { console.error(`[FAIL] i=${i}: not built - part not written`); process.exit(1); }
    e.score = difficultyScore(e);
    out.push(e);
    console.log(`part ${from}-${to}: ${i} ${e.tier} ${e.themeId} clues=${e.clues.length} score=${e.score}`);
  }
  writeFileSync(partUrl(from, to), JSON.stringify(out) + "\n");
  process.exit(0);
}

const bank: BankEntry[] = [];
let fails = 0;
const dist: Record<Tier, number> = { tutorial: 0, green: 0, yellow: 0, red: 0 };

if (process.argv.includes("--merge")) {
  const dir = new URL("../src/server/", import.meta.url);
  const parts = readdirSync(dir).map((f) => /^bank\.part-(\d+)-(\d+)\.json$/.exec(f))
    .filter((m): m is RegExpExecArray => !!m).map((m) => [Number(m[1]), Number(m[2])] as [number, number])
    .sort((x, y) => x[0] - y[0]);
  let at = existing.length;
  for (const [from, to] of parts) {
    if (from !== at) { console.error(`refusing: part ${from}-${to} does not start at ${at} - nothing written`); process.exit(1); }
    const got = JSON.parse(readFileSync(partUrl(from, to), "utf8")) as BankEntry[];
    if (got.length !== to - from) { console.error(`refusing: part ${from}-${to} holds ${got.length} cases`); process.exit(1); }
    existing.push(...got);
    at = to;
  }
  if (at !== N) { console.error(`refusing: the parts end at ${at}, not at N=${N} - nothing written`); process.exit(1); }
}

const appendFrom = existing.length;
for (let i = 0; i < N; i++) {
  if (i < existing.length) { bank.push(existing[i]); dist[existing[i].tier]++; continue; }
  const entry = buildEntry(i);
  if (!entry) { console.log(`[FAIL] i=${i} theme=${themeFor(i).id} tier=${tierFor(i)}: not built`); fails++; continue; }
  bank.push(entry);
  dist[entry.tier]++;
}

// Offline difficulty score. The runtime reads it to order the warm-up pool easiest-first;
// scripts/difficulty.ts reads it to inspect the spread.
// In append mode ONLY the new entries are scored - an existing score is part of what is published.
for (const e of bank.slice(appendFrom)) e.score ??= difficultyScore(e);

const outUrl = new URL("../src/server/bank.json", import.meta.url);
writeFileSync(outUrl, JSON.stringify(bank, null, 0) + "\n");

const avgClues = (t: Tier) => {
  const g = bank.filter((e) => e.tier === t);
  return g.length ? (g.reduce((a, b) => a + b.clues.length, 0) / g.length).toFixed(1) : "-";
};
const scoreSpan = (t: Tier) => {
  const s = bank.filter((e) => e.tier === t).map((e) => e.score!);
  return s.length ? `${Math.min(...s)}..${Math.max(...s)}` : "-";
};
console.log(`Built ${bank.length}/${N} cases -> src/server/bank.json`);
console.log(
  `Tiers: 📘 tutorial ${dist.tutorial} · 🟢 ${dist.green} · 🟡 ${dist.yellow} · 🔴 ${dist.red}`,
);
for (const t of ["tutorial", "green", "yellow", "red"] as Tier[])
  if (dist[t]) console.log(`  ${t.padEnd(8)}: avg clues ${avgClues(t)} · score ${scoreSpan(t)}`);
console.log(fails === 0 ? "All cases passed verification ✅" : `FAILURES: ${fails} ❌`);
console.log("Next: npx tsx scripts/check-solvability.ts (tutorial + green must be 12/12)");

// Show an example (first case) for an eyeball check of the clue text
const first = bank[0];
if (first) {
  const theme = [...THEMES, ...HOLIDAY_THEMES].find((t) => t.id === first.themeId)!;
  console.log(`\nExample - ${theme.title} (${first.tier}):`);
  first.clues.forEach((c, k) => console.log(`  ${k + 1}. ${renderClue(c, theme)}`));
}

process.exit(fails ? 1 : 0);
