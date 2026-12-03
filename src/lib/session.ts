import { randomBytes } from "crypto";
import { getRedis, KEYS, TTL } from "./redis";

/**
 * Anonymous server-side session.
 *
 * The cookie carries a 32-byte random token (base64url). The session record
 * lives in Redis with a sliding 7-day TTL, renewed on every use. No JWT, no
 * localStorage. The layer is intentionally decoupled from any account model so
 * a magic-link login can later attach an identity to the same session id.
 */

export const SESSION_COOKIE = "osint_session";

const TOKEN_BYTES = 32;
const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/; // 32 bytes base64url

export interface SessionResult {
  sessionId: string;
  /** Set-Cookie value to send when a new session was created. */
  setCookie?: string;
}

function buildCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TTL.session}${secure}`;
}

function readCookie(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=");
  }
  return null;
}

/**
 * Return the caller's session id, creating one if absent or invalid.
 * Renews the Redis TTL on every call (sliding expiration).
 */
export async function getOrCreateSession(req: Request): Promise<SessionResult> {
  const redis = getRedis();
  const token = readCookie(req);

  if (token && TOKEN_REGEX.test(token)) {
    const key = KEYS.session(token);
    const exists = await redis.get(key);
    if (exists) {
      await redis.expire(key, TTL.session);
      return { sessionId: token };
    }
  }

  const newToken = randomBytes(TOKEN_BYTES).toString("base64url");
  await redis.setex(KEYS.session(newToken), TTL.session, "1");
  return { sessionId: newToken, setCookie: buildCookie(newToken) };
}
