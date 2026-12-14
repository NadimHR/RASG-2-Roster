/**
 * পালাবদল নিয়মের validation — একই shared নিয়ম প্রতিটি তলায় মানা হচ্ছে কিনা তা যাচাই করে।
 * কোনো তলা নিয়ম ভাঙলে এই স্ক্রিপ্ট nonzero exit code দেয় (CI/বিল্ডে fail করবে)।
 *
 * চালান:  npm run validate
 *
 * যে নিয়মগুলো যাচাই হয় (Task 2.4):
 *  1) প্রতিটি আবাসিক কক্ষ মেয়াদে ঠিক ৩ দিন সাধারণ + ১ দিন ★ (ফ্যান ও জানালা), ৪ দিনের বেশি নয়; সমান ব্যবধান।
 *  2) পূর্ণ চক্রে প্রতিটি কক্ষ অন্তত একবার ★ (ফ্যান+জানালা) পায় — "এক সপ্তাহে একবারও ফ্যান+জানালা পায় না" ধরনের বাগ ধরবে।
 *  3) dailyZones ছাড়া কোনো কক্ষ প্রতিদিন কাজ পায় না — "কিছু কক্ষ প্রতিদিন" ধরনের বাগ ধরবে।
 *  4) একই কক্ষ একই দিনে একাধিকবার ★ হয় না / কোনো কক্ষ প্রতিদিন ★ পায় না।
 *  5) একই দিনে কোনো কক্ষ ★ ও ফ্লোর-ক্লিন — দুই তালিকায় একসাথে থাকে না।
 */
import {
  ALL_FLOOR_KEYS,
  getFloorConfig,
  gcd,
  generateFloorMonthlySchedule,
  getRoomsForFloor,
  getFloorNameBn,
  setActiveRosterPeriod,
  INITIAL_STAFF_LIST,
  ROSTER_START_DATE,
  ROSTER_END_DATE,
  isCoverablePost,
  getWorkerMonthlyScheduleFromDb,
  createInitialSpreadsheetDatabase,
  normalizeDatabase,
  suggestNextRotation,
  applyRotation,
  checkRotationPlan,
  addDaysIso,
} from '../src/data/rosterData';

type Fail = { floor: string; rule: string; detail: string };
const failures: Fail[] = [];


const PERIODS: [string, string][] = [
  [ROSTER_START_DATE, ROSTER_END_DATE], // চলতি মেয়াদ
  ['2027-01-13', '2027-02-12'] // ৩১ দিনের মেয়াদেও নিয়ম ঠিক থাকে কিনা
];
for (const [ps, pe] of PERIODS) {
setActiveRosterPeriod(ps, pe);
console.log(`— মেয়াদ ${ps} → ${pe}`);
for (const floor of ALL_FLOOR_KEYS) {
  const sched = generateFloorMonthlySchedule(floor, INITIAL_STAFF_LIST, false);
  const days = sched.length;
  const rooms = getRoomsForFloor(floor);
  const reg: Record<string, number> = {};
  const star: Record<string, number> = {};
  const visitDays: Record<string, number[]> = {};
  sched.forEach((d, i) => {
    const s = (d.starRoom || '').replace(/★/g, '').trim();
    if (s) {
      star[s] = (star[s] || 0) + 1;
      (visitDays[s] ||= []).push(i);
      if (d.morningRooms.map((m) => m.trim()).includes(s)) {
        failures.push({ floor, rule: 'star-and-floor-same-day', detail: `${d.dateIso}: কক্ষ "${s}" একই দিনে ★ ও সাধারণ — দুটোতেই` });
      }
    }
    d.morningRooms.forEach((m) => {
      reg[m] = (reg[m] || 0) + 1;
      (visitDays[m] ||= []).push(i);
    });
    const res = d.morningRooms.filter((m) => rooms.includes(m)).length + (s ? 1 : 0);
    const cap = floor === 'G' ? 4 : floor === '1' ? 2 : 4;
    if (res > cap) failures.push({ floor, rule: 'day-overload', detail: `${d.dateIso}: ${res}টি কক্ষ (সর্বোচ্চ ${cap})` });
  });
  let minGap = Infinity;
  let maxGap = 0;
  for (const room of rooms) {
    const r = reg[room] || 0;
    const st = star[room] || 0;
    if (floor === 'G') {
      // কমন হল: প্রতিদিন পরিষ্কার, মাসে ঠিক ১ দিন ★
      if (st !== 1) failures.push({ floor, rule: 'hall-fan', detail: `হল "${room}" মাসে ${st} দিন ফ্যান ও জানালা (হওয়া উচিত ১)` });
      if (r + st !== days) failures.push({ floor, rule: 'hall-daily', detail: `হল "${room}" ${r + st}/${days} দিন পরিষ্কার (প্রতিদিন হওয়া উচিত)` });
      continue;
    }
    // আবাসিক কক্ষ: ঠিক ৩ দিন সাধারণ + ১ দিন ★, মাসে ৪ দিনের বেশি নয়
    if (st !== 1 || r !== 3) {
      failures.push({ floor, rule: 'room-3+1', detail: `কক্ষ ${room}: সাধারণ ${r} দিন, ফ্যানসহ ${st} দিন (হওয়া উচিত ৩ + ১)` });
    }
    const vd = (visitDays[room] || []).sort((a, b) => a - b);
    vd.slice(1).forEach((x, k) => {
      minGap = Math.min(minGap, x - vd[k]);
      maxGap = Math.max(maxGap, x - vd[k]);
    });
  }
  if (floor !== 'G' && minGap < 5) failures.push({ floor, rule: 'spacing', detail: `কোনো কক্ষের দুই পরিষ্কারের মাঝে মাত্র ${minGap} দিন` });
  console.log(
    `floor ${floor.padStart(2)} (${getFloorNameBn(floor)}) | rooms=${String(rooms.length).padStart(2)} days=${days} | ` +
      (floor === 'G' ? `fan/hall=${[...new Set(rooms.map((r) => star[r] || 0))].join(',')}` : `visits/room=${[...new Set(rooms.map((r) => (reg[r] || 0) + (star[r] || 0)))].join(',')} fan/room=${[...new Set(rooms.map((r) => star[r] || 0))].join(',')} gap=${minGap}-${maxGap}d`)
  );
}
}
setActiveRosterPeriod(ROSTER_START_DATE, ROSTER_END_DATE);

