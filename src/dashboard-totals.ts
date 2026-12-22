type Entry = { createdAt: Date | string; total: number; type?: string };
const day = new Intl.DateTimeFormat("en-CA");

export function dashboardTotals(
  sales: Entry[],
  returns: Entry[],
  today: string,
) {
  const daily = new Map<string, number>();
  const month = today.slice(0, 7);
  let monthCount = 0,
    monthNet = 0,
    todayCount = 0;
  function add(entry: Entry, sale: boolean) {
    const key = day.format(new Date(entry.createdAt));
    const amount = sale ? entry.total : -entry.total;
    daily.set(key, (daily.get(key) ?? 0) + amount);
    if (key.startsWith(month)) {
      monthNet += amount;
      if (sale) monthCount++;
    }
    if (sale && key === today) todayCount++;
  }
  for (const sale of sales) add(sale, true);
  for (const entry of returns) if (entry.type === "SALE") add(entry, false);
  return { daily, monthCount, monthNet, todayCount };
}
