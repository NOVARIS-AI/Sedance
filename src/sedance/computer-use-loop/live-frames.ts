import type { Observation, Perceiver } from "./types.js";

export type LiveFramePerceiver = Perceiver & { push(observation: Observation, now?: number): void };

export function createLiveFramePerceiver(options: {
  fallback: Perceiver;
  maxAgeMs?: number;
}): LiveFramePerceiver {
  const maxAge = options.maxAgeMs ?? 250;
  let latest: { observation: Observation; at: number } | undefined;
  return {
    push(observation, now = Date.now()) {
      latest = { observation, at: now };
    },
    async observe(signal) {
      if (latest && Date.now() - latest.at <= maxAge) {
        return latest.observation;
      }
      return options.fallback.observe(signal);
    },
  };
}