// ===== ছুটির দিনের বদলি যাচাই (Rule 6–8) =====
// 6) প্রতিটি তলা/গ্রাউন্ড/বাইরের পদের ছুটির দিনে একজন বদলি আছেন, যিনি সেদিন নিজে ছুটিতে নন
// 7) একজন বদলি একই দিনে একাধিক পদে নন
// 8) প্রতিদিন প্রতিটি পদে কেউ না কেউ কাজ করছেন (কর্মীর ব্যক্তিগত সূচি থেকে যাচাই)
{
  const staff = INITIAL_STAFF_LIST;
  const byId = new Map(staff.map((s) => [s.employeeId, s]));
  const load: Record<string, string[]> = {};
  for (const s of staff.filter((x) => isCoverablePost(x.floorKey))) {
    const sub = byId.get(s.substituteId);
    if (!sub) {
      failures.push({ floor: s.floorKey, rule: 'no-cover', detail: `${s.nameBn}-এর ছুটির দিনে (${s.weeklyOffBn}) কোনো বদলি নেই` });
      continue;
    }
    if (sub.weeklyOff === s.weeklyOff) {
      failures.push({ floor: s.floorKey, rule: 'cover-off', detail: `বদলি ${sub.nameBn} নিজেও ${s.weeklyOffBn} ছুটিতে` });
    }
    const key = `${s.weeklyOff}|${sub.employeeId}`;
    (load[key] ||= []).push(s.floorKey);
  }
  for (const [key, posts] of Object.entries(load)) {
    if (posts.length > 1) {
      const [day, id] = key.split('|');
      failures.push({ floor: posts.join(','), rule: 'double-cover', detail: `${byId.get(id)?.nameBn} ${day}-এ একসাথে ${posts.length}টি পদে বদলি` });
    }
  }
  const db = normalizeDatabase(createInitialSpreadsheetDatabase());
  const sheets = staff.map((w) => ({ w, sched: getWorkerMonthlyScheduleFromDb(w, db, false) }));
  const days = sheets[0].sched.map((d) => d.dateIso);
  let gaps = 0;
  for (const post of staff.filter((x) => isCoverablePost(x.floorKey)).map((x) => x.floorKey)) {
    for (const date of days) {
      const holder = sheets.find((x) => x.w.floorKey === post)!;
      const hd = holder.sched.find((d) => d.dateIso === date)!;
      if (!hd.isWeeklyOff) continue;
      const covered = sheets.some(
        (x) => x.w.floorKey !== post && x.sched.some((d) => d.dateIso === date && !d.isWeeklyOff && (d.substituteNoteBn || '').includes(holder.w.nameBn))
      );
      if (!covered) {
        gaps++;
        failures.push({ floor: post, rule: 'uncovered-day', detail: `${date}: ${holder.w.nameBn} ছুটিতে, কিন্তু কেউ বদলি হিসেবে কাজ করছেন না` });
      }
    }
  }
  console.log(`cover   | posts=${staff.filter((x) => isCoverablePost(x.floorKey)).length} days=${days.length} uncovered=${gaps} double=${Object.values(load).filter((p) => p.length > 1).length}`);
}

