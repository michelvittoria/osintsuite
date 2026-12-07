import { describe, it, expect, vi, beforeEach } from "vitest";
import { scanRobotsTxt } from "./robots-txt";

vi.mock("./fetch-text", () => ({
  fetchTextFollowingRedirects: vi.fn(),
}));

import { fetchTextFollowingRedirects } from "./fetch-text";

describe("scanRobotsTxt", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns parsed result on success", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue({
      ok: true,
      status: 200,
      body: "User-agent: *\nDisallow: /admin\nAllow: /\nSitemap: https://example.com/sitemap.xml\nCrawl-delay: 10",
      finalUrl: "https://example.com/robots.txt",
    });

    const result = await scanRobotsTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.disallow).toContain("/admin");
    expect(result.allow).toContain("/");
    expect(result.sitemaps).toContain("https://example.com/sitemap.xml");
    expect(result.crawlDelay).toBe(10);
    expect(result.raw).toContain("User-agent");
  });

  it("falls back to http when https fails", async () => {
    (fetchTextFollowingRedirects as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: "User-agent: *\nDisallow: /",
        finalUrl: "http://example.com/robots.txt",
      });

    const result = await scanRobotsTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.disallow).toContain("/");
  });

  it("falls back to www prefix when non-www fails", async () => {
    (fetchTextFollowingRedirects as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: "User-agent: *\nDisallow: /private",
        finalUrl: "https://www.example.com/robots.txt",
      });

    const result = await scanRobotsTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.disallow).toContain("/private");
  });

  it("returns not found when all strategies fail", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue(null);

    const result = await scanRobotsTxt("example.com");

    expect(result.exists).toBe(false);
    expect(result.disallow).toEqual([]);
    expect(result.allow).toEqual([]);
    expect(result.sitemaps).toEqual([]);
    expect(result.raw).toBe("");
  });

  it("handles redirect following", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue({
      ok: true,
      status: 200,
      body: "User-agent: *\nDisallow: /secret",
      finalUrl: "https://redirected.com/robots.txt",
    });

    const result = await scanRobotsTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.disallow).toContain("/secret");
  });
});
