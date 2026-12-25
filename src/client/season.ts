// Holiday decor. The server names the season a case belongs to (`season` on /api/preview and
// /api/daily: a holiday case's own season, null for an ordinary case - src/server/index.ts,
// postSeason); this module only draws it. Everything it adds is aria-hidden and pointer-events: none, in two absolutely positioned
// layers of its own, so a decorated card has exactly the layout of an undecorated one: the 320px
// feed slot is budgeted to the pixel, and a garland is not allowed to cost any of it.
//
// Two layers per host. `back` lies on the paper UNDER the text (snow, glitter, graph paper): it can
// cover the whole sheet because it never hides a letter. `front` lies over it and is kept to the
// free bands (above the first line, beside the title, the margins), so it never touches a word.
//
// Unknown or null season: nothing is drawn and any previous decor is removed.

const SVG = "http://www.w3.org/2000/svg";

/** The feed card, the board's casebar, the board's page under the casebar, the desk a sheet lies
    on (the splash round the card, the result screen round its sheet), the board's control strip,
    and the standings and result sheets. */
export type Surface = "cover" | "bar" | "page" | "desk" | "foot" | "sheet";

interface Paint { front: HTMLElement; back: HTMLElement; width: number; height: number; surface: Surface }
type Decor = (p: Paint) => void;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function svgBox(w: number, h: number, cls: string, x = 0, y = -1): SVGSVGElement {
  const svg = svgEl("svg", { class: cls, width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  svg.style.left = `${x}px`;
  svg.style.top = `${y}px`;
  return svg;
}

/** A seeded generator: the same card gets the same snow on every redraw and in both themes. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Up to `n` points over w×h, no two closer than `gap` (an even sprinkle rather than clumps), and
    none within `m` px of a box in `avoid`. */
function scatter(n: number, w: number, h: number, r: () => number, gap: number, pad = 0,
  avoid: DOMRect[] = [], m = 0): [number, number][] {
  const pts: [number, number][] = [];
  for (let tries = 0; pts.length < n && tries < n * 40; tries++) {
    const x = pad + r() * (w - 2 * pad), y = pad + r() * (h - 2 * pad);
    if (avoid.some((b) => x > b.left - m && x < b.right + m && y > b.top - m && y < b.bottom + m)) continue;
    if (pts.every(([u, v]) => (u - x) ** 2 + (v - y) ** 2 >= gap * gap)) pts.push([x, y]);
  }
  return pts;
}

/** The boxes of every line of text on the host, relative to the layer: where nothing from the
    back layer comes to rest, so no flake or mote ever sits under a letter. */
function inkRects(layer: HTMLElement): DOMRect[] {
  const host = layer.parentElement!;
  const a = layer.getBoundingClientRect();
  const out: DOMRect[] = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent?.trim() || n.parentElement?.closest(".sz, .sz-back")) continue;
    range.selectNodeContents(n);
    for (const b of range.getClientRects()) {
      if (b.width && b.height) out.push(new DOMRect(b.left - a.left, b.top - a.top, b.width, b.height));
    }
  }
  return out;
}

const f1 = (v: number) => v.toFixed(1);

const relBox = (layer: HTMLElement, el: Element): DOMRect => {
  const a = layer.getBoundingClientRect(), b = el.getBoundingClientRect();
  return new DOMRect(b.left - a.left, b.top - a.top, b.width, b.height);
};

/** Where nothing scattered on the back layer may come to rest: every line of text, every drawn
    rule (a flake on a cell border or a button outline reads as a mark on it), and the item row
    whole (a flake between two pictures reads as a fifth item). */
function keepOut(layer: HTMLElement): DOMRect[] {
  const out = inkRects(layer);
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>("*")) {
    if (el.closest(".sz, .sz-back") || !el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    const b = relBox(layer, el);
    if (parseFloat(cs.borderTopWidth) > 0) out.push(new DOMRect(b.x, b.y, b.width, 1));
    if (parseFloat(cs.borderBottomWidth) > 0) out.push(new DOMRect(b.x, b.bottom - 1, b.width, 1));
    if (parseFloat(cs.borderLeftWidth) > 0) out.push(new DOMRect(b.x, b.y, 1, b.height));
    if (parseFloat(cs.borderRightWidth) > 0) out.push(new DOMRect(b.right - 1, b.y, 1, b.height));
  }
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(".items")) {
    if (el.offsetHeight) out.push(relBox(layer, el));
  }
  return out;
}

/** Boxes grown by `dx` sideways and `dy` up and down. */
const grow = (boxes: DOMRect[], dx: number, dy = dx): DOMRect[] =>
  boxes.map((b) => new DOMRect(b.x - dx, b.y - dy, b.width + 2 * dx, b.height + 2 * dy));

/** The boxes of the host's own elements matching `sel`, relative to the layer. */
const boxesOf = (layer: HTMLElement, sel: string): DOMRect[] =>
  [...layer.parentElement!.querySelectorAll<HTMLElement>(sel)]
    .filter((e) => e.offsetHeight > 0 && !e.closest(".sz, .sz-back"))
    .map((e) => relBox(layer, e));

const meets = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The board's blocks: the clue list and the grid are where people read, so snow on the board
    lies only in the paper between and around them. */
function pageBlocks(layer: HTMLElement): DOMRect[] {
  const out = inkRects(layer);
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(".cluehead, .clue-list, .board, .boardhelp, .notice")) {
    if (el.offsetHeight && !el.hidden) out.push(relBox(layer, el));
  }
  return out;
}

/** A mask for a drawing that lies under the text: hidden wherever it would pass under a line, so
    every word sits on clean paper and the drawing lies round the words. `boxes` are relative to
    the layer; the svg may sit anywhere on it. */
function knockout(svg: SVGSVGElement, boxes: DOMRect[], id: string, pad = 2): string {
  const w = Number(svg.getAttribute("width")), h = Number(svg.getAttribute("height"));
  const sx = parseFloat(svg.style.left) || 0, sy = parseFloat(svg.style.top) || 0;
  const defs = svg.querySelector(":scope > defs") ?? svg.insertBefore(svgEl("defs", {}), svg.firstChild);
  const m = defs.appendChild(svgEl("mask", { id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: w, height: h }));
  m.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#fff" }));
  for (const b of boxes) {
    m.appendChild(svgEl("rect", { x: f1(b.x - sx - pad), y: f1(b.y - sy - pad / 2), width: f1(b.width + 2 * pad), height: f1(b.height + pad), rx: 1.5, fill: "#000" }));
  }
  return `url(#${id})`;
}

/** The text and the item row - what a knocked-out drawing leaves clean. */
function words(layer: HTMLElement): DOMRect[] {
  const out = inkRects(layer);
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(".items")) {
    if (el.offsetHeight) out.push(relBox(layer, el));
  }
  return out;
}

// The back layer stops at every button: a wash or a mote inside the outlined button reads as a
// disabled or dirty control, and the filled one would hide it anyway, so the two would differ. On
// the bar it stops at the stamp too; the card's stamp is paper instead (season.css), which hides
// what lies behind it exactly to its tilted edge.
const HOLES: Record<Surface, string> = {
  cover: "button", bar: "button, .stamp.tier", page: "button", desk: "", foot: "button",
  // a ghost button on a sheet has no outline: a hole round it in the lights' glow would draw one
  sheet: "button:not(.ghost)",
};
function cutHoles(back: HTMLElement, surface: Surface): void {
  // the desk lies under the sheet, so the sheet's own paper already hides it at every button
  if (!HOLES[surface]) { back.style.clipPath = ""; return; }
  const a = back.getBoundingClientRect();
  let d = `M0 0H${f1(a.width)}V${f1(a.height)}H0Z`;
  let n = 0;
  for (const el of back.parentElement!.querySelectorAll<HTMLElement>(HOLES[surface])) {
    if (el.closest(".sz, .sz-back")) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    d += `M${f1(b.left - a.left - 1)} ${f1(b.top - a.top - 1)}h${f1(b.width + 2)}v${f1(b.height + 2)}h${f1(-b.width - 2)}Z`;
    n++;
  }
  back.style.clipPath = n ? `path(evenodd, "${d}")` : "";
}

// ── where the free room is ──────────────────────────────────────────────────────────────────────

// Decor in the top band hangs from the host's top edge and stops GAP px above the first line of
// text under it - a box that starts above its letters' ink, so the paper between is wider than GAP.
const GAP = 1;
const MIN_SCALE = 0.5;

// The text a strand must stay above, per surface: the card's head, the board's case line.
const CLEAR: Record<Surface, string> = {
  cover: ".wordmark, .cno, .ctitle",
  bar: ".case-no, .case-title, .hud",
  page: ".cluehead",
  desk: "",
  foot: "",
  sheet: ".st-back, .st-title, .st-meta, .r-back, .closestamp, .hero > *",
};

/** Room between the layer's top edge and the first line of text that stands under its first `span`
    px. Measured from the layer, not the host: the card's border would otherwise be counted as room. */
function freeBand(layer: HTMLElement, surface: Surface, span: number, x0 = 0): number {
  const a = layer.getBoundingClientRect();
  let free = Infinity;
  if (!CLEAR[surface]) return free;
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(CLEAR[surface])) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.left - a.left >= span || r.right - a.left <= x0) continue;
    free = Math.min(free, r.top - a.top);
  }
  return free;
}

/** The box of an element's text, not of the element: a block div spans the whole row. */
function inkBox(el: Element): DOMRect {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect();
}

/** The tier stamp, relative to the layer, when it stands in the top band. */
function stampAt(layer: HTMLElement): DOMRect | null {
  const stamp = layer.parentElement!.querySelector<HTMLElement>(".stamp.tier");
  if (!stamp || !stamp.offsetParent) return null;
  const a = layer.getBoundingClientRect(), b = stamp.getBoundingClientRect();
  if (b.top - a.top >= 28) return null;
  return new DOMRect(b.left - a.left, b.top - a.top, b.width, b.height);
}

/** A strand along the top edge ends short of the stamp, tied off there rather than running on. */
function strandSpan(layer: HTMLElement, width: number): number {
  const s = stampAt(layer);
  return s ? Math.max(60, Math.round(s.x) - 4) : width;
}

/** On the result sheet the strand runs between the close button in its corner and the CLOSED
    stamp in the other, over the kicker: the room is already there, so the sheet gives up none of
    its height (its standings rows are what a band of its own would cost). */
function sheetSpan(layer: HTMLElement, width: number): [number, number] {
  const a = layer.getBoundingClientRect();
  let x0 = 0, x1 = width;
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(":scope > .r-back, :scope > .closestamp, :scope > .st-head > .st-back")) {
    const b = el.getBoundingClientRect();
    if (!b.width || b.top - a.top >= 28) continue;
    if (b.left - a.left < width / 2) x0 = Math.max(x0, b.right - a.left + 6);
    else x1 = Math.min(x1, b.left - a.left - 6);
  }
  return [x0, x1];
}

// The free box at the top of the head: right of the text on the left, left of the stamp, above
// the next line down. One object stands there, or nothing.
const LEFT: Record<Surface, string> = {
  cover: ".wordmark, .cno", bar: ".case-no, .case-title", page: "", desk: "", foot: "", sheet: "",
};
const BELOW: Record<Surface, string> = { cover: ".ctitle", bar: ".hud", page: "", desk: "", foot: "", sheet: "" };
function topGap(layer: HTMLElement, surface: Surface, width: number): { x0: number; x1: number; h: number } {
  const a = layer.getBoundingClientRect();
  const host = layer.parentElement!;
  let x0 = 0;
  if (LEFT[surface]) {
    for (const el of host.querySelectorAll(LEFT[surface])) {
      const r = inkBox(el);
      if (r.width) x0 = Math.max(x0, r.right - a.left);
    }
  }
  const s = stampAt(layer);
  const x1 = s ? s.x : width;
  let h = layer.clientHeight;
  if (BELOW[surface]) {
    for (const el of host.querySelectorAll<HTMLElement>(BELOW[surface])) {
      const r = el.getBoundingClientRect();
      if (r.height && r.top - a.top > 6) h = Math.min(h, r.top - a.top);
    }
  }
  return { x0: x0 + 8, x1: x1 - 8, h: h - GAP - 1 };
}

/** The card's free box right of the title: under the stamp, above the item row. */
function headGap(layer: HTMLElement): DOMRect | null {
  const host = layer.parentElement!;
  const title = host.querySelector(".ctitle");
  const next = [...host.querySelectorAll<HTMLElement>(".rules, .tierline, .items, .docket")].find((e) => e.offsetHeight > 0);
  if (!title || !next) return null;
  const a = layer.getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(title);
  let x0 = 0, y0 = Infinity;
  for (const b of r.getClientRects()) {
    x0 = Math.max(x0, b.right - a.left);
    y0 = Math.min(y0, b.top - a.top);
  }
  const s = stampAt(layer);
  if (s) y0 = Math.max(y0, s.y + s.height);
  const y1 = next.getBoundingClientRect().top - a.top;
  const x1 = layer.clientWidth - 14;
  const box = new DOMRect(x0 + 10, y0 + 3, x1 - x0 - 10, y1 - y0 - 6);
  return box.width > 0 && box.height > 0 ? box : null;
}

