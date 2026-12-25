// Flavor layer: themes (names/items/legend) separate from logic (the engine works on tokens).
// The internal category token is still "flair"; it is DISPLAYED as "Coat". Coats and time are
// universal across themes; a theme only sets suspect names, items, title and legend. English only.

export interface FlairInfo { emoji: string; word: string } // word = lowercase color adjective
// `plural`: the label names a pair or a set ("Gloves") and takes "were" in a clue.
export interface ObjInfo { label: string; emoji: string; plural?: boolean }

export interface Theme {
  id: string;
  title: string;                       // "The Cursed Pizza"
  legend: string;
  suspects: string[];                  // exactly 4 names
  // token -> display (exactly 4). The token is what the bank stores, so it never changes; the label
  // and emoji may, and they must name the same thing: a 🌾 is not "Flour", a 🧦 is not a "Stocking".
  objects: Record<string, ObjInfo>;
  // Holiday packs only: the season (src/shared/seasons.ts) whose window they are served in. A pack
  // with a season is never served outside it, and inside it is preferred over the regular packs.
  season?: string;
  // A pack whose story names a date ("an hour before midnight on New Year's Eve") goes out only on
  // these UTC days ("MM-DD"), and is the first choice on them.
  days?: string[];
}

// Coats (Okabe-Ito CVD-safe colors are set in the client CSS; here - text forms).
export const FLAIR_TOKENS = ["Red", "Blue", "Green", "Purple"] as const;
export const FLAIR: Record<string, FlairInfo> = {
  Red: { emoji: "🔴", word: "red" },
  Blue: { emoji: "🔵", word: "blue" },
  Green: { emoji: "🟢", word: "green" },
  Purple: { emoji: "🟣", word: "purple" },
};

// Time is ordered (before/after clues run on it).
export const TIME_TOKENS = ["09:00", "12:00", "15:00", "18:00"] as const;
export const TIME_EMOJI: Record<string, string> = {
  "09:00": "🌅", "12:00": "☀️", "15:00": "🌤", "18:00": "🌆",
};

export const THEMES: Theme[] = [
  {
    id: "pizza",
    title: "The Cursed Pizza",
    legend: "Four suspects were seen on Maple Square, one at a time - each in one coat, each carrying one item. Reconstruct who was seen when, in which coat, with what.",
    suspects: ["John", "Mira", "Paul", "Omar"],
    objects: {
      Pizza: { label: "Pizza", emoji: "🍕" },
      Keyboard: { label: "Keyboard", emoji: "⌨️" },
      Spoon: { label: "Spoon", emoji: "🥄" },
      Scroll: { label: "Scroll", emoji: "📜" },
    },
  },
  {
    id: "coffee",
    title: "The Jettisoned Coffee",
    legend: "Someone ejected the station's last coffee pod into the airlock. Each of four crew members was logged once - a time, a coat, an item. Piece it together.",
    suspects: ["Nova", "Vega", "Cosmo", "Iris"],
    objects: {
      Coffee: { label: "Coffee", emoji: "☕️" },
      Headphones: { label: "Headphones", emoji: "🎧", plural: true },
      Flashlight: { label: "Flashlight", emoji: "🔦" },
      Sock: { label: "Sock", emoji: "🧦" },
    },
  },
  {
    id: "emoji",
    title: "The Missing Emoji",
    legend: "A rare emoji vanished from the set. Four curators kept logs - each with one item, one coat, one time. Find who had what.",
    suspects: ["Zoe", "Max", "Ivy", "Rex"],
    objects: {
      Emoji: { label: "Emoji", emoji: "😎" },
      Trophy: { label: "Trophy", emoji: "🏆" },
      Magnet: { label: "Magnet", emoji: "🧲" },
      Candle: { label: "Candle", emoji: "🕯️" },
    },
  },
  {
    id: "garden",
    title: "The Trampled Garden Bed",
    legend: "Someone trampled the seedlings in the community garden. Four gardeners filed reports - each at their own time, coat and tool.",
    suspects: ["Rosa", "Beck", "Wren", "Fenn"],
    objects: {
      Sprout: { label: "Sprout", emoji: "🌱" },
      Pot: { label: "Pot", emoji: "🪴" },
      Can: { label: "Bucket", emoji: "🪣" },
      Snail: { label: "Snail", emoji: "🐌" },
    },
  },
  {
    id: "airlock",
    title: "The Faulty Airlock",
    legend: "The airlock failed at the worst moment. Four engineers left notes - each with one tool, one coat, one shift time.",
    suspects: ["Orin", "Lyra", "Petra", "Juno"],
    objects: {
      Wrench: { label: "Wrench", emoji: "🔧" },
      Helmet: { label: "Helmet", emoji: "🪖" },
      Chip: { label: "Plug", emoji: "🔌" },
      Bulb: { label: "Bulb", emoji: "💡" },
    },
  },
  {
    id: "bakery",
    title: "The Eaten Pie",
    legend: "The contest pie disappeared from the bakery. Four bakers checked in - each with one thing, a coat, and a shift time.",
    suspects: ["Pat", "Sam", "Nell", "Odo"],
    objects: {
      Pie: { label: "Pie", emoji: "🥧" },
      Whisk: { label: "Spoon", emoji: "🥄" },
      Timer: { label: "Timer", emoji: "⏲️" },
      Flour: { label: "Egg", emoji: "🥚" },
    },
  },
];

