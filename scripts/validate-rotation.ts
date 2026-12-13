/**
 * পালাবদল নিয়মের validation — একই shared নিয়ম প্রতিটি তলায় মানা হচ্ছে কিনা তা যাচাই করে।
 * কোনো তলা নিয়ম ভাঙলে এই স্ক্রিপ্ট nonzero exit code দেয় (CI/বিল্ডে fail করবে)।
 *
 * চালান:  npm run validate
 *
 * যে নিয়মগুলো যাচাই হয় (Task 2.4):
 *  1) pool.length ও step পরস্পর সহমৌলিক (coprime) — না হলে কিছু কক্ষ কখনোই ★ পাবে না।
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
  isCoverablePost,
  getWorkerMonthlyScheduleFromDb,
  createInitialSpreadsheetDatabase,
  normalizeDatabase,
} from '../src/data/rosterData';

type Fail = { floor: string; rule: string; detail: string };
const failures: Fail[] = [];

// একটি লম্বা জানালা ধরি যাতে পূর্ণ চক্র কাভার হয় (সবচেয়ে বড় পুল = ২৯; ৬০ দিন যথেষ্ট)।
setActiveRosterPeriod('2026-11-14', '2027-01-12'); // 60 days

for (const floor of ALL_FLOOR_KEYS) {
  const cfg = getFloorConfig(floor);
  const N = cfg.pool.length;
  const label = `${floor} (${getFloorNameBn(floor)})`;

  // Rule 1: coprime step/pool
  // সাপ্তাহিক ★-পালাবদলে (১ম তলা) step×(N/slots) চক্রে সব কক্ষ কাভার হলেই যথেষ্ট: gcd(step,N) === slots
  const coverOk = cfg.weeklyStarAlternation ? gcd(cfg.step, N) === cfg.slots : gcd(cfg.step, N) === 1;
  if (N > 0 && !coverOk) {
    failures.push({ floor, rule: 'coprime', detail: `step=${cfg.step} ও pool=${N} সহমৌলিক নয় → কিছু কক্ষ কখনো ★ পাবে না` });
  }

  const sched = generateFloorMonthlySchedule(floor, INITIAL_STAFF_LIST, false);
  const days = sched.length;

  // গুনি: প্রতিটি টোকেন কতদিন ★, কতদিন morning-এ এসেছে
  const starCount: Record<string, number> = {};
  const serviceCount: Record<string, number> = {};
  for (const d of sched) {
    const s = (d.starRoom || '').replace(/★/g, '').trim();
    // Rule 5: একই দিনে একই কক্ষ ★ ও ফ্লোর-ক্লিন দুই তালিকায় থাকবে না
    if (s && d.morningRooms.map((m) => m.trim()).includes(s)) {
      failures.push({ floor, rule: 'star-and-floor-same-day', detail: `${d.dateIso}: কক্ষ "${s}" একই দিনে ★ ও ফ্লোর-ক্লিন দুটোতেই` });
    }
    if (s) {
      starCount[s] = (starCount[s] || 0) + 1;
      serviceCount[s] = (serviceCount[s] || 0) + 1;
    }
    for (const m of d.morningRooms) {
      const mm = m.trim();
      serviceCount[mm] = (serviceCount[mm] || 0) + 1;
    }
  }

  // Rule 2: পুলের প্রতিটি কক্ষ অন্তত একবার ★
  for (const room of cfg.pool) {
    if (!starCount[room]) {
      failures.push({ floor, rule: 'never-star', detail: `কক্ষ "${room}" ${days} দিনে একবারও ফ্যান+জানালা (★) পায়নি` });
    }
  }

  // Rule 3: dailyZones ছাড়া কোনো কক্ষ প্রতিদিন নয়
  for (const [room, c] of Object.entries(serviceCount)) {
    if (c >= days && !cfg.dailyZones.includes(room)) {
      failures.push({ floor, rule: 'everyday', detail: `কক্ষ "${room}" প্রতিদিন (${c}/${days}) কাজ পাচ্ছে অথচ dailyZones-এ নেই` });
    }
  }

  // Rule 4: কোনো কক্ষ প্রতিদিন ★ নয়
  for (const [room, c] of Object.entries(starCount)) {
    if (c >= days) {
      failures.push({ floor, rule: 'everyday-star', detail: `কক্ষ "${room}" প্রতিদিন ★ পাচ্ছে (${c}/${days})` });
    }
  }

  const neverStar = cfg.pool.filter((r) => !starCount[r]).length;
  const daily = Object.entries(serviceCount).filter(([, c]) => c >= days).map(([r]) => r);
  console.log(
    `floor ${floor.padStart(2)} | pool=${String(N).padStart(2)} step=${cfg.step} ` +
      `cover=${N ? (coverOk ? 'ok' : 'FAIL') : '-'} | never★=${neverStar} | daily=[${daily.join(', ')}]`
  );
}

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

console.log('\n' + '='.repeat(60));
if (failures.length) {
  console.error(`✗ VALIDATION FAILED — ${failures.length} issue(s):`);
  for (const f of failures) console.error(`  [floor ${f.floor}] ${f.rule}: ${f.detail}`);
  process.exit(1);
} else {
  console.log('✓ VALIDATION PASSED — প্রতিটি তলা shared পালাবদল নিয়ম মানছে।');
  process.exit(0);
}
