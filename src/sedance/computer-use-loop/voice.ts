export type Transcript = { text: string; final: boolean };

const STOP_PHRASES = /^(stop|cancel|never\s+mind|abort)[.!?]*$/i;

/**
 * Routes final speech transcripts into one active voice task at a time.
 * Interim transcripts are ignored, a new final command supersedes the prior
 * command, and explicit stop phrases cancel the active task without starting
 * a replacement. The host remains responsible for microphone capture and
 * speech-to-text transport.
 */
export async function runVoiceSession(options: {
  transcripts: AsyncIterable<Transcript>;
  startGoal(goal: string, signal: AbortSignal): Promise<unknown>;
  onStop?: () => void;
}): Promise<void> {
  let current: AbortController | undefined;
  const running = new Set<Promise<void>>();

  for await (const transcript of options.transcripts) {
    if (!transcript.final) continue;

    const text = transcript.text.trim().replace(/\s+/g, " ");
    if (!text) continue;

    // A final transcript represents a new user intent. Never let an older
    // command continue concurrently after the user has redirected the task.
    current?.abort();
    current = undefined;

    if (STOP_PHRASES.test(text)) {
      options.onStop?.();
      continue;
    }

    const controller = new AbortController();
    current = controller;

    // Deferring invocation also converts synchronous adapter exceptions into
    // a settled task promise, so one broken host adapter cannot kill the
    // transcript-consumption loop or create an unhandled rejection.
    const task = Promise.resolve()
      .then(() => options.startGoal(text, controller.signal))
      .then(() => undefined, () => undefined)
      .finally(() => running.delete(task));

    running.add(task);
  }

  await Promise.all([...running]);
}
