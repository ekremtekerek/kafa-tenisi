import { createHmac, timingSafeEqual } from 'node:crypto';
import type { MatchMode, PlayerCard } from '../../client/assets/scripts/net/protocol';

/**
 * A match ticket: the central server's signed promise that seat `s` of match
 * `m` may play on a relay. Relays need no database and trust nothing but this
 * signature (shared RELAY_SECRET).
 */
export interface TicketBody {
  /** Match id. */
  m: string;
  /** Seat of the holder. */
  s: number;
  mode: MatchMode;
  friendly: boolean;
  seed: number;
  /** Cards by seat (players.length = seats). */
  players: PlayerCard[];
  /** Expiry, ms since epoch. */
  exp: number;
  /** Computer seats (party vs bots), driven by the player in seat `driver`. */
  bots?: number[];
  driver?: number;
  /** Computer skill 0..100. */
  skill?: number;
}

const b64 = (b: Buffer) => b.toString('base64url');
const mac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest();

export function signTicket(secret: string, body: TicketBody): string {
  const data = b64(Buffer.from(JSON.stringify(body)));
  return `${data}.${b64(mac(secret, data))}`;
}

/** The body if the signature is valid and the ticket has not expired. */
export function verifyTicket(secret: string, ticket: unknown, now = Date.now()): TicketBody | null {
  if (typeof ticket !== 'string' || ticket.length > 8192) return null;
  const dot = ticket.indexOf('.');
  if (dot < 1) return null;
  const data = ticket.slice(0, dot);
  const sig = Buffer.from(ticket.slice(dot + 1), 'base64url');
  const want = mac(secret, data);
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  try {
    const body = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as TicketBody;
    if (typeof body.m !== 'string' || !Array.isArray(body.players) || !Number.isInteger(body.s)) return null;
    if (body.s < 0 || body.s >= body.players.length || !(body.exp > now)) return null;
    return body;
  } catch {
    return null;
  }
}