/** Paper left under the last row of content (the card's buttons): the bottom margin. */
function bottomRoom(layer: HTMLElement): number {
  const host = layer.parentElement!;
  const a = layer.getBoundingClientRect();
  let low = 0;
  for (const el of host.children) {
    if (el.classList.contains("sz") || el.classList.contains("sz-back") || !(el as HTMLElement).offsetHeight) continue;
    low = Math.max(low, el.getBoundingClientRect().bottom - a.top);
  }
  return layer.clientHeight - low;
}

// ── painting ────────────────────────────────────────────────────────────────────────────────────

// One set of watchers per host, replaced on every repaint.
const watching = new WeakMap<HTMLElement, { disconnect(): void }>();

/**
 * Draw `season` on `host` (the splash card, the board's casebar, or the board's page). Idempotent:
 * repaints from scratch, and on a resize redraws everything whose geometry depends on the host.
 */
export function paintSeason(host: HTMLElement, season: string | null | undefined, surface: Surface): void {
  for (const old of host.querySelectorAll(":scope > .sz, :scope > .sz-back")) old.remove();
  watching.get(host)?.disconnect();
  watching.delete(host);
  delete host.dataset.season;
  if (!season) return;
  const decor = DECOR[season];
  if (!decor) return;
  // only the winter decor knows the desk, the control strip and the sheets; a variant for the
  // owner's pick draws on the card, the bar and the page, and nowhere it was never drawn for
  if ((surface === "desk" || surface === "foot" || surface === "sheet") && season !== "winter") return;
  host.dataset.season = season;
  const back = document.createElement("div");
  back.className = `sz-back sz-${surface}`;
  const front = document.createElement("div");
  front.className = `sz sz-${surface}`;
  for (const l of [back, front]) l.setAttribute("aria-hidden", "true");
  host.prepend(back, front);
  // What happens once - the lights coming on, a spider letting itself down - happens when the card
  // arrives; a redraw for a new width is not an arrival.
  let first = true;
  const draw = () => {
    back.textContent = "";
    front.textContent = "";
    for (const l of [back, front]) l.classList.toggle("sz-still", !first);
    first = false;
    decor({ front, back, width: host.clientWidth, height: host.clientHeight, surface });
    cutHoles(back, surface);
  };
  draw();
  if (typeof ResizeObserver !== "undefined") {
    // Redraw when what the drawing is measured against moves, not only the host: a desk is drawn
    // round its sheet (the splash card trims itself after rendering, the result sheet comes in
    // late), the card asks its desk whether the lights hang there (a window that only grows taller
    // resizes the desk, not the card), and the strip's snow stops at the hint slip over it.
    const also: HTMLElement[] = [];
    if (surface === "desk") also.push(...host.querySelectorAll<HTMLElement>(":scope > #card, :scope > .rsheet"));
    if (surface === "cover" && host.parentElement) also.push(host.parentElement);
    // The card trims itself to its slot without changing size (splash.ts, fitBrief: the rules line,
    // then the words under the items, go): the snow's holes are cut round the words, so they are
    // redrawn whenever a block of the card's text moves or goes (checker, round 10).
    if (surface === "cover") also.push(...host.querySelectorAll<HTMLElement>(":scope > :not(.sz):not(.sz-back), :scope > .brief > *"));
    if (surface === "foot") also.push(...document.querySelectorAll<HTMLElement>("#notice, #nudge"));
    const key = () => host.className + "|" +
      [host, ...also].map((e) => `${e.offsetTop}:${e.offsetWidth}x${e.offsetHeight}`).join("/");
    let seen = key();
    const redraw = () => {
      if (key() === seen) return;
      seen = key();
      draw();
    };
    const ro = new ResizeObserver(redraw);
    for (const e of [host, ...also]) ro.observe(e);
    // The hint slip can move without changing size: it flips to the far end of the board from the
    // cell it names (data-anchor), and a resize watcher never hears of that.
    const mo = new MutationObserver(redraw);
    if (surface === "foot") {
      for (const e of also) mo.observe(e, { attributes: true, attributeFilter: ["class", "data-anchor", "hidden", "style"] });
    }
    if (surface === "cover") mo.observe(host, { attributes: true, attributeFilter: ["class"] });
    watching.set(host, { disconnect: () => { ro.disconnect(); mo.disconnect(); } });
  }
}

// ── winter: snow on the edge, lights under it, snow on the paper ─────────────────────────────

/** Snow lying along the top edge: on the card it sits on the paper's edge like snow on a box lid,
    on the board along the top of the screen. Returns how far below the edge its hem reaches, so
    a garland can hang from under it. */
function snowcap(front: HTMLElement, width: number, surface: Surface): number {
  // the result sheet lies on the desk like the card does: its snow sits on its edge, over the night
  const cover = surface === "cover" || (surface === "sheet" && front.parentElement!.classList.contains("rsheet"));
  const r = rng(11);
  const W = width + 2;
  const base = cover ? 6 : 0;          // the edge, in the drawing's own coordinates
  const hem = cover ? 1.3 : 3.4;
  const svg = svgBox(W, base + 9, "sz-snowcap", -1, -1 - base);
  // on the board's strip the stamp stands right under the edge (on the card it is lower)
  const st = cover ? null : stampAt(front);
  const tops: [number, number][] = [];
  for (let x = 0; x < W; x += 8 + 10 * r()) tops.push([x, base - (cover ? 2.2 + 2.8 * r() : 0)]);
  tops.push([W, base - (cover ? 2.4 : 0)]);
  let d = `M 0 ${base + hem} L 0 ${f1(tops[0][1])}`;
  for (let i = 1; i < tops.length; i++) {
    const [px, py] = tops[i - 1], [qx, qy] = tops[i];
    d += ` Q ${f1((px + qx) / 2)} ${f1(Math.min(py, qy) - (cover ? 1.4 : 0))} ${f1(qx)} ${f1(qy)}`;
  }
  d += ` L ${W} ${base + hem}`;
  // the hem, right to left: a thin edge with a drip here and there
  for (let x = W; x > 0;) {
    const nx = Math.max(0, x - (12 + 24 * r()));
    if (r() < 0.5 && x - nx > 9) {
      const m = (x + nx) / 2, deep = hem + 1.6 + 2.4 * r();
      // no drip over the stamp: it would hang on the stamp's frame
      if (!st || m + 4 < st.x + 1 || m - 4 > st.right + 1) {
        d += ` L ${f1(m + 2.6)} ${base + hem} Q ${f1(m)} ${f1(base + deep + 1.5)} ${f1(m - 2.6)} ${base + hem}`;
      }
    }
    const wob = cover ? 0 : 0.9 * r();
    const thin = st && nx > st.x - 6 && nx < st.right + 6;
    d += ` L ${f1(nx)} ${f1(base + (thin ? 1.4 : hem + wob))}`;
    x = nx;
  }
  svg.appendChild(svgEl("path", { d: d + " Z", class: "sz-snowcap-fill" }));
  front.appendChild(svg);
  return cover ? 0 : hem + 0.5;
}

// How far below its swag's lowest point a bulb reaches at scale 1: the cap (-.6), the glass's
// centre at 4.6 and its rim at 8.3, plus half the glass's .6 outline.
const BULB = 8.6;
const COATS = ["r", "b", "g", "p"];
let uid = 0;

/** The top of the first text under [x0, x1] on the host, relative to the layer: how far a bulb
    hanging there may reach. */
function bandAt(layer: HTMLElement, surface: Surface, x0: number, x1: number): number {
  const a = layer.getBoundingClientRect();
  let free = Infinity;
  for (const el of layer.parentElement!.querySelectorAll<HTMLElement>(CLEAR[surface])) {
    if (!el.offsetHeight) continue;
    const r = inkBox(el);
    if (!r.width || r.right - a.left < x0 || r.left - a.left > x1) continue;
    free = Math.min(free, r.top - a.top);
  }
  return free;
}

/** A wire draped along the top edge in swags, a bulb at each swag's lowest point, each bulb
    throwing its light on the paper round it. The swags hang as deep as the room under them: shallow
    over the wordmark, deeper over the empty paper beside it - never into a word. On the card the
    bulbs are the four coat colours - the evidence colours dressed up for the season. On the board
    they burn warm white: there the coats ARE the evidence, and a string of them over the clues
    would be four more of them to read. The pools of light lie on the paper UNDER the text: a
    letter the light reaches is lit, never veiled. */
function garland(front: HTMLElement, back: HTMLElement, width: number, surface: Surface, drop: number): void {
  const cover = surface === "cover";
  const sheet = surface === "sheet";
  const [x0, span] = sheet ? sheetSpan(front, width) : [0, strandSpan(front, width)];
  // On a sheet the first line can sit 11px under the edge (the narrow result sheet's kicker), so the
  // bulbs are sized by that line's own top, not its box's, and keep more air over it.
  const gap = sheet ? 2.5 : GAP;
  const free = sheet ? Math.min(freeBand(front, surface, span, x0), bandAt(front, surface, x0, span)) : freeBand(front, surface, span, x0);
  const scale = Math.min(cover ? 1.35 : 1.1, (free - drop - gap - 1.5) / BULB);
  if (scale < MIN_SCALE || span - x0 < 60) return;
  const n = Math.max(2, Math.round((span - x0) / (30 * scale)));
  const step = (span - x0) / n;
  const deepest = cover ? 13 : 3;
  const svg = svgBox(span, Math.ceil(drop + deepest + 40 * scale), "sz-lights", 0, -1);
  // The standings and result sheets carry no evidence, so their string is coloured like the card's.
  const tones = cover || surface === "sheet" ? COATS : ["w"];
  // An id of its own per drawing: the game keeps four sheets in the document, three of them
  // display:none, and a gradient referenced from inside a hidden one paints nothing.
  const gid = `sz-glow-${surface}-${++uid}`;
  const defs = svgEl("defs", {});
  for (const t of tones) {
    const g = svgEl("radialGradient", { id: `${gid}-${t}` });
    for (const [o, a] of [[0, 1], [0.22, 0.6], [0.55, 0.18], [1, 0]]) {
      g.appendChild(svgEl("stop", { offset: o, "stop-opacity": a, style: `stop-color: var(--sz-bulb-${t})` }));
    }
    defs.appendChild(g);
  }
  const glows = svgEl("g", { class: "sz-glows" });
  const bulbs = svgEl("g", {});
  let d = `M ${f1(x0)} ${drop + 0.5}`;
  for (let i = 0; i < n; i++) {
    const cx = x0 + i * step + step / 2;
    const room = bandAt(front, surface, cx - 4 * scale, cx + 4 * scale) - gap - drop - BULB * scale;
    const dip = Math.max(1.5, Math.min(deepest, room));
    const cy = drop + dip + 4.6 * scale;
    d += ` Q ${f1(cx)} ${f1(drop + 2 * dip)} ${f1(x0 + (i + 1) * step)} ${drop + 0.5}`;
    const t = tones[i % tones.length];
    glows.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: f1(16 * scale), fill: `url(#${gid}-${t})`, class: "sz-glow", style: `--i:${i};--bd:${f1(2.4 + ((i * 7) % 5) * 0.45)}s` }));
    const g = svgEl("g", { class: "sz-bulb", style: `--b:var(--sz-bulb-${t});--i:${i}` });
    g.appendChild(svgEl("rect", { x: f1(cx - 1.5 * scale), y: f1(drop + dip - 0.6 * scale), width: f1(3 * scale), height: f1(2.4 * scale), rx: 0.5, class: "sz-cap" }));
    g.appendChild(svgEl("ellipse", { cx: f1(cx), cy: f1(cy), rx: f1(2.7 * scale), ry: f1(3.7 * scale), class: "sz-glass" }));
    g.appendChild(svgEl("ellipse", { cx: f1(cx - 0.9 * scale), cy: f1(cy - 1.2 * scale), rx: f1(0.7 * scale), ry: f1(1.3 * scale), class: "sz-shine" }));
    bulbs.appendChild(g);
  }
  const lit = svgBox(span, Math.ceil(drop + deepest + 40 * scale), "sz-lights", 0, -1);
  lit.append(defs, glows);
  back.appendChild(lit);
  svg.append(svgEl("path", { d, class: "sz-wire" }),
    svgEl("circle", { cx: f1(Math.min(span - 0.5, width - 1.6)), cy: drop + 1, r: f1(1.3 * scale), class: "sz-cap" }), bulbs);
  // a strand that starts away from the edge is tied off at that end too
  if (x0 > 0) svg.appendChild(svgEl("circle", { cx: f1(x0 + 0.5), cy: drop + 1, r: f1(1.3 * scale), class: "sz-cap" }));
  front.appendChild(svg);
}

