const weekdayFormatter = new Intl.DateTimeFormat("ja-JP", { weekday: "short", timeZone: "UTC" });

export function withTaskDateWeekday(label: string, date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(value.getTime()) ? label : `${label}（${weekdayFormatter.format(value)}）`;
}
