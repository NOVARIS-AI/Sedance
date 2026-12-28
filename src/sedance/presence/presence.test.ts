import { describe, expect, it } from "vitest";
import { initialPresence, nextPresence } from "./presence.js";
import { defaultSettings, parseSettings } from "./settings.js";

describe("presence", () => {
  it("returns to thinking after speech while a task runs", () => {
    let p = nextPresence(initialPresence, { type: "session", state: "running" });
    p = nextPresence(p, { type: "voice", active: "user" });
    expect(p.mode).toBe("listening");
    expect(nextPresence(p, { type: "voice", active: null }).mode).toBe("thinking");
    expect(nextPresence(p, { type: "session", state: "stopped" }).mode).toBe("idle");
  });

  it("ignores invalid stored settings", () => {
    expect(parseSettings({ interfaceStyle: "neon", cursorShape: "dot" })).toEqual({
      ...defaultSettings,
      cursorShape: "dot",
    });
    expect(parseSettings(null)).toEqual(defaultSettings);
  });
});