function flakePath(cx: number, cy: number, s: number): string {
  let d = "";
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    d += `M ${f1(cx)} ${f1(cy)} L ${f1(cx + s * Math.cos(a))} ${f1(cy + s * Math.sin(a))} `;
    const bx = cx + 0.56 * s * Math.cos(a), by = cy + 0.56 * s * Math.sin(a);
    for (const t of [-1, 1]) {
      const b = a + t * 0.8;
      d += `M ${f1(bx)} ${f1(by)} L ${f1(bx + 0.34 * s * Math.cos(b))} ${f1(by + 0.34 * s * Math.sin(b))} `;
    }
  }
  return d;
}

/** Drifting things on the paper behind the text. On the card they fall, slowly and for good - the
    feed card is a window onto the season; on the board they lie still, because the board is where
    people think. `make(x, y)` draws one at its resting place. */
function drift(svg: SVGElement, pts: [number, number][], h: number, fall: boolean, r: () => number,
  make: (x: number, y: number) => SVGElement, slow = 1): void {
  for (const [x, y] of pts) {
    const el = make(x, y);
    if (!fall) { svg.appendChild(el); continue; }
    const dur = (12 + 10 * r()) * slow;
    const g = svgEl("g", {
      class: "sz-fall",
      style: `--from:${f1(-y - 12)}px;--to:${f1(h - y + 12)}px;--dur:${f1(dur)}s;--del:${f1(-dur * r())}s;--sway:${f1(10 * r() - 5)}px`,
    });
    g.appendChild(el);
    svg.appendChild(g);
  }
}

// Snow that falls for good. A flake on a course of its own made 150 elements the phone repainted
// every frame: 26 frames a second on the post page, where the same page undecorated runs 62
// (checker, WebKit at 3x, 2026-12-24). Now the snow is drawn once, on sheets twice the layer's
// height with the pattern repeated, and each sheet slides down one height and starts over: the
// phone moves a few finished pictures and draws nothing. A far sheet of specks and a near one of
// flakes keep their own pace and sway, so the snow keeps its depth.
const FALL = {
  far: { speed: 22, sway: "sz-sway-far" },     // px a second
  near: { speed: 16, sway: "sz-sway-near" },   // the big flakes float
};

/** A box on the layer the falling sheets slide in, with `holes` cut out of it: the snow passes
    behind whatever stands in a hole and comes out below it. */
function fallBox(back: HTMLElement, w: number, h: number, holes: DOMRect[] = []): HTMLElement {
  const box = back.appendChild(document.createElement("div"));
  box.className = "sz-fallbox";
  if (holes.length) box.style.clipPath = `path(evenodd, "${holesPath(w, h, holes)}")`;
  return box;
}

/** A w×h box with `boxes` cut out of it, as a path. The boxes are first laid out as bands that do
    not overlap: two holes over each other would fill back in under evenodd, and so would a line of
    text measured as two runs that touch. */
function holesPath(w: number, h: number, boxes: DOMRect[]): string {
  let d = `M0 0H${f1(w)}V${f1(h)}H0Z`;
  const ys = [...new Set(boxes.flatMap((b) => [b.top, b.bottom]))].sort((p, q) => p - q);
  for (let i = 0; i + 1 < ys.length; i++) {
    const y0 = ys[i], y1 = ys[i + 1];
    const runs = boxes.filter((b) => b.top <= y0 && b.bottom >= y1).map((b) => [b.left, b.right]).sort((p, q) => p[0] - q[0]);
    let run: number[] | null = null;
    const cut = () => { if (run) d += `M${f1(run[0])} ${f1(y0)}H${f1(run[1])}V${f1(y1)}H${f1(run[0])}Z`; };
    for (const [l, r] of runs) {
      if (run && l <= run[1]) run[1] = Math.max(run[1], r);
      else { cut(); run = [l, r]; }
    }
    cut();
  }
  return d;
}

/** Holes close enough to read as one block of print are joined into one: a flake seen through the
    slit between two lines of a paragraph, or between two runs of one line, shows as a sliver - a
    scratch on the print, not snow passing behind it (checker, round 9). */
function bridged(boxes: DOMRect[], dy = 6, dx = 10): DOMRect[] {
  const out = [...boxes];
  for (const a of boxes) for (const b of boxes) {
    const x0 = Math.max(a.left, b.left), x1 = Math.min(a.right, b.right);
    const down = b.top - a.bottom;
    if (x1 > x0 && down > 0 && down < dy) out.push(new DOMRect(x0, a.bottom, x1 - x0, down));
    const y0 = Math.max(a.top, b.top), y1 = Math.min(a.bottom, b.bottom);
    const across = b.left - a.right;
    if (y1 - y0 > 0.5 * Math.min(a.height, b.height) && across > 0 && across < dx) out.push(new DOMRect(a.right, y0, across, y1 - y0));
  }
  return out;
}

/** One falling sheet over the strip from `x0`, `w` wide, of a box `h` high: every point drawn
    once, and again a height above and below, so the sheet's top half is its bottom half and the
    end of one slide is the start of the next. */
function snowSheet(box: HTMLElement, x0: number, w: number, h: number, pts: [number, number][],
  depth: keyof typeof FALL, make: (x: number, y: number) => SVGElement, sway = true): void {
  if (!pts.length || w < 1 || h < 1) return;
  const svg = svgBox(w, 2 * h, "sz-sheet", 0, -h);
  const reach = 8;                                   // the widest flake's arm
  for (const [x, y] of pts) {
    const el = make(x - x0, y);
    for (const k of [-1, 0, 1, 2]) {
      const at = y + k * h;
      if (at + reach < 0 || at - reach > 2 * h) continue;
      const c = k === 0 ? el : (el.cloneNode(true) as SVGElement);
      if (k) c.setAttribute("transform", `translate(0 ${f1(k * h)})`);
      svg.appendChild(c);
    }
  }
  const dur = h / FALL[depth].speed;
  svg.style.setProperty("--dur", `${f1(dur)}s`);
  // the phase follows the clock, so a redraw for a new size does not throw the snow back up
  svg.style.setProperty("--del", `${(-((performance.now() / 1000) % dur)).toFixed(2)}s`);
  const lane = box.appendChild(document.createElement("div"));
  lane.className = sway ? `sz-lane ${FALL[depth].sway}` : "sz-lane";
  lane.style.left = `${f1(x0)}px`;
  lane.style.width = `${f1(w)}px`;
  lane.appendChild(svg);
}

/** Snow on the paper: specks, and a few six-armed flakes among them. */
function snowfield(back: HTMLElement, w: number, h: number, surface: Surface): void {
  const page = surface === "page";
  const r = rng(page ? 23 : 5);
  const avoid = page ? pageBlocks(back) : keepOut(back);
  const specks = () => scatter(Math.round((w * h) / (page ? 6500 : 3000)), w, h, r, page ? 22 : 15, 0, avoid, 3);
  const flakes = () => scatter(Math.round((w * h) / (page ? 26000 : 9000)), w, h, r, 44, 6, avoid, 8);
  const speck = (x: number, y: number) => svgEl("circle", { cx: f1(x), cy: f1(y), r: (0.8 + 1.4 * r()).toFixed(2), class: "sz-speck" });
  const flake = (x: number, y: number) => svgEl("path", { d: flakePath(x, y, 3.4 + 3.8 * r()), class: "sz-flake" });
  if (surface === "cover") {
    // On the card the snow falls behind the words: cut round them, so a flake passing a line
    // goes behind it and comes out below, and no letter ever has snow on it. A paragraph is cut
    // out whole, so no flake shows in the slit between its lines.
    const box = fallBox(back, w, h, bridged(grow(words(back), 2, 1)));
    snowSheet(box, 0, w, h, specks(), "far", speck);
    snowSheet(box, 0, w, h, flakes(), "near", flake);
    return;
  }
  const svg = svgBox(w, h, "sz-snowfield", 0, 0);
  for (const [x, y] of specks()) svg.appendChild(speck(x, y));
  for (const [x, y] of flakes()) svg.appendChild(flake(x, y));
  back.appendChild(svg);
}

// ── the desk: the ground round the sheet, a winter night ────────────────────────────────────────
// The owner, looking at the post page (2026-12-24): the band of desk round the card is ours too -
// paint it. It becomes a winter night: snow falls past the card, and where the desk shows below it
// the snow lies on the ground. The feed slot leaves 8px of it; the post page centres the card in a
// taller window and leaves tens of pixels above and below, so there the lights move off the card
// onto the night over it, where a bulb's glow has a dark to shine in.

/** The least band of desk over the splash card that its garland hangs in instead of on the card. */
const DESK_LIGHTS = 30;

/** How much desk shows over the splash card, when the desk round it is decorated: 0 otherwise. */
function deskBand(sheet: HTMLElement): number {
  const desk = sheet.parentElement;
  if (sheet.id !== "card" || !desk?.dataset.season) return 0;
  return sheet.getBoundingClientRect().top - desk.getBoundingClientRect().top;
}

/** A fir standing on the ground at `base`: three tiers, snow along the lower edge of each. */
function fir(svg: SVGElement, cx: number, base: number, h: number, star: boolean): void {
  const g = svgEl("g", { class: "sz-fir" });
  const tiers: [number, number, number][] = [[0, 0.42, 0.2], [0.22, 0.7, 0.3], [0.44, 0.96, 0.4]];
  let snow = "";
  for (const [t0, t1, hw] of tiers) {
    const y0 = base - h + t0 * h, y1 = base - h + t1 * h, x = hw * h;
    g.appendChild(svgEl("path", { d: `M ${f1(cx)} ${f1(y0)} L ${f1(cx + x)} ${f1(y1)} L ${f1(cx - x)} ${f1(y1)} Z`, class: "sz-fir-needles" }));
    snow += `M ${f1(cx - x - 0.6)} ${f1(y1 + 0.2)} Q ${f1(cx - x / 2)} ${f1(y1 - 2.2)} ${f1(cx)} ${f1(y1 - 0.4)} Q ${f1(cx + x / 2)} ${f1(y1 - 2.4)} ${f1(cx + x + 0.6)} ${f1(y1 + 0.2)} `;
  }
  g.appendChild(svgEl("path", { d: snow, class: "sz-fir-snow" }));
  if (star) g.appendChild(svgEl("path", { d: sparkPath(cx, base - h - 1.2, 2.6), class: "sz-fir-star" }));
  svg.appendChild(g);
}

/** Snow lying on the ground along the desk's bottom edge: a low rolling drift in the feed's 8px,
    a deeper one with firs standing in it where the desk shows a band under the sheet. */
