// Keep the first deadline in a burst. An event during a read schedules one follow-up.
export function visibleAdminRefresh(read) {
  let timer;
  let due = Infinity;
  let running = false;
  let stopped = false;
  function arm() {
    clearTimeout(timer);
    if (stopped || running || document.hidden || !Number.isFinite(due)) return;
    timer = setTimeout(run, Math.max(0, due - Date.now()));
  }
  function schedule(delay = 15_000) {
    due = Math.min(due, Date.now() + delay);
    arm();
  }
  async function run() {
    if (stopped || running || document.hidden) return;
    due = Infinity;
    running = true;
    try { await read(); }
    finally { running = false; arm(); }
  }
  // Every subscriber reconciles after rejoining its staff rooms. A timer left
  // over from the previous foreground session must not race that catch-up.
  const pause = () => {
    if (!document.hidden) return;
    clearTimeout(timer);
    due = Infinity;
  };
  document.addEventListener('visibilitychange', pause);
  return { schedule, stop() {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', pause);
  } };
}

export function onPageVisibility(listener) {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}
export function onceVisible(read) {
  const resume = () => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', resume);
    read();
  };
  if (document.hidden) document.addEventListener('visibilitychange', resume);
  else read();
  return () => document.removeEventListener('visibilitychange', resume);
}
export const pageVisible = () => !document.hidden;
