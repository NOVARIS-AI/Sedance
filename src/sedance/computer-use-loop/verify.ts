import type { ElementMatcher, Expectation, Observation, UiElement } from "./types.js";

function matches(element: UiElement, matcher: ElementMatcher): boolean {
  if (matcher.role !== undefined && element.role !== matcher.role) {
    return false;
  }
  if (matcher.label !== undefined) {
    return (element.label ?? "").toLowerCase().includes(matcher.label.toLowerCase());
  }
  return true;
}

export function fingerprint(observation: Observation): string {
  return observation.elements
    .map(
      (element) =>
        `${element.role}|${element.label ?? ""}|${element.value ?? ""}|${element.enabled ?? true}`,
    )
    .join("\n");
}

export function verifyExpectation(
  before: Observation,
  after: Observation,
  expect: Expectation | undefined,
): boolean {
  if (!expect) {
    return fingerprint(before) !== fingerprint(after);
  }
  if (expect.appears && !after.elements.some((element) => matches(element, expect.appears!))) {
    return false;
  }
  if (expect.disappears && after.elements.some((element) => matches(element, expect.disappears!))) {
    return false;
  }
  if (
    expect.changed !== undefined &&
    (fingerprint(before) !== fingerprint(after)) !== expect.changed
  ) {
    return false;
  }
  return true;
}
