import type { PlayerCard } from './protocol';

/**
 * Match-filler opponents: when matchmaking finds nobody in time, the player
 * meets a computer-controlled opponent that looks like any other player
 * (nickname, flag, trophies and level near the player's own, character,
 * accessories, recent form). Engine independent: the server makes the cards.
 */

/** Given names and nickname words per country (ISO 3166 alpha-2). */
const PEOPLE: Record<string, { names: string[]; words: string[] }> = {
  tr: {
    names: ['Emre', 'Burak', 'Mert', 'Can', 'Kerem', 'Arda', 'Efe', 'Yusuf', 'Ömer', 'Ali', 'Mehmet', 'Ahmet', 'Hakan', 'Berk', 'Eren', 'Selin', 'Elif', 'Zeynep', 'Ecem', 'Deniz', 'Baran', 'Furkan', 'Kaan', 'Onur', 'Serkan', 'Tuna', 'Umut', 'Volkan', 'Yiğit', 'Batu'],
    words: ['Kral', 'Golcu', 'Kafaci', 'Usta', 'Reis', 'Aslan', 'Kartal', 'Yildiz', 'Bomba', 'Firtina', 'Efsane', 'Pro', 'Sampiyon'],
  },
  de: { names: ['Lukas', 'Leon', 'Finn', 'Jonas', 'Paul', 'Felix', 'Max', 'Noah', 'Ben', 'Emma', 'Mia', 'Lena', 'Tim', 'Jan', 'Nico'], words: ['Kaiser', 'Blitz', 'Meister', 'Tor', 'Kopf', 'Pro', 'Wolf'] },
  fr: { names: ['Lucas', 'Hugo', 'Louis', 'Nathan', 'Théo', 'Enzo', 'Jules', 'Léo', 'Chloé', 'Inès', 'Manon', 'Maxime', 'Yanis'], words: ['Roi', 'Tonnerre', 'Boss', 'Pro', 'Star', 'Loup'] },
  es: { names: ['Pablo', 'Hugo', 'Álvaro', 'Diego', 'Mario', 'Adrián', 'Javi', 'Sergio', 'Lucía', 'Marta', 'Raúl', 'Iker', 'Dani'], words: ['Rey', 'Crack', 'Toro', 'Golazo', 'Pro', 'Fiera'] },
  br: { names: ['Pedro', 'Gabriel', 'Lucas', 'Matheus', 'Rafael', 'Gui', 'João', 'Bruno', 'Felipe', 'Ana', 'Júlia', 'Caio', 'Thiago', 'Vini'], words: ['Rei', 'Craque', 'Mito', 'Brabo', 'Pro', 'Fera', 'Monstro'] },
  it: { names: ['Marco', 'Luca', 'Matteo', 'Andrea', 'Davide', 'Simone', 'Giulia', 'Sara', 'Paolo', 'Fede', 'Ale', 'Gianluca'], words: ['Re', 'Bomber', 'Fenomeno', 'Pro', 'Lupo', 'Mister'] },
  pl: { names: ['Kuba', 'Bartek', 'Kacper', 'Szymon', 'Michał', 'Piotr', 'Ola', 'Kasia', 'Wojtek', 'Igor', 'Filip'], words: ['Krol', 'Mistrz', 'Pro', 'Bomba', 'Wilk'] },
  nl: { names: ['Daan', 'Sem', 'Lars', 'Thijs', 'Bram', 'Jesse', 'Luuk', 'Sanne', 'Fleur', 'Ruben', 'Milan'], words: ['Koning', 'Pro', 'Kopbal', 'Leeuw', 'Baas'] },
  id: { names: ['Budi', 'Agus', 'Rizky', 'Dimas', 'Fajar', 'Putra', 'Bayu', 'Dewi', 'Sari', 'Andi', 'Rangga'], words: ['Raja', 'Jago', 'Pro', 'Macan', 'Garuda', 'Bos'] },
  ru: { names: ['Ivan', 'Dima', 'Sasha', 'Maks', 'Artem', 'Nikita', 'Kirill', 'Egor', 'Anya', 'Masha', 'Lesha', 'Danya'], words: ['Tsar', 'Pro', 'Volk', 'Bomba', 'Medved'] },
  ua: { names: ['Andriy', 'Oleh', 'Taras', 'Bohdan', 'Dmytro', 'Ivan', 'Sofiia', 'Yarik', 'Maksym', 'Nazar'], words: ['Pro', 'Vovk', 'Kozak', 'Sokil'] },
  sa: { names: ['Ahmed', 'Omar', 'Khalid', 'Faisal', 'Saud', 'Fahad', 'Yousef', 'Abdullah', 'Nasser', 'Majed', 'Turki'], words: ['King', 'Saqr', 'Pro', 'Asad', 'Legend'] },
  in: { names: ['Rahul', 'Arjun', 'Rohan', 'Aditya', 'Vikram', 'Karan', 'Priya', 'Ananya', 'Ishaan', 'Dev', 'Sahil'], words: ['King', 'Pro', 'Tiger', 'Champ', 'Boss', 'Legend'] },
  jp: { names: ['Haruto', 'Sota', 'Yuto', 'Ren', 'Kaito', 'Riku', 'Yuki', 'Hina', 'Sora', 'Takumi', 'Kenta'], words: ['Pro', 'Ninja', 'Ace', 'Kami', 'Ryu'] },
  kr: { names: ['Minjun', 'Seojun', 'Jiho', 'Doyun', 'Jiwoo', 'Hyun', 'Minho', 'Seoyeon', 'Jisoo', 'Taeyang'], words: ['Pro', 'Ace', 'King', 'Tiger', 'Faker'] },
  th: { names: ['Somchai', 'Nattapong', 'Krit', 'Arthit', 'Ploy', 'Ton', 'Bank', 'Beam', 'Mild', 'Nont'], words: ['Pro', 'King', 'Chang', 'Boss'] },
  vn: { names: ['Minh', 'Huy', 'Khang', 'Phuc', 'Nam', 'Duc', 'Linh', 'Trang', 'Tuan', 'Bao', 'Long'], words: ['Pro', 'Vua', 'Rong', 'Boss', 'Ho'] },
  cn: { names: ['Wei', 'Hao', 'Jun', 'Lei', 'Yang', 'Chen', 'Xin', 'Ming', 'Long', 'Bo', 'Tao'], words: ['Pro', 'Dragon', 'King', 'Ace', 'Tiger'] },
  us: { names: ['Jake', 'Tyler', 'Ethan', 'Mason', 'Logan', 'Ryan', 'Chris', 'Emily', 'Ashley', 'Josh', 'Kyle', 'Ava', 'Brandon'], words: ['King', 'Pro', 'Beast', 'Legend', 'Goat', 'Boss', 'Ace'] },
  gb: { names: ['Harry', 'Jack', 'Oliver', 'Charlie', 'George', 'Alfie', 'Ollie', 'Amelia', 'Lily', 'Callum', 'Liam'], words: ['King', 'Pro', 'Lion', 'Legend', 'Boss'] },
  mx: { names: ['Santi', 'Diego', 'Emiliano', 'Mateo', 'Luis', 'Chuy', 'Valeria', 'Ximena', 'Beto', 'Memo'], words: ['Rey', 'Crack', 'Chido', 'Pro', 'Tigre'] },
  az: { names: ['Elvin', 'Murad', 'Rauf', 'Orxan', 'Kamran', 'Nicat', 'Aysel', 'Tural', 'Elnur'], words: ['Qartal', 'Pro', 'Sir', 'Kral'] },
};

