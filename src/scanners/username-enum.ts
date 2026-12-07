import type { UsernameEnumResult, UsernamePlatformResult } from "@/lib/types";

const PLATFORMS: { name: string; url: string; checkPath: string }[] = [
  { name: "GitHub", url: "https://github.com", checkPath: "/{username}" },
  { name: "X (Twitter)", url: "https://x.com", checkPath: "/{username}" },
  { name: "Instagram", url: "https://instagram.com", checkPath: "/{username}" },
  { name: "LinkedIn", url: "https://linkedin.com", checkPath: "/in/{username}" },
  { name: "TikTok", url: "https://tiktok.com", checkPath: "/@{username}" },
  { name: "YouTube", url: "https://youtube.com", checkPath: "/@{username}" },
  { name: "Reddit", url: "https://reddit.com", checkPath: "/user/{username}" },
  { name: "Facebook", url: "https://facebook.com", checkPath: "/{username}" },
  { name: "Pinterest", url: "https://pinterest.com", checkPath: "/{username}" },
  { name: "Twitch", url: "https://twitch.tv", checkPath: "/{username}" },
  { name: "Medium", url: "https://medium.com", checkPath: "/@{username}" },
  { name: "GitLab", url: "https://gitlab.com", checkPath: "/{username}" },
  { name: "Bitbucket", url: "https://bitbucket.org", checkPath: "/{username}" },
  { name: "Keybase", url: "https://keybase.io", checkPath: "/{username}" },
  { name: "About.me", url: "https://about.me", checkPath: "/{username}" },
  { name: "DeviantArt", url: "https://deviantart.com", checkPath: "/{username}" },
  { name: "Behance", url: "https://behance.net", checkPath: "/{username}" },
  { name: "Vimeo", url: "https://vimeo.com", checkPath: "/{username}" },
  { name: "SoundCloud", url: "https://soundcloud.com", checkPath: "/{username}" },
  { name: "Flickr", url: "https://flickr.com", checkPath: "/{username}" },
  { name: "Steam", url: "https://steamcommunity.com", checkPath: "/id/{username}" },
];

const USER_AGENT = "OSINT-Suite/1.0 (+https://osintsuite.com)";
const MIN_DELAY_MS = 200;
const MAX_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 10000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDelay(): number {
  return Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) + MIN_DELAY_MS;
}

async function checkPlatform(username: string, platform: { name: string; url: string; checkPath: string }): Promise<UsernamePlatformResult> {
  const checkUrl = platform.url + platform.checkPath.replace("{username}", encodeURIComponent(username));
  const result: UsernamePlatformResult = {
    platform: platform.name,
    url: checkUrl,
    exists: false,
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const res = await fetch(checkUrl, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeoutId);

    result.statusCode = res.status;
    result.exists = res.status === 200;

    // Some platforms return 404 for non-existent, others redirect or return 200 with different content
    // For now, treat 200 as exists, 404 as not exists, others as unknown/error
    if (res.status === 404) {
      result.exists = false;
    } else if (res.status !== 200) {
      result.error = `HTTP ${res.status}`;
    }
  } catch (e) {
    if (e instanceof Error) {
      if (e.name === "AbortError" || e.name === "TimeoutError") {
        result.error = "Timeout";
      } else {
        result.error = e.message;
      }
    } else {
      result.error = "Unknown error";
    }
  }

  return result;
}

export async function scanUsernameEnum(username: string): Promise<UsernameEnumResult> {
  const result: UsernameEnumResult = {
    username,
    platforms: [],
    foundCount: 0,
    notFoundCount: 0,
    errorCount: 0,
    checked: true,
  };

  for (let i = 0; i < PLATFORMS.length; i++) {
    const platform = PLATFORMS[i];
    const platformResult = await checkPlatform(username, platform);
    result.platforms.push(platformResult);

    if (platformResult.exists) {
      result.foundCount++;
    } else if (platformResult.error) {
      result.errorCount++;
    } else {
      result.notFoundCount++;
    }

    // Rate limiting delay between requests (except after last)
    if (i < PLATFORMS.length - 1) {
      await sleep(randomDelay());
    }
  }

  return result;
}