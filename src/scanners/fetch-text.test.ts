import { describe, it, expect, vi, beforeEach } from "vitest";
import { fetchTextFollowingRedirects } from "./fetch-text";

vi.mock("@/lib/safe-net", () => ({
  assertSafeUrl: vi.fn(),
}));

import { assertSafeUrl } from "@/lib/safe-net";

describe("fetchTextFollowingRedirects", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("fetches successfully on first try", async () => {
    const mockUrl = new URL("https://example.com/robots.txt");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    const mockResponse = new Response("User-agent: *\nDisallow: /", {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
    vi.spyOn(global, "fetch").mockResolvedValue(mockResponse);

    const result = await fetchTextFollowingRedirects("https://example.com/robots.txt", new AbortController().signal);

    expect(result).not.toBeNull();
    expect(result!.ok).toBe(true);
    expect(result!.status).toBe(200);
    expect(result!.body).toContain("Disallow");
    expect(result!.finalUrl).toBe("https://example.com/robots.txt");
  });

  it("follows redirect and validates each hop", async () => {
    const mockUrl1 = new URL("https://example.com/robots.txt");
    const mockUrl2 = new URL("https://example.org/robots.txt");
    (assertSafeUrl as any)
      .mockResolvedValueOnce({ url: mockUrl1, ips: ["93.184.216.34"] })
      .mockResolvedValueOnce({ url: mockUrl2, ips: ["93.184.216.35"] });

    const redirectResponse = new Response(null, {
      status: 301,
      headers: { location: "https://example.org/robots.txt" },
    });
    const finalResponse = new Response("User-agent: *\nDisallow: /admin", {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(redirectResponse)
      .mockResolvedValueOnce(finalResponse);

    const result = await fetchTextFollowingRedirects("https://example.com/robots.txt", new AbortController().signal);

    expect(result).not.toBeNull();
    expect(result!.ok).toBe(true);
    expect(result!.body).toContain("Disallow: /admin");
    expect(result!.finalUrl).toBe("https://example.org/robots.txt");
    expect(assertSafeUrl).toHaveBeenCalledTimes(2);
  });

  it("returns null on network error", async () => {
    const mockUrl = new URL("https://example.com/robots.txt");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    vi.spyOn(global, "fetch").mockRejectedValue(new Error("network error"));

    const result = await fetchTextFollowingRedirects("https://example.com/robots.txt", new AbortController().signal);

    expect(result).toBeNull();
  });

  it("returns null when assertSafeUrl rejects", async () => {
    (assertSafeUrl as any).mockRejectedValue(new Error("blocked"));

    const result = await fetchTextFollowingRedirects("https://example.com/robots.txt", new AbortController().signal);

    expect(result).toBeNull();
  });

  it("stops after max redirects", async () => {
    const mockUrl = new URL("https://example.com/robots.txt");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    const redirectResponse = new Response(null, {
      status: 301,
      headers: { location: "https://example.org/robots.txt" },
    });
    vi.spyOn(global, "fetch").mockResolvedValue(redirectResponse);

    const result = await fetchTextFollowingRedirects("https://example.com/robots.txt", new AbortController().signal);

    expect(result).toBeNull();
  });
});