// Holiday packs live in their own list, never in THEMES: build-bank assigns the original indices by
// `i % THEMES.length`, so a longer THEMES would rebuild every pinned case onto a different theme.
export const HOLIDAY_THEMES: Theme[] = [
  {
    id: "presents", season: "winter",
    title: "The Stolen Presents",
    legend: "Every present vanished from under the tree on Christmas Eve. Four visitors called at the house that day, one at a time - each in one coat, each carrying one thing. Work out who came when, in which coat, with what.",
    suspects: ["Santa", "Scrooge", "Krampus", "Frost"],
    objects: {
      Gift: { label: "Gift", emoji: "🎁" },
      Stocking: { label: "Teddy", emoji: "🧸" },
      Bell: { label: "Bell", emoji: "🔔" },
      Cookie: { label: "Cookie", emoji: "🍪" },
    },
  },
  {
    id: "snowman", season: "winter",
    title: "The Melted Snowman",
    legend: "Someone melted the snowman in the square - only the carrot nose was left. Four neighbours were out in the snow that day, one at a time. Work out who was out when, in which coat, with what.",
    suspects: ["Tove", "Lars", "Ingrid", "Bjorn"],
    objects: {
      Carrot: { label: "Carrot", emoji: "🥕" },
      Scarf: { label: "Scarf", emoji: "🧣" },
      Tophat: { label: "Top hat", emoji: "🎩" },
      Gloves: { label: "Gloves", emoji: "🧤", plural: true },
    },
  },
  {
    id: "countdown", season: "winter", days: ["12-30", "12-31", "01-01"],
    title: "The Midnight Countdown",
    legend: "The countdown clock stopped an hour before midnight on New Year's Eve. Four guests helped set up the party that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Leo", "Ada", "Felix", "June"],
    objects: {
      Clock: { label: "Clock", emoji: "🕰️" },
      Glasses: { label: "Champagne", emoji: "🥂" },
      Fireworks: { label: "Fireworks", emoji: "🎆", plural: true },
      Popper: { label: "Popper", emoji: "🎉" },
    },
  },
  {
    id: "reindeer", season: "winter",
    title: "The Runaway Reindeer",
    legend: "Someone left the stable gate open and the reindeer got out. Four stable hands signed in that day - each in one coat, each with one thing. Find who was in when, in which coat, with what.",
    suspects: ["Nils", "Anja", "Erik", "Liv"],
    objects: {
      Sled: { label: "Sled", emoji: "🛷" },
      Key: { label: "Key", emoji: "🗝️" },
      Lantern: { label: "Lantern", emoji: "🏮" },
      Apple: { label: "Apple", emoji: "🍎" },
    },
  },
  {
    id: "gingerbread", season: "winter",
    title: "The Bitten Gingerbread",
    legend: "Someone took a bite out of the gingerbread house the night before the contest. Four bakers worked the kitchen that day, one at a time. Find who baked when, in which coat, with what.",
    suspects: ["Hansel", "Gretel", "Hilda", "Otto"],
    objects: {
      Candy: { label: "Candy", emoji: "🍬" },
      Lollipop: { label: "Lollipop", emoji: "🍭" },
      Milk: { label: "Milk", emoji: "🥛" },
      Cupcake: { label: "Cupcake", emoji: "🧁" },
    },
  },
  {
    id: "star", season: "winter",
    title: "The Missing Star",
    legend: "The star from the top of the town tree went missing overnight. Four volunteers decorated the square that day, one at a time - each in one coat, each with one thing. Work out who did what.",
    suspects: ["Noel", "Holly", "Ivy", "Carol"],
    objects: {
      Star: { label: "Star", emoji: "⭐️" },
      Ribbon: { label: "Ribbon", emoji: "🎀" },
      Candle: { label: "Candle", emoji: "🕯️" },
      Tree: { label: "Tree", emoji: "🎄" },
    },
  },
  {
    id: "skate", season: "winter",
    title: "The Lost Skate",
    legend: "A silver skate went missing at the frozen pond. Four skaters stopped by the hut that day, one at a time - each in one coat, each with one thing. Find who came when, in which coat, with what.",
    suspects: ["Mila", "Theo", "Kai", "Lena"],
    objects: {
      Skate: { label: "Skate", emoji: "⛸️" },
      Skis: { label: "Skis", emoji: "🎿", plural: true },
      Cocoa: { label: "Coffee", emoji: "☕️" },
      Chestnut: { label: "Chestnut", emoji: "🌰" },
    },
  },

  // ── Valentine's Day ──
  {
    id: "unsigned", season: "valentine", days: ["02-14"],
    title: "The Secret Valentine",
    legend: "On the fourteenth a valentine turned up on the café counter - no name, just a pressed rose. Four regulars came in that day, one at a time - each in one coat, each carrying one thing. Work out who came when, in which coat, with what.",
    suspects: ["Cupid", "Romeo", "Juliet", "Casanova"],
    objects: {
      Rose: { label: "Rose", emoji: "🌹" },
      Chocolate: { label: "Chocolate", emoji: "🍫" },
      Letter: { label: "Love note", emoji: "💌" },
      Ring: { label: "Ring", emoji: "💍" },
    },
  },
  {
    id: "roses", season: "valentine",
    title: "The Missing Roses",
    legend: "Every red rose vanished from the florist's the week before Valentine's Day. Four couriers collected orders that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Flora", "Dante", "Rosa", "Valentin"],
    objects: {
      Bouquet: { label: "Bouquet", emoji: "💐" },
      Ribbon: { label: "Ribbon", emoji: "🎀" },
      Teddy: { label: "Teddy", emoji: "🧸" },
      Balloon: { label: "Balloon", emoji: "🎈" },
    },
  },
  {
    id: "dinner", season: "valentine",
    title: "The Spoiled Dinner",
    legend: "Someone ruined the candlelit dinner for two before the guests sat down. Four staff worked the restaurant that day, one at a time. Find who worked when, in which coat, with what.",
    suspects: ["Marco", "Elena", "Luca", "Sofia"],
    objects: {
      Candle: { label: "Candle", emoji: "🕯️" },
      Wine: { label: "Wine", emoji: "🍷" },
      Cake: { label: "Cake", emoji: "🎂" },
      Strawberry: { label: "Strawberry", emoji: "🍓" },
    },
  },

  // ── Pi Day ──
  {
    id: "pie", season: "piday", days: ["03-14"],
    title: "The Pi Day Heist",
    legend: "On Pi Day the maths department's pie vanished from the staff room before anyone had a slice. Four professors used the room that day, one at a time - each in one coat, each carrying one thing. Work out who came in when, in which coat, with what.",
    suspects: ["Euclid", "Euler", "Gauss", "Hypatia"],
    objects: {
      Pie: { label: "Pie", emoji: "🥧" },
      Abacus: { label: "Abacus", emoji: "🧮" },
      Ruler: { label: "Ruler", emoji: "📏" },
      Setsquare: { label: "Triangle", emoji: "📐" },
    },
  },
  {
    id: "proof", season: "piday",
    title: "The Erased Proof",
    legend: "Someone wiped a week-long proof off the blackboard, and the lecture is tomorrow. Four students used the room today, one at a time. Find who was in when, in which coat, with what.",
    suspects: ["Alan", "Nora", "Ivan", "Mira"],
    objects: {
      Chalk: { label: "Backpack", emoji: "🎒" },
      Notebook: { label: "Notebook", emoji: "📓" },
      Pencil: { label: "Pencil", emoji: "✏️" },
      Sponge: { label: "Sponge", emoji: "🧽" },
    },
  },
  {
    id: "digits", season: "piday",
    title: "The Lost Digits",
    legend: "A page went missing from the library's book of a million digits of pi. Four readers signed in that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Pia", "Max", "Lena", "Omar"],
    objects: {
      Book: { label: "Book", emoji: "📕" },
      Magnifier: { label: "Magnifier", emoji: "🔍" },
      Bookmark: { label: "Paperclip", emoji: "📎" },
      Glasses: { label: "Glasses", emoji: "👓", plural: true },
    },
  },

  // ── April Fools' Day ──
  {
    id: "salt", season: "aprilfools", days: ["04-01"],
    title: "The Salted Coffee",
    legend: "On the first of April someone swapped the sugar for salt in the office kitchen. Four colleagues made coffee that day, one at a time - each in one coat, each carrying one thing. Work out who came when, in which coat, with what.",
    suspects: ["Harlequin", "Pierrot", "Columbine", "Punch"],
    objects: {
      Mug: { label: "Coffee", emoji: "☕️" },
      Spoon: { label: "Spoon", emoji: "🥄" },
      Salt: { label: "Salt", emoji: "🧂" },
      Donut: { label: "Donut", emoji: "🍩" },
    },
  },
  {
    id: "banana", season: "aprilfools",
    title: "The Banana Peel",
    legend: "Someone left a banana peel on the manager's chair, and the manager sat down before looking. Four employees passed that way that day, one at a time. Find who passed when, in which coat, with what.",
    suspects: ["Tom", "Kira", "Sam", "Zoe"],
    objects: {
      Banana: { label: "Banana", emoji: "🍌" },
      Balloon: { label: "Balloon", emoji: "🎈" },
      Confetti: { label: "Confetti", emoji: "🎊" },
      Mousetrap: { label: "Mousetrap", emoji: "🪤" },
    },
  },
  {
    id: "headline", season: "aprilfools",
    title: "The Fake Headline",
    legend: "The town paper went to print with a front-page story nobody wrote. Four reporters worked the newsroom that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Iris", "Hugo", "Vera", "Otis"],
    objects: {
      Newspaper: { label: "Newspaper", emoji: "📰" },
      Camera: { label: "Camera", emoji: "📷" },
      Pen: { label: "Pen", emoji: "🖊️" },
      Phone: { label: "Phone", emoji: "☎️" },
    },
  },

  // ── Easter ──
  {
    id: "egghunt", season: "easter",
    title: "The Empty Egg Hunt",
    legend: "Every painted egg vanished from the garden an hour before the egg hunt. Four neighbours were in the garden that day, one at a time - each in one coat, each carrying one thing. Work out who came when, in which coat, with what.",
    suspects: ["Hanna", "Jakob", "Marta", "Pavel"],
    objects: {
      Egg: { label: "Egg", emoji: "🥚" },
      Basket: { label: "Basket", emoji: "🧺" },
      Chocolate: { label: "Chocolate", emoji: "🍫" },
      Tulip: { label: "Tulip", emoji: "🌷" },
    },
  },
  {
    id: "bunny", season: "easter",
    title: "The Stolen Bunny",
    legend: "The giant chocolate bunny disappeared from the sweet shop window the week before Easter. Four customers came in that day, one at a time. Find who came when, in which coat, with what.",
    suspects: ["Ella", "Finn", "Greta", "Karl"],
    objects: {
      Bunny: { label: "Bunny", emoji: "🐰" },
      Ribbon: { label: "Ribbon", emoji: "🎀" },
      Bell: { label: "Bell", emoji: "🔔" },
      Lamb: { label: "Sheep", emoji: "🐑" },
    },
  },
  {
    id: "dye", season: "easter",
    title: "The Spilled Dye",
    legend: "Someone knocked over the egg dye and turned the Easter fair's white eggs a muddy brown. Four volunteers set up the stalls that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Ida", "Noah", "Alma", "Emil"],
    objects: {
      Brush: { label: "Brush", emoji: "🖌️" },
      Chick: { label: "Chick", emoji: "🐣" },
      Daisy: { label: "Daisy", emoji: "🌼" },
      Pretzel: { label: "Pretzel", emoji: "🥨" },
    },
  },

  // ── Halloween ──
  {
    id: "manor", season: "halloween", days: ["10-31"],
    title: "The Haunted Manor",
    legend: "On Halloween night every candle in the old manor went out at once. Four guests had called at the manor that day, one at a time - each in one coat, each carrying one thing. Work out who came when, in which coat, with what.",
    suspects: ["Vlad", "Morgana", "Igor", "Hecate"],
    objects: {
      Candle: { label: "Candle", emoji: "🕯️" },
      Key: { label: "Key", emoji: "🗝️" },
      Bat: { label: "Bat", emoji: "🦇" },
      Potion: { label: "Test tube", emoji: "🧪" },
    },
  },
  {
    id: "pumpkin", season: "halloween",
    title: "The Smashed Pumpkin",
    legend: "Someone smashed the prize pumpkin, and the carving contest lost its favourite. Four neighbours walked past that day, one at a time. Find who passed when, in which coat, with what.",
    suspects: ["Ned", "Wanda", "Silas", "Ruby"],
    objects: {
      Pumpkin: { label: "Pumpkin", emoji: "🎃" },
      Broom: { label: "Broom", emoji: "🧹" },
      Lantern: { label: "Lantern", emoji: "🏮" },
      Candy: { label: "Candy", emoji: "🍬" },
    },
  },
  {
    id: "candybowl", season: "halloween",
    title: "The Empty Candy Bowl",
    legend: "The candy bowl was empty before the first trick-or-treater knocked. Four costumed visitors came by that day, one at a time - a coat, a time, a thing in hand. Piece it together.",
    suspects: ["Abby", "Jonas", "Clara", "Milo"],
    objects: {
      Mask: { label: "Mask", emoji: "🎭" },
      Lollipop: { label: "Lollipop", emoji: "🍭" },
      Spider: { label: "Spider", emoji: "🕷️" },
      Skull: { label: "Skull", emoji: "💀" },
    },
  },
];

export const THEME_BY_ID: Record<string, Theme> =
  Object.fromEntries([...THEMES, ...HOLIDAY_THEMES].map((t) => [t.id, t]));

// Streak → rank ladder (docs/12). Early rewards in the first 3 days.
export const RANKS: { min: number; label: string }[] = [
  { min: 30, label: "🏛 Legend of the Yard" },
  { min: 14, label: "🧠 Mastermind" },
  { min: 7, label: "🎩 Chief Inspector" },
  { min: 3, label: "🕵️ Inspector" },
  { min: 1, label: "🔎 Detective" },
];

export function rankFor(streak: number): { label: string; nextIn: number; nextLabel: string | null } {
  const cur = RANKS.find((r) => streak >= r.min) ?? RANKS[RANKS.length - 1];
  const higher = [...RANKS].reverse().find((r) => r.min > (cur.min));
  return {
    label: cur.label,
    nextIn: higher ? higher.min - streak : 0,
    nextLabel: higher ? higher.label.replace(/^\S+\s/, "") : null,
  };
}