function groundSnow(back: HTMLElement, w: number, h: number, band: number, r: () => number): void {
  const tall = band >= 26;
  const rise = tall ? Math.min(14, band * 0.36) : Math.min(5.5, band * 0.62);
  const H = Math.ceil(band + 4);
  const svg = svgBox(w, H, "sz-ground", 0, h - H);
  // The firs stand to the sides, where the eye goes past the sheet, and keep 5px under its edge
  // with the star on: the tree stands in the drift (rise/2 up) and the star rises 3.8 over its tip.
  const top = Math.min(band - rise * 0.5 - 9, 42);
  if (tall && top >= 14) {
    for (const [u, k, star] of [[0.045, 0.78, false], [0.12, 1, true], [0.9, 0.9, false], [0.965, 0.66, false]] as const) {
      fir(svg, u * w, H - rise * 0.5, top * k, star);
    }
  }
  const pts: [number, number][] = [];
  for (let x = -8; x < w + 30; x += (tall ? 34 : 22) + 30 * r()) pts.push([x, H - rise * (0.55 + 0.45 * r())]);
  let d = `M -8 ${H + 1} L ${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i - 1], [qx, qy] = pts[i];
    d += ` Q ${f1(px + (qx - px) * 0.5)} ${f1(Math.min(py, qy) - (tall ? 2.4 : 1))} ${f1(qx)} ${f1(qy)}`;
  }
  d += ` L ${w + 8} ${H + 1} Z`;
  svg.appendChild(svgEl("path", { d, class: "sz-drift" }));
  back.appendChild(svg);
}

/** A string of lights across the night over the splash card: hung from the top of the window in
    swags, a bulb at each low point, sized to the band and stopping clear of the snow on the card. */
function deskLights(back: HTMLElement, w: number, band: number): void {
  const room = band - 9.5;                       // the snow on the card's edge rises ~6px over it
  const k = Math.max(0.9, Math.min(1.7, (room - 3) / BULB));
  // swags as deep as the band allows, to about a third of it: a string hung, not a ruler drawn
  const dip = Math.max(2, Math.min(band * 0.3, room - BULB * k - 4));
  const n = Math.max(3, Math.round(w / (36 * k)));
  const step = w / n, top = 1.5;
  const svg = svgBox(w, Math.ceil(band + 24 * k), "sz-lights sz-desk-lights", 0, 0);
  // Each pool of light breathes at its own pace. Drawn in the string's svg, the breathing made the
  // phone repaint the whole string every frame (45 frames a second on the post page, 61 with the
  // pools still); a pool that is an element of its own is a picture the phone only fades.
  const glows = back.appendChild(document.createElement("div"));
  glows.className = "sz-dglows";
  let d = `M 0 ${top}`;
  const bulbs = svgEl("g", {});
  for (let i = 0; i < n; i++) {
    const cx = i * step + step / 2, cy = top + dip + 4.6 * k;
    d += ` Q ${f1(cx)} ${f1(top + 2 * dip)} ${f1((i + 1) * step)} ${top}`;
    const t = COATS[i % 4];
    const R = 19 * k;
    const glow = glows.appendChild(document.createElement("i"));
    glow.className = "sz-dglow";
    glow.style.cssText = `left:${f1(cx - R)}px;top:${f1(cy - R)}px;width:${f1(2 * R)}px;height:${f1(2 * R)}px;` +
      `--c:var(--sz-dbulb-${t});--i:${i};--bd:${f1(2.4 + ((i * 7) % 5) * 0.45)}s`;
    const b = svgEl("g", { class: "sz-bulb", style: `--b:var(--sz-dbulb-${t});--i:${i}` });
    b.appendChild(svgEl("rect", { x: f1(cx - 1.5 * k), y: f1(top + dip - 0.6 * k), width: f1(3 * k), height: f1(2.4 * k), rx: 0.5, class: "sz-cap" }));
    b.appendChild(svgEl("ellipse", { cx: f1(cx), cy: f1(cy), rx: f1(2.7 * k), ry: f1(3.7 * k), class: "sz-glass" }));
    b.appendChild(svgEl("ellipse", { cx: f1(cx - 0.9 * k), cy: f1(cy - 1.2 * k), rx: f1(0.7 * k), ry: f1(1.3 * k), class: "sz-shine" }));
    bulbs.appendChild(b);
  }
  svg.append(svgEl("path", { d, class: "sz-wire" }), bulbs);
  back.appendChild(svg);
}

/** The desk round a sheet as a winter night. On the splash the snow falls; on the result screen,
    which belongs to the game, it lies still like the board's. All of it lies under the sheet. */
function nightDesk(back: HTMLElement, w: number, h: number): void {
  const host = back.parentElement!;
  const live = host.classList.contains("splash");
  const sheet = host.querySelector<HTMLElement>(":scope > #card, :scope > .rsheet");
  const a = back.getBoundingClientRect(), s = sheet?.getBoundingClientRect();
  const top = s?.height ? s.top - a.top : 0, bottom = s?.height ? a.bottom - s.bottom : 0;
  const r = rng(31);
  // Where the desk shows only thin bands (the feed slot), a flake falling behind the sheet is never
  // seen: the snow keeps to the side columns.
  const thin = top < 20 && bottom < 20 && !!s?.height;
  const side = thin ? [new DOMRect(s!.left - a.left - 1, -h, s!.width + 2, 3 * h)] : [];
  const cols = thin ? (w - s!.width) * h : w * h;
  const speck = (x: number, y: number) => svgEl("circle", { cx: f1(x), cy: f1(y), r: (0.7 + 1.4 * r()).toFixed(2), class: "sz-dspeck" });
  const flake = (x: number, y: number) => svgEl("path", { d: flakePath(x, y, 2.8 + 3.2 * r()), class: "sz-dflake" });
  const specks = scatter(Math.round(cols / (thin ? 260 : 2600)), w, h, r, 11, 0, side);
  if (!live) {
    const svg = svgBox(w, h, "sz-desksnow", 0, 0);
    for (const [x, y] of specks) svg.appendChild(speck(x, y));
    for (const [x, y] of scatter(Math.round(cols / (thin ? 2400 : 9000)), w, h, r, 36, 4, side)) svg.appendChild(flake(x, y));
    back.appendChild(svg);
  } else {
    const flakes = scatter(Math.round(cols / (thin ? 2400 : 9000)), w, h, r, 36, 4, side);
    const box = fallBox(back, w, h);
    // a column of the feed slot is 8px wide: each falls in a sheet of its own that width (a sheet
    // the desk's width would be a picture the phone holds for a few dozen specks), and straight
    // down, since a sway would carry its snow under the card and leave the column bare
    const lanes: [number, number][] = thin ? [[0, s!.left - a.left], [s!.right - a.left, w]] : [[0, w]];
    for (const [x0, x1] of lanes) {
      const inLane = (p: [number, number]) => p[0] >= x0 && p[0] <= x1;
      snowSheet(box, x0, x1 - x0, h, specks.filter(inLane), "far", speck, !thin);
      snowSheet(box, x0, x1 - x0, h, flakes.filter(inLane), "near", flake, !thin);
    }
  }
  if (live && top >= DESK_LIGHTS) deskLights(back, w, top);
  if (bottom >= 3) groundSnow(back, w, h, bottom, r);
}

/** Where an element comes to rest, without the transform it may be passing through: the hint slip
    and the nudge slide in, and the snow is drawn on their first frame, not their last. */
function laidOut(el: HTMLElement): DOMRect {
  const b = el.getBoundingClientRect();
  const t = getComputedStyle(el).transform;
  if (!t || t === "none") return b;
  const m = new DOMMatrixReadOnly(t);
  return new DOMRect(b.x - m.e, b.y - m.f, b.width, b.height);
}

/** Snow lying on the board's control strip, along its top edge: a soft ridge over the rule, as
    high as the room over the strip allows and as deep as the room over its buttons. */
function ledgeSnow(front: HTMLElement, width: number): void {
  const host = front.parentElement!;
  const a = front.getBoundingClientRect();
  let over = 8;
  for (const el of document.querySelectorAll<HTMLElement>("#view-game .board, #view-game .boardhelp, #view-game .notice, #view-game .nudge")) {
    const b = laidOut(el);
    if (!b.height || b.bottom > a.top + 2) continue;
    over = Math.min(over, a.top - 1 - b.bottom);
  }
  let under = 8;
  for (const el of host.children) {
    const b = (el as HTMLElement).getBoundingClientRect();
    if ((el as HTMLElement).closest(".sz, .sz-back") || !b.height) continue;
    under = Math.min(under, b.top - a.top);
  }
  const rise = Math.min(3.6, over - 1.5), hem = Math.max(0.8, Math.min(3, under - 2));
  if (rise < 1) return;
  const r = rng(17);
  const W = width + 2, base = rise + 1.5;
  const svg = svgBox(W, Math.ceil(base + hem + 4), "sz-ledge", -1, -1 - base);
  let d = `M 0 ${f1(base + hem)} L 0 ${f1(base - rise * 0.6)}`;
  let x = 0;
  while (x < W) {
    const nx = Math.min(W, x + 10 + 16 * r());
    d += ` Q ${f1((x + nx) / 2)} ${f1(base - rise * (0.7 + 0.3 * r()) - 0.8)} ${f1(nx)} ${f1(base - rise * (0.35 + 0.4 * r()))}`;
    x = nx;
  }
  d += ` L ${W} ${f1(base + hem)}`;
  for (let u = W; u > 0;) {
    const nu = Math.max(0, u - (14 + 26 * r()));
    d += ` L ${f1(nu)} ${f1(base + hem * (0.55 + 0.45 * r()))}`;
    u = nu;
  }
  svg.appendChild(svgEl("path", { d: d + " Z", class: "sz-snowcap-fill" }));
  front.appendChild(svg);
}

const winter: Decor = ({ front, back, width, height, surface }) => {
  if (surface === "page") { snowfield(back, width, height, surface); return; }
  if (surface === "desk") { nightDesk(back, width, height); return; }
  if (surface === "foot") { ledgeSnow(front, width); return; }
  const drop = snowcap(front, width, surface);
  // where the desk shows a band over the card, the lights hang there, in the dark, and not twice
  if (deskBand(front.parentElement!) < DESK_LIGHTS) garland(front, back, width, surface, drop);
  if (surface === "cover") snowfield(back, width, height, surface);
};

const DECOR: Record<string, Decor> = { winter };

// ── Variants for the owner's pick, second round (2026-12-23) ──────────────────────────────────
// His notes on round one: more of each holiday on the sheet - a layer under the text (glitter,
// the digits of pi, bats) besides the one sign - and "many things upside down, many little
// riddles" for April Fools'. After his choice the chosen ones move up under their season's own
// id and the rest of this goes.

const heartPath = (cx: number, top: number, k: number): string => {
  const p = (x: number, y: number) => `${f1(cx + x * k)} ${f1(top + y * k)}`;
  return `M ${p(0, 0.45)} C ${p(-0.15, 0.05)} ${p(-1, -0.05)} ${p(-1, 0.6)} C ${p(-1, 1.05)} ${p(-0.4, 1.4)} ${p(0, 1.8)}` +
    ` C ${p(0.4, 1.4)} ${p(1, 1.05)} ${p(1, 0.6)} C ${p(1, -0.05)} ${p(0.15, 0.05)} ${p(0, 0.45)} Z`;
};
const eggPath = (cx: number, top: number, h: number): string => {
  const p = (x: number, y: number) => `${f1(cx + x * h)} ${f1(top + y * h)}`;
  return `M ${p(0, 0)} C ${p(0.3, 0)} ${p(0.37, 0.45)} ${p(0.37, 0.62)} C ${p(0.37, 0.86)} ${p(0.2, 1)} ${p(0, 1)}` +
    ` C ${p(-0.2, 1)} ${p(-0.37, 0.86)} ${p(-0.37, 0.62)} C ${p(-0.37, 0.45)} ${p(-0.3, 0)} ${p(0, 0)} Z`;
};
const zigzag = (x0: number, x1: number, y: number, a: number, n: number): string => {
  let d = `M ${f1(x0)} ${f1(y)}`;
  for (let i = 1; i <= n; i++) d += ` L ${f1(x0 + ((x1 - x0) * i) / n)} ${f1(y + (i % 2 ? -a : a))}`;
  return d;
};
const sparkPath = (cx: number, cy: number, s: number): string => {
  const k = 0.2 * s;
  return `M ${f1(cx)} ${f1(cy - s)} Q ${f1(cx + k)} ${f1(cy - k)} ${f1(cx + s)} ${f1(cy)} Q ${f1(cx + k)} ${f1(cy + k)} ${f1(cx)} ${f1(cy + s)}` +
    ` Q ${f1(cx - k)} ${f1(cy + k)} ${f1(cx - s)} ${f1(cy)} Q ${f1(cx - k)} ${f1(cy - k)} ${f1(cx)} ${f1(cy - s)} Z`;
};

// ── Valentine's: the thumbprint whose ridges run in hearts, glitter on the paper, and one more ──

/** A thumbprint in red ink whose ridges run in hearts, left in the free corner of the head. */
function thumbprint(front: HTMLElement, width: number, surface: Surface): DOMRect | null {
  const gap = topGap(front, surface, width);
  const cover = surface === "cover";
  const k = Math.min(cover ? 16 : 6, (gap.h - 2) / 1.9);
  if (k < 4 || gap.x1 - gap.x0 < 2.4 * k) return null;
  const w = 2.4 * k, hh = 2 * k;
  const cx = cover ? gap.x0 + (gap.x1 - gap.x0) * 0.5 : gap.x1 - w / 2;
  const x = cx - w / 2 - 2, y = 1;
  const svg = svgBox(w + 4, hh + 4, "sz-print", x, y);
  const g = svgEl("g", { transform: `rotate(-12 ${f1(w / 2 + 2)} ${f1(hh / 2 + 2)})` });
  const ridges = cover ? 8 : 4;
  for (let j = 1; j <= ridges; j++) {
    const kk = (k * j) / ridges;
    g.appendChild(svgEl("path", {
      d: heartPath(w / 2 + 2, 2 + (k - kk) * 0.9 + 0.2, kk),
      class: "sz-ridge", "stroke-dasharray": `${5 + j * 3} ${f1(1.2 + (j % 3) * 0.6)}`, "stroke-dashoffset": f1(j * 2.3),
    }));
  }
  svg.appendChild(g);
  front.appendChild(svg);
  return new DOMRect(x, y, w + 4, hh + 4);
}

/** Glitter on the paper: motes and four-point sparks in gold, rose and red; on the card some of
    the sparks catch the light. */
function glitter(back: HTMLElement, w: number, h: number, surface: Surface, hearts = false): void {
  const r = rng(3);
  const svg = svgBox(w, h, "sz-glitter", 0, 0);
  const ink = keepOut(back);
  // A mark close after a word reads as its punctuation, a star in the table as a rating: the dots
  // keep a little air round every word, the stars and hearts a star's width, and out of the table.
  const bare = grow([...ink, ...boxesOf(back, ".docket")], 7);
  const tone = () => ["gold", "rose", "red"][Math.floor(r() * 3)];
  const live = surface === "cover";
  const dense = surface === "bar" ? 1500 : 1150;
  for (const [x, y] of scatter(Math.round((w * h) / dense), w, h, r, 9, 0, ink, 10)) {
    svg.appendChild(svgEl("circle", { cx: f1(x), cy: f1(y), r: (0.5 + 0.8 * r()).toFixed(2), class: `sz-mote sz-${tone()}` }));
  }
  const stars: DOMRect[] = [];
  for (const [x, y] of scatter(Math.round((w * h) / (dense * 3.2)), w, h, r, 20, 5, bare, 4)) {
    const s = (surface === "bar" ? 1.8 : 2.6) + 3.6 * r();
    stars.push(new DOMRect(x - s, y - s, 2 * s, 2 * s));
    const twinkle = live && r() < 0.55;
    svg.appendChild(svgEl("path", {
      d: sparkPath(x, y, s), class: `sz-spark sz-${tone()}${twinkle ? " sz-twinkle" : ""}`,
      style: `--dur:${f1(2.4 + 2.6 * r())}s;--del:${f1(-5 * r())}s`,
    }));
  }
  if (hearts) {
    // a heart beside a star, never half under one: the two run together into a blot
    for (const [x, y] of scatter(Math.round((w * h) / 5200), w, h, r, 30, 8, [...bare, ...stars], 7)) {
      const k = 2.2 + 2.4 * r();
      svg.appendChild(svgEl("path", { d: heartPath(x, y - k, k), class: `sz-confetti sz-${r() < 0.5 ? "rose" : "red"}${r() < 0.4 ? " hollow" : ""}`, transform: `rotate(${f1(40 * r() - 20)} ${f1(x)} ${f1(y)})` }));
    }
  }
  back.appendChild(svg);
}

/** A lipstick kiss on the case file, beside the title: the other piece of evidence. */
function kiss(front: HTMLElement): void {
  const g = headGap(front);
  if (!g || g.width < 40 || g.height < 20) return;
  const w = Math.min(46, g.width, g.height * 1.9), h = w * 0.55;
  const x = g.x + (g.width - w) * 0.6, y = g.y + (g.height - h) / 2;
  const svg = svgBox(w + 6, h + 6, "sz-kiss", x - 3, y - 3);
  const p = (u: number, v: number) => `${f1(3 + u * w)} ${f1(3 + v * h)}`;
  const upper = `M ${p(0, 0.5)} C ${p(0.1, 0.24)} ${p(0.28, 0.02)} ${p(0.41, 0.1)} C ${p(0.45, 0.13)} ${p(0.48, 0.2)} ${p(0.5, 0.22)}` +
    ` C ${p(0.52, 0.2)} ${p(0.55, 0.13)} ${p(0.59, 0.1)} C ${p(0.72, 0.02)} ${p(0.9, 0.24)} ${p(1, 0.5)}` +
    ` C ${p(0.8, 0.45)} ${p(0.62, 0.49)} ${p(0.5, 0.51)} C ${p(0.38, 0.49)} ${p(0.2, 0.45)} ${p(0, 0.5)} Z`;
  const lower = `M ${p(0.02, 0.53)} C ${p(0.2, 0.58)} ${p(0.38, 0.57)} ${p(0.5, 0.57)} C ${p(0.62, 0.57)} ${p(0.8, 0.58)} ${p(0.98, 0.53)}` +
    ` C ${p(0.86, 0.84)} ${p(0.66, 0.98)} ${p(0.5, 0.98)} C ${p(0.34, 0.98)} ${p(0.14, 0.84)} ${p(0.02, 0.53)} Z`;
  const lips = svgEl("g", { transform: `rotate(-10 ${f1(3 + w / 2)} ${f1(3 + h / 2)})` });
  lips.append(svgEl("path", { d: upper, class: "sz-lip" }), svgEl("path", { d: lower, class: "sz-lip" }));
  let cr = "";
  for (const u of [0.22, 0.31, 0.4, 0.6, 0.69, 0.78]) cr += `M ${p(u, 0.64)} L ${p(u + (u < 0.5 ? -0.025 : 0.025), 0.9)} `;
  for (const u of [0.26, 0.35, 0.65, 0.74]) cr += `M ${p(u, 0.2)} L ${p(u + (u < 0.5 ? 0.02 : -0.02), 0.42)} `;
  lips.appendChild(svgEl("path", { d: cr, class: "sz-crease" }));
  svg.appendChild(lips);
  front.appendChild(svg);
}

/** Cupid's arrow through the thumbprint: in on the left, out on the right, the shaft hidden where
    it passes through. */
function arrow(front: HTMLElement, print: DOMRect, width: number, surface: Surface): void {
  const gap = topGap(front, surface, width);
  const cx = print.x + print.width / 2, cy = print.y + print.height * 0.55;
  const half = Math.min(cx - gap.x0, gap.x1 - cx, print.width * 1.35);
  if (half < print.width * 0.75) return;
  const a = -0.3, ux = Math.cos(a), uy = Math.sin(a);
  const at = (t: number): [number, number] => [cx + ux * t, cy + uy * t];
  const svg = svgBox(width, print.y + print.height + 20, "sz-arrow", 0, 0);
  const inner = print.width * 0.36;
  const [tx, ty] = at(-half), [ix, iy] = at(-inner), [ox, oy] = at(inner), [hx, hy] = at(half - 4);
  svg.appendChild(svgEl("path", { d: `M ${f1(tx)} ${f1(ty)} L ${f1(ix)} ${f1(iy)} M ${f1(ox)} ${f1(oy)} L ${f1(hx)} ${f1(hy)}`, class: "sz-shaft" }));
  const s = surface === "cover" ? 1 : 0.6;
  const [px, py] = at(half + 2 * s);
  const nx = -uy, ny = ux;
  svg.appendChild(svgEl("path", {
    d: `M ${f1(px)} ${f1(py)} L ${f1(hx - ux * 3 * s + nx * 3 * s)} ${f1(hy - uy * 3 * s + ny * 3 * s)} L ${f1(hx + ux * 0.6 * s)} ${f1(hy + uy * 0.6 * s)} L ${f1(hx - ux * 3 * s - nx * 3 * s)} ${f1(hy - uy * 3 * s - ny * 3 * s)} Z`,
    class: "sz-head",
  }));
  let fl = "";
  for (const k of [0, 2.4, 4.8]) {
    const [bx, by] = at(-half + 1 + k * s);
    for (const sgn of [-1, 1]) fl += `M ${f1(bx)} ${f1(by)} L ${f1(bx - ux * 3.2 * s + sgn * nx * 3.4 * s)} ${f1(by - uy * 3.2 * s + sgn * ny * 3.4 * s)} `;
  }
  svg.appendChild(svgEl("path", { d: fl, class: "sz-fletch" }));
  front.appendChild(svg);
}

/** A blush over the sheet, under everything else. */
function blush(back: HTMLElement, w: number, h: number): void {
  const svg = svgBox(w, h, "sz-blush", 0, 0);
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, class: "sz-blush-wash" }));
  back.appendChild(svg);
}

// ── Pi Day: the case on graph paper, and the number itself on it ───────────────────────────────

// The first 400 decimals, checked against mpmath (mp.dps = 420).
const PI_DECIMALS =
  "1415926535897932384626433832795028841971693993751058209749445923078164062862089986280348253421170679" +
  "8214808651328230664709384460955058223172535940812848111745028410270193852110555964462294895493038196" +
  "4428810975665933446128475648233786783165271201909145648566923460348610454326648213393607260249141273" +
  "7245870066063155881748815209209628292540917153643678925903600113305305488204665213841469519415116094";
const piText = (n: number, groups = true): string => {
  const d = PI_DECIMALS.slice(0, n);
  return "3." + (groups ? d.replace(/(\d{5})(?=\d)/g, "$1 ") : d);
};

function graphPaper(back: HTMLElement, w: number, h: number, surface: Surface): SVGSVGElement {
  const svg = svgBox(w, h, "sz-graph", 0, 0);
  const id = `sz-grid-${surface}`;
  const pat = svgEl("pattern", { id, width: 30, height: 30, patternUnits: "userSpaceOnUse" });
  for (let i = 1; i < 5; i++) pat.appendChild(svgEl("path", { d: `M ${i * 6} 0 V 30 M 0 ${i * 6} H 30`, class: "sz-minor" }));
  pat.appendChild(svgEl("path", { d: "M 0.25 0 V 30 M 0 0.25 H 30", class: "sz-major" }));
  const defs = svgEl("defs", {});
  defs.appendChild(pat);
  svg.append(defs, svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: `url(#${id})` }));
  back.appendChild(svg);
  return svg;
}

/** The digits running round the sheet's margin, without end. */
function digitsFrame(back: HTMLElement, w: number, h: number, surface: Surface): void {
  const svg = svgBox(w, h, "sz-frame-digits", 0, 0);
  const id = `sz-rim-${surface}`;
  const i = surface === "cover" ? 5.5 : 3, rr = 7;
  const path = `M ${i + rr} ${i} H ${w - i - rr} Q ${w - i} ${i} ${w - i} ${i + rr} V ${h - i - rr} Q ${w - i} ${h - i} ${w - i - rr} ${h - i}` +
    ` H ${i + rr} Q ${i} ${h - i} ${i} ${h - i - rr} V ${i + rr} Q ${i} ${i} ${i + rr} ${i} Z`;
  svg.appendChild(svgEl("defs", {})).appendChild(svgEl("path", { id, d: path }));
  const fs = surface === "cover" ? 6.2 : 5;
  const t = svgEl("text", { class: "sz-rim-text", "font-size": fs });
  const tp = svgEl("textPath", { href: `#${id}` });
  t.appendChild(tp);
  svg.appendChild(t);
  back.appendChild(svg);
  // As many digits as the margin holds, then a gap and an ellipsis: the end never runs into the
  // start, where "…6" against "π = 3.14" would read as "6π".
  const full = "π = " + piText(400);
  const room = (svg.querySelector(`#${id}`) as SVGPathElement).getTotalLength() - fs * 4;
  let k = fitChars(svg, "sz-rim-text", fs, full, room);
  const sp = full.lastIndexOf(" ", k);
  if (k < full.length && sp > 8) k = sp;
  tp.textContent = full.slice(0, k).trimEnd() + " …";
}

/** How many leading characters of `text`, set in `cls` at `fs`, fit in `room` px. */
function fitChars(svg: SVGSVGElement, cls: string, fs: number, text: string, room: number): number {
  const probe = svgEl("text", { class: cls, "font-size": fs, x: 0, y: -50 });
  probe.textContent = text;
  svg.appendChild(probe);
  // Nothing is laid out while the host is hidden (the board before its view opens): nothing fits
  // then, and the resize watcher draws again once the host has a size.
  let k = probe.getNumberOfChars() ? text.length : 0;
  while (k > 0 && probe.getSubStringLength(0, k) > room) k--;
  probe.remove();
  return k;
}

/** The number written out by hand right of the title, as on an exercise book's margin: up to three
    lines, whole groups of five, an ellipsis at the end. Only in that free box - anywhere bigger
    the digits would lie under the words. */
function piNote(back: HTMLElement, w: number, h: number): void {
  const gap = headGap(back);
  if (!gap || gap.width < 70) return;
  const lead = 1.18;
  const lines = Math.min(3, Math.floor((gap.height - 3) / (7 * lead)));
  if (lines < 1) return;
  const fs = Math.min(10.5, (gap.height - 3) / (lines * lead));
  const svg = svgBox(w, h, "sz-pinote", 0, 0);
  back.appendChild(svg);
  const g = svg.appendChild(svgEl("g", { transform: `rotate(-2 ${f1(gap.x + gap.width / 2)} ${f1(gap.y + gap.height / 2)})` }));
  let rest = "π = " + piText(240);
  const room = gap.width - 8;
  for (let i = 0; i < lines && rest; i++) {
    const last = i === lines - 1;
    let k = fitChars(svg, "sz-pihand", fs, rest, room - (last ? fs * 1.3 : 0));
    if (k < rest.length) {
      const sp = rest.lastIndexOf(" ", k);
      if (sp > 0) k = sp;
    }
    const t = svgEl("text", { x: f1(gap.x + 4), y: f1(gap.y + 1.5 + fs * (0.9 + lead * i)), class: "sz-pihand", "font-size": f1(fs) });
    t.textContent = rest.slice(0, k).trimEnd() + (last && k < rest.length ? " …" : "");
    g.appendChild(t);
    rest = rest.slice(k).trimStart();
  }
}

/** A compass circle in the free corner, its circumference written in the digits, radius marked.
    On a narrow card the circle shrinks before anything goes, and the formula goes before the circle. */
function digitCircle(front: HTMLElement, width: number, surface: Surface): void {
  const gap = topGap(front, surface, width);
  const cover = surface === "cover";
  const pad = cover ? 7 : 2;
  const room = gap.x1 - gap.x0;
  const most = Math.min(cover ? 21 : 7, (gap.h - (cover ? 12 : 3)) / 2);
  let lab = cover;
  let r = Math.min(most, (room - 2 * pad - 40) / 2);
  if (!cover || r < 12) { lab = false; r = Math.min(most, (room - 2 * pad - 10) / 2); }
  if (r < 5) return;
  const need = 2 * r + 2 * pad + (lab ? 40 : 10);
  const x = gap.x0 + (room - need) / 2;
  const svg = svgBox(need, 2 * r + 2 * pad + 2, "sz-compass", x, 1);
  const cx = r + pad, cy = r + pad;
  const C = 2 * Math.PI * r;
  svg.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: f1(r), class: "sz-circle", "stroke-dasharray": f1(C), style: `--c:${f1(C)}` }));
  let tp: SVGTextPathElement | null = null;
  const rt = r + 2.2;
  if (cover) {
    const id = "sz-circ-cover";
    svg.appendChild(svgEl("defs", {})).appendChild(svgEl("path", {
      id, d: `M ${f1(cx - rt)} ${f1(cy)} A ${f1(rt)} ${f1(rt)} 0 1 1 ${f1(cx + rt)} ${f1(cy)} A ${f1(rt)} ${f1(rt)} 0 1 1 ${f1(cx - rt)} ${f1(cy)}`,
    }));
    const t = svgEl("text", { class: "sz-circ-text" });
    tp = svgEl("textPath", { href: `#${id}` });
    t.appendChild(tp);
    svg.appendChild(t);
  }
  svg.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: 1, class: "sz-cap" }));
  const ax = cx + r * Math.cos(-0.55), ay = cy + r * Math.sin(-0.55);
  svg.appendChild(svgEl("path", { d: `M ${f1(cx)} ${f1(cy)} L ${f1(ax)} ${f1(ay)}`, class: "sz-radius" }));
  const tl = svgEl("text", { x: f1(2 * r + 2 * pad + 3), y: f1(cy + 3), class: "sz-lab" });
  tl.textContent = lab ? "C = 2πr" : "π";
  svg.appendChild(tl);
  if (lab) {
    const tr = svgEl("text", { x: f1((cx + ax) / 2 - 1), y: f1((cy + ay) / 2 - 2), class: "sz-lab", "text-anchor": "middle" });
    tr.textContent = "r";
    svg.appendChild(tr);
  }
  front.appendChild(svg);
  if (tp) {
    // the digits that go round once, and a gap where they start: "…2884" never runs into "3.14"
    const full = piText(80, false);
    tp.textContent = full.slice(0, fitChars(svg, "sz-circ-text", 5.2, full, 2 * Math.PI * rt - 9)) + "…";
  }
}

