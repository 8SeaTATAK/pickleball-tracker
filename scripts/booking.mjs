// Record or remove Victor's bookings in data/mine.json, the same way Claude does.
// Run it from the repo root of a writable clone (not the read-only sync copy).
//
//   node scripts/booking.mjs show   2026-12-04
//   node scripts/booking.mjs add    2026-12-04 Ct12 8:30pm 9:30pm
//   node scripts/booking.mjs remove 2026-12-04 Ct3  21:00  21:30
//
// Times can be 24-hour ("20:30") or 12-hour ("8:30pm"); the end time is when
// the booking finishes, so 8:30pm-9:30pm becomes the slots 20:30 and 21:00.
// After changing the file it checks the live booking system and warns when
// the result does not match (booked slots still open, cancelled slots still
// taken). It never commits or pushes: do that yourself after reading the diff.

import fs from "node:fs";

const FILE = "data/mine.json";
const COURTS = {
  Ct1: [132, "100000022"], Ct2: [132, "100000023"], Ct3: [132, "100000024"], Ct4: [132, "100000025"],
  Ct5: [120, "100000152"], Ct6: [120, "100000153"], Ct7: [120, "100000154"], Ct8: [120, "100000155"],
  Ct9: [120, "100000156"], Ct10: [120, "100000157"], Ct11: [120, "100000158"], Ct12: [120, "100000159"],
  Ct13: [120, "100000162"], Ct14: [120, "100000163"], Ct15: [120, "100000164"], Ct16: [120, "100000165"],
};
const PRICE = (court) => (+court.slice(2) <= 4 ? 17.5 : 15); // per 30 minutes

function die(msg) { console.error("✗ " + msg); process.exit(1); }

function sydneyToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
}

// "Ct 5", "ct5", "5", "Premium Pickleball Court 4", "Standard PB Ct10" -> "Ct5"
function parseCourt(s) {
  const m = String(s).match(/(\d{1,2})\s*$/);
  const name = m && "Ct" + Number(m[1]);
  if (!name || !COURTS[name]) die(`unknown court "${s}" (use Ct1-Ct16)`);
  return name;
}

// "20:30", "8:30pm", "8:30 PM", "8pm" -> minutes since midnight
function parseTime(s) {
  const m = String(s).trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) die(`bad time "${s}"`);
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (m[3] === "pm" && h < 12) h += 12;
  if (m[3] === "am" && h === 12) h = 0;
  if (min !== 0 && min !== 30) die(`time "${s}" is not on :00 or :30`);
  return h * 60 + min;
}

const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

function slotsBetween(start, end) {
  const a = parseTime(start), b = parseTime(end);
  if (b <= a) die(`end ${end} is not after start ${start}`);
  if (b > 22 * 60) die("the centre closes at 22:00");
  const out = [];
  for (let t = a; t < b; t += 30) out.push(hhmm(t));
  return out;
}

// Inline time arrays, 2-space indent, dates and courts sorted.
function format(mine) {
  const dates = Object.keys(mine).sort();
  const blocks = dates.map((d) => {
    const courts = Object.keys(mine[d]).sort((a, b) => a.slice(2) - b.slice(2));
    const lines = courts.map((c) => `    "${c}": [${[...mine[d][c]].sort().map((t) => `"${t}"`).join(", ")}]`);
    return `  "${d}": {\n${lines.join(",\n")}\n  }`;
  });
  return dates.length ? `{\n${blocks.join(",\n")}\n}\n` : "{}\n";
}

async function liveFree(date, court) {
  const [svc, staff] = COURTS[court];
  const url = `https://go.mindbodyonline.com/book/widgets/appointments/view/7b9803fef1/schedule?locationId=1&serviceId=${svc}&staffId=${staff}&_rsc=1k46u`;
  const text = await (await fetch(url, { headers: { RSC: "1" } })).text();
  const key = 'initialAvailabilityData":';
  const i0 = text.indexOf(key);
  if (i0 < 0) throw new Error("no availability data");
  let depth = 0, k = i0 + key.length;
  const start = k;
  for (; k < text.length; k++) {
    if (text[k] === "{") depth++;
    else if (text[k] === "}" && --depth === 0) break;
  }
  const day = JSON.parse(text.slice(start, k + 1))[date] || {};
  return new Set(Object.values(day).flat()
    .filter((s) => !s.endTimeByStaffId || staff in s.endTimeByStaffId)
    .map((s) => s.time.slice(11, 16)));
}

function show(mine, date) {
  const day = mine[date];
  if (!day) { console.log(`${date}: no bookings`); return; }
  let total = 0, slots = 0;
  console.log(`${date}`);
  for (const c of Object.keys(day).sort((a, b) => a.slice(2) - b.slice(2))) {
    const ts = [...day[c]].sort();
    const cost = ts.length * PRICE(c);
    total += cost; slots += ts.length;
    console.log(`  ${c.padEnd(5)} ${ts.join(" ").padEnd(36)} ${String(ts.length).padStart(2)} x A$${PRICE(c).toFixed(2)} = A$${cost.toFixed(2)}`);
  }
  console.log(`  total ${slots} slots (${slots / 2}h)  A$${total.toFixed(2)}`);
}

const [cmd, date, courtArg, start, end] = process.argv.slice(2);
if (!fs.existsSync(FILE)) die(`run this from the repo root (no ${FILE} here)`);
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) die("usage: node scripts/booking.mjs show|add|remove YYYY-MM-DD [court start end]");
const mine = JSON.parse(fs.readFileSync(FILE, "utf8"));

if (cmd === "show") { show(mine, date); process.exit(0); }
if (cmd !== "add" && cmd !== "remove") die(`unknown command "${cmd}"`);
if (!courtArg || !start || !end) die(`usage: node scripts/booking.mjs ${cmd} YYYY-MM-DD COURT START END`);
if (date < sydneyToday()) die(`${date} is before today in Sydney (${sydneyToday()}); past dates are archived automatically`);

const court = parseCourt(courtArg);
const slots = slotsBetween(start, end);
const day = (mine[date] = mine[date] || {});
const set = new Set(day[court] || []);
if (cmd === "add") slots.forEach((t) => set.add(t));
else slots.forEach((t) => set.delete(t));
if (set.size) day[court] = [...set].sort(); else delete day[court];
if (!Object.keys(day).length) delete mine[date];

fs.writeFileSync(FILE, format(mine));
console.log(`✓ ${cmd} ${date} ${court} ${slots.join(" ")}`);
show(mine, date);

try {
  const free = await liveFree(date, court);
  const wrong = cmd === "add" ? slots.filter((t) => free.has(t)) : slots.filter((t) => !free.has(t));
  if (!wrong.length) console.log(`✓ live check: ${court} ${cmd === "add" ? "taken" : "open again"} at ${slots.join(" ")}`);
  else if (cmd === "add") console.log(`⚠ live check: ${court} still OPEN at ${wrong.join(" ")} — order may be unpaid, or the site is lagging. Recheck in a few minutes.`);
  else console.log(`⚠ live check: ${court} still TAKEN at ${wrong.join(" ")} — cancellation may not have gone through, or the site is lagging.`);
} catch (e) {
  console.log(`⚠ live check failed (${e.message}); the file was still updated.`);
}
