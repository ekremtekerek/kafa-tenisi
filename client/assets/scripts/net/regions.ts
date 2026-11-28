import { NetClient } from './client';
import type { Pings, Region } from './protocol';

/** Measured pings are reused for a while (phones rarely change continent). */
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { ms: number; at: number }>();

async function best(net: NetClient, tries: number): Promise<number> {
  let min = Infinity;
  for (let i = 0; i < tries; i++) min = Math.min(min, await net.pingOnce(1500));
  return Math.round(min);
}

/** Round trip to one region relay (Infinity if unreachable). */
async function pingRelay(url: string): Promise<number> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.ms;
  const net = new NetClient();
  let ms = Infinity;
  try {
    await Promise.race([net.connect(url, {}), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 2500))]);
    ms = await best(net, 3);
  } catch {
    // unreachable: leave it out
  } finally {
    net.close();
  }
  cache.set(url, { ms, at: Date.now() });
  return ms;
}

/**
 * Pings every match region the central server listed, in parallel (~1 s).
 * One region needs no measuring: an empty result means "anywhere is fine".
 * `central` is the open lobby connection, used for regions served by it.
 */
export async function measureRegions(regions: Region[], central: NetClient): Promise<Pings> {
  if (regions.length <= 1) return {};
  const out: Pings = {};
  await Promise.all(
    regions.map(async (r) => {
      let ms = Infinity;
      if (r.url) ms = await pingRelay(r.url);
      else ms = await best(central, 3).catch(() => Infinity);
      if (Number.isFinite(ms)) out[r.id] = ms;
    }),
  );
  return out;
}
