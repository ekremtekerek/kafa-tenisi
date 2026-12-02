import { NetClient } from './client';
import type { Identity } from './online';
import type { BoardPeriod, BoardRow, MonthlyPrize, NameResult, PlayerCard } from './protocol';

export interface Board {
  period: BoardPeriod;
  rows: BoardRow[];
  me: { rank: number; points: number };
}

/**
 * A short connection for the rankings window and the month-end prizes
 * (separate from match connections). Engine-independent, Promise based.
 */
export class RankingClient {
  private readonly net = new NetClient();
  private boards: ((b: Board) => void)[] = [];
  private prizeWait: ((l: MonthlyPrize[]) => void)[] = [];
  private claims = new Map<number, (ok: boolean) => void>();
  private saves: ((r: { rev: number; ok: boolean }) => void)[] = [];
  private loads: ((r: { rev: number; data: string | null }) => void)[] = [];
  private codes: ((c: string) => void)[] = [];
  private deletes: ((ok: boolean) => void)[] = [];
  private names: ((r: NameResult) => void)[] = [];
  /** Server trophies once signed in (-1 until then). */
  trophies = -1;

  /** Connects and signs in; rejects if the server is unreachable or refuses the identity. */
  connect(url: string, identity: Identity, card: PlayerCard): Promise<number> {
    return new Promise((resolve, reject) => {
      this.net
        .connect(url, {
          onAuthed: (tr) => {
            this.trophies = tr;
            resolve(tr);
          },
          onAuthFail: () => reject(new Error('auth')),
          onBoard: (period, rows, me) => this.boards.shift()?.({ period, rows, me }),
          onPrizes: (list) => this.prizeWait.shift()?.(list),
          onClaimed: (pid, ok) => {
            this.claims.get(pid)?.(ok);
            this.claims.delete(pid);
          },
          onSaved: (rev, ok) => this.saves.shift()?.({ rev, ok }),
          onLoaded: (rev, data) => this.loads.shift()?.({ rev, data }),
          onTransferCode: (c) => this.codes.shift()?.(c),
          onDeleted: (ok) => this.deletes.shift()?.(ok),
          onNameResult: (r) => this.names.shift()?.(r),
          onClosed: () => reject(new Error('closed')),
        })
        .then(() => this.net.auth(identity.id, identity.token, card))
        .catch(reject);
    });
  }

  board(period: BoardPeriod): Promise<Board> {
    return new Promise((resolve) => {
      this.boards.push(resolve);
      this.net.board(period);
    });
  }

  prizes(): Promise<MonthlyPrize[]> {
    return new Promise((resolve) => {
      this.prizeWait.push(resolve);
      this.net.prizes();
    });
  }

  claim(pid: number): Promise<boolean> {
    return new Promise((resolve) => {
      this.claims.set(pid, resolve);
      this.net.claim(pid);
    });
  }

  /** Cloud save: stores the profile if `rev` is newer than the server's. */
  save(rev: number, data: string): Promise<{ rev: number; ok: boolean }> {
    return new Promise((resolve) => {
      this.saves.push(resolve);
      this.net.send({ t: 'save', rev, data });
    });
  }

  load(): Promise<{ rev: number; data: string | null }> {
    return new Promise((resolve) => {
      this.loads.push(resolve);
      this.net.send({ t: 'load' });
    });
  }

  /** Deletes this account on the server. */
  deleteAccount(): Promise<boolean> {
    return new Promise((resolve) => {
      this.deletes.push(resolve);
      this.net.send({ t: 'deleteAccount' });
    });
  }

  /** Reports another player's nickname to the moderators (fire and forget). */
  report(name: string, reason: 'name' | 'cheat' | 'other'): void {
    this.net.send({ t: 'report', name, reason });
  }

  /** Claims a nickname: ok, or "taken"/"invalid" with a few free names like it. */
  setName(name: string): Promise<NameResult> {
    return new Promise((resolve) => {
      this.names.push(resolve);
      this.net.send({ t: 'setName', name });
    });
  }

  transferCode(): Promise<string> {
    return new Promise((resolve) => {
      this.codes.push(resolve);
      this.net.send({ t: 'transferCode' });
    });
  }

  /** On a new phone: trades a transfer code for the account's credentials (null if refused). */
  static redeem(url: string, code: string): Promise<Identity | 'bad' | 'tries'> {
    const net = new NetClient();
    return new Promise<Identity | 'bad' | 'tries'>((resolve, reject) => {
      net
        .connect(url, {
          onRedeemed: (id, token) => resolve({ id, token }),
          onRedeemFail: (c) => resolve(c === 'tries' ? 'tries' : 'bad'),
          onClosed: () => reject(new Error('closed')),
        })
        .then(() => net.send({ t: 'redeem', code }))
        .catch(reject);
    }).finally(() => net.close());
  }

  close(): void {
    this.net.close();
  }
}
