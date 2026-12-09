/**
 * /api/sms.js — Phase 5 SMS expansion
 *
 * CASE A — Appointment reminders: POST { "trigger": "cron" }
 *   Fetches tomorrow's Google Calendar events, sends reminders via mNotify.
 *
 * CASE B — Birthday SMS: POST { "trigger": "birthday" }
 *   Checks patients with birthdate matching today (MM-DD), sends birthday wish.
 *
 * CASE C — Holiday SMS: POST { "trigger": "holiday" }
 *   Checks if today is a Ghana public holiday, sends greeting to all patients with phone.
 *
 * CASE D — Review/Recall SMS: POST { "trigger": "review" }
 *   Checks invoices with procedures having review intervals; sends reminder if due within 7 days.
 *
 * CASE E — Follow-up SMS: POST { "trigger": "followup" }
 *   Checks patients with last invoice ~3 months ago, sends retention message.
 *
 * CASE F — Manual SMS: POST { token, password, phone, message }
 *   Standard dashboard auth, manual SMS send.
 */

const { authRequest } = require("./_auth");
const { google } = require("googleapis");
const { applyCors } = require("./_cors");
const { createClient } = require("@supabase/supabase-js");

// ── Ghana public holidays & special days (MM-DD, message, gender filter: 0=Male, 1=Female, null=All) ──
const GHANA_HOLIDAYS = [
  { date: "01-01", name: "New Year's Day", message: "Happy New Year! Wishing you a healthy and bright year from Rivers Dental Clinic.", gender: null },
  { date: "03-06", name: "Founders' Day", message: "Happy Founders' Day! Thank you for being part of our dental family.", gender: null },
  { date: "05-10", name: "Mother's Day", message: "Happy Mother's Day! Thank you for your endless love and care. Wishing you wonderful health and a bright smile from Rivers Dental Clinic.", gender: 1 }, // 1 = Female
  { date: "06-21", name: "Father's Day", message: "Happy Father's Day! Thank you for your strength and dedication. Wishing you great health and a wonderful smile from Rivers Dental Clinic.", gender: 0 }, // 0 = Male
  { date: "12-25", name: "Christmas Day", message: "Merry Christmas from Rivers Dental Clinic! Wishing you joy and great oral health.", gender: null },
  { date: "12-26", name: "Boxing Day", message: "Happy Boxing Day! Hope you're having a wonderful time with loved ones.", gender: null },
];

// ── Follow-up SMS recurring dates (MM-DD) — 4-5 times per year ────────────────
// Starting from 02-14 (Valentine's Day), then every ~3 months: Feb, May, Aug, Nov
const FOLLOWUP_SMS_DATES = [
  "02-10", // Mid-February
  "05-15", // Mid-May
  "08-15", // Mid-August
  "11-15", // Mid-November
];1

// ── Phone normalisation ──────────────────────────────────────────────────────
function normalisePhone(phone) {
  let n = phone.replace(/[\s\-\(\)]/g, "");
  if (n.startsWith("0")) n = "233" + n.slice(1);
  if (n.startsWith("+")) n = n.slice(1);
  return n;
}

// ── First name title case (keeping title + first name, e.g. "Miss Lydia") ─────
function firstName(str) {
  if (!str) return "";
  const titles = new Set([
    "mr", "mrs", "ms", "miss", "dr","aunty", "madam", "prof", "rev", "ps", "pastor",
    "hon", "esq", "chief", "deacon", "deaconess", "elder", "lady", "sir"
  ]);

  const words = str.trim().split(/\s+/);
  // Collect leading title words (handling trailing dots like "Dr.", "Mrs.")
  const collected = [];
  let idx = 0;
  while (idx < words.length) {
    const cleanWord = words[idx].toLowerCase().replace(/\./g, "");
    if (titles.has(cleanWord)) {
      collected.push(words[idx]);
      idx++;
    } else {
      break;
    }
  }

  // Include the first actual name word after the titles
  if (idx < words.length) {
    collected.push(words[idx]);
  }

  if (collected.length === 0) {
    const first = words[0] || "";
    return first.charAt(0).toUpperCase() + first.toLowerCase().slice(1);
  }

  return collected
    .map(w => w.charAt(0).toUpperCase() + w.toLowerCase().slice(1))
    .join(" ");
}

