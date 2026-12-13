/**
 * RASG-2 Roster — স্থায়ী সংযোগ API (Google Apps Script Web App)
 * overtime / hr-evaluation-portal-demo পোর্টালের মতোই পদ্ধতি।
 *
 * এটি কী করে:
 *   - doGet ?action=load  → পুরো রোস্টার ডাটাবেস JSON ফেরত দেয় (লগইন ছাড়াই, সবার জন্য)।
 *   - doPost {action:save} → পুরো ডাটাবেস শিটের Public_Snapshot ট্যাবে লিখে রাখে।
 *   স্ক্রিপ্ট নিজের অনুমোদনে শিটে কাজ করে — অ্যাপে আলাদা Google লগইন/OAuth লাগে না।
 *
 * সেটআপ (একবার):
 *   1) RASG-2 Google Sheet → Extensions → Apps Script. এই পুরো ফাইল পেস্ট করুন।
 *      (standalone প্রজেক্ট হলে নিচের SPREADSHEET_ID-তে শিটের ID বসান।)
 *   2) setupSnapshotTab() একবার Run করুন → অনুমতি approve করুন।
 *   3) Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone → Deploy।
 *   4) কপি করা Web app URL (…/exec) অ্যাপের src/config.ts → APPS_SCRIPT_URL-এ বসান।
 *
 * নিরাপত্তা: কোনো private key/secret এখানে বা রিপোতে রাখা হয় না। শিটটি স্ক্রিপ্টের
 * সাথেই bound (বা SPREADSHEET_ID দিয়ে)। /exec URL একটি পাবলিক endpoint মাত্র।
 */

var SNAPSHOT_TAB = 'Public_Snapshot';
var CHUNK = 20000; // অ্যাপের buildPublicSnapshotRows-এর সাথে মিল রেখে
var SPREADSHEET_ID = '1vMtQifS7nDNXHq708Uq1FCOIwlaiNtn-nNDKKbOmcgw'; // container-bound হলে খালি রাখুন; standalone হলে শিট ID বসান

function getSS_() {
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  if (SPREADSHEET_ID) return SpreadsheetApp.openById(SPREADSHEET_ID);
  throw new Error('Spreadsheet পাওয়া যায়নি — SPREADSHEET_ID সেট করুন অথবা শিটের সাথে bound স্ক্রিপ্ট ব্যবহার করুন।');
}

/** একবার চালান — Public_Snapshot ট্যাব তৈরি করে ও অনুমতি নেয়। */
function setupSnapshotTab() {
  var ss = getSS_();
  var sh = ss.getSheetByName(SNAPSHOT_TAB) || ss.insertSheet(SNAPSHOT_TAB);
  sh.getRange(1, 1).setValue('পাবলিক কপি (স্বয়ংক্রিয়) — এই ট্যাবে কিছু লিখবেন না');
  return 'OK: "' + SNAPSHOT_TAB + '" প্রস্তুত।';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function readSnapshot_() {
  var sh = getSS_().getSheetByName(SNAPSHOT_TAB);
  if (!sh || sh.getLastRow() < 1) return null;
  var values = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  var json = '';
  for (var i = 0; i < values.length; i++) {
    var c = (values[i][0] || '').toString();
    if (c.indexOf('J:') === 0) json += c.slice(2);
  }
  if (!json) return null;
  return JSON.parse(json);
}

function writeSnapshot_(payload) {
  var ss = getSS_();
  var sh = ss.getSheetByName(SNAPSHOT_TAB) || ss.insertSheet(SNAPSHOT_TAB);
  sh.clearContents();
  var json = JSON.stringify(payload);
  var rows = [['পাবলিক কপি (স্বয়ংক্রিয়) — এই ট্যাবে কিছু লিখবেন না']];
  for (var i = 0; i < json.length; i += CHUNK) rows.push(['J:' + json.substring(i, i + CHUNK)]);
  sh.getRange(1, 1, rows.length, 1).setValues(rows);
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'load';
    if (action === 'load') {
      var snap = readSnapshot_();
      if (!snap || !snap.db) return json_({ db: null, savedAt: '' });
      return json_({ db: snap.db, savedAt: snap.savedAt || '' });
    }
    return json_({ error: 'Unknown action: ' + action });
  } catch (err) {
    return json_({ error: String(err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'save') {
      if (!body.db || !body.db.staffList || !body.db.staffList.length) {
        return json_({ error: 'Invalid db payload (staffList খালি)।' });
      }
      var savedAt = new Date().toISOString();
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        writeSnapshot_({ v: 1, savedAt: savedAt, db: body.db });
      } finally {
        lock.releaseLock();
      }
      return json_({ ok: true, savedAt: savedAt });
    }
    return json_({ error: 'Unknown action' });
  } catch (err) {
    return json_({ error: String(err) });
  }
}
