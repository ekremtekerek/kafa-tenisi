// Generates a playable character in the house style, in three steps:
//   1) idle figure (head + collar + ONE boot), styled after Deniz/Kofi
//   2) kick pose of THAT figure (same head size)  3) head-only portrait.
// Raw images: D:/Temp/art/<id>-{idle,kick,head}.png. Then ingest + char-meta.
//   node --use-system-ca tools/art/char-gen.mjs <id> [<id> ...] [--only=idle|kick|head]
// Rules (docs/GORSEL-DIL.md §5): original people only, faces RIGHT toward the
// opponent, one piece, no brand marks on the shoe.
import { existsSync } from 'node:fs';
import { dataUri, run, saveImages } from './fal.mjs';

const EDIT = 'fal-ai/nano-banana-pro/edit';
const RAW = 'D:/Temp/art';
const STYLE_REFS = [`${RAW}/deniz-idle.png`, `${RAW}/kofi-idle.png`];
const POSE_REF = `${RAW}/deniz-kick.png`;

const STYLE =
  'mobile sports game art, bold cartoon caricature, thick clean dark outline, vibrant saturated colors, ' +
  'soft cel shading with rim light, glossy highlights, clean vector-painted finish, no text, no logo, ' +
  'no brand marks or stripes on the shoe (a small round tennis-ball emblem is fine)';

/** Original identities (no real people). shoe = the boot colourway. */
export const CHARS = {
  yuki: 'a young woman from Osaka with a short burgundy bob haircut, a yellow tennis visor, determined eyebrows, burgundy-and-white polo collar; burgundy and white shoe',
  bruno: 'a laid-back surfer guy from Rio with long sun-bleached blond hair, tanned skin, a seashell necklace on the collar, relaxed grin, lime-green polo collar; lime and white shoe',
  anya: 'a fierce young woman from Kyiv with a platinum blonde braid over the shoulder, a purple-and-green sweatband, a sharp competitive look, purple polo collar; purple and white shoe',
  mateo: 'a cheerful veteran tennis master from Buenos Aires with a big white mustache, wrinkles, an old-school flat cap, winking one eye, sky-blue polo collar; sky-blue and white shoe',
  ravi: 'a confident young man from Mumbai with neat black side-parted hair, a thin mustache, an orange sweatband, warm brown skin, orange polo collar; orange and white shoe',
  lena: 'a punky young woman from Berlin with a short pink pixie undercut, a small nose ring, freckles, a black sweatband, a playful smirk, black-and-pink polo collar; black and pink shoe',
};

function idlePrompt(who) {
  return (
    `Draw a NEW original bobblehead tennis game character in exactly the same art style, proportions and framing as the reference characters: ${who}. ` +
    'The figure is ONLY an oversized head, a polo collar right under the chin and ONE big chunky tennis shoe under the collar, standing calmly. ' +
    'No torso, no arms, no legs. Head as large as in the references. Three-quarter view facing RIGHT, eyes looking right toward the opponent. ' +
    `Whole figure visible and centered, plain pure white background. ${STYLE}`
  );
}

function kickPrompt() {
  return (
    'Redraw this exact bobblehead game character (first reference: same face, same hair, same collar, same shoe) in the action pose of the second reference, ' +
    'keeping EXACTLY the same head size and proportions as the first reference: the oversized head stays as big as in the first reference, the collar under the chin, ' +
    'ONE big chunky shoe swung forward and up in a powerful kick in front of the chin, the head leans back slightly, effort expression shouting with gritted teeth, ' +
    'small motion lines behind the shoe. EXACTLY ONE shoe in the whole picture: the single shoe is the kicking one, nothing stands under the collar. No torso, no arms, no legs. Three-quarter view facing right, whole figure visible and centered. ' +
    `Plain pure white background. ${STYLE}`
  );
}

function headPrompt() {
  return (
    'Draw ONLY the head and the polo collar of this exact character (same face, hair, accessories, colors), as a portrait for an avatar: ' +
    'no shoe, no body. Three-quarter view facing right, friendly confident expression, centered, plain pure white background. ' +
    STYLE
  );
}

async function gen(prompt, refs, out) {
  const json = await run(EDIT, { prompt, image_urls: refs.map(dataUri), num_images: 1, output_format: 'png', aspect_ratio: '1:1', resolution: '1K' });
  return (await saveImages(json, out))[0];
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
await Promise.all(
  ids.map(async (id) => {
    const who = CHARS[id];
    if (!who) throw new Error('unknown character ' + id);
    const idle = `${RAW}/${id}-idle.png`;
    try {
      if (!only || only === 'idle') console.log(await gen(idlePrompt(who), STYLE_REFS, `${RAW}/${id}-idle`));
      if (!existsSync(idle)) return;
      const jobs = [];
      if (!only || only === 'kick') jobs.push(gen(kickPrompt(), [idle, POSE_REF], `${RAW}/${id}-kick`));
      if (!only || only === 'head') jobs.push(gen(headPrompt(), [idle], `${RAW}/${id}-head`));
      for (const p of await Promise.all(jobs)) console.log(p);
    } catch (e) {
      console.error(id, String(e).slice(0, 300));
    }
  }),
);