/** The digits as a tape along the top edge, short of the stamp (the board's strip). */
function digitsTape(front: HTMLElement, width: number, surface: Surface): void {
  const span = strandSpan(front, width);
  const fs = Math.min(7.5, freeBand(front, surface, span) - GAP - 0.5);
  if (fs < 5) return;
  const no = front.parentElement!.querySelector(".case-no");
  const x0 = Math.max(6, no ? Math.round(inkBox(no).left - front.getBoundingClientRect().left) : 6);
  const svg = svgBox(Math.max(10, span - x0), Math.ceil(fs + 2), "sz-tape", x0, 0);
  const t = svgEl("text", { x: 0, y: f1(fs * 0.86), class: "sz-digits", "font-size": f1(fs) });
  svg.appendChild(t);
  front.appendChild(svg);
  // whole groups of five, then an ellipsis: a digit cut in half by the strip's end reads as a smudge
  const full = "π = " + piText(120);
  let k = fitChars(svg, "sz-digits", fs, full, Math.max(10, span - x0) - fs * 1.6);
  if (k < full.length) {
    const sp = full.lastIndexOf(" ", k);
    if (sp > 8) k = sp;
  }
  t.textContent = full.slice(0, k).trimEnd() + (k < full.length ? " …" : "");
}

// ── Halloween: the web and its spider, and more of the night ───────────────────────────────────

