const { authRequest } = require("./_auth");
const { applyCors } = require("./_cors");
const { google } = require("googleapis");

const CACHE_TTL = 5 * 1000;
let _cache = null, _cacheTime = 0;
const TIMEZONE = "Africa/Accra";

function getAuthClient() {
  const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  return new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/calendar.readonly"],
  });
}

function parseDescription(description) {
  if (!description) return { structured: null, notes: "" };
  const get = (key) => {
    const match = description.match(new RegExp(`^${key}: (.+)`, "m"));
    return match ? match[1].trim() : null;
  };
  const patient = get("Patient");
  const service = get("Service");
  const email   = get("Email");
  const phone   = get("Phone");

  const structuredKeys = ["Patient", "Service", "Email", "Phone", "Booked via"];
  const noteLines = description.split("\n").filter(l => !structuredKeys.some(k => l.startsWith(k + ":")));
  const rawNotes = noteLines.join("\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ \n/g, "\n")
    .replace(/\n /g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();

  if (patient) {
    return { structured: { patient, service: service || null, email: email || null, phone: phone || null }, notes: rawNotes };
  }
  return { structured: null, notes: rawNotes };
}

// Full event shape for the upcoming list
function mapEvent(event) {
  const start = new Date(event.start.dateTime || event.start.date);
  const end   = new Date(event.end.dateTime   || event.end.date);
  const { structured, notes } = parseDescription(event.description);
  return {
    id:    event.id,
    title: event.summary || "Untitled Appointment",
    isWebBooking: !!(structured?.service),
    patient: structured?.patient || null,
    service: structured?.service || null,
    email:   structured?.email   || null,
    phone:   structured?.phone   || null,
    notes,
    date: start.toLocaleDateString("en-GH", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: TIMEZONE }),
    time: start.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: TIMEZONE }),
    timeEnd: end.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: TIMEZONE }),
    dateRaw: start.toISOString(),
  };
}

// Slim shape for patient history: name, procedure, phone, when
function mapHistoryEvent(event) {
  const start = new Date(event.start.dateTime || event.start.date);
  const { structured } = parseDescription(event.description);
  return {
    id: event.id,
    title: event.summary || "Untitled Appointment",
    patient: structured?.patient || null,
    service: structured?.service || null,
    phone: structured?.phone || null,
    time: start.toLocaleTimeString("en-GH", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: TIMEZONE }),
    dateRaw: start.toISOString(),
  };
}

// All appointments (past + upcoming) for one patient name
async function handleHistory(req, res) {
  const name = String(req.query.patient || "").trim().slice(0, 100);
  if (name.length < 2) return res.status(400).json({ error: "patient is required" });
  const tokens = name.toLowerCase().split(/\s+/).filter(t => t.length > 1);
  try {
    const calendar = google.calendar({ version: "v3", auth: getAuthClient() });
    const items = [];
    let pageToken;
    do {
      const r = await calendar.events.list({
        calendarId: process.env.GOOGLE_CALENDAR_ID,
        q: name,
        singleEvents: true,
        orderBy: "startTime",
        maxResults: 250,
        pageToken,
        fields: "nextPageToken,items(id,summary,description,start)",
      });
      items.push(...(r.data.items || []));
      pageToken = r.data.nextPageToken;
    } while (pageToken && items.length < 1000);

    const appointments = items
      .filter(e => {
        const hay = `${e.summary || ""} ${e.description || ""}`.toLowerCase();
        return tokens.every(t => hay.includes(t));
      })
      .map(mapHistoryEvent);
    return res.status(200).json({ appointments, total: appointments.length });
  } catch (err) {
    console.error("[appointments] history error:", err.message);
    return res.status(500).json({ error: "Failed to fetch appointment history.", detail: err.message });
  }
}

async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!authRequest(req)) return res.status(401).json({ error: "Unauthorized" });

  if (req.query.patient) return handleHistory(req, res);

  if (_cache && Date.now() - _cacheTime < CACHE_TTL) {
    return res.status(200).json({ appointments: _cache, total: _cache.length });
  }
  try {
    const calendar = google.calendar({ version: "v3", auth: getAuthClient() });
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const response = await calendar.events.list({
      calendarId: process.env.GOOGLE_CALENDAR_ID,
      timeMin: startOfDay.toISOString(),
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 150,
    });
    const events = (response.data.items || []).map(mapEvent);
    _cache = events; _cacheTime = Date.now();
    return res.status(200).json({ appointments: events, total: events.length });
  } catch (err) {
    console.error("[appointments] Error:", err.message);
    return res.status(500).json({ error: "Failed to fetch appointments." });
  }
}

module.exports = handler;
module.exports.invalidateCache = () => { _cache = null; _cacheTime = 0; };