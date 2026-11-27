// Generates the UI icon set with one shared style recipe, so every icon reads
// as part of one family (Kafa Topu 2 quality bar: glossy 3D-looking cartoon,
// thick dark outline, light from top-left). Raw images go to D:/Temp/art/icons/.
//   node --use-system-ca tools/art/icons-gen.mjs [id ...]      (no ids = all)
// Then: node --use-system-ca tools/art/ingest.mjs <raw> icons/<id> 256
import { existsSync } from 'node:fs';
import { run, saveImages } from './fal.mjs';

const MODEL = 'fal-ai/nano-banana-pro';
const OUT = 'D:/Temp/art/icons';

const STYLE =
  'single mobile game UI icon, centered, isolated on a plain flat light grey background, ' +
  'glossy 3D-rendered cartoon style like a premium casual sports game, chunky soft rounded shapes, ' +
  'thick dark navy outline around the whole silhouette, strong specular highlight on the top-left, ' +
  'soft ambient occlusion and darker bottom-right edge, vibrant saturated colors, ' +
  'three-quarter view slightly from above, no text, no letters, no numbers, no logos, no shadow on the ground';

/** id -> subject. Original designs only: no brands, no real products. */
export const ICONS = {
  coin: 'a thick shiny gold coin with a small embossed tennis ball symbol in the middle',
  gem: 'a big faceted cyan-blue diamond gem with bright sparkles',
  star: 'a plump purple five-pointed star with a soft glossy bevel',
  trophy: 'a golden tennis trophy cup with two handles on a small dark base',
  gear: 'a chunky silver-grey settings gear cog',
  gift: 'a red gift box with a big golden ribbon bow',
  medal: 'a gold medal with a blue ribbon and a star in the middle',
  noads: 'a red prohibition sign circle with a slash over a small blue video play screen',
  crown: 'a chunky glossy purple and gold royal crown with jewels',
  shop: 'a red shopping basket overflowing with gems, gold coins and colorful card packs',
  calendar: 'a red desk calendar with two metal rings at the top and a gold star on the page',
  video: 'a bright blue rounded tv screen with a big white play triangle and a little sparkle',
  news: 'a rolled light blue newspaper with visible headline lines and a small picture block, slightly unrolled, with a red megaphone peeking behind it',
  friends: 'two cute cartoon friend heads side by side, a smiling girl with teal hair and a boy with a cap',
  powers: 'a fan of three glowing magic cards, the front card shows a flaming tennis ball',
  quests: 'a green clipboard with a checklist and a big green check mark',
  wheel: 'a colorful prize wheel of fortune with a gold pointer on top',
  coach: 'a silver sports whistle with a red lanyard',
  team: 'a red and white team shield crest with a tennis ball in the center',
  album: 'a blue sticker album book half open with colorful stickers',
  career: 'a golden fist trophy statue on a small podium',
  play: 'a big glossy red tennis racket with white strings diagonally, a yellow-green tennis ball flying beside it with motion speed lines',
  chat: 'two overlapping glossy speech bubbles, a big blue one and a smaller green one in front with a red heart inside',
  spd: 'a red sneaker with small white wings and speed lines, inside a rounded red square tile',
  jmp: 'a big white upward arrow bursting from a coiled spring, inside a rounded orange square tile',
  pwr: 'a yellow-green tennis ball on fire with flames trailing, inside a rounded red square tile',
  size: 'a big cartoon head silhouette growing with a white expand arrow, inside a rounded purple square tile',
  close: 'a round glossy red button with a thick white X cross',
  pack0: 'a sealed shiny foil trading card pack, silver-grey wrapper with a tennis ball emblem in the middle and crimped top and bottom edges, standing upright',
  pack1: 'a sealed shiny foil trading card pack, bright blue wrapper with a tennis ball emblem and small stars, crimped top and bottom edges, standing upright',
  pack2: 'a sealed shiny foil trading card pack, glowing purple wrapper with a flaming tennis ball emblem and sparkles, crimped top and bottom edges, standing upright',
  pack3: 'a sealed shiny foil trading card pack, radiant gold and orange wrapper with a crowned tennis ball emblem and light rays, crimped top and bottom edges, standing upright',
  coins: 'a big pile of shiny gold coins with a tennis ball emblem, some coins stacked',
  gems: 'a heap of sparkling cyan-blue faceted diamond gems',
  pass: 'a shiny golden season pass ticket with a tennis ball emblem framed by a purple laurel wreath',
  league: 'a big shiny league badge: a purple and gold shield with a tennis ball and a small crown on top',
  pw1: 'a glowing icy blue snowflake crystal with frost sparkles, inside a round cyan power orb',
  pw2: 'a cartoon head swelling big with white expand arrows around it, inside a round orange power orb',
  pw3: 'a yellow-green tennis ball engulfed in roaring flames, inside a round red power orb',
  pw4: 'four white arrows pointing inward squeezing a small cartoon head, inside a round purple power orb',
  pw5: 'a cute slow snail with a spiral shell, inside a round green power orb',
  pw6: 'a sneaker on a big metal spring with an upward arrow, inside a round yellow power orb',
  arena: 'two crossed red tennis rackets over a glowing orange stadium shield badge with a tennis ball',
  scratch: 'a lottery scratch card with a silver scratched area revealing a gold coin and a star',
  event: 'a golden ticket-shaped event badge with a calendar and a tennis ball and confetti',
  chest: 'a wooden treasure chest with gold trims, lid slightly open with golden light',
  lock: 'a chunky golden padlock',
  energy: 'a bright yellow lightning bolt',
  ball: 'a bright yellow-green tennis ball with white curved seams',
  cards: 'a small stack of three colorful character cards fanned out',
  shield: 'a blue and silver league shield badge with a small star',
};

const named = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ids = named.length ? named : Object.keys(ICONS);
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < ids.length) {
      const id = ids[next++];
      if (!ICONS[id]) throw new Error('unknown icon ' + id);
      const force = process.argv.includes('--force');
      if (!force && named.length === 0 && existsSync(`${OUT}/${id}.png`)) continue;
      try {
        const json = await run(MODEL, { prompt: `${ICONS[id]}. ${STYLE}`, aspect_ratio: '1:1', resolution: '1K', num_images: 1, output_format: 'png' });
        console.log((await saveImages(json, `${OUT}/${id}`)).join(' '));
      } catch (e) {
        console.error(id, String(e).slice(0, 300));
      }
    }
  }),
);
