import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import express, { type Express } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { parseWatchRoomId, watchBlockReason, type WatchMedia, type WatchMediaKind } from '../utils/watchTogether.ts';

interface WatchRoom {
  id: string;
  hostKey: string;
  media: WatchMedia;
  playing: boolean;
  time: number;
  at: number;
  members: Map<string, { socket: WebSocket; name: string; isHost: boolean }>;
  file: { id: string; path: string; type: string } | null;
  emptySince: number;
}

const MAX_ROOMS = 300;
const MAX_MEMBERS = 10;
const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;

const text = (v: unknown, max: number, fallback: string) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback;

/** Rooms where several people, anywhere, watch the same shareable video in sync. */
export function registerWatchRooms(app: Express) {
  const rooms = new Map<string, WatchRoom>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  const send = (socket: WebSocket, payload: unknown) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  };
  const broadcast = (room: WatchRoom, payload: unknown, exceptId?: string) => {
    for (const [id, m] of room.members) if (id !== exceptId) send(m.socket, payload);
  };
  const position = (room: WatchRoom) => room.time + (room.playing ? (Date.now() - room.at) / 1000 : 0);
  const people = (room: WatchRoom) => ({
    type: 'people',
    names: [...room.members.values()].map((m) => (m.isHost ? `${m.name} (hôte)` : m.name)),
  });
  const dropFile = (room: WatchRoom) => {
    if (room.file) fs.promises.unlink(room.file.path).catch(() => {});
    room.file = null;
  };
  const readMedia = (raw: unknown): WatchMedia | string => {
    const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const url = text(m.url, 2000, '');
    const kind: WatchMediaKind = m.kind === 'hls' || m.kind === 'embed' ? m.kind : 'video';
    return watchBlockReason(url, kind) || { url, kind, title: text(m.title, 160, 'Vidéo partagée') };
  };

  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.members.size === 0 && Date.now() - room.emptySince > EMPTY_ROOM_TTL_MS) {
        dropFile(room);
        rooms.delete(room.id);
      }
    }
  }, 60 * 1000).unref();

  wss.on('connection', (ws: WebSocket) => {
    const memberId = crypto.randomUUID();
    let room: WatchRoom | null = null;
    let isHost = false;

    const enter = (target: WatchRoom, name: string, host: boolean) => {
      room = target;
      isHost = host;
      target.members.set(memberId, { socket: ws, name, isHost: host });
      send(ws, {
        type: 'joined',
        roomId: target.id,
        hostKey: host ? target.hostKey : undefined,
        media: target.media,
        playing: target.playing,
        time: position(target),
      });
      broadcast(target, people(target));
    };

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const name = text(msg.name, 40, 'Invité');

      if (msg.type === 'create' && !room) {
        if (rooms.size >= MAX_ROOMS) return send(ws, { type: 'error', message: 'Trop de séances en cours. Réessayez plus tard.' });
        // A phone video is sent after the room exists, so the room may start without one
        const media = msg.media ? readMedia(msg.media) : { url: '', kind: 'video' as const, title: 'Vidéo en préparation' };
        if (typeof media === 'string') return send(ws, { type: 'error', message: media });
        const created: WatchRoom = {
          id: crypto.randomBytes(16).toString('hex'),
          hostKey: crypto.randomUUID(),
          media,
          playing: true,
          time: typeof msg.time === 'number' && Number.isFinite(msg.time) ? Math.max(0, msg.time) : 0,
          at: Date.now(),
          members: new Map(),
          file: null,
          emptySince: Date.now(),
        };
        rooms.set(created.id, created);
        return enter(created, name, true);
      }

      if (msg.type === 'join' && !room) {
        const target = rooms.get(parseWatchRoomId(String(msg.roomId || '')) || '');
        if (!target) return send(ws, { type: 'ended', message: 'Cette séance est terminée ou le lien est incorrect.' });
        if (target.members.size >= MAX_MEMBERS) return send(ws, { type: 'error', message: 'Cette séance est complète (10 personnes).' });
        return enter(target, name, msg.hostKey === target.hostKey);
      }

      if (!room) return;
      if (msg.type === 'media' && isHost) {
        const media = readMedia(msg.media);
        if (typeof media === 'string') return send(ws, { type: 'error', message: media });
        if (room.file && !media.url.endsWith(room.file.id)) dropFile(room);
        Object.assign(room, { media, playing: true, time: 0, at: Date.now() });
        return broadcast(room, { type: 'media', media, playing: true, time: 0 });
      }
      if ((msg.type === 'sync' || (msg.type === 'beat' && isHost)) && typeof msg.time === 'number' && Number.isFinite(msg.time)) {
        Object.assign(room, { playing: msg.playing === true, time: Math.max(0, msg.time), at: Date.now() });
        broadcast(room, { type: msg.type, playing: room.playing, time: room.time, by: room.members.get(memberId)?.name }, memberId);
      }
    });

    ws.on('close', () => {
      if (!room) return;
      room.members.delete(memberId);
      if (room.members.size === 0) room.emptySince = Date.now();
      else broadcast(room, people(room));
    });
  });

  app.post(
    '/api/watch/rooms/:id/upload',
    express.raw({ type: () => true, limit: '30mb' }),
    async (req, res) => {
      const room = rooms.get(req.params.id);
      if (!room || req.headers['x-watch-host'] !== room.hostKey) return res.status(403).json({ error: 'Séance introuvable.' });
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Fichier vidéo vide.' });
      const type = String(req.headers['content-type'] || '').split(';')[0];
      const id = crypto.randomUUID();
      const filePath = path.join(os.tmpdir(), `xalam-watch-${id}`);
      try {
        await fs.promises.writeFile(filePath, req.body);
      } catch {
        return res.status(500).json({ error: 'Impossible de préparer la vidéo.' });
      }
      dropFile(room);
      room.file = { id, path: filePath, type: /^video\/[\w.+-]+$/.test(type) ? type : 'video/mp4' };
      res.json({ url: `/api/watch/rooms/${room.id}/file/${id}` });
    }
  );

  app.get('/api/watch/rooms/:id/file/:fileId', (req, res) => {
    const file = rooms.get(req.params.id)?.file;
    if (!file || file.id !== req.params.fileId) return res.status(404).end();
    res.sendFile(file.path, {
      headers: { 'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  });

  return {
    handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): boolean {
      if ((request.url || '').split('?')[0] !== '/api/watch-ws') return false;
      wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
      return true;
    },
  };
}
