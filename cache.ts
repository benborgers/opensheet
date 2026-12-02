import type { RedisClient } from "bun";

// Each cached value is stored with its own key in front of it, and a read only
// counts as a hit when that key matches. If the Redis client ever pairs a reply
// with the wrong command (Bun before 1.4.0 did this after an auto-reconnect),
// the reply is treated as a cache miss instead of being served for this key.

export async function cacheGet(
  redis: RedisClient,
  key: string
): Promise<string | null> {
  const stored = await redis.get(key);
  const newline = typeof stored === "string" ? stored.indexOf("\n") : -1;
  if (newline === -1 || stored!.slice(0, newline) !== key) {
    if (stored !== null) console.log("Ignored mismatched cache reply for", key);
    return null;
  }
  return stored!.slice(newline + 1);
}

export async function cacheSet(
  redis: RedisClient,
  key: string,
  value: string,
  ttlSeconds: number
) {
  await redis.set(key, `${key}\n${value}`);
  await redis.expire(key, ttlSeconds);
}
