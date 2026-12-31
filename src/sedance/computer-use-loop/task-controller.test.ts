import { describe, expect, it, vi } from "vitest";
import { createSedanceTaskController } from "./task-controller.js";

describe("Sedance task controller", () => {
  it("tracks lifecycle and refuses to resume a stopped task", () => {
    const controller = createSedanceTaskController();
    const task = controller.start("session-a");
    expect(task.snapshot.state).toBe("planning");
    task.setState("acting");
    task.pause();
    expect(task.snapshot.state).toBe("paused");
    task.resume();
    expect(task.snapshot.state).toBe("planning");
    task.stop("double-escape");
    expect(task.signal.aborted).toBe(true);
    expect(task.snapshot.stopReason).toBe("double-escape");
    task.resume();
    expect(task.snapshot.state).toBe("stopped");
  });

  it("waits while paused and resumes only after an explicit resume", async () => {
    const controller = createSedanceTaskController();
    const task = controller.start("pause-resume");
    task.pause();
    let settled = false;
    const waiting = task.waitUntilResumed().then((resumed) => {
      settled = true;
      return resumed;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    task.resume();
    await expect(waiting).resolves.toBe(true);
    expect(task.snapshot.state).toBe("planning");
  });

  it("keeps pause waiters isolated between concurrent sessions", async () => {
    const controller = createSedanceTaskController();
    const first = controller.start("first");
    const second = controller.start("second");
    first.pause();
    second.pause();
    const firstWait = first.waitUntilResumed();
    const secondWait = second.waitUntilResumed();
    first.resume();
    await expect(firstWait).resolves.toBe(true);
    let secondSettled = false;
    void secondWait.then(() => { secondSettled = true; });
    await Promise.resolve();
    expect(secondSettled).toBe(false);
    second.stop("user-stop");
    await expect(secondWait).resolves.toBe(false);
  });

  it("releases a paused waiter as stopped when the task is cancelled", async () => {
    const controller = createSedanceTaskController();
    const task = controller.start("pause-stop");
    task.pause();
    const waiting = task.waitUntilResumed();
    task.stop("user-stop");
    await expect(waiting).resolves.toBe(false);
    expect(task.signal.aborted).toBe(true);
    expect(task.snapshot.state).toBe("stopped");
  });

  it("stops every active task and leaves completed tasks untouched", () => {
    const controller = createSedanceTaskController();
    const a = controller.start("a");
    const b = controller.start("b");
    const c = controller.start("c");
    c.finish("completed");
    expect(controller.stopAll()).toBe(2);
    expect(a.signal.aborted).toBe(true);
    expect(b.signal.aborted).toBe(true);
    expect(c.signal.aborted).toBe(false);
    expect(controller.active()).toHaveLength(0);
  });

  it("prevents duplicate active sessions and permits restart after finish", () => {
    const controller = createSedanceTaskController();
    const first = controller.start("same");
    expect(() => controller.start("same")).toThrow(/already active/);
    first.finish("completed");
    expect(controller.start("same").snapshot.state).toBe("planning");
  });

  it("stops all active sessions on a global double-Escape gesture", () => {
    const controller = createSedanceTaskController({ now: () => 5000 });
    const a = controller.start("escape-a");
    const b = controller.start("escape-b");
    expect(controller.pressEscape(5000)).toBe(0);
    expect(a.signal.aborted).toBe(false);
    expect(controller.pressEscape(5500)).toBe(2);
    expect(a.signal.aborted).toBe(true);
    expect(b.signal.aborted).toBe(true);
    expect(a.snapshot.stopReason).toBe("double-escape");
  });

  it("publishes snapshots without exposing mutable internal state", () => {
    const onChange = vi.fn();
    const controller = createSedanceTaskController({ onChange });
    const task = controller.start("safe");
    const snapshot = task.snapshot;
    snapshot.state = "stopped";
    expect(task.snapshot.state).toBe("planning");
    expect(onChange).toHaveBeenCalled();
  });
});
