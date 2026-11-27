/** One player's input for one tick, packed in a small integer (cheap to send over the network). */
export const In = {
  LEFT: 1 << 0,
  RIGHT: 1 << 1,
  JUMP: 1 << 2,
  /** Drive / smash. */
  KICK: 1 << 3,
  /** Lob / drop shot. */
  LOB: 1 << 4,
  /** Fire the first / second equipped super power. */
  POWER1: 1 << 5,
  POWER2: 1 << 6,
} as const;

export const INPUT_MASK = In.LEFT | In.RIGHT | In.JUMP | In.KICK | In.LOB | In.POWER1 | In.POWER2;
