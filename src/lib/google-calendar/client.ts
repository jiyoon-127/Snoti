export async function googleAction<T>(
  action: string,
  input: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch("/api/calendar/google", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input }),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Error(data.error || "Google Calendar 요청에 실패했어요.");
  return data;
}
let refreshing: Promise<{ connected: boolean }> | undefined;
export async function refreshGoogle() {
  if (typeof window === "undefined") return;
  refreshing ??= googleAction<{ connected: boolean }>("sync").finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

// Local confirmation has already succeeded. A Google status error must not cause a second save.
export async function afterStudySave(destination: string) {
  try {
    const response = await fetch("/api/calendar/google", { cache: "no-store" });
    if (response.ok && (await response.json()).connected) {
      const target = new URL(
        destination.startsWith("/home/calendar?")
          ? destination
          : "/home/calendar",
        location.origin,
      );
      target.searchParams.set("googleReview", "1");
      return target.pathname + target.search;
    }
  } catch {
    /* Settings also offers the same export review after a network failure. */
  }
  return destination;
}
