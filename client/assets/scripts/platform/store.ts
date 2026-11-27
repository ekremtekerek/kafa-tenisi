import { call, isAndroid, on } from './native';

/**
 * In-app products. Ids must match the products created in Play Console
 * (Monetize > Products > In-app products). All are one-time products:
 * kt_noads is kept forever (acknowledged); the rest are consumed after the
 * grant so they can be bought again.
 */
export const PRODUCTS = {
  noads: 'kt_noads',
  club: 'kt_club30',
  gems80: 'kt_gems_80',
  gems500: 'kt_gems_500',
  gems1200: 'kt_gems_1200',
  goldpass: 'kt_goldpass',
} as const;
export type ProductId = (typeof PRODUCTS)[keyof typeof PRODUCTS];
const KEEP: readonly string[] = [PRODUCTS.noads];

export type BuyResult = 'ok' | 'cancel' | 'error' | 'pending';

/**
 * Google Play Billing on Android; a clearly labelled TEST store elsewhere
 * (web/editor) so purchase flows can be exercised during development.
 * `grant` is called for every completed purchase, including ones restored at
 * start-up (e.g. the app died before granting).
 */
export class Store {
  private readonly prices = new Map<string, string>();
  private pending: ((r: BuyResult) => void) | null = null;
  readonly native = isAndroid();

  constructor(private readonly grant: (id: string) => void, private readonly onPrices: () => void) {
    if (!this.native) return;
    on('store.ready', (ok) => {
      if (ok !== '1') return;
      call('queryProducts', Object.values(PRODUCTS).join(','));
      call('restore');
    });
    on('store.products', (json) => {
      try {
        for (const p of JSON.parse(json) as { id: string; price: string }[]) this.prices.set(p.id, p.price);
      } catch {
        // ignore a malformed list; prices stay unknown
      }
      this.onPrices();
    });
    on('store.purchase', (json) => {
      let ids: string[] = [];
      let token = '';
      let acknowledged = false;
      try {
        const p = JSON.parse(json) as { ids: string[]; token: string; acknowledged: boolean };
        ids = p.ids;
        token = p.token;
        acknowledged = p.acknowledged;
      } catch {
        return;
      }
      for (const id of ids) {
        const keep = KEEP.includes(id);
        // Granting a kept product again on restore is harmless (it is a flag);
        // consumables reach here only until they are consumed.
        this.grant(id);
        if (!keep) call('consume', token);
        else if (!acknowledged) call('acknowledge', token);
      }
      this.finish('ok');
    });
    on('store.cancel', () => this.finish('cancel'));
    on('store.error', () => this.finish('error'));
    on('store.pending', () => this.finish('pending'));
    call('initStore');
  }

  /** Localised price from Play, or "TEST" on web; empty while unknown. */
  price(id: ProductId): string {
    if (!this.native) return 'TEST';
    return this.prices.get(id) ?? '';
  }

  canBuy(id: ProductId): boolean {
    return !this.native || this.prices.has(id);
  }

  buy(id: ProductId): Promise<BuyResult> {
    if (!this.native) {
      // Development only: no money moves; the item is granted so the flow can be tested.
      this.grant(id);
      return Promise.resolve('ok');
    }
    if (!this.prices.has(id)) return Promise.resolve('error');
    this.finish('cancel');
    return new Promise((resolve) => {
      this.pending = resolve;
      call('purchase', id);
    });
  }

  private finish(r: BuyResult): void {
    const p = this.pending;
    this.pending = null;
    p?.(r);
  }
}
