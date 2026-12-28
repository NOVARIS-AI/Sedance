import type { SessionState } from "../session/task-session.js";

export type AvatarMode = "idle" | "listening" | "thinking" | "speaking" | "pointing" | "presenting";
export type PresenceEvent =
  | { type: "session"; state: SessionState }
  | { type: "voice"; active: "user" | "agent" | null }
  | { type: "point" }
  | { type: "present" };

export type Presence = { mode: AvatarMode; working: boolean };

export const initialPresence: Presence = { mode: "idle", working: false };

/** Decides which animation the avatar should play; rendering is the client's job. */
export function nextPresence(presence: Presence, event: PresenceEvent): Presence {
  const resting: AvatarMode = presence.working ? "thinking" : "idle";
  switch (event.type) {
    case "session": {
      const working = event.state === "running";
      return { mode: working ? "thinking" : "idle", working };
    }
    case "voice":
      return {
        ...presence,
        mode:
          event.active === "user" ? "listening" : event.active === "agent" ? "speaking" : resting,
      };
    case "point":
      return { ...presence, mode: "pointing" };
    case "present":
      return { ...presence, mode: "presenting" };
  }
}
