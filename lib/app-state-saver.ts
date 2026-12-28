import { getStateChanges } from "./state-changes";

export const appSaveStatusEvent = "app-save-status";

function snapshot(value: unknown) {
  const data = JSON.parse(JSON.stringify(value ?? {}));
  return Array.isArray(data) ? { blocks: data } : data;
}

export function createAppStateSaver(path: string, initial: unknown) {
  let baseline = snapshot(initial);
  let queue = Promise.resolve(true);

  return {
    reset(value: unknown) { baseline = snapshot(value); },
    save(value: unknown) {
      const next = snapshot(value);
      queue = queue.then(async () => {
        const changes = getStateChanges(baseline, next);
        if (!changes.length) return true;
        try {
          const body = JSON.stringify({ changes });
          const response = await fetch(path, {
            method: "PUT", headers: { "Content-Type": "application/json" }, body,
            keepalive: new Blob([body]).size <= 60 * 1024,
          });
          if (response.ok) {
            baseline = next;
            window.dispatchEvent(new CustomEvent(appSaveStatusEvent, { detail: { path, error: null } }));
            return true;
          }
          throw new Error(response.status === 409 ? "conflict" : "failed");
        } catch (error) {
          window.dispatchEvent(new CustomEvent(appSaveStatusEvent, {
            detail: { path, error: error instanceof Error && error.message === "conflict" ? "conflict" : "failed" },
          }));
          return false;
        }
      });
      return queue;
    },
  };
}
