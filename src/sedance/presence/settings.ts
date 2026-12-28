const CHOICES = {
  interfaceStyle: ["glass", "holographic", "minimal"],
  characterPosition: ["floating", "docked", "hidden"],
  characterSize: ["full", "minimised"],
  cursorShape: ["arrow", "ring", "dot"],
  commandBarPosition: ["bottom", "top"],
  rendering: ["auto", "lightweight", "full"],
} as const;

export type Settings = { [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number] } & {
  voice: string;
};

export const defaultSettings: Settings = {
  interfaceStyle: "glass",
  characterPosition: "floating",
  characterSize: "full",
  cursorShape: "ring",
  commandBarPosition: "bottom",
  rendering: "auto",
  voice: "default",
};

/** Loads stored preferences; unknown or invalid values fall back to the defaults. */
export function parseSettings(stored: unknown): Settings {
  const input = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>;
  const result: Record<string, string> = { ...defaultSettings };
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if ((allowed as readonly unknown[]).includes(input[key])) {
      result[key] = input[key] as string;
    }
  }
  if (typeof input.voice === "string" && input.voice.length > 0 && input.voice.length <= 64) {
    result.voice = input.voice;
  }
  return result as Settings;
}
