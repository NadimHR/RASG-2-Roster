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

console.log('\n' + '='.repeat(60));
if (failures.length) {
  console.error(`✗ VALIDATION FAILED — ${failures.length} issue(s):`);
  for (const f of failures) console.error(`  [floor ${f.floor}] ${f.rule}: ${f.detail}`);
  process.exit(1);
} else {
  console.log('✓ VALIDATION PASSED — প্রতিটি তলা shared পালাবদল নিয়ম মানছে।');
  process.exit(0);
}
