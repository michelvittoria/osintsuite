import type { Redis } from "ioredis";

const store = new Map<string, string>();
const ttlStore = new Map<string, number>();

export const mockRedis = {
  get: async (key: string): Promise<string | null> => store.get(key) ?? null,
  setex: async (key: string, ttl: number, value: string): Promise<string> => {
    store.set(key, value);
    ttlStore.set(key, Date.now() + ttl * 1000);
    return "OK";
  },
  set: async (key: string, value: string): Promise<string> => {
    store.set(key, value);
    return "OK";
  },
  del: async (...keys: string[]): Promise<number> => {
    let removed = 0;
    for (const k of keys) {
      if (store.delete(k)) removed++;
      ttlStore.delete(k);
    }
    return removed;
  },
  keys: async (pattern: string): Promise<string[]> => {
    const prefix = pattern.replace("*", "");
    return [...store.keys()].filter((k) => k.startsWith(prefix));
  },
  incr: async (key: string): Promise<number> => {
    const current = parseInt(store.get(key) || "0", 10);
    const next = current + 1;
    store.set(key, String(next));
    return next;
  },
  expire: async (key: string, ttl: number): Promise<number> => {
    ttlStore.set(key, Date.now() + ttl * 1000);
    return 1;
  },
  on: () => {},
  disconnect: () => {},
  quit: async () => {},
} as unknown as Redis;

let client: typeof mockRedis | null = null;

export function getMockRedis(): typeof mockRedis {
  if (!client) client = mockRedis;
  return client;
}

export function resetMockRedis(): void {
  store.clear();
  ttlStore.clear();
  client = null;
}