// ── Title case (full name) ───────────────────────────────────────────────────
function titleCase(str) {
  if (!str) return "";
  return str
    .toLowerCase()
    .split(/\s+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// ── mNotify sender ───────────────────────────────────────────────────────────
async function sendMnotify(phone, message) {
  const response = await fetch("https://api.mnotify.com/api/sms/quick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key: process.env.MNOTIFY_API_KEY,
      recipient: [normalisePhone(phone)],
      message: message,
      sender: process.env.MNOTIFY_SENDER_ID || "RiversDent",
      is_schedule: "false",
      schedule_date: "",
    }),
  });
  const data = await response.json();
  if (!response.ok || data.status !== "success") {
    throw new Error(`mNotify error: ${data?.message || JSON.stringify(data)}`);
  }
  return data;
}

// ── Date helpers (Ghana = UTC+0, no DST) ─────────────────────────────────────
function getTomorrowDateStr() {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() + 1);
  const yyyy = t.getUTCFullYear();
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getTodayDateStr() {
  const t = new Date();
  const yyyy = t.getUTCFullYear();
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getTodayMonthDay() {
  const t = new Date();
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${mm}-${dd}`;
}

function getDateMonthDay(dateStr) {
  const d = new Date(dateStr);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}-${dd}`;
}

function calculateDueDate(invoiceDate, reviewMonths) {
  const d = new Date(invoiceDate);
  d.setMonth(d.getMonth() + reviewMonths);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isWithin7Days(dateStr) {
  const today = new Date(getTodayDateStr());
  const target = new Date(dateStr);
  const diff = (target - today) / (1000 * 60 * 60 * 24);
  return diff >= 0 && diff <= 7;
}

function get3MonthsAgoDateStr() {
  const t = new Date();
  t.setMonth(t.getMonth() - 3);
  const yyyy = t.getUTCFullYear();
  const mm = String(t.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(t.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// ── Verify Bearer token ──────────────────────────────────────────────────────
function verifyBearerToken(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token || token !== process.env.DASHBOARD_TOKEN) {
    return false;
  }
  return true;
}

// ── Supabase client ──────────────────────────────────────────────────────────
function getSupabaseClient() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase env vars not configured");
  }
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// ──────────────────────────────────────────────────────────────────────────────
// CASE A: Appointment reminders (cron)
// ──────────────────────────────────────────────────────────────────────────────
async function handleCron(req, res) {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !process.env.GOOGLE_CALENDAR_ID) {
    return res.status(500).json({ error: "Google Calendar env vars not configured" });
  }
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  const tomorrowStr = getTomorrowDateStr();
  const timeMin = new Date(tomorrowStr + "T00:00:00Z").toISOString();
  const timeMax = new Date(tomorrowStr + "T23:59:59Z").toISOString();

  console.log(`[sms-cron] Fetching appointments for ${tomorrowStr}`);

  let events;
  try {
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
    });
    const calendar = google.calendar({ version: "v3", auth });
    const response = await calendar.events.list({
      calendarId: process.env.GOOGLE_CALENDAR_ID,
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 50,
    });
    events = response.data.items || [];
  } catch (err) {
    console.error("[sms-cron] Calendar fetch error:", err.message);
    return res.status(500).json({ error: `Calendar fetch failed: ${err.message}` });
  }

  console.log(`[sms-cron] ${events.length} event(s) found for ${tomorrowStr}`);

  let sent = 0,
    skipped = 0,
    failed = 0;

  for (const event of events) {
    const desc = event.description || "";
    const phoneMatch = desc.match(/^Phone:\s*(.+)/m);
    const nameMatch = desc.match(/^Patient:\s*(.+)/m);
    const phone = phoneMatch ? phoneMatch[1].trim() : null;
    const name = nameMatch ? nameMatch[1].trim() : event.summary || "Patient";

    if (!phone) {
      console.log(`[sms-cron] No phone for "${event.summary}" — skipping`);
      skipped++;
      continue;
    }

    const start = new Date(event.start.dateTime || event.start.date);
    const timeStr = start.toLocaleTimeString("en-GH", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Africa/Accra",
    });

    const procedure = event.summary || "appointment";
    const message =
      `Hi ${firstName(name)}, we're looking forward to seeing you tomorrow, ${tomorrowStr}, at ${timeStr} for your ${procedure}.` +
      ` Need to make a change? Just give us a call at 030 244 8742.`;

    try {
      await sendMnotify(phone, message);
      console.log(`[sms-cron] ✅ Sent to ${name} (${phone})`);
      sent++;
    } catch (smsErr) {
      console.error(`[sms-cron] ❌ Failed for ${name}: ${smsErr.message}`);
      failed++;
    }

    await new Promise((r) => setTimeout(r, 300));
  }

  console.log(`[sms-cron] Done — sent: ${sent}, skipped: ${skipped}, failed: ${failed}`);
  return res.status(200).json({ sent, skipped, failed, date: tomorrowStr });
}

