/**
 * Fetches a text body, giving up after `timeoutMs` or as soon as `signal`
 * aborts. The timeout covers the download too: a stalled body is just as stuck.
 */
export async function fetchText(url: string, init: RequestInit, signal: AbortSignal, timeoutMs: number) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  if (signal.aborted) cancel();
  signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { status: response.status, body: await response.text() };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
