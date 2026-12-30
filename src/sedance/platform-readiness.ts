export type SedancePlatform = "android" | "desktop";

export type PlatformReadinessInput = {
  platform: SedancePlatform;
  appInstalled: boolean;
  hostConnected: boolean;
  userConsented: boolean;
  screenAccessGranted: boolean;
  controlAccessGranted: boolean;
  pairedDevice?: boolean;
  selectedWindow?: string;
};

export type PlatformReadiness = {
  ready: boolean;
  platform: SedancePlatform;
  blockers: string[];
};

/**
 * Fail-closed launch gate shared by Android and desktop app shells.
 * It never requests or grants OS permissions; the native shell must obtain
 * consent and pass the resulting state into this function.
 */
export function evaluatePlatformReadiness(input: PlatformReadinessInput): PlatformReadiness {
  const blockers: string[] = [];
  if (!input.appInstalled) blockers.push("app-not-installed");
  if (!input.hostConnected) blockers.push("host-not-connected");
  if (!input.userConsented) blockers.push("user-consent-required");
  if (!input.screenAccessGranted) blockers.push("screen-access-required");
  if (!input.controlAccessGranted) blockers.push("control-access-required");

  if (input.platform === "android" && !input.pairedDevice) {
    blockers.push("android-device-not-paired");
  }
  if (input.platform === "desktop" && !input.selectedWindow?.trim()) {
    blockers.push("desktop-window-not-selected");
  }

  return { ready: blockers.length === 0, platform: input.platform, blockers };
}