/** A corner web: spokes fanning over the corner's quarter, threads sagging between them. */
function cobweb(svg: SVGElement, ox: number, oy: number, R: number, quarter: number, rings: number[]): void {
  const angles = [0, 22.5, 45, 67.5, 90].map((t) => ((t + 90 * quarter) * Math.PI) / 180);
  let d = "";
  for (const t of angles) d += `M ${f1(ox)} ${f1(oy)} L ${f1(ox + R * Math.cos(t))} ${f1(oy + R * Math.sin(t))} `;
  for (const rr of rings) {
    for (let k = 0; k < angles.length - 1; k++) {
      const a1 = angles[k], a2 = angles[k + 1], am = (a1 + a2) / 2;
      d += `M ${f1(ox + rr * Math.cos(a1))} ${f1(oy + rr * Math.sin(a1))} Q ${f1(ox + rr * 0.84 * Math.cos(am))} ${f1(oy + rr * 0.84 * Math.sin(am))} ${f1(ox + rr * Math.cos(a2))} ${f1(oy + rr * Math.sin(a2))} `;
    }
  }
  svg.appendChild(svgEl("path", { d, class: "sz-silk" }));
}

/** A web over the head's corner and, on the card, one in the opposite corner - knocked out round
    the words, so no thread crosses a letter. */
function webs(back: HTMLElement, svg: SVGSVGElement, width: number, height: number, surface: Surface): void {
  const cover = surface === "cover";
  const g = svg.appendChild(svgEl("g", { mask: knockout(svg, words(back), `sz-webmask-${surface}`) }));
  cobweb(g, 0, 0, cover ? 40 : 16, 0, cover ? [6, 12, 19, 26, 33] : [5, 10]);
  if (cover) cobweb(g, width, height, 30, 2, [6, 12, 19, 25]);
}

/** Where the spider hangs in the head's free gap - the moon of the night variant rises behind it. */
const spiderX = (gap: { x0: number; x1: number }, cover: boolean): number => gap.x0 + (gap.x1 - gap.x0) * (cover ? 0.62 : 0.9);

/** The moon in the head's free gap, behind the spider, two bats crossing it: the night's sign on
    paper where there is no word. */
function moon(front: HTMLElement, width: number, surface: Surface): void {
  const cover = surface === "cover";
  const gap = topGap(front, surface, width);
  const cx = spiderX(gap, cover);
  const R = Math.min(cover ? 24 : 7, (gap.h - 2) / 2, cx - gap.x0 - 2, gap.x1 + 8 - cx - 2);
  if (R < 5) return;
  const cy = Math.min(gap.h - R - 1, R + (cover ? 5 : 1));
  const svg = svgBox(width, Math.ceil(cy + R + 2), "sz-moonbox", 0, 0);
  svg.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: f1(R), class: "sz-moon" }));
  for (const [dx, dy, cr] of [[-0.42, -0.3, 0.15], [0.3, 0.32, 0.12], [0.05, -0.55, 0.08]]) {
    svg.appendChild(svgEl("circle", { cx: f1(cx + dx * R), cy: f1(cy + dy * R), r: f1(cr * R), class: "sz-crater" }));
  }
  if (cover) {
    svg.appendChild(svgEl("path", { d: batPath(cx - R * 0.5, cy + R * 0.3, 0.62), class: "sz-bat front", transform: `rotate(-8 ${f1(cx - R * 0.5)} ${f1(cy + R * 0.3)})` }));
    svg.appendChild(svgEl("path", { d: batPath(cx + R * 0.55, cy - R * 0.35, 0.42), class: "sz-bat front", transform: `rotate(12 ${f1(cx + R * 0.55)} ${f1(cy - R * 0.35)})` }));
  }
  front.appendChild(svg);
}

/** The spider lets itself down once, when the card arrives, and hangs in the head's free corner. */
function spider(front: HTMLElement, width: number, surface: Surface): void {
  const cover = surface === "cover";
  const gap = topGap(front, surface, width);
  const drop = Math.min(cover ? 28 : 10, gap.h - 7);
  if (gap.x1 - gap.x0 < 12 || drop < 5) return;
  const svg = svgBox(width, drop + 12, "sz-web", 0, 0);
  const sx = spiderX(gap, cover);
  svg.appendChild(svgEl("path", { d: `M ${f1(sx)} 0 V ${f1(drop)}`, class: "sz-silk sz-thread", "stroke-dasharray": f1(drop), style: `--drop:${f1(drop)}` }));
  const sp = svgEl("g", { class: "sz-crawler", style: `--drop:${f1(drop)}px` });
  const s = cover ? 1.15 : 0.6, by = drop + 2.6 * s;
  let legs = "";
  for (const k of [-1, 1]) for (const j of [0, 1, 2, 3]) {
    const ly = by - 1.2 * s + j * 1.1 * s;
    legs += `M ${f1(sx)} ${f1(ly)} Q ${f1(sx + k * 3.4 * s)} ${f1(ly - 1.8 * s + j * 0.7 * s)} ${f1(sx + k * 4.6 * s)} ${f1(ly + (j - 1) * 1.3 * s)} `;
  }
  sp.appendChild(svgEl("path", { d: legs, class: "sz-legs" }));
  sp.appendChild(svgEl("ellipse", { cx: f1(sx), cy: f1(by), rx: f1(1.9 * s), ry: f1(2.5 * s), class: "sz-body" }));
  sp.appendChild(svgEl("circle", { cx: f1(sx), cy: f1(by - 2.6 * s), r: f1(1.2 * s), class: "sz-body" }));
  svg.appendChild(sp);
  front.appendChild(svg);
}

const batPath = (cx: number, cy: number, s: number): string => {
  const p = (x: number, y: number) => `${f1(cx + (x - 12) * s)} ${f1(cy + (y - 5) * s)}`;
  return `M ${p(12, 3.4)} C ${p(11.5, 2.4)} ${p(10.7, 2.2)} ${p(10.3, 3)} C ${p(8.6, 1.2)} ${p(5, 0.4)} ${p(0, 2.2)}` +
    ` C ${p(2, 3)} ${p(3, 4.6)} ${p(3.2, 6.4)} C ${p(4.6, 5.4)} ${p(6.2, 5.6)} ${p(7, 6.8)} C ${p(8, 5.8)} ${p(9.4, 6)} ${p(10.2, 7.2)}` +
    ` C ${p(10.8, 6.6)} ${p(11.4, 6.8)} ${p(12, 8.6)} C ${p(12.6, 6.8)} ${p(13.2, 6.6)} ${p(13.8, 7.2)} C ${p(14.6, 6)} ${p(16, 5.8)} ${p(17, 6.8)}` +
    ` C ${p(17.8, 5.6)} ${p(19.4, 5.4)} ${p(20.8, 6.4)} C ${p(21, 4.6)} ${p(22, 3)} ${p(24, 2.2)} C ${p(19, 0.4)} ${p(15.4, 1.2)} ${p(13.7, 3)}` +
    ` C ${p(13.3, 2.2)} ${p(12.5, 2.4)} ${p(12, 3.4)} Z M ${p(11.2, 2.8)} L ${p(10.9, 1.3)} L ${p(11.8, 2.4)} Z M ${p(12.8, 2.8)} L ${p(13.1, 1.3)} L ${p(12.2, 2.4)} Z`;
};

function bats(svg: SVGElement, w: number, h: number, n: number, r: () => number, top: number, ink: DOMRect[]): void {
  for (const [x, y] of scatter(n, w, h * top, r, 40, 14, ink, 2)) {
    const s = 0.75 + 0.75 * r();
    svg.appendChild(svgEl("path", { d: batPath(x, y, s), class: "sz-bat", transform: `rotate(${f1(24 * r() - 12)} ${f1(x)} ${f1(y)})` }));
  }
}

/** Jack-o'-lanterns on the desk in front of the card, over its bottom edge, lit from inside. They
    stand in the corners, where the margin under the buttons is all they overlap. */
