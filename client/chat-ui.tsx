// Draw small interface icons locally so they work on slow connections.
export function Icon({
  name,
}: {
  name: "search" | "refresh" | "back" | "down" | "bot" | "group" | "new";
}) {
  const paths = {
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
    refresh: "M20 10a8 8 0 1 0-.7 6M20 4v6h-6",
    back: "M20 12H4m7-7-7 7 7 7",
    down: "m6 9 6 6 6-6",
    bot: "M12 3v3M6 6h12q2 0 2 2v9q0 2-2 2H6q-2 0-2-2V8q0-2 2-2M9 11v2m6-2v2M1 11v3m22-3v3",
    group:
      "M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M2 20v-1q0-5 6.5-5T15 19v1M16 5a3.5 3.5 0 0 1 0 7m1 2q5 .5 5 5v1",
    new: "M13 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-6M9 15l1-4 9-9 3 3-9 9z",
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      stroke-width="1.85"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
// Derive a consistent, legible colour and up to two initials without loading an image.
export function Portrait({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const initials = words
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase();
  const hue = Array.from(name).reduce(
    (h, c) => (h * 31 + c.codePointAt(0)!) % 360,
    0,
  );
  return (
    <span
      aria-hidden="true"
      class="portrait"
      style={{
        backgroundColor: `hsl(${hue} 56% 89%)`,
        color: `hsl(${hue} 55% 26%)`,
      }}
    >
      {initials}
    </span>
  );
}
// Use local calendar days for chat dividers and compact recent activity times.
export function chatDate(time: number, compact = false) {
  const day = new Date(time),
    today = new Date();
  if (day.toDateString() === today.toDateString())
    return compact
      ? day.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
      : "Today";
  today.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return "Yesterday";
  return day.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(day.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: "numeric" }),
  });
}
