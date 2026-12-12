import { AppError } from "../domain";
import { events, readRoom, startListener, type RoomRow } from "./db";
type Watcher = (row: RoomRow | null) => void;
const rooms = new Map<string, { watchers: Set<Watcher>; stop: () => void }>();
export const connections = new Map<string, number>();
export async function watchRoom(id: string, watcher: Watcher) {
  await startListener();
  let channel = rooms.get(id);
  if (!channel) {
    const watchers = new Set<Watcher>();
    let pending = false;
    let dirty = false;
    const refresh = async () => {
      if (pending) {
        dirty = true;
        return;
      }
      pending = true;
      try {
        do {
          dirty = false;
          try {
            const row = await readRoom(id);
            for (const fn of watchers) fn(row);
          } catch (error) {
            if (error instanceof AppError && error.status === 404)
              for (const fn of watchers) fn(null);
          }
        } while (dirty && watchers.size);
      } finally {
        pending = false;
      }
    };
    const interval = setInterval(() => {
      void startListener();
      void refresh();
    }, 15000);
    events.on(id, refresh);
    channel = {
      watchers,
      stop: () => {
        clearInterval(interval);
        events.off(id, refresh);
      },
    };
    rooms.set(id, channel);
  }
  channel.watchers.add(watcher);
  return () => {
    channel.watchers.delete(watcher);
    if (!channel.watchers.size) {
      channel.stop();
      rooms.delete(id);
    }
  };
}