function lanterns(front: HTMLElement, width: number, height: number, surface: Surface): void {
  const room = bottomRoom(front);
  if (surface !== "cover" || room < 9) return;
  // Between the buttons and the bottom of the frame: the tallest stem 3px under the buttons, the
  // desk line 2px above the edge of the feed cell, where the desk under the card ends. Where that
  // is less than the full height (17.3 at k 1.2), the pumpkins come smaller.
  const desk = Math.max(0, innerHeight - front.parentElement!.getBoundingClientRect().bottom);
  const line = Math.min(height + 6 + Math.max(0, 14.5 - room), height + desk - 1.3);   // 0.3: the outline
  const fit = Math.min(1, (line - (height - room + 3)) / (14.4 * 1.2));
  if (fit < 0.6) return;
  const base = 22;                       // the desk line, in the drawing's coordinates
  const svg = svgBox(width, 26, "sz-lanterns", 0, line - base);
  const defs = svgEl("defs", {});
  const glow = svgEl("radialGradient", { id: "sz-lantern-glow" });
  for (const [o, a] of [[0, 0.8], [0.4, 0.3], [1, 0]]) glow.appendChild(svgEl("stop", { offset: o, "stop-opacity": a, style: "stop-color: var(--sz-flame)" }));
  defs.appendChild(glow);
  svg.appendChild(defs);
  // the glow stops at the buttons' edges: a warm haze over a button's corner reads as a state of it
  const lit = svg.appendChild(svgEl("g", { mask: knockout(svg, boxesOf(front, "button"), "sz-lantern-clear", 1) }));
  for (const [cx, size] of [[14, 1.2], [33, 0.85], [width - 15, 1.1]]) {
    const k = size * fit, cy = base - 6.2 * k;
    lit.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: f1(13 * k), fill: "url(#sz-lantern-glow)", class: "sz-lantern-glow" }));
    svg.appendChild(svgEl("rect", { x: f1(cx - 0.8 * k), y: f1(cy - 8.2 * k), width: f1(1.6 * k), height: f1(2.6 * k), rx: 0.4, class: "sz-stem" }));
    svg.appendChild(svgEl("ellipse", { cx: f1(cx), cy: f1(cy), rx: f1(8 * k), ry: f1(6.2 * k), class: "sz-pumpkin" }));
    svg.appendChild(svgEl("path", {
      d: `M ${f1(cx - 2.6 * k)} ${f1(cy - 6 * k)} Q ${f1(cx - 4.6 * k)} ${f1(cy)} ${f1(cx - 2.6 * k)} ${f1(cy + 6 * k)} M ${f1(cx + 2.6 * k)} ${f1(cy - 6 * k)} Q ${f1(cx + 4.6 * k)} ${f1(cy)} ${f1(cx + 2.6 * k)} ${f1(cy + 6 * k)}`,
      class: "sz-rib",
    }));
    const eye = (dx: number) => `M ${f1(cx + dx - 1.5 * k)} ${f1(cy - 0.6 * k)} L ${f1(cx + dx)} ${f1(cy - 2.8 * k)} L ${f1(cx + dx + 1.5 * k)} ${f1(cy - 0.6 * k)} Z `;
    const mouth = [[-4, 1.4], [-2.6, 2.6], [-1.3, 1.8], [0, 3], [1.3, 1.8], [2.6, 2.6], [4, 1.4], [2.6, 4], [-2.6, 4]]
      .map(([u, v], i) => `${i ? "L" : "M"} ${f1(cx + u * k)} ${f1(cy + v * k)}`).join(" ");
    svg.appendChild(svgEl("path", { d: eye(-2.6 * k) + eye(2.6 * k) + mouth + " Z", class: "sz-carve" }));
  }
  front.appendChild(svg);
}

// ── April Fools': things printed upside down (season.css), and riddles in the margins ──────────

const MORSE: Record<string, string> = { A: ".-", P: ".--.", R: ".-.", I: "..", L: ".-..", F: "..-.", O: "---" };

/** "APRIL FOOL" in Morse along the top edge, short of the stamp. */
function morse(front: HTMLElement, width: number, surface: Surface): void {
  const span = strandSpan(front, width);
  const band = freeBand(front, surface, span) - GAP;
  const s = Math.min(1, band / 6);
  if (s < 0.5) return;
  const svg = svgBox(span, 8, "sz-morse", 0, 1);
  let x = 2;
  const y = 3 * s;
  for (const word of ["APRIL", "FOOL"]) {
    for (const ch of word) {
      for (const sym of MORSE[ch]) {
        if (sym === ".") { svg.appendChild(svgEl("circle", { cx: f1(x + 1.1 * s), cy: f1(y), r: f1(1.1 * s), class: "sz-key" })); x += 2.2 * s + 2 * s; }
        else { svg.appendChild(svgEl("rect", { x: f1(x), y: f1(y - 1.1 * s), width: f1(6 * s), height: f1(2.2 * s), rx: f1(1.1 * s), class: "sz-key" })); x += 6 * s + 2 * s; }
      }
      x += 5 * s;
    }
    x += 9 * s;
  }
  front.appendChild(svg);
}

/** A slip taped beside the title, its line in ROT13: "THE BUTLER DID IT." - a butler no case has. */
function cipherSlip(front: HTMLElement): void {
  const g = headGap(front);
  if (!g || g.width < 74 || g.height < 26) return;
  const w = 74, h = 26;
  const x = g.x + (g.width - w) * 0.5, y = g.y + (g.height - h) / 2;
  const svg = svgBox(w + 10, h + 10, "sz-note", x - 5, y - 5);
  const gg = svgEl("g", { transform: `rotate(-4 ${w / 2 + 5} ${h / 2 + 5})` });
  gg.appendChild(svgEl("rect", { x: 5, y: 5, width: w, height: h, class: "sz-slip" }));
  gg.appendChild(svgEl("rect", { x: w / 2 - 4, y: 1.5, width: 18, height: 7, class: "sz-tapebit", transform: `rotate(4 ${w / 2 + 5} 5)` }));
  const t1 = svgEl("text", { x: 10, y: 15.5, class: "sz-code" });
  t1.textContent = "GUR OHGYRE";
  const t2 = svgEl("text", { x: 10, y: 25, class: "sz-code" });
  t2.textContent = "QVQ VG. (13)";
  gg.append(t1, t2);
  svg.appendChild(gg);
  front.appendChild(svg);
}

/** A line in the bottom margin written backwards, to be read in a mirror. */
function mirrorLine(back: HTMLElement, w: number, h: number): void {
  const room = bottomRoom(back);
  if (room < 8) return;
  const svg = svgBox(w, h, "sz-mirror", 0, 0);
  const t = svgEl("text", { x: f1(w / 2), y: f1(h - room / 2 + 2.2), class: "sz-mirror-text", "text-anchor": "middle", transform: `scale(-1 1) translate(${f1(-w)} 0)` });
  t.textContent = "NOTHING ON THIS CARD IS UPSIDE DOWN";
  svg.appendChild(t);
  back.appendChild(svg);
}

// ── Easter: four new directions (the first three were all turned down) ─────────────────────────

const PASTEL = ["var(--coat-p)", "var(--coat-b)", "var(--coat-g)", "var(--sz-gold)"];

function paintedEgg(svg: SVGSVGElement, cx: number, top: number, h: number, tone: string, tilt = 0): void {
  const g = svgEl("g", { class: "sz-pegg", style: `--e:${tone}`, transform: `rotate(${f1(tilt)} ${f1(cx)} ${f1(top + h / 2)})` });
  g.appendChild(svgEl("path", { d: eggPath(cx, top, h), class: "sz-pegg-shell" }));
  g.appendChild(svgEl("path", { d: zigzag(cx - 0.3 * h, cx + 0.3 * h, top + 0.55 * h, 0.08 * h, 4), class: "sz-band" }));
  g.appendChild(svgEl("path", { d: `M ${f1(cx - 0.34 * h)} ${f1(top + 0.74 * h)} H ${f1(cx + 0.34 * h)}`, class: "sz-band" }));
  svg.appendChild(g);
}

/** Painted eggs hidden round the card - in the free corner, beside the title, in the margins - and
    the count in the corner, so the feed card is an egg hunt. */
function eggHunt(front: HTMLElement, width: number, height: number, surface: Surface): void {
  const svg = svgBox(width, height, "sz-hunt", 0, 0);
  const r = rng(9);
  let n = 0;
  // An egg is hidden only where it touches nothing: never on the stamp, and never so close over the
  // item row that it reads as one more item - a case may well have an egg among its four.
  const st = stampAt(front);
  const keep = surface === "cover" ? [...(st ? grow([st], 4) : []), ...grow(boxesOf(front, ".items"), 0, 10)] : [];
  const put = (cx: number, top: number, h: number, tilt = 1) => {
    if (keep.some((b) => meets(new DOMRect(cx - 0.45 * h, top, 0.9 * h, h), b))) return;
    paintedEgg(svg, cx, top, h, PASTEL[n % 4], (30 * r() - 15) * tilt);
    n++;
  };
  if (surface === "cover") {
    const gap = topGap(front, surface, width);
    if (gap.x1 - gap.x0 > 24 && gap.h > 20) put(gap.x0 + (gap.x1 - gap.x0) * 0.3, gap.h - 19, 17);
    // beside the title: between two items' columns, not over one of them
    const hg = headGap(front);
    const eh = hg ? Math.min(16, hg.height - 7) : 0;
    if (hg && eh >= 9) {
      const its = boxesOf(front, ".items > .item");
      const want = hg.x + hg.width * 0.7;
      const xs = its.slice(1).map((b, i) => (its[i].right + b.left) / 2)
        .filter((x) => x - 0.45 * eh > hg.x && x + 0.45 * eh < hg.right)
        .sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
      if (xs.length) put(xs[0], hg.y + hg.height - 7 - eh, eh);
    }
    const room = bottomRoom(front);
    if (room >= 9) { put(width * 0.5, height - room + 1, Math.min(11, room - 1)); }
    // in the margins beside the stats table: upright and small enough to keep off both the card's
    // frame and the table's (an egg 0.83 of its height wide at 5 degrees)
    const dk = boxesOf(front, ".docket")[0];
    if (dk) {
      const side = (x0: number, x1: number, top: number) => {
        const eh = Math.min(9.5, (x1 - x0 - 4) / 0.83);
        if (eh >= 7) put((x0 + x1) / 2, top, eh, 1 / 3);
      };
      side(0, dk.x, dk.y + dk.height * 0.3);
      side(dk.right, width, dk.y + dk.height * 0.62);
    }
    put(width - 11, 2, 10);
    if (room >= 10) {
      const t = svgEl("text", { x: 8, y: f1(height - room / 2 + 3.2), class: "sz-count" });
      t.textContent = `${n} EGGS HIDDEN`;
      svg.appendChild(t);
    }
  } else {
    const gap = topGap(front, surface, width);
    if (gap.x1 - gap.x0 > 14 && gap.h > 10) put(gap.x1 - 6, Math.max(1, (gap.h - 10) / 2), 10);
  }
  front.appendChild(svg);
}

/** Spring grass along the bottom edge. */
function grass(back: HTMLElement, w: number, h: number): void {
  const room = bottomRoom(back);
  const r = rng(13);
  const svg = svgBox(w, h, "sz-grass", 0, 0);
  const top = Math.min(9, room + 3);
  let d = "";
  for (let x = 1; x < w; x += 2.2 + 2 * r()) {
    const hh = top * (0.5 + 0.5 * r());
    d += `M ${f1(x)} ${h} Q ${f1(x + 1.5 * r() - 0.7)} ${f1(h - hh * 0.6)} ${f1(x + 2.6 * r() - 1.3)} ${f1(h - hh)} `;
  }
  svg.appendChild(svgEl("path", { d, class: "sz-blade" }));
  back.appendChild(svg);
}

/** Rabbit tracks - the long hind feet side by side, the small fore feet one behind the other - and
    the rabbit's ears over the stamp's top edge, where the trail ends. */
