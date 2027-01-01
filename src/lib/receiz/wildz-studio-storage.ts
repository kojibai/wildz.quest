// Existing Studio edition reservations and discovery hints only.
function studioStorage() {
  return {
    url: process.env.WILDS_PUSH_REDIS_URL || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.WILDS_PUSH_REDIS_TOKEN || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  };
}
export async function studioRedis(command: (string | number)[]) {
  const redis = studioStorage();
  const response = await fetch(redis.url!, {
    method: "POST", headers: { authorization: `Bearer ${redis.token}`, "content-type": "application/json" },
    body: JSON.stringify(command), cache: "no-store", signal: AbortSignal.timeout(5000)
  });
  const data = await response.json() as { result?: unknown; error?: string };
  if (!response.ok || data.error) throw new Error("wilds_push_storage_unavailable");
  return data.result;
}
