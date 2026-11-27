import { NetClient } from './client';
import type { Identity } from './online';
import type { BoardPeriod, BoardRow, MonthlyPrize, PlayerCard } from './protocol';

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

  close(): void {
    this.net.close();
  }
}
