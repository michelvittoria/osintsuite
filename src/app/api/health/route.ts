import { NextResponse } from "next/server";
import { getRedis } from "@/lib/redis";

/**
 * Health check endpoint for Docker healthcheck / Traefik.
 * Tests Redis connectivity to catch misconfiguration early.
 */
export async function GET() {
  try {
    const redis = getRedis();
    await redis.ping();
    return NextResponse.json({ ok: true, redis: "connected" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return NextResponse.json({ ok: false, redis: msg }, { status: 503 });
  }
}