/** Countries a player meets most, besides their own (rough real-world mix of mobile players). */
const MIX: Record<string, string[]> = {
  tr: ['az', 'de', 'sa', 'ru', 'gb'],
  de: ['tr', 'pl', 'nl', 'fr', 'it'],
  default: ['us', 'br', 'in', 'id', 'tr', 'de', 'gb', 'fr', 'es', 'mx', 'ru', 'it'],
};

export type Rng = () => number;

/** Small fast PRNG (mulberry32): fakes are reproducible from a seed in tests. */
export function rng(seed: number): Rng {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(a: readonly T[], r: Rng): T => a[Math.floor(r() * a.length)];
const int = (lo: number, hi: number, r: Rng) => lo + Math.floor(r() * (hi - lo + 1));
const ascii = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/İ/g, 'I');

/** A believable nickname from a country's names (styles vary like real players'). */
export function nickname(cc: string, r: Rng): string {
  const p = PEOPLE[cc] ?? PEOPLE.us;
  const n = pick(p.names, r);
  const w = pick(p.words, r);
  const two = String(int(1, 99, r)).padStart(2, '0');
  const year = String(int(1998, 2013, r));
  const styles: (() => string)[] = [
    () => n + two,
    () => `${n.toLowerCase()}_${w.toLowerCase()}`,
    () => w + n,
    () => ascii(n).toLowerCase() + year,
    () => ascii(n).toUpperCase() + two,
    () => `${n}${w}`,
    () => n,
    () => `${ascii(n).toLowerCase()}.${ascii(w).toLowerCase()}`,
    () => `xX${ascii(n)}Xx`,
    () => `${w}_${two}`,
  ];
  // Plain names and name+number are the most common.
  const s = r() < 0.45 ? styles[int(0, 1, r) === 0 ? 0 : 6]() : pick(styles, r)();
  return Array.from(s).slice(0, 16).join('');
}

