export type Transcript = { text: string; final: boolean };

const STOP_PHRASES = /^(stop|cancel|never ?mind|abort)[.!]?$/i;

export async function runVoiceSession(options: {
  transcripts: AsyncIterable<Transcript>;
  startGoal(goal: string, signal: AbortSignal): Promise<unknown>;
  onStop?: () => void;
}): Promise<void> {
  let current: AbortController | undefined;
  const running: Promise<unknown>[] = [];
  for await (const transcript of options.transcripts) {
    if (!transcript.final) {
      continue;
    }
    const text = transcript.text.trim();
    if (!text) {
      continue;
    }
    current?.abort();
    if (STOP_PHRASES.test(text)) {
      current = undefined;
      options.onStop?.();
      continue;
    }
    const controller = new AbortController();
    current = controller;
    running.push(options.startGoal(text, controller.signal).catch(() => undefined));
  }
  await Promise.all(running);
}
