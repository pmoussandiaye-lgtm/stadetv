import crypto from 'node:crypto';
import type { Express, Response } from 'express';
import { WebSocket } from 'ws';

/**
 * Plays a phone's own video on the TV without storing it: the TV reads /api/cast/stream/:id as a normal
 * seekable file, and each missing piece is asked to the phone at that moment, then forwarded.
 */

const PIECE = 1024 * 1024;
const AHEAD = 3;
const KEPT_PIECES = 8;
/** One answer stays short: the TV asks for the rest, so the hosting time limit never cuts a long film */
const MAX_ANSWER = 24 * PIECE;
const PIECE_TIMEOUT_MS = 45000;
const MAX_SIZE = 20 * 1024 * 1024 * 1024;

interface Pending {
  reqId: string;
  index: number;
  promise: Promise<Buffer>;
  resolve: (data: Buffer) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface CastStream {
  id: string;
  key: string;
  room: string;
  clientId: string;
  socket: WebSocket;
  size: number;
  type: string;
  pending: Map<number, Pending>;
  kept: Map<number, Buffer>;
  readers: number;
}

const send = (socket: WebSocket, payload: Record<string, unknown>) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
};

export function registerCastStreams(app: Express) {
  const streams = new Map<string, CastStream>();

  const askPhone = (s: CastStream, p: Pending) =>
    send(s.socket, {
      type: 'stream:piece',
      streamId: s.id,
      reqId: p.reqId,
      start: p.index * PIECE,
      end: Math.min(s.size, (p.index + 1) * PIECE),
    });

  const readPiece = (s: CastStream, index: number): Promise<Buffer> => {
    const kept = s.kept.get(index);
    if (kept) return Promise.resolve(kept);
    const running = s.pending.get(index);
    if (running) return running.promise;
    let resolve!: (data: Buffer) => void;
    let reject!: (err: Error) => void;
    const promise = new Promise<Buffer>((ok, ko) => {
      resolve = ok;
      reject = ko;
    });
    promise.catch(() => {});
    const timer = setTimeout(() => {
      s.pending.delete(index);
      reject(new Error('timeout'));
    }, PIECE_TIMEOUT_MS);
    const pending: Pending = { reqId: crypto.randomUUID(), index, promise, resolve, reject, timer };
    s.pending.set(index, pending);
    askPhone(s, pending);
    return promise;
  };

  const close = (id: string) => {
    const s = streams.get(id);
    if (!s) return;
    streams.delete(id);
    for (const p of s.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('closed'));
    }
    s.pending.clear();
    s.kept.clear();
  };

  const closeRoom = (room: string) => {
    for (const s of [...streams.values()]) if (s.room === room) close(s.id);
  };

  const pipeRange = async (s: CastStream, res: Response, start: number, end: number) => {
    let gone = false;
    res.on('close', () => {
      gone = true;
    });
    const lastPiece = Math.floor(end / PIECE);
    for (let i = Math.floor(start / PIECE); i <= lastPiece && !gone; i += 1) {
      for (let k = i + 1; k <= Math.min(lastPiece, i + AHEAD - 1); k += 1) void readPiece(s, k);
      const piece = await readPiece(s, i);
      if (gone) return;
      const from = i * PIECE;
      const part = piece.subarray(Math.max(0, start - from), Math.min(piece.length, end + 1 - from));
      if (!res.write(part)) {
        await new Promise<void>((ok) => {
          const done = () => {
            res.off('drain', done);
            res.off('close', done);
            ok();
          };
          res.on('drain', done);
          res.on('close', done);
        });
      }
    }
    if (!gone) res.end();
  };

  app.get('/api/cast/stream/:id', (req, res) => {
    const s = streams.get(String(req.params.id));
    if (!s) return res.status(404).json({ error: 'Vidéo terminée ou téléphone déconnecté.' });
    if (s.readers >= 6) return res.status(429).end();
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || 'bytes=0-').trim());
    let start = 0;
    let end = s.size - 1;
    if (match && !match[1] && match[2]) start = Math.max(0, s.size - Number(match[2]));
    else if (match) {
      start = Number(match[1] || 0);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
    if (!match || start > end) {
      return res.status(416).setHeader('Content-Range', `bytes */${s.size}`).end();
    }
    end = Math.min(end, start + MAX_ANSWER - 1);
    res.status(206);
    res.setHeader('Content-Type', s.type);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Range', `bytes ${start}-${end}/${s.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    s.readers += 1;
    pipeRange(s, res, start, end)
      .catch(() => res.destroy())
      .finally(() => {
        s.readers -= 1;
      });
  });

  app.post('/api/cast/stream/:id/:reqId', (req, res) => {
    const s = streams.get(String(req.params.id));
    const pending = s && [...s.pending.values()].find((p) => p.reqId === req.params.reqId);
    if (!s || !pending) return res.status(410).end();
    if (String(req.headers['x-cast-client'] || '') !== s.clientId) return res.status(403).end();
    const expected = Math.min(s.size, (pending.index + 1) * PIECE) - pending.index * PIECE;
    const parts: Buffer[] = [];
    let received = 0;
    req.on('data', (part: Buffer) => {
      received += part.length;
      if (received > expected) req.destroy();
      else parts.push(part);
    });
    req.on('end', () => {
      if (received !== expected) return res.status(400).end();
      const data = Buffer.concat(parts);
      clearTimeout(pending.timer);
      s.pending.delete(pending.index);
      s.kept.set(pending.index, data);
      if (s.kept.size > KEPT_PIECES) s.kept.delete(s.kept.keys().next().value as number);
      pending.resolve(data);
      res.status(204).end();
    });
  });

  return {
    /** The phone offers a file: returns the address the TV must play, or null when the offer is not valid */
    open(room: string, clientId: string, socket: WebSocket, offer: Record<string, unknown>): string | null {
      const size = Number(offer.size);
      if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_SIZE) return null;
      const rawType = String(offer.contentType || '').toLowerCase();
      // iPhone films are MP4 inside: the TV refuses the "quicktime" label but plays the content
      const type = /^video\/[a-z0-9.+-]+$/.test(rawType) && rawType !== 'video/quicktime' ? rawType : 'video/mp4';
      closeRoom(room);
      const s: CastStream = {
        id: crypto.randomUUID(),
        key: crypto.randomUUID(),
        room,
        clientId,
        socket,
        size,
        type,
        pending: new Map(),
        kept: new Map(),
        readers: 0,
      };
      streams.set(s.id, s);
      send(socket, { type: 'stream:ready', streamId: s.id, key: s.key });
      return `/api/cast/stream/${s.id}`;
    },
    /** Same phone after a short network cut */
    resume(room: string, clientId: string, socket: WebSocket, streamId: unknown, key: unknown): void {
      const s = streams.get(String(streamId));
      if (!s || s.room !== room || s.key !== key) return;
      s.clientId = clientId;
      s.socket = socket;
      for (const p of s.pending.values()) askPhone(s, p);
    },
    closeRoom,
  };
}
