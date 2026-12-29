/**
 * Sends queued scans oldest first and stops at the first one that did not reach the server, so a
 * later scan never overtakes an earlier one (pick, then load). "refused" reached the server: it is
 * filed for the team lead and leaves the queue. Returns how many were refused.
 */
export async function drain<T>(queue: T[], send: (x: T) => Promise<"saved" | "refused" | "unreachable">, drop: (x: T) => Promise<void>) {
  let refused = 0;
  for (const x of queue) {
    const outcome = await send(x);
    if (outcome === "unreachable") break;
    if (outcome === "refused") refused++;
    await drop(x);
  }
  return refused;
}

/** The app files a page loads. Its data arrives in pieces that may split a file name, so they are joined first. */
export const filesOf = (html: string) =>
  html.replace(/"\]\)<\/script><script[^>]*>self\.__next_f\.push\(\[1,"/g, "").match(/static\/(?:chunks|css|media)\/[^"'\\\s)]+\.\w+/g) ?? [];
