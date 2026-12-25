// Holiday seasons. The publisher reads this table: inside a window, on the UTC date a case is
// published on (postData.date), it prefers that season's own cases (`season` on a theme in
// themes.ts). The decor is the case's, not the calendar's: a holiday case wears its season's decor
// for good - in the archive in March too - and an ordinary case wears none, even one published
// inside a window (src/server/index.ts, postSeason; owner, 2026-12-24). A season with no decor in
// the client (src/client/season.ts) draws nothing: there is no failure mode that breaks a card.

export interface Season {
  id: string;
  name: string;
  // Fixed-date seasons repeat every year: "MM-DD" bounds, inclusive, and a window may wrap the new
  // year (from > to). Moving holidays list their windows per year instead, as "YYYY-MM-DD" pairs.
  from?: string;
  to?: string;
  dated?: [string, string][];
}

export const SEASONS: Season[] = [
  // Christmas and New Year as one season: two weeks before, a week after (owner, 2026-12-23).
  { id: "winter", name: "Winter holidays", from: "12-18", to: "01-07" },
  // The rest the owner chose the same day - "День святого Валентина, да… День Пи… 1 апреля можно,
  // Хэллоуин, да. Пасха, ну можно" - each from a week before up to the day itself.
  { id: "valentine", name: "Valentine's Day", from: "02-07", to: "02-14" },
  { id: "piday", name: "Pi Day", from: "03-07", to: "03-14" },
  // Easter moves (Western reckoning, the subreddit's): the week up to Easter Sunday, per year. It is
  // listed before April Fools' because the two can overlap - 2027's Easter week runs to 28 March,
  // so April Fools' has 29 March to 1 April that year; in 2029 Easter Sunday IS 1 April.
  {
    id: "easter", name: "Easter",
    dated: [["2027-03-21", "2027-03-28"], ["2028-04-09", "2028-04-16"], ["2029-03-25", "2029-04-01"],
      ["2030-04-14", "2030-04-21"], ["2031-04-06", "2031-04-13"]],
  },
  { id: "aprilfools", name: "April Fools' Day", from: "03-25", to: "04-01" },
  { id: "halloween", name: "Halloween", from: "10-24", to: "10-31" },
];

const inFixed = (md: string, from: string, to: string): boolean =>
  from <= to ? md >= from && md <= to : md >= from || md <= to;

/** The season a UTC date (YYYY-MM-DD) falls in, or null. The first match wins. */
export function seasonFor(date: string | null | undefined): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const md = date.slice(5);
  for (const s of SEASONS) {
    if (s.from && s.to && inFixed(md, s.from, s.to)) return s.id;
    if (s.dated?.some(([a, b]) => date >= a && date <= b)) return s.id;
  }
  return null;
}
