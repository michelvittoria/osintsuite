import { describe, it, expect, vi, beforeEach } from "vitest";
import { scanSecurityTxt } from "./security-txt";

vi.mock("./fetch-text", () => ({
  fetchTextFollowingRedirects: vi.fn(),
}));

import { fetchTextFollowingRedirects } from "./fetch-text";

describe("scanSecurityTxt", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns parsed result on success", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue({
      ok: true,
      status: 200,
      body: [
        "Contact: mailto:security@example.com",
        "Expires: 2027-01-01T00:00:00.000Z",
        "Encryption: https://example.com/pgp.txt",
        "Policy: https://example.com/policy",
        "Preferred-Languages: en, pt",
        "Canonical: https://example.com/.well-known/security.txt",
      ].join("\n"),
      finalUrl: "https://example.com/.well-known/security.txt",
    });

    const result = await scanSecurityTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.contact).toBe("mailto:security@example.com");
    expect(result.expires).toBe("2027-01-01T00:00:00.000Z");
    expect(result.encryption).toBe("https://example.com/pgp.txt");
    expect(result.policy).toBe("https://example.com/policy");
    expect(result.preferredLanguages).toEqual(["en", "pt"]);
    expect(result.canonical).toBe("https://example.com/.well-known/security.txt");
  });

  it("falls back to /security.txt when /.well-known/ fails", async () => {
    (fetchTextFollowingRedirects as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: "Contact: mailto:sec@example.com",
        finalUrl: "https://example.com/security.txt",
      });

    const result = await scanSecurityTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.contact).toBe("mailto:sec@example.com");
  });

  it("falls back to http when https fails", async () => {
    (fetchTextFollowingRedirects as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: "Contact: mailto:sec@example.com",
        finalUrl: "http://example.com/.well-known/security.txt",
      });

    const result = await scanSecurityTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.contact).toBe("mailto:sec@example.com");
  });

  it("returns not found when all strategies fail", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue(null);

    const result = await scanSecurityTxt("example.com");

    expect(result.exists).toBe(false);
    expect(result.raw).toBe("");
  });

  it("handles redirect following", async () => {
    (fetchTextFollowingRedirects as any).mockResolvedValue({
      ok: true,
      status: 200,
      body: "Contact: mailto:redirected@example.com",
      finalUrl: "https://redirected.com/.well-known/security.txt",
    });

    const result = await scanSecurityTxt("example.com");

    expect(result.exists).toBe(true);
    expect(result.contact).toBe("mailto:redirected@example.com");
  });
});
