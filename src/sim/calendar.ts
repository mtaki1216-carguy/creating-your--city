/** 1tick = 1日。計算を単純にするため、1か月は30日、1年は12か月とする。 */
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;

export interface GameDate {
  year: number;
  month: number;
  day: number;
}

/** 経過日数(0始まり)を年月日に変換する。0日目は1年1月1日。 */
export function dateOf(dayCount: number): GameDate {
  const day = (dayCount % DAYS_PER_MONTH) + 1;
  const months = Math.floor(dayCount / DAYS_PER_MONTH);
  return {
    year: Math.floor(months / MONTHS_PER_YEAR) + 1,
    month: (months % MONTHS_PER_YEAR) + 1,
    day,
  };
}

export function isMonthStart(dayCount: number): boolean {
  return dayCount % DAYS_PER_MONTH === 0;
}

export function formatDate(dayCount: number): string {
  const d = dateOf(dayCount);
  return `${d.year}年${d.month}月${d.day}日`;
}
