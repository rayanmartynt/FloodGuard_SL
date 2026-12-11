export function formatDate(value: string | null | undefined) {
  if (!value) return "No reading yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date) + " UTC";
}

export function formatMeasurement(value: number | null | undefined, unit: string) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(1)} ${unit}`
    : "—";
}

export function getSierraLeoneGreeting(date: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Freetown",
    hour: "numeric",
    hourCycle: "h23",
  }).format(date));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