// ===== মাসিক পালাবদল পরীক্ষা (৬ মাস) — Rule 9 =====
// প্রতি মাসে পরামর্শ অনুযায়ী সবার কর্মস্থল বদলালে: সবাই নতুন জায়গায়, সাপ্তাহিক ছুটি অপরিবর্তিত,
// কেউ টানা দুই মাস রিলিভার/সহায়ক নন, প্রতিটি ছুটির দিনে বদলি আছে, প্রতিটি কক্ষ ৩ + ১।
{
  let db = normalizeDatabase(createInitialSpreadsheetDatabase());
  const offOf = new Map(db.staffList.map((s) => [s.employeeId, s.weeklyOff]));
  const lines: string[] = [];
  for (let m = 1; m <= 6; m++) {
    const { rosterStartDate, rosterEndDate } = db.notices;
    const sug = suggestNextRotation(db);
    const choice = Object.fromEntries(sug.map((x) => [x.sl, x.suggestedPost]));
    const ns = addDaysIso(rosterEndDate, 1);
    const ne = addDaysIso(ns, 29);
    const chk = checkRotationPlan(db, choice, ns, ne);
    chk.errors.forEach((e) => failures.push({ floor: `মাস+${m}`, rule: 'rotation-cover', detail: e }));
    const prev = new Map(db.staffList.map((s) => [s.employeeId, s.floorKey]));
    db = applyRotation(db, choice, ns, ne);
    let stayed = 0, offChanged = 0, relTwice = 0, uncovered = 0, roomBad = 0;
    for (const s of db.staffList) {
      if (prev.get(s.employeeId) === s.floorKey) stayed++;
      if (offOf.get(s.employeeId) !== s.weeklyOff) offChanged++;
      const pc = prev.get(s.employeeId) || '';
      const cat = (k: string) => (k.startsWith('REL_') ? 'R' : k.startsWith('SQUAD_') ? 'S' : 'F');
      if (cat(pc) !== 'F' && cat(pc) === cat(s.floorKey)) relTwice++;
      if (isCoverablePost(s.floorKey) && !s.substituteId) uncovered++;
    }
    for (const f of ALL_FLOOR_KEYS.filter((k) => k !== 'G')) {
      const sch = db.floorSchedules[f];
      const reg: Record<string, number> = {}, st: Record<string, number> = {};
      sch.forEach((d) => {
        const x = d.starRoom.replace(/★/g, '').trim();
        if (x) st[x] = (st[x] || 0) + 1;
        d.morningRooms.forEach((r) => (reg[r] = (reg[r] || 0) + 1));
      });
      roomBad += getRoomsForFloor(f).filter((r) => (reg[r] || 0) !== 3 || (st[r] || 0) !== 1).length;
    }
    const tag = `মাস+${m} (${ns})`;
    if (stayed) failures.push({ floor: tag, rule: 'stayed', detail: `${stayed} জন একই কর্মস্থলে` });
    if (offChanged) failures.push({ floor: tag, rule: 'off-changed', detail: `${offChanged} জনের সাপ্তাহিক ছুটি বদলে গেছে` });
    if (relTwice) failures.push({ floor: tag, rule: 'reliever-twice', detail: `${relTwice} জন টানা দুই মাস রিলিভার/সহায়ক` });
    if (uncovered) failures.push({ floor: tag, rule: 'uncovered', detail: `${uncovered}টি পদের ছুটির দিনে বদলি নেই` });
    if (roomBad) failures.push({ floor: tag, rule: 'room-3+1', detail: `${roomBad}টি কক্ষ ৩ + ১ নিয়ম মানছে না` });
    lines.push(`${tag}: moved=${db.staffList.length - stayed}/${db.staffList.length} off-kept=${offChanged === 0} rel-twice=${relTwice} uncovered=${uncovered} room-rule-bad=${roomBad}`);
  }
  lines.forEach((l) => console.log('rotation | ' + l));
  setActiveRosterPeriod(ROSTER_START_DATE, ROSTER_END_DATE);
}

console.log('\n' + '='.repeat(60));
if (failures.length) {
  console.error(`✗ VALIDATION FAILED — ${failures.length} issue(s):`);
  for (const f of failures) console.error(`  [floor ${f.floor}] ${f.rule}: ${f.detail}`);
  process.exit(1);
} else {
  console.log('✓ VALIDATION PASSED — প্রতিটি তলা shared পালাবদল নিয়ম মানছে।');
  process.exit(0);
}