function bunnyTrail(front: HTMLElement, back: HTMLElement, w: number, h: number, surface: Surface): void {
  const cover = surface === "cover";
  const svg = svgBox(w, h, "sz-tracks", 0, 0);
  // A print lies whole on bare paper or is left out, as if the rabbit hopped over that spot: one
  // cut round a word, or lying on a rule, a button or the item row, reads as a smudge.
  // The stats table too: a print in one of its cells reads as that figure's icon.
  const keep = grow([...keepOut(back), ...boxesOf(back, "button, .docket")], 2);
  const bare = (x: number, y: number, R: number) => x - R > 2 && y - R > 2 && x + R < w - 2 && y + R < h - 2 &&
    !keep.some((b) => meets(new DOMRect(x - R, y - R, 2 * R, 2 * R), b));
  const s = cover ? 1.1 : 0.6;
  const R = 10.8 * s;                    // a hop's reach: the hind feet ahead, the fore feet behind
  const st = stampAt(front);
  // On the card the bare paper is the band above the title: the trail runs there, from the wordmark
  // into the stamp's side, the rabbit hiding behind it. On the bar it crosses the strip.
  const gap = topGap(front, surface, w);
  const start: [number, number] = cover ? [gap.x0 + R + 6, Math.max(R + 3, gap.h / 2)] : [w * 0.02, h * 0.9];
  const end: [number, number] = cover ? (st ? [st.x - R - 2, Math.min(st.y + st.height / 2, gap.h - R - 1)] : [w - R - 4, start[1]]) : [w * 0.55, h * 0.3];
  // a hop clears a good stretch: prints closer than that run together into a dotted line
  const hops = cover ? Math.max(2, Math.floor(Math.hypot(end[0] - start[0], end[1] - start[1]) / (3 * R)) + 1) : 5;
  const ang = Math.atan2(end[1] - start[1], end[0] - start[0]);
  const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
  const deg = (ang * 180) / Math.PI + 90;
  for (let i = 0; i < hops; i++) {
    const t = i / (hops - 1);
    const lx = start[0] + (end[0] - start[0]) * t, ly = start[1] + (end[1] - start[1]) * t;
    // a rabbit zigzags: each hop lands whole on the first clear spot beside the line, or not at all
    const side = i % 2 ? 1 : -1;
    const o = [0, 7, -7, 14, -14, 21, -21, 28, -28].find((v) => bare(lx + nx * v * side, ly + ny * v * side, R));
    if (o === undefined) continue;
    const bx = lx + nx * o * side, by = ly + ny * o * side;
    for (const sd of [-1, 1]) {
      const x = bx + nx * sd * 3.6 * s + ux * 5 * s, y = by + ny * sd * 3.6 * s + uy * 5 * s;
      svg.appendChild(svgEl("ellipse", { cx: f1(x), cy: f1(y), rx: f1(1.9 * s), ry: f1(4.4 * s), class: "sz-print-paw", transform: `rotate(${f1(deg)} ${f1(x)} ${f1(y)})` }));
    }
    for (const k of [-4.2, -8.6]) {
      const x = bx + ux * k * s + nx * (k < -6 ? 1.2 : -1.2) * s, y = by + uy * k * s + ny * (k < -6 ? 1.2 : -1.2) * s;
      svg.appendChild(svgEl("circle", { cx: f1(x), cy: f1(y), r: f1(1.7 * s), class: "sz-print-paw" }));
    }
  }
  back.appendChild(svg);
  // the ears over the stamp's top edge: the rabbit is hiding behind the stamp, where the trail ends
  const stamp = stampAt(front);
  if (!cover || !stamp || stamp.y < 6) return;
  const eh = Math.min(22, stamp.y + 4);
  const ears = svgBox(30, eh, "sz-ears", stamp.x + stamp.width * 0.3 - 15, stamp.y + 3 - eh);
  for (const [dx, tilt] of [[-5, -12], [5, 10]]) {
    const cx = 15 + dx, b0 = eh;
    const g = svgEl("g", { transform: `rotate(${tilt} ${cx} ${b0})` });
    g.appendChild(svgEl("path", { d: `M ${cx - 3.6} ${b0} C ${cx - 4.6} ${f1(b0 * 0.5)} ${cx - 3} ${f1(b0 * 0.08)} ${cx} 1 C ${cx + 3} ${f1(b0 * 0.08)} ${cx + 4.6} ${f1(b0 * 0.5)} ${cx + 3.6} ${b0} Z`, class: "sz-ear" }));
    g.appendChild(svgEl("path", { d: `M ${cx - 1.6} ${b0} C ${cx - 2.3} ${f1(b0 * 0.55)} ${cx - 1.4} ${f1(b0 * 0.25)} ${cx} ${f1(b0 * 0.2)} C ${cx + 1.4} ${f1(b0 * 0.25)} ${cx + 2.3} ${f1(b0 * 0.55)} ${cx + 1.6} ${b0} Z`, class: "sz-ear-in" }));
    ears.appendChild(g);
  }
  front.appendChild(ears);
}

const blossomPath = (cx: number, cy: number, s: number): string => {
  let d = "";
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5 - Math.PI / 2;
    const px = cx + Math.cos(a) * s * 0.55, py = cy + Math.sin(a) * s * 0.55;
    d += `M ${f1(cx)} ${f1(cy)} Q ${f1(px + Math.cos(a - 0.9) * s * 0.6)} ${f1(py + Math.sin(a - 0.9) * s * 0.6)} ${f1(cx + Math.cos(a) * s)} ${f1(cy + Math.sin(a) * s)}` +
      ` Q ${f1(px + Math.cos(a + 0.9) * s * 0.6)} ${f1(py + Math.sin(a + 0.9) * s * 0.6)} ${f1(cx)} ${f1(cy)} Z `;
  }
  return d;
};
const petalPath = (cx: number, cy: number, s: number): string =>
  `M ${f1(cx)} ${f1(cy - s)} Q ${f1(cx + s * 0.8)} ${f1(cy - s * 0.2)} ${f1(cx)} ${f1(cy + s)} Q ${f1(cx - s * 0.8)} ${f1(cy - s * 0.2)} ${f1(cx)} ${f1(cy - s)} Z`;

/** A blossoming branch reaching in from the left margin under the head, and petals drifting down
    the sheet - spring's snow. */
function blossom(front: HTMLElement, back: HTMLElement, w: number, h: number, surface: Surface): void {
  const cover = surface === "cover";
  const r = rng(21);
  const svg = svgBox(w, h, "sz-petals", 0, 0);
  // a petal close to a word reads as its apostrophe or comma
  const pts = scatter(Math.round((w * h) / (cover ? 3200 : 2200)), w, h, r, 20, 4, keepOut(back), 12);
  const fallen = cover ? svg.appendChild(svgEl("g", { mask: knockout(svg, words(back), `sz-petalmask-${surface}`) })) : svg;
  drift(fallen, pts, h, cover, r, (x, y) => svgEl("path", {
    d: petalPath(x, y, (cover ? 2.4 : 1.6) + 1.8 * r()), class: `sz-petal${r() < 0.35 ? " pale" : ""}`,
    transform: `rotate(${f1(360 * r())} ${f1(x)} ${f1(y)})`,
  }), 1.6);
  back.appendChild(svg);
  const gap = topGap(front, surface, w);
  if (gap.x1 - gap.x0 < 40) return;
  const k = cover ? 1.35 : 0.55;
  const bx = gap.x1 + 4, len = Math.min(gap.x1 - gap.x0 - 4, cover ? 120 : 60);
  const br = svgBox(w, Math.max(gap.h, 30), "sz-branch", 0, 0);
  const y0 = cover ? Math.min(gap.h - 12, 22) : gap.h / 2;
  br.appendChild(svgEl("path", { d: `M ${f1(bx)} ${f1(y0 - 6 * k)} C ${f1(bx - len * 0.35)} ${f1(y0 - 2 * k)} ${f1(bx - len * 0.6)} ${f1(y0 + 6 * k)} ${f1(bx - len)} ${f1(y0 + 2 * k)}`, class: "sz-twig" }));
  br.appendChild(svgEl("path", { d: `M ${f1(bx - len * 0.45)} ${f1(y0 + 1 * k)} Q ${f1(bx - len * 0.52)} ${f1(y0 - 6 * k)} ${f1(bx - len * 0.62)} ${f1(y0 - 9 * k)}`, class: "sz-twig thin" }));
  for (const [t, dy, s] of [[0.2, -4, 5.4], [0.5, -9, 4.6], [0.72, 4, 5], [0.95, 1, 4.2], [0.36, 3, 3.6]]) {
    const cx = bx - len * t, cy = y0 + dy * k;
    br.appendChild(svgEl("path", { d: blossomPath(cx, cy, s * k), class: "sz-bloom" }));
    br.appendChild(svgEl("circle", { cx: f1(cx), cy: f1(cy), r: f1(0.9 * k), class: "sz-bloom-eye" }));
  }
  front.appendChild(br);
}

/** The sheet as Easter wrapping paper: rows of small painted eggs, faint, under everything. */
function eggPaper(back: HTMLElement, w: number, h: number, surface: Surface): void {
  const svg = svgBox(w, h, "sz-eggpaper", 0, 0);
  const id = `sz-eggs-${surface}`;
  const tile = svgBox(72, 30, "", 0, 0);
  paintedEgg(tile, 9, 2, 11, PASTEL[0], -12);
  paintedEgg(tile, 27, 17, 11, PASTEL[1], 14);
  paintedEgg(tile, 45, 2, 11, PASTEL[2], 9);
  paintedEgg(tile, 63, 17, 11, PASTEL[3], -10);
  const pat = svgEl("pattern", { id, width: 72, height: 30, patternUnits: "userSpaceOnUse" });
  for (const c of [...tile.childNodes]) pat.appendChild(c);
  svg.appendChild(svgEl("defs", {})).appendChild(pat);
  // wrapping paper under the case, but every line of it on clean paper: knocked out round the words
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: `url(#${id})`, mask: knockout(svg, words(back), `${id}-ink`, 3) }));
  back.appendChild(svg);
}

/** A ribbon tied round the stamp: the case file as a present. */
function bowOnStamp(front: HTMLElement): void {
  const s = stampAt(front);
  if (!s) return;
  // on the stamp's top right corner, its loops over the frame and the paper beyond, the tails
  // down the stamp's margin - never over its words
  const cx = s.x + s.width - 3, cy = s.y + 2;
  const svg = svgBox(30, 22, "sz-bow", cx - 15, cy - 9);
  svg.appendChild(svgEl("path", { d: "M 15 9 C 9 1 2 3 4 9 C 2 15 9 16 15 9 Z M 15 9 C 21 1 28 3 26 9 C 28 15 21 16 15 9 Z", class: "sz-bow-loop" }));
  svg.appendChild(svgEl("path", { d: "M 14 10 L 9 21 L 12 19.5 L 13 22 Z M 16 10 L 21 21 L 18 19.5 L 17 22 Z", class: "sz-bow-loop" }));
  svg.appendChild(svgEl("circle", { cx: 15, cy: 9, r: 2.4, class: "sz-bow-knot" }));
  front.appendChild(svg);
}

const VARIANTS: Record<string, Decor> = {
  // Valentine's: the round-one C he picked, glitter under it, and one more thing.
  "valentine-a": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    glitter(back, width, height, surface);
    thumbprint(front, width, surface);
    if (surface === "cover") kiss(front);
  },
  "valentine-b": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    glitter(back, width, height, surface);
    const p = thumbprint(front, width, surface);
    if (p) arrow(front, p, width, surface);
  },
  "valentine-c": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    if (surface === "cover") blush(back, width, height);
    glitter(back, width, height, surface, true);
    thumbprint(front, width, surface);
  },

  // Pi Day: graph paper, and the number on it three ways.
  "piday-a": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    graphPaper(back, width, height, surface);
    if (surface === "cover") digitsFrame(back, width, height, surface);
    else digitsTape(front, width, surface);
  },
  "piday-b": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    graphPaper(back, width, height, surface);
    if (surface === "cover") piNote(back, width, height);
    else digitsTape(front, width, surface);
  },
  "piday-c": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    graphPaper(back, width, height, surface);
    digitCircle(front, width, surface);
  },

  // Halloween: the web and the spider he liked, and more of the night three ways.
  "halloween-a": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    const svg = svgBox(width, height, "sz-night", 0, 0);
    webs(back, svg, width, height, surface);
    // A bat is wide and flat: it keeps its widest half-span and some air from every word sideways,
    // its half-height above and below, well clear of the item row, where a case may have a bat, and
    // out of the stats table, where one reads as a label's icon.
    bats(svg, width, height, surface === "cover" ? 7 : 4, rng(4), 0.9,
      [...grow(keepOut(back), 22, 12), ...grow(boxesOf(back, ".items"), 22, 22), ...grow(boxesOf(back, ".docket"), 6)]);
    back.appendChild(svg);
    spider(front, width, surface);
  },
  "halloween-b": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    const svg = svgBox(width, height, "sz-night", 0, 0);
    webs(back, svg, width, height, surface);
    if (surface === "cover") {
      // mist along the foot of the card, under the text; the buttons stay clear (cutHoles)
      const fog = svg.appendChild(svgEl("defs", {})).appendChild(svgEl("linearGradient", { id: "sz-fog", x1: 0, y1: 0, x2: 0, y2: 1 }));
      fog.append(svgEl("stop", { offset: 0, class: "sz-fog-0" }), svgEl("stop", { offset: 0.55, class: "sz-fog-m" }), svgEl("stop", { offset: 1, class: "sz-fog-1" }));
      svg.appendChild(svgEl("rect", { x: 0, y: f1(height * 0.6), width, height: f1(height * 0.4), fill: "url(#sz-fog)" }));
    }
    back.appendChild(svg);
    moon(front, width, surface);
    spider(front, width, surface);
  },
  "halloween-c": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    const svg = svgBox(width, height, "sz-night", 0, 0);
    webs(back, svg, width, height, surface);
    back.appendChild(svg);
    spider(front, width, surface);
    lanterns(front, width, height, surface);
  },

  // April Fools': many things printed upside down (season.css) and three riddles: the top edge in
  // Morse, a slip in ROT13, the bottom margin written for a mirror.
  "aprilfools-a": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    morse(front, width, surface);
    if (surface === "cover") {
      cipherSlip(front);
      mirrorLine(back, width, height);
    }
  },

  // Easter: four new directions.
  "easter-a": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    if (surface === "cover") grass(back, width, height);
    eggHunt(front, width, height, surface);
  },
  "easter-b": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    bunnyTrail(front, back, width, height, surface);
  },
  "easter-c": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    blossom(front, back, width, height, surface);
  },
  "easter-d": ({ front, back, width, height, surface }) => {
    if (surface === "page") return;
    eggPaper(back, width, height, surface);
    if (surface === "cover") bowOnStamp(front);
  },
};
Object.assign(DECOR, VARIANTS);
