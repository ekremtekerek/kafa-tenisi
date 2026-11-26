import { Color } from 'cc';
import { hex } from '../draw';

/** One place for the UI look: chunky, high-contrast, readable on a small phone. */
export const Theme = {
  ink: hex('#0B132B'),
  inkSoft: hex('#1C2541'),
  panel: hex('#25316B'),
  panelLight: hex('#3A4A9A'),
  white: hex('#FFFFFF'),
  text: hex('#FFFFFF'),
  textDark: hex('#14213D'),
  gold: hex('#FFC93C'),
  gem: hex('#4CC9F0'),
  trophy: hex('#FFB703'),
  play: hex('#3DDC84'),
  playDark: hex('#1E9E57'),
  blue: hex('#3A86FF'),
  blueDark: hex('#2253B8'),
  red: hex('#FF5A5F'),
  redDark: hex('#B8323A'),
  yellow: hex('#FFD166'),
  yellowDark: hex('#C99A1E'),
  grey: hex('#8D99AE'),
  greyDark: hex('#5C6782'),
  playerA: hex('#FF6B57'),
  playerB: hex('#2EC4B6'),
  dim: hex('#0B132B', 170),
} as const;

/** Bottom "depth" of chunky buttons and panels, px. */
export const DEPTH = 8;
export const BORDER = 5;
export const RADIUS = 22;

export interface ButtonStyle {
  face: Color;
  depth: Color;
  text: Color;
}

export const Styles: Record<'play' | 'blue' | 'red' | 'yellow' | 'grey' | 'white', ButtonStyle> = {
  play: { face: Theme.play, depth: Theme.playDark, text: Theme.white },
  blue: { face: Theme.blue, depth: Theme.blueDark, text: Theme.white },
  red: { face: Theme.red, depth: Theme.redDark, text: Theme.white },
  yellow: { face: Theme.yellow, depth: Theme.yellowDark, text: Theme.textDark },
  grey: { face: Theme.grey, depth: Theme.greyDark, text: Theme.white },
  white: { face: Theme.white, depth: hex('#B9C1D6'), text: Theme.textDark },
};
