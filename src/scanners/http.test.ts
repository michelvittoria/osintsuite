import { describe, it, expect, vi, beforeEach } from "vitest";
import { scanHttp } from "./http";

vi.mock("@/lib/safe-net", () => ({
  assertSafeUrl: vi.fn(),
}));

import { assertSafeUrl } from "@/lib/safe-net";

describe("scanHttp", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("fetches using hostname (not IP) for proper TLS/SNI", async () => {
    const mockUrl = new URL("https://example.com/");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    const mockResponse = new Response("<html><title>Test</title></html>", {
      status: 200,
      statusText: "OK",
      headers: { "content-type": "text/html", server: "nginx" },
    });
    vi.spyOn(global, "fetch").mockResolvedValue(mockResponse);

    const result = await scanHttp("example.com");

    expect(result.status).toBe(200);
    expect(result.title).toBe("Test");
    expect(result.server).toBe("nginx");
    expect(global.fetch).toHaveBeenCalledWith(
      "https://example.com/",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ "User-Agent": "OSINT-Suite/1.0" }),
      })
    );
    // Verify no Host header is sent (we use hostname in URL)
    const fetchCall = (global.fetch as any).mock.calls[0];
    expect(fetchCall[1].headers).not.toHaveProperty("Host");
  });

  it("follows redirects and validates each hop", async () => {
    const mockUrl1 = new URL("https://example.com/");
    const mockUrl2 = new URL("https://example.org/");
    (assertSafeUrl as any)
      .mockResolvedValueOnce({ url: mockUrl1, ips: ["93.184.216.34"] })
      .mockResolvedValueOnce({ url: mockUrl2, ips: ["93.184.216.35"] });

    const redirectResponse = new Response(null, {
      status: 301,
      headers: { location: "https://example.org/" },
    });
    const finalResponse = new Response("<html><title>Final</title></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(redirectResponse)
      .mockResolvedValueOnce(finalResponse);

    const result = await scanHttp("example.com");

    expect(result.status).toBe(200);
    expect(result.title).toBe("Final");
    expect(result.redirects).toContain("https://example.com");
    expect(result.finalUrl).toBe("https://example.org/");
    expect(assertSafeUrl).toHaveBeenCalledTimes(2);
  });

  it("handles timeout", async () => {
    const mockUrl = new URL("https://example.com/");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    const abortError = new Error("Aborted");
    abortError.name = "AbortError";
    vi.spyOn(global, "fetch").mockRejectedValue(abortError);

    await expect(scanHttp("example.com")).rejects.toThrow("HTTP timeout");
  });

  it("handles fetch errors", async () => {
    const mockUrl = new URL("https://example.com/");
    (assertSafeUrl as any).mockResolvedValue({ url: mockUrl, ips: ["93.184.216.34"] });

    vi.spyOn(global, "fetch").mockRejectedValue(new Error("network error"));

    await expect(scanHttp("example.com")).rejects.toThrow("HTTP error: network error");
  });
});