/** Country of a filler opponent: mostly the player's own, sometimes a neighbour or anywhere. */
export function fakeCountry(mine: string | undefined, r: Rng): string {
  const own = mine && PEOPLE[mine] ? mine : null;
  if (own && r() < 0.65) return own;
  const mix = (own && MIX[own]) || MIX.default;
  return pick(mix, r);
}

/** Characters in the roster (client sim/roster.ts). */
const LOOKS = 8;
const POWERS = 6;

/**
 * A filler opponent near `me`: trophies within a band, character level about
 * the same, accessories and form that look earned.
 */
export function fakeCard(me: PlayerCard, r: Rng): PlayerCard {
  const cc = fakeCountry(me.cc, r);
  const trophies = Math.max(0, me.trophies + int(-70, 70, r));
  const lvl = Math.max(1, Math.min(10, me.lvl + int(-1, 1, r)));
  const pw1 = int(1, POWERS, r);
  let pw2 = int(1, POWERS, r);
  if (pw2 === pw1) pw2 = (pw1 % POWERS) + 1;
  const a = me.acc ?? [0, 0, 0, 0];
  const near = (v: number) => Math.max(0, Math.min(20, v + int(-2, 2, r)));
  const fx = () => (r() < 0.3 ? 0 : int(1, trophies > 600 ? 6 : 3, r));
  const form = Array.from({ length: int(3, 5, r) }, () => (r() < 0.5 ? 'W' : 'L')).join('');
  return {
    name: nickname(cc, r),
    trophies,
    // Never the same character as the player (two identical heads confuse).
    look: (me.look + 1 + int(0, LOOKS - 2, r)) % LOOKS,
    lvl,
    form,
    pw: me.pw && (me.pw[0] || me.pw[1]) ? [pw1, pw2] : r() < 0.5 ? [pw1, pw2] : [0, 0],
    acc: [near(a[0]), near(a[1]), near(a[2]), near(a[3])],
    // Glasses 1..12, effects 1..6 (meta/accessories.ts); richer players wear more.
    gear: [r() < 0.45 ? int(1, trophies > 600 ? 12 : 5, r) : 0, fx(), fx(), fx()],
    kit: r() < 0.6 ? fx() : 0,
    cc,
  };
}
