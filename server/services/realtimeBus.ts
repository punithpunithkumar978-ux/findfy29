import { Response } from 'express';

export type RoomRealtimeEventType =
  | 'room:connected'
  | 'presence:updated'
  | 'typing:update'
  | 'message:created'
  | 'message:read'
  | 'attachment:uploaded'
  | 'evidence:updated'
  | 'video:signal'
  | 'collection:updated'
  | 'confirmation:updated'
  | 'timeline:appended'
  | 'room:updated';

export interface RoomRealtimeEvent {
  type: RoomRealtimeEventType;
  roomId: string;
  payload: unknown;
  timestamp: string;
}

interface SseSubscriber {
  userId: string;
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

class RealtimeBus {
  private subscribers = new Map<string, Set<SseSubscriber>>();

  public getOnlineUserIds(roomId: string): string[] {
    const set = this.subscribers.get(roomId);
    if (!set) return [];
    return Array.from(new Set(Array.from(set).map((s) => s.userId)));
  }

  public subscribe(roomId: string, userId: string, res: Response): () => void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const sendRaw = (event: RoomRealtimeEvent) => {
      try {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Ignore broken pipe; close listener cleans up
      }
    };

    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        // Ignore
      }
    }, 20000);

    const entry: SseSubscriber = { userId, res, heartbeatTimer };
    let roomSet = this.subscribers.get(roomId);
    if (!roomSet) {
      roomSet = new Set();
      this.subscribers.set(roomId, roomSet);
    }
    roomSet.add(entry);

    const onlineUserIds = this.getOnlineUserIds(roomId);
    sendRaw({
      type: 'room:connected',
      roomId,
      payload: { userId, onlineUserIds },
      timestamp: new Date().toISOString(),
    });
    this.emit(roomId, 'presence:updated', { onlineUserIds });

    return () => {
      clearInterval(heartbeatTimer);
      const set = this.subscribers.get(roomId);
      if (set) {
        set.delete(entry);
        if (set.size === 0) {
          this.subscribers.delete(roomId);
        }
      }
      this.emit(roomId, 'presence:updated', { onlineUserIds: this.getOnlineUserIds(roomId) });
    };
  }

  public emit(roomId: string, type: RoomRealtimeEventType, payload: unknown): void {
    const set = this.subscribers.get(roomId);
    if (!set || set.size === 0) return;

    const evt: RoomRealtimeEvent = {
      type,
      roomId,
      payload,
      timestamp: new Date().toISOString(),
    };
    const serialized = `event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`;
    for (const sub of set) {
      try {
        sub.res.write(serialized);
      } catch {
        // Broken connection cleanup happens on req close
      }
    }
  }
}

export const realtimeBus = new RealtimeBus();
