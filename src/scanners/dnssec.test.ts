import { describe, it, expect, vi, beforeEach } from "vitest";
import { scanDnssec } from "./dnssec";

vi.mock("@/lib/safe-net", () => ({
  assertSafeUrl: vi.fn(),
}));

import { assertSafeUrl } from "@/lib/safe-net";

// Mirror of calculateKeyTag for test setup
function computeKeyTag(base64Key: string): number {
  const key = Buffer.from(decodeBase64Url(base64Key), "base64");
  let ac = 0;
  for (let i = 0; i < key.length; i++) {
    if (i % 2 === 0) ac += key[i] << 8;
    else ac += key[i];
  }
  ac += (ac >> 16) & 0xffff;
  return ac & 0xffff;
}

function decodeBase64Url(b64: string): string {
  return b64.replace(/_/g, "+").replace(/-/g, "/");
}

describe("scanDnssec", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const mockDoh = (answers: any[]) => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ Answer: answers }), {
        status: 200,
        headers: { "content-type": "application/dns-json" },
      })
    );
  };

  it("returns hasDnssec true when DS exists and DNSKEY matches", async () => {
    // DNSKEY with flags=257, protocol=3, algorithm=13; keyTag computed from key material
    const dnskeyAnswer = { data: "257 3 13 AQAB..." };
    const keyTag = computeKeyTag("AQAB...");
    const dsAnswer = { data: `${keyTag} 13 2 ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890` };
    (assertSafeUrl as any).mockResolvedValue({ url: new URL("https://cloudflare-dns.com/dns-query"), ips: ["1.1.1.1"] });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [dsAnswer] }), { status: 200, headers: { "content-type": "application/dns-json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [dnskeyAnswer] }), { status: 200, headers: { "content-type": "application/dns-json" } }));

    const result = await scanDnssec("example.com");

    expect(result.hasDnssec).toBe(true);
    expect(result.validated).toBe(true);
  });

  it("returns hasDnssec true when DS exists but DNSKEY does not match", async () => {
    const keyTag = computeKeyTag("AQAB...");
    // DS with algorithm 13, but DNSKEY has algorithm 8 — no match
    const dsAnswer = { data: `${keyTag} 13 2 ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890` };
    const dnskeyAnswer = { data: "256 3 8 AAAA..." };
    (assertSafeUrl as any).mockResolvedValue({ url: new URL("https://cloudflare-dns.com/dns-query"), ips: ["1.1.1.1"] });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [dsAnswer] }), { status: 200, headers: { "content-type": "application/dns-json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [dnskeyAnswer] }), { status: 200, headers: { "content-type": "application/dns-json" } }));

    const result = await scanDnssec("example.com");

    expect(result.hasDnssec).toBe(true);
    expect(result.validated).toBe(false);
  });

  it("returns hasDnssec false when no DS and no DNSKEY", async () => {
    (assertSafeUrl as any).mockResolvedValue({ url: new URL("https://cloudflare-dns.com/dns-query"), ips: ["1.1.1.1"] });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [] }), { status: 200, headers: { "content-type": "application/dns-json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [] }), { status: 200, headers: { "content-type": "application/dns-json" } }));

    const result = await scanDnssec("example.com");

    expect(result.hasDnssec).toBe(false);
    expect(result.validated).toBe(false);
  });

  it("returns hasDnssec false but reports DNSKEY when no DS but DNSKEY exists", async () => {
    const dnskeyAnswer = { data: "257 3 13 AQAB..." };
    (assertSafeUrl as any).mockResolvedValue({ url: new URL("https://cloudflare-dns.com/dns-query"), ips: ["1.1.1.1"] });

    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [] }), { status: 200, headers: { "content-type": "application/dns-json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ Answer: [dnskeyAnswer] }), { status: 200, headers: { "content-type": "application/dns-json" } }));

    const result = await scanDnssec("example.com");

    expect(result.hasDnssec).toBe(false);
    expect(result.validated).toBe(false);
    expect(result.keyTag).toBeDefined();
    expect(result.algorithm).toBeDefined();
  });

  it("returns hasDnssec false on DoH error", async () => {
    (assertSafeUrl as any).mockResolvedValue({ url: new URL("https://cloudflare-dns.com/dns-query"), ips: ["1.1.1.1"] });

    vi.spyOn(global, "fetch").mockRejectedValue(new Error("network error"));

    const result = await scanDnssec("example.com");

    expect(result.hasDnssec).toBe(false);
    expect(result.validated).toBe(false);
  });
});