// ──────────────────────────────────────────────────────────────────────────────
// CASE B: Birthday SMS
// ──────────────────────────────────────────────────────────────────────────────
async function handleBirthday(req, res) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  try {
    const supabase = getSupabaseClient();
    const todayMonthDay = getTodayMonthDay();

    // Fetch all patients with birthdate matching today (ignore year) and opted in
    const { data: patients, error } = await supabase
      .from("patients")
      .select("reference_number, name, phone, birthdate, sms_optout_birthday")
      .neq("phone", null)
      .not("phone", "eq", "")
      .eq("sms_optout_birthday", true);

    if (error) throw error;

    const birthdays = patients.filter((p) => {
      if (!p.birthdate) return false;
      return getDateMonthDay(p.birthdate) === todayMonthDay;
    });

    console.log(`[sms-birthday] Found ${birthdays.length} birthday(s) today`);

    let sent = 0,
      skipped = 0,
      failed = 0;

    for (const patient of birthdays) {
      const message = `Happy Birthday, ${titleCase(patient.name)}! 🎂 Thank you for choosing Rivers Dental Clinic. Wishing you a year of healthy smiles!`;

      try {
        await sendMnotify(patient.phone, message);
        console.log(`[sms-birthday] ✅ Sent to ${patient.name} (${patient.phone})`);
        sent++;
      } catch (smsErr) {
        console.error(`[sms-birthday] ❌ Failed for ${patient.name}: ${smsErr.message}`);
        failed++;
      }

      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(
      `[sms-birthday] Done — sent: ${sent}, skipped: ${skipped}, failed: ${failed}`
    );
    return res.status(200).json({ sent, skipped, failed, trigger: "birthday" });
  } catch (err) {
    console.error("[sms-birthday] Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// CASE C: Holiday SMS
// ──────────────────────────────────────────────────────────────────────────────
async function handleHoliday(req, res) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  try {
    const supabase = getSupabaseClient();
    const todayMonthDay = getTodayMonthDay();

    // Find matching holiday
    const holiday = GHANA_HOLIDAYS.find((h) => h.date === todayMonthDay);
    if (!holiday) {
      console.log("[sms-holiday] No holiday today");
      return res.status(200).json({ sent: 0, skipped: 0, failed: 0, trigger: "holiday" });
    }

    console.log(`[sms-holiday] Today is ${holiday.name}`);

    // Fetch all patients with phone and opted in to holiday SMS, including gender
    const { data: patients, error } = await supabase
      .from("patients")
      .select("name, phone, gender, sms_optout_holiday")
      .neq("phone", null)
      .not("phone", "eq", "")
      .eq("sms_optout_holiday", true);

    if (error) throw error;

    // Filter by gender if holiday specifies one (0 = Male for Father's Day, 1 = Female for Mother's Day)
    const targetPatients = patients.filter((p) => {
      if (holiday.gender !== null && holiday.gender !== undefined) {
        return p.gender === holiday.gender;
      }
      return true;
    });

    console.log(`[sms-holiday] Sending to ${targetPatients.length} patient(s)`);

    let sent = 0,
      skipped = 0,
      failed = 0;

    for (const patient of targetPatients) {
      try {
        await sendMnotify(patient.phone, holiday.message);
        console.log(`[sms-holiday] ✅ Sent to ${patient.name}`);
        sent++;
      } catch (smsErr) {
        console.error(`[sms-holiday] ❌ Failed for ${patient.name}: ${smsErr.message}`);
        failed++;
      }

      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(
      `[sms-holiday] Done — sent: ${sent}, skipped: ${skipped}, failed: ${failed}`
    );
    return res.status(200).json({ sent, skipped, failed, trigger: "holiday", holiday: holiday.name });
  } catch (err) {
    console.error("[sms-holiday] Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// CASE D: Review/Recall SMS
// ──────────────────────────────────────────────────────────────────────────────
async function handleReview(req, res) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  try {
    const supabase = getSupabaseClient();

    // Fetch all medical acts with review_months set
    const { data: acts, error: actsErr } = await supabase
      .from("medical_acts")
      .select("id, name, review_months")
      .not("review_months", "is", null)
      .eq("active", true);

    if (actsErr) throw actsErr;

    console.log(`[sms-review] Found ${acts.length} act(s) with review intervals`);

    const reviewsToSend = [];
    const sentToday = {}; // Track patients already sent review reminders today (per procedure)

    // For each act with a review interval, find patients with latest invoice for that procedure
    for (const act of acts) {
      const { data: invoices, error: invErr } = await supabase
        .from("invoice_items")
        .select("invoice_id, procedure")
        .ilike("procedure", `%${act.name}%`);

      if (invErr) continue; // Skip this act if error

      for (const item of invoices) {
        const { data: invoice, error: invoiceErr } = await supabase
          .from("invoices")
          .select("id, reference_number, date")
          .eq("id", item.invoice_id)
          .single();

        if (invoiceErr) continue;

        const dueDate = calculateDueDate(invoice.date, act.review_months);
        if (!isWithin7Days(dueDate)) continue;

        // Get patient details including opt-out flag
        const { data: patient, error: patientErr } = await supabase
          .from("patients")
          .select("reference_number, name, phone, sms_optout_review")
          .eq("reference_number", invoice.reference_number)
          .single();

        if (patientErr || !patient || !patient.phone || patient.sms_optout_review) continue;

        // Use latest invoice per procedure per patient (dedupe key)
        const dedupeKey = `${patient.reference_number}-${act.name}`;
        if (sentToday[dedupeKey]) continue;
        sentToday[dedupeKey] = true;

        reviewsToSend.push({
          patient,
          procedure: act.name,
          dueDate,
          invoiceId: invoice.id,
        });
      }
    }

    console.log(`[sms-review] Found ${reviewsToSend.length} review reminder(s)`);

    let sent = 0,
      skipped = 0,
      failed = 0;

    for (const review of reviewsToSend) {
      const message =
        `Hello ${titleCase(review.patient.name)}, it's time for your ${review.procedure.toLowerCase()} review! ` +
        `Your last appointment was on ${review.dueDate}. ` +
        `Please call 030 244 8742 to schedule your visit.`;

      try {
        await sendMnotify(review.patient.phone, message);
        console.log(`[sms-review] ✅ Sent to ${review.patient.name}`);
        sent++;
      } catch (smsErr) {
        console.error(`[sms-review] ❌ Failed for ${review.patient.name}: ${smsErr.message}`);
        failed++;
      }

      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(`[sms-review] Done — sent: ${sent}, skipped: ${skipped}, failed: ${failed}`);
    return res.status(200).json({ sent, skipped, failed, trigger: "review" });
  } catch (err) {
    console.error("[sms-review] Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────────────────────────
// CASE E: Follow-up SMS (recurring dates: 4-5 times per year, ALL patients)
// ──────────────────────────────────────────────────────────────────────────────
async function handleFollowup(req, res) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  try {
    const supabase = getSupabaseClient();
    const todayMonthDay = getTodayMonthDay();

    // Check if today matches one of the follow-up SMS dates
    if (!FOLLOWUP_SMS_DATES.includes(todayMonthDay)) {
      console.log(`[sms-followup] Today (${todayMonthDay}) is not a follow-up SMS date — skipping`);
      return res.status(200).json({ sent: 0, skipped: 0, failed: 0, trigger: "followup", reason: "not_a_followup_date" });
    }

    console.log(`[sms-followup] Today is a follow-up SMS date (${todayMonthDay})`);

    // Fetch all patients with phone and opted in to followup SMS
    const { data: patients, error } = await supabase
      .from("patients")
      .select("name, phone, sms_optout_followup")
      .neq("phone", null)
      .not("phone", "eq", "")
      .eq("sms_optout_followup", true);

    if (error) throw error;

    console.log(`[sms-followup] Sending to ${patients.length} patient(s)`);

    let sent = 0,
      skipped = 0,
      failed = 0;

    for (const patient of patients) {
      const message =
        `Hello ${titleCase(patient.name)}, thank you for choosing Rivers Dental Clinic! ` +
        `We appreciate your trust in our services. We look forward to seeing you again soon. ` +
        `Call 030 244 8742 to schedule your next visit.`;

      try {
        await sendMnotify(patient.phone, message);
        console.log(`[sms-followup] ✅ Sent to ${patient.name}`);
        sent++;
      } catch (smsErr) {
        console.error(`[sms-followup] ❌ Failed for ${patient.name}: ${smsErr.message}`);
        failed++;
      }

      await new Promise((r) => setTimeout(r, 300));
    }

    console.log(
      `[sms-followup] Done — sent: ${sent}, skipped: ${skipped}, failed: ${failed}`
    );
    return res.status(200).json({ sent, skipped, failed, trigger: "followup" });
  } catch (err) {
    console.error("[sms-followup] Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// TEST: Send all SMS types to a single patient (for testing with real DB)
// ──────────────────────────────────────────────────────────────────────────────
async function handleTestAll(res, body) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  const name = (body.name || "").trim();
  const phone = (body.phone || "").trim();
  if (!name) {
    return res.status(400).json({ error: "Patient name is required" });
  }
  if (!phone) {
    return res.status(400).json({ error: "Phone number is required" });
  }

  try {
    const results = {};
    let totalSent = 0;

    // Test Birthday SMS
    try {
      const msg = `Happy Birthday, ${titleCase(name)}! Thank you for choosing Rivers Dental Clinic. Wishing you a year of healthy smiles!`;
      await sendMnotify(phone, msg);
      results.birthday = "sent";
      totalSent++;
    } catch (e) {
      results.birthday = `error: ${e.message}`;
    }

    // Test Holiday SMS
    try {
      const holiday = GHANA_HOLIDAYS[0]; // Send first holiday for test
      await sendMnotify(phone, holiday.message);
      results.holiday = "sent";
      totalSent++;
    } catch (e) {
      results.holiday = `error: ${e.message}`;
    }

    // Test Review SMS
    try {
      const testMsg = `Hello ${titleCase(name)}, it's time for your dental review! Please call 030 244 8742 to schedule your visit.`;
      await sendMnotify(phone, testMsg);
      results.review = "sent";
      totalSent++;
    } catch (e) {
      results.review = `error: ${e.message}`;
    }

    // Test Followup SMS
    try {
      const testMsg = `Hello ${titleCase(name)}, thank you for choosing Rivers Dental Clinic! We appreciate your trust in our services. Call 030 244 8742 to schedule your next visit.`;
      await sendMnotify(phone, testMsg);
      results.followup = "sent";
      totalSent++;
    } catch (e) {
      results.followup = `error: ${e.message}`;
    }

    // Test Appointment SMS
    try {
      const testMsg = `Reminder: You have a dental appointment at Rivers Dental Clinic tomorrow. Please call 030 244 8742 if you need to reschedule.`;
      await sendMnotify(phone, testMsg);
      results.appointment = "sent";
      totalSent++;
    } catch (e) {
      results.appointment = `error: ${e.message}`;
    }

    console.log(`[sms-test-all] Sent ${totalSent} test SMS to ${phone} (${name})`);
    return res.status(200).json({ ...results, trigger: "test-all", phone, totalSent });
  } catch (err) {
    console.error("[sms-test-all] Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// CASE F: Manual SMS
// ──────────────────────────────────────────────────────────────────────────────
async function handleManual(req, res, body) {
  if (!process.env.MNOTIFY_API_KEY) {
    return res.status(500).json({ error: "MNOTIFY_API_KEY not configured" });
  }

  const { phone, message } = body;
  if (!phone) return res.status(400).json({ error: "phone is required" });
  if (!message) return res.status(400).json({ error: "message is required" });

  try {
    const response = await fetch("https://api.mnotify.com/api/sms/quick", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key: process.env.MNOTIFY_API_KEY,
        recipient: [normalisePhone(phone)],
        message: message,
        sender: process.env.MNOTIFY_SENDER_ID || "RiversDent",
        is_schedule: "false",
        schedule_date: "",
      }),
    });
    const data = await response.json();

    if (!response.ok || data.status !== "success") {
      const errMsg = data?.message || JSON.stringify(data);
      console.error("[sms] mNotify error response:", errMsg);
      return res.status(500).json({ error: `SMS provider error: ${errMsg}` });
    }

    console.log(`[sms] ✅ Sent to ${phone}`);
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("[sms] Fetch error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// MAIN HANDLER
// ──────────────────────────────────────────────────────────────────────────────
module.exports = async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  let body;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  // Cron, scheduled, and test-all triggers require dashboard auth (or Bearer token)
  if (body && ["cron", "birthday", "holiday", "review", "followup", "test-all"].includes(body.trigger)) {
    // For test-all, allow either valid bearer token OR dashboard auth request
    if (body.trigger === "test-all") {
      if (!verifyBearerToken(req) && !authRequest(req)) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      return handleTestAll(req, res, body);
    }

    if (!verifyBearerToken(req)) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (body.trigger === "cron") return handleCron(req, res);
    if (body.trigger === "birthday") return handleBirthday(req, res);
    if (body.trigger === "holiday") return handleHoliday(req, res);
    if (body.trigger === "review") return handleReview(req, res);
    if (body.trigger === "followup") return handleFollowup(req, res);
  }

  // Manual SMS requires dashboard auth
  if (!authRequest(req)) return res.status(401).json({ error: "Unauthorized" });

  return handleManual(req, res, body);
};
