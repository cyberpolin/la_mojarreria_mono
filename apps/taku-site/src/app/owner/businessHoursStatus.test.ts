import assert from "node:assert/strict";
import test from "node:test";
import {
  activeHourLines,
  isBusinessOpenAt,
  type HoursDay,
} from "./businessHoursStatus";

const tuesdayAfternoon = new Date("2026-12-01T21:00:00.000Z");
const zone = "America/Mexico_City";

function week(
  today: Partial<HoursDay> & Pick<HoursDay, "isClosed">,
): HoursDay[] {
  return [
    {
      dayOfWeek: 2,
      opensAt: "11:00",
      closesAt: "17:00",
      ...today,
    },
  ];
}

test("an empty schedule counts as open, so after hours stays unavailable", () => {
  assert.equal(isBusinessOpenAt([], tuesdayAfternoon, zone), true);
  assert.deepEqual(activeHourLines([]), [
    "Sin horario. Se toma como siempre abierto.",
  ]);
});

test("after hours is active only outside the listed window", () => {
  const days = week({ isClosed: false });
  assert.equal(isBusinessOpenAt(days, tuesdayAfternoon, zone), true);
  assert.equal(
    isBusinessOpenAt(days, new Date("2026-12-01T16:30:00.000Z"), zone),
    false,
  );
  assert.equal(
    isBusinessOpenAt(days, new Date("2026-12-01T23:00:00.000Z"), zone),
    false,
  );
});

test("a closed day makes after hours active", () => {
  assert.equal(
    isBusinessOpenAt(
      week({ isClosed: true, opensAt: null, closesAt: null }),
      tuesdayAfternoon,
      zone,
    ),
    false,
  );
});

test("the tooltip lists every day from the schedule", () => {
  assert.deepEqual(
    activeHourLines([
      { dayOfWeek: 5, isClosed: false, opensAt: "11:00", closesAt: "17:00" },
      { dayOfWeek: 0, isClosed: true, opensAt: null, closesAt: null },
    ]),
    [
      "Domingo · Cerrado",
      "Lunes · Abierto todo el dia",
      "Martes · Abierto todo el dia",
      "Miercoles · Abierto todo el dia",
      "Jueves · Abierto todo el dia",
      "Viernes · 11:00–17:00",
      "Sabado · Abierto todo el dia",
    ],
  );
});
