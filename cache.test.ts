import { expect, test } from "bun:test";
import type { RedisClient } from "bun";
import { cacheGet, cacheSet } from "./cache";

// A stand-in for a Redis client whose replies have shifted onto the wrong
// commands, as Bun's client did after reconnecting: every GET receives the
// reply meant for the command issued before it.
function desyncedRedis() {
  const store = new Map<string, string>();
  let previousReply: unknown = null;
  const reply = (value: unknown) => {
    const shifted = previousReply;
    previousReply = value;
    return Promise.resolve(shifted);
  };
  return {
    get: (key: string) => reply(store.get(key) ?? null),
    set: (key: string, value: string) => (store.set(key, value), reply("OK")),
    expire: () => reply(1),
  } as unknown as RedisClient;
}

test("a reply for another key is a cache miss, not that key's data", async () => {
  const redis = desyncedRedis();
  const victim = "https://opensheet.elk.sh/victimSheet/Sheet1";
  const other = "https://opensheet.elk.sh/otherSheet/Sheet1";
  await cacheSet(redis, victim, '[{"secret":"victim data"}]', 60);

  // This GET receives the reply to the preceding EXPIRE (1).
  expect(await cacheGet(redis, other)).toBeNull();
  // This GET's reply is the victim's cached value, which then arrives at the next GET.
  await cacheGet(redis, victim);
  expect(await cacheGet(redis, other)).toBeNull();

  await cacheSet(redis, other, "[]", 60);
  // This GET receives the SET's "OK".
  expect(await cacheGet(redis, victim)).toBeNull();
});

test("a value is read back for its own key", async () => {
  const store = new Map<string, string>();
  const redis = {
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: string) => void store.set(key, value),
    expire: async () => 1,
  } as unknown as RedisClient;
  const key = "metadata:abc";
  const value = '{"sheets":[{"properties":{"title":"a\\nb"}}]}\n';

  expect(await cacheGet(redis, key)).toBeNull();
  await cacheSet(redis, key, value, 300);
  expect(await cacheGet(redis, key)).toBe(value);
});
