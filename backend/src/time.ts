export class TimeInputError extends Error {}

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function wallTimeToUtc(local: string, timeZone: string): Date {
  assertValidTimeZone(timeZone);
  const match = LOCAL_DATE_TIME.exec(local);
  if (!match) {
    throw new TimeInputError('Start date and time must use YYYY-MM-DDTHH:mm.');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    throw new TimeInputError('Start date and time is not valid.');
  }

  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = timeZoneOffsetMs(utcGuess, timeZone);
  let instant = utcGuess - offset1;
  const offset2 = timeZoneOffsetMs(instant, timeZone);
  if (offset2 !== offset1) {
    instant = utcGuess - offset2;
  }

  const date = new Date(instant);
  if (formatWall(date, timeZone) !== local) {
    throw new TimeInputError('That local time does not exist in the selected time zone.');
  }
  return date;
}

export function formatWall(date: Date, timeZone: string): string {
  assertValidTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  let hour = value('hour');
  if (hour === '24') hour = '00';
  return `${value('year').padStart(4, '0')}-${value('month').padStart(2, '0')}-${value('day').padStart(2, '0')}T${hour.padStart(2, '0')}:${value('minute').padStart(2, '0')}`;
}

function assertValidTimeZone(timeZone: string): void {
  try {
    Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new TimeInputError('Time zone is not valid.');
  }
}

function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value ?? '0');
  let hour = value('hour');
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(value('year'), value('month') - 1, value('day'), hour, value('minute'), value('second'));
  return asUtc - utcMs;
}
