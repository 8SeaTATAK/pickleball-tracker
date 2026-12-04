// Read-only check of live court availability for one day, straight from the
// booking system. Prints a table of all 16 courts; writes nothing.
//
//   node scripts/check-availability.mjs 2026-12-05
//   node scripts/check-availability.mjs 2026-12-05 19:00 21:00   (only 7-9pm)
//
// Same rules as scrape.mjs: every court is fetched on its own, and a slot only
// counts for a court when endTimeByStaffId lists that court's staffId.

const WIDGET = "7b9803fef1";
const COURTS = [
  ["Ct1", 132, "100000022"], ["Ct2", 132, "100000023"], ["Ct3", 132, "100000024"], ["Ct4", 132, "100000025"],
  ["Ct5", 120, "100000152"], ["Ct6", 120, "100000153"], ["Ct7", 120, "100000154"], ["Ct8", 120, "100000155"],
  ["Ct9", 120, "100000156"], ["Ct10", 120, "100000157"], ["Ct11", 120, "100000158"], ["Ct12", 120, "100000159"],
  ["Ct13", 120, "100000162"], ["Ct14", 120, "100000163"], ["Ct15", 120, "100000164"], ["Ct16", 120, "100000165"],
];

const [date, from = "00:00", to = "22:00"] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) {
  console.error("Usage: node scripts/check-availability.mjs YYYY-MM-DD [HH:MM] [HH:MM]");
  process.exit(1);
}

function extract(text) {
  const key = 'initialAvailabilityData":';
  const i0 = text.indexOf(key);
  if (i0 < 0) return null;
  let depth = 0;
  const start = i0 + key.length;
  for (let k = start; k < text.length; k++) {
    if (text[k] === "{") depth++;
    else if (text[k] === "}" && --depth === 0) return JSON.parse(text.slice(start, k + 1));
  }
  return null;
}

async function freeSlots(svc, staff) {
  const url = `https://go.mindbodyonline.com/book/widgets/appointments/view/${WIDGET}/schedule?locationId=1&serviceId=${svc}&staffId=${staff}&_rsc=1k46u`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { RSC: "1" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = extract(await res.text());
      if (!data) throw new Error("no availability data in response");
      const day = data[date];
      if (!day) return null; // date not open for booking yet
      return Object.values(day).flat()
        .filter((s) => !s.endTimeByStaffId || staff in s.endTimeByStaffId)
        .map((s) => s.time.slice(11, 16))
        .filter((t) => t >= from && t < to)
        .sort();
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

const results = await Promise.all(COURTS.map(async ([name, svc, staff]) => {
  try { return [name, await freeSlots(svc, staff), null]; }
  catch (e) { return [name, [], e.message]; }
}));

const now = new Date().toLocaleString("en-AU", { timeZone: "Australia/Sydney" });
console.log(`${date}  ${from}-${to}  (checked ${now} Sydney time)`);
let failed = 0, notOpen = 0;
for (const [name, slots, err] of results) {
  const label = name.padEnd(5);
  if (err) { failed++; console.log(`${label} ERROR ${err}`); }
  else if (slots === null) { notOpen++; console.log(`${label} (date not open yet)`); }
  else console.log(`${label} ${slots.length ? slots.join(" ") : "-"}`);
}
const allEmpty = results.every(([, slots, err]) => !err && slots && !slots.length);
const daysAhead = (Date.parse(date) - Date.parse(new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" }))) / 864e5;
if (allEmpty && daysAhead > 7) console.log("All courts empty and the date is more than a week out: booking probably not open yet.");
console.log(`${16 - failed - notOpen}/16 courts checked` +
  (failed ? `, ${failed} FAILED - rerun before trusting this` : "") +
  (notOpen ? `, ${notOpen} not open yet` : ""));
process.exit(failed ? 2 : 0);
