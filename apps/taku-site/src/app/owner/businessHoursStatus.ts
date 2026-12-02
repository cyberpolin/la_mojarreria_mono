import { DAY_NAMES, type OwnerHoursDay } from "./numberTypes";

export type HoursDay = Pick<OwnerHoursDay, "dayOfWeek" | "isClosed"> & {
  opensAt: string | null;
  closesAt: string | null;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function timeToMinutes(value: string | null | undefined) {
  if (!value) return null;
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

function zonedWeekdayAndMinutes(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return {
    dayOfWeek: WEEKDAY_INDEX[weekday] ?? date.getDay(),
    minutes:
      Number.isFinite(hour) && Number.isFinite(minute)
        ? hour * 60 + minute
        : date.getHours() * 60 + date.getMinutes(),
  };
}

function clock(value: string | null | undefined) {
  if (!value) return "";
  const [hours, minutes] = value.split(":");
  if (!hours || !minutes) return value;
  return `${hours}:${minutes}`;
}

/** Same open check as the backend after-hours decision. */
export function isBusinessOpenAt(
  days: HoursDay[],
  date: Date,
  timeZone: string,
) {
  if (!days.length) return true;
  const { dayOfWeek, minutes } = zonedWeekdayAndMinutes(date, timeZone);
  const today = days.find((item) => item.dayOfWeek === dayOfWeek);
  if (!today) return true;
  if (today.isClosed) return false;
  const opensAt = timeToMinutes(today.opensAt);
  const closesAt = timeToMinutes(today.closesAt);
  if (opensAt === null || closesAt === null) return true;
  return minutes >= opensAt && minutes < closesAt;
}

export function activeHourLines(days: HoursDay[]) {
  if (!days.length) {
    return ["Sin horario. Se toma como siempre abierto."];
  }
  return DAY_NAMES.map((name, dayOfWeek) => {
    const day = days.find((item) => item.dayOfWeek === dayOfWeek);
    if (!day) return `${name} · Abierto todo el dia`;
    if (day.isClosed) return `${name} · Cerrado`;
    const opensAt = clock(day.opensAt);
    const closesAt = clock(day.closesAt);
    if (!opensAt || !closesAt) return `${name} · Abierto todo el dia`;
    return `${name} · ${opensAt}–${closesAt}`;
  });
}
