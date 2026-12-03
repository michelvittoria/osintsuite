import { NextResponse } from "next/server";

/**
 * Health check endpoint for Docker healthcheck / Traefik.
 * Returns 200 without touching Redis or exposing internal data.
 */
export async function GET() {
  return NextResponse.json({ ok: true });
}
