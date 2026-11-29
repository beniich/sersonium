import Redis from 'ioredis';

type MemoryEntry = {
  value: string;
  expiresAtMs: number | null;
};

const memoryStore = new Map<string, MemoryEntry>();
let redisClient: Redis | null = null;
let redisFailed = false;
let cleanupInterval: ReturnType<typeof setInterval> | null = null;

function ensureCleanupTimer() {
  if (cleanupInterval) return;
  cleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of memoryStore.entries()) {
      if (entry.expiresAtMs !== null && entry.expiresAtMs <= now) {
        memoryStore.delete(key);
      }
    }
  }, 60_000);
  cleanupInterval.unref();
}

function getRedis(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url || redisFailed) return null;
  if (!redisClient) {
    try {
      redisClient = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
      });
      redisClient.on('error', () => {
        redisFailed = true;
      });
    } catch {
      redisFailed = true;
      redisClient = null;
    }
  }
  return redisClient;
}

export async function kvSet(key: string, value: string, ttlSeconds?: number): Promise<void> {
  const redis = getRedis();
  if (redis) {
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await redis.set(key, value, 'EX', Math.ceil(ttlSeconds));
      } else {
        await redis.set(key, value);
      }
      return;
    } catch {
      // Fall back to in-memory store when Redis is unreachable
    }
  }
  ensureCleanupTimer();
  memoryStore.set(key, {
    value,
    expiresAtMs: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
  });
}

export async function kvGet(key: string): Promise<string | null> {
  const redis = getRedis();
  if (redis) {
    try {
      return await redis.get(key);
    } catch {
      // Fall back to in-memory store
    }
  }
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAtMs !== null && entry.expiresAtMs <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
}

export async function kvDel(key: string): Promise<void> {
  const redis = getRedis();
  if (redis) {
    try {
      await redis.del(key);
    } catch {
      // ignore
    }
  }
  memoryStore.delete(key);
}

export async function kvIncrWithWindow(key: string, windowSeconds: number): Promise<number> {
  const redis = getRedis();
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, Math.ceil(windowSeconds));
      }
      return count;
    } catch {
      // Fall back to memory
    }
  }
  ensureCleanupTimer();
  const now = Date.now();
  const existing = memoryStore.get(key);
  if (!existing || (existing.expiresAtMs !== null && existing.expiresAtMs <= now)) {
    memoryStore.set(key, {
      value: '1',
      expiresAtMs: now + windowSeconds * 1000,
    });
    return 1;
  }
  const nextCount = (Number(existing.value) || 0) + 1;
  memoryStore.set(key, {
    value: String(nextCount),
    expiresAtMs: existing.expiresAtMs,
  });
  return nextCount;
}

export async function closeKvStore(): Promise<void> {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
  }
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    } finally {
      redisClient = null;
    }
  }
}
