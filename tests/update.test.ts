import { describe, expect, it } from "vitest";
import {
  APP_VERSION,
  UPDATE_BANNER,
  UPDATE_CHECKING,
  UPDATE_DONE,
  UPDATE_LATEST,
  appCacheNames,
  freshUrl,
  publishedVersion,
  updateDecision,
} from "../src/update";

describe("app update", () => {
  it("only deletes caches that belong to MathPrac", () => {
    expect(
      appCacheNames([
        "mathprac-v7-precache-v2",
        "mathprac-v8-precache-v2",
        "mathprac-v8-runtime",
        "other-app-precache",
        "workbox-precache-v2",
      ]),
    ).toEqual(["mathprac-v7-precache-v2", "mathprac-v8-precache-v2", "mathprac-v8-runtime"]);
  });

  it("reads the published cache id from a service worker", () => {
    expect(publishedVersion('setCacheNameDetails({prefix:"mathprac-v8"})')).toBe("mathprac-v8");
    expect(publishedVersion("no version here")).toBeNull();
    expect(APP_VERSION).toBe("mathprac-v8");
  });

  it("refreshes when a new build or a waiting worker is found", () => {
    expect(updateDecision("mathprac-v8", false)).toBe("latest");
    expect(updateDecision("mathprac-v9", false)).toBe("update");
    expect(updateDecision("mathprac-v8", true)).toBe("update");
    expect(updateDecision(null, false)).toBe("latest");
  });

  it("cache-busts the current page without dropping its path", () => {
    expect(freshUrl("https://rajasrinivasan.github.io/mathPrac/?sample=numbers", 42)).toBe(
      "https://rajasrinivasan.github.io/mathPrac/?sample=numbers&fresh=42",
    );
  });

  it("uses the parent-screen messages", () => {
    expect(UPDATE_CHECKING).toBe("Checking for update…");
    expect(UPDATE_DONE).toBe("Updated!");
    expect(UPDATE_LATEST).toBe("You already have the latest version");
    expect(UPDATE_BANNER).toBe("Update available – tap to refresh");
  });
});
