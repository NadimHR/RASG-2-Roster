// ============================================================================
// স্থায়ী Google Sheet সংযোগ (Apps Script Web App) — overtime / hr-evaluation-portal
// পোর্টালের মতোই একই পদ্ধতি। এই একটি URL রিপোতে থাকায় রিলোড/নতুন ডিভাইস/রিডিপ্লয়েও
// সংযোগ টিকে থাকে — হাতে করে প্রতিবার সংযোগ দিতে হয় না।
//
// সেটআপ (একবারের কাজ):
//   1) আপনার RASG-2 Google Sheet খুলে Extensions → Apps Script এ যান।
//   2) apps-script/Code.gs ফাইলের সম্পূর্ণ কোড পেস্ট করুন ও সেভ করুন।
//   3) একবার setupSnapshotTab() চালান (অনুমতি approve করুন)।
//   4) Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone.
//   5) কপি করা /exec লিংকটি নিচের APPS_SCRIPT_URL-এ বসান এবং পেজটি রিডিপ্লয় করুন।
//
// নিরাপত্তা: এই URL একটি পাবলিক endpoint (গোপন key নয়)। শিটের ID স্ক্রিপ্টের ভেতরে
// bound থাকে — কোনো private key বা secret এই রিপোতে রাখা হয় না।
// ============================================================================

export const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwggYFM1qu6OqNCs-YWjoKmaPvVawm1uWBdozo17FPi1pNGAhim1BgagQA-HhigAbZC/exec';

export function isAppsScriptConfigured(): boolean {
  return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(APPS_SCRIPT_URL.trim());
}
