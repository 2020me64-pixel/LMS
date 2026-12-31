const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const DATA_FILE = path.join(__dirname, "data.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || "";
const DOC_ID = "app";
let mongoCol = null; // set once connected, when MONGODB_URI is provided

/* ---------- password hashing ---------- */
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return salt + ":" + hash;
}
function verifyPw(pw, stored) {
  try {
    const [salt, hash] = stored.split(":");
    const h = crypto.scryptSync(pw, salt, 64).toString("hex");
    return crypto.timingSafeEqual(Buffer.from(h, "hex"), Buffer.from(hash, "hex"));
  } catch (e) { return false; }
}
function hashAnswer(a) { return hashPw(String(a || "").trim().toLowerCase()); }
function verifyAnswer(a, stored) { return verifyPw(String(a || "").trim().toLowerCase(), stored); }
function newId() { return crypto.randomBytes(6).toString("hex"); }

/* ---------- data ---------- */
function seedData() {
  const C = (sem, list) => list.map(x => ({ name: x[0], credits: x[1], grade: x[2], sem, teacher: x[3] || "" }));
  return {
    uni: { name: "UET Lahore — Student Practice Portal", tagline: "Learning Management System", logo: "" },
    calendar: [
      { id: newId(), date: "2027-01-05", title: "Spring 2026 result announcement", note: "Final results will be visible under View DMC." },
      { id: newId(), date: "2027-01-19", title: "Last date to submit scholarship applications", note: "Apply under Apply Scholarship before the deadline." },
      { id: newId(), date: "2027-02-02", title: "Mid-term exams begin", note: "Check Student TimeTable for your exact schedule." }
    ],
    catalog: [
      { name: "Programming Fundamentals", credits: 4 }, { name: "Calculus I", credits: 3 },
      { name: "Discrete Mathematics", credits: 3 }, { name: "Object Oriented Programming", credits: 4 },
      { name: "Data Structures", credits: 4 }, { name: "Linear Algebra", credits: 3 },
      { name: "Database Systems", credits: 3 }, { name: "Computer Organization", credits: 3 },
      { name: "Operating Systems", credits: 3 }, { name: "Computer Networks", credits: 3 },
      { name: "Software Engineering", credits: 3 }, { name: "Artificial Intelligence", credits: 3 },
      { name: "Web Engineering", credits: 3 }, { name: "Final Year Project", credits: 3 }
    ],
    users: [
      { email: "2026me64@uet.edu.pk", pass: hashPw("dar@01*A"), role: "admin", name: "Registrar Office" },
      {
        email: "ali@uni.edu", pass: hashPw("student123"), role: "student", name: "Ali Raza",
        roll: "BSCS-22-014", program: "BS Computer Science", from: "2022", to: "2026",
        security: { question: "What is your roll number?", answerHash: hashAnswer("BSCS-22-014") },
        timetable: [
          { day: "Monday", time: "7:00 PM to 8:30 PM", course: "Final Year Project II", room: "Room 204" },
          { day: "Tuesday", time: "7:00 PM to 8:30 PM", course: "Professional Practices", room: "Room 204" },
          { day: "Wednesday", time: "7:00 PM to 8:30 PM", course: "Web Engineering", room: "Room 204" },
          { day: "Thursday", time: "7:00 PM to 8:30 PM", course: "Final Year Project I", room: "Room 204" },
          { day: "Friday", time: "7:00 PM to 8:30 PM", course: "Final Year Project II", room: "Room 204" },
          { day: "Saturday", time: "7:00 PM to 8:30 PM", course: "Professional Practices", room: "Room 204" }
        ],
        courses: [].concat(
          C("Fall 2022", [["Programming Fundamentals", 4, "A", "Ume Habiba"], ["Calculus I", 3, "B+", "Rubina Siddique"]]),
          C("Spring 2023", [["Discrete Mathematics", 3, "A-", "Dr. Ali Ovais"], ["Object Oriented Programming", 4, "A", "Ume Habiba"]]),
          C("Fall 2023", [["Data Structures", 4, "A", "Shabbir Hussain"], ["Linear Algebra", 3, "B", "Rubina Siddique"]]),
          C("Spring 2024", [["Database Systems", 3, "B", "Dr. Hafiz Zahid Nabi"], ["Computer Organization", 3, "B+", "Omar Imtiaz"]]),
          C("Fall 2024", [["Operating Systems", 3, "B+", "Dr. Ali Ovais"], ["Computer Networks", 3, "A-", "Omar Imtiaz"]]),
          C("Spring 2025", [["Software Engineering", 3, "A", "Dr. Syed Wasim Hassan Zubair"], ["Artificial Intelligence", 3, "A-", "Dr. Ali Ovais"]]),
          C("Fall 2025", [["Web Engineering", 3, "A", "Ahmed Naveed"], ["Final Year Project I", 3, "A-", "Dr. Hafiz Zahid Nabi"]]),
          C("Spring 2026", [["Final Year Project II", 3, "A-", "Dr. Hafiz Zahid Nabi"], ["Professional Practices", 2, "A", "Shabbir Hussain"]])
        )
      }
    ]
  };
}
function loadDbFromFile() {
  if (!fs.existsSync(DATA_FILE)) { const d = seedData(); fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); return d; }
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch (e) { const d = seedData(); fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); return d; }
}
async function loadDb() {
  if (!MONGODB_URI) return loadDbFromFile();
  const { MongoClient } = require("mongodb");
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  mongoCol = client.db("lms").collection("state");
  const doc = await mongoCol.findOne({ _id: DOC_ID });
  if (doc) { const { _id, ...rest } = doc; return rest; }
  const d = seedData();
  await mongoCol.insertOne({ _id: DOC_ID, ...d });
  return d;
}
async function saveDb() {
  if (mongoCol) { await mongoCol.replaceOne({ _id: DOC_ID }, { _id: DOC_ID, ...db }, { upsert: true }); return; }
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

let db; // filled by start() below, before the server starts listening
const sessions = new Map(); // token -> email

function publicUser(u) {
  if (!u) return null;
  if (u.role === "admin") return { email: u.email, role: "admin", name: u.name };
  const { pass, ...rest } = u;
  if (rest.security) rest.security = { question: rest.security.question }; // never expose the answer hash
  return rest;
}
function getAuthUser(req) {
  const h = req.headers["authorization"] || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  const email = token && sessions.get(token);
  return email ? db.users.find(u => u.email === email) : null;
}

/* ---------- tiny HTTP helpers ---------- */
function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(data) });
  res.end(data);
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let chunks = [], size = 0;
    req.on("data", c => { size += c.length; if (size > 6 * 1024 * 1024) { reject(new Error("Payload too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))) } catch (e) { resolve({}) } });
    req.on("error", reject);
  });
}
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
function serveStatic(req, res, pathname) {
  let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, d2) => {
        if (e2) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": MIME[".html"] }); res.end(d2);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}

/* ---------- routes ---------- */
const routes = [];
function route(method, pattern, handler) {
  const keys = []; const regex = new RegExp("^" + pattern.replace(/:[^/]+/g, m => { keys.push(m.slice(1)); return "([^/]+)"; }) + "$");
  routes.push({ method, regex, keys, handler });
}
function requireAuth(req) { const u = getAuthUser(req); if (!u) { const err = new Error("Please log in again."); err.status = 401; throw err; } return u; }
function requireAdmin(req) { const u = requireAuth(req); if (u.role !== "admin") { const err = new Error("Admins only."); err.status = 403; throw err; } return u; }

route("GET", "/api/uni", async () => ({ status: 200, body: db.uni }));

route("POST", "/api/login", async (req, params, body) => {
  const email = ((body.email) || "").trim().toLowerCase();
  const user = db.users.find(u => u.email === email);
  if (!user || !verifyPw(body.password || "", user.pass)) return { status: 401, body: { error: "Email or password is incorrect." } };
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, user.email);
  return { status: 200, body: { token, user: publicUser(user) } };
});
route("POST", "/api/logout", async (req) => {
  const h = req.headers["authorization"] || ""; sessions.delete(h.slice(7));
  return { status: 200, body: { ok: true } };
});
route("GET", "/api/me", async (req) => { const u = requireAuth(req); return { status: 200, body: publicUser(u) }; });

route("GET", "/api/students", async (req) => {
  requireAdmin(req);
  return { status: 200, body: db.users.filter(u => u.role === "student").map(publicUser) };
});
route("POST", "/api/students", async (req, params, b) => {
  requireAdmin(req);
  const em = ((b.email) || "").trim().toLowerCase();
  if (!b.name) return { status: 400, body: { error: "Enter the student’s full name." } };
  if (!/^\S+@\S+\.\S+$/.test(em)) return { status: 400, body: { error: "Enter a valid email address." } };
  if (db.users.some(u => u.email === em)) return { status: 400, body: { error: "That email already has an account." } };
  if (!b.password || b.password.length < 6) return { status: 400, body: { error: "Password must be at least 6 characters." } };
  const rec = { email: em, pass: hashPw(b.password), role: "student", name: b.name, roll: b.roll || "", program: b.program || "", from: b.from || "", to: b.to || "", courses: [] };
  db.users.push(rec); await saveDb();
  return { status: 200, body: publicUser(rec) };
});
route("PUT", "/api/students/:email", async (req, params, b) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  const u = db.users.find(x => x.email === em && x.role === "student");
  if (!u) return { status: 404, body: { error: "Student not found." } };
  ["name", "roll", "program", "from", "to"].forEach(k => { if (k in b) u[k] = b[k]; });
  if (Array.isArray(b.courses)) u.courses = b.courses.map(c => ({ name: String(c.name || ""), credits: Number(c.credits) || 0, grade: c.grade || "F", sem: String(c.sem || ""), teacher: String(c.teacher || "") }));
  if (Array.isArray(b.timetable)) u.timetable = b.timetable.map(s => ({ day: String(s.day || "Monday"), time: String(s.time || ""), course: String(s.course || ""), room: String(s.room || "") }));
  await saveDb();
  return { status: 200, body: publicUser(u) };
});
route("PUT", "/api/students/:email/password", async (req, params, b) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  const u = db.users.find(x => x.email === em && x.role === "student");
  if (!u) return { status: 404, body: { error: "Student not found." } };
  const p = b.password || "";
  if (p.length < 6) return { status: 400, body: { error: "Password must be at least 6 characters." } };
  u.pass = hashPw(p); await saveDb();
  return { status: 200, body: { ok: true } };
});
route("DELETE", "/api/students/:email", async (req, params) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  db.users = db.users.filter(x => !(x.email === em && x.role === "student"));
  await saveDb();
  return { status: 200, body: { ok: true } };
});
route("PUT", "/api/uni", async (req, params, b) => {
  requireAdmin(req);
  if ("name" in b) db.uni.name = b.name;
  if ("tagline" in b) db.uni.tagline = b.tagline;
  if ("logo" in b) db.uni.logo = b.logo;
  await saveDb();
  return { status: 200, body: db.uni };
});
route("GET", "/api/courses", async (req) => {
  requireAuth(req); // any logged-in user (admin or student) can read the catalog; only admins can change it
  return { status: 200, body: db.catalog };
});
route("POST", "/api/courses", async (req, params, b) => {
  requireAdmin(req);
  const name = (b.name || "").trim();
  const credits = Number(b.credits);
  if (!name) return { status: 400, body: { error: "Enter a course name." } };
  if (!(credits > 0 && credits <= 12)) return { status: 400, body: { error: "Credits must be a number between 0 and 12." } };
  if (db.catalog.some(c => c.name.toLowerCase() === name.toLowerCase())) return { status: 400, body: { error: "That course is already in the catalog." } };
  const semester = (b.semester || "").trim();
  db.catalog.push({ name, credits, semester });
  await saveDb();
  return { status: 200, body: db.catalog };
});
route("DELETE", "/api/courses/:name", async (req, params) => {
  requireAdmin(req);
  const name = decodeURIComponent(params.name).toLowerCase();
  db.catalog = db.catalog.filter(c => c.name.toLowerCase() !== name);
  await saveDb();
  return { status: 200, body: db.catalog };
});
route("POST", "/api/reset", async (req) => {
  requireAdmin(req);
  db = seedData(); await saveDb(); sessions.clear();
  return { status: 200, body: { ok: true } };
});

/* ---------- academic calendar ---------- */
route("GET", "/api/calendar", async (req) => {
  requireAuth(req); // any logged-in user can read it; only admins can change it
  const sorted = [...db.calendar].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  return { status: 200, body: sorted };
});
route("POST", "/api/calendar", async (req, params, b) => {
  requireAdmin(req);
  const date = (b.date || "").trim(), title = (b.title || "").trim(), note = (b.note || "").trim();
  if (!date) return { status: 400, body: { error: "Enter a date." } };
  if (!title) return { status: 400, body: { error: "Enter a title." } };
  db.calendar.push({ id: newId(), date, title, note });
  await saveDb();
  return { status: 200, body: db.calendar };
});
route("DELETE", "/api/calendar/:id", async (req, params) => {
  requireAdmin(req);
  db.calendar = db.calendar.filter(e => e.id !== params.id);
  await saveDb();
  return { status: 200, body: db.calendar };
});

/* ---------- self-service account security ---------- */
route("PUT", "/api/me/security", async (req, params, b) => {
  const u = requireAuth(req);
  const question = (b.question || "").trim(), answer = (b.answer || "").trim();
  if (!question) return { status: 400, body: { error: "Enter a security question." } };
  if (!answer) return { status: 400, body: { error: "Enter an answer." } };
  u.security = { question, answerHash: hashAnswer(answer) };
  await saveDb();
  return { status: 200, body: { ok: true } };
});
route("POST", "/api/forgot/question", async (req, params, b) => {
  const em = (b.email || "").trim().toLowerCase();
  const u = db.users.find(x => x.email === em);
  if (!u || !u.security) return { status: 404, body: { error: "No security question is set for that email. Ask your admin to reset your password instead." } };
  return { status: 200, body: { question: u.security.question } };
});
route("POST", "/api/forgot/reset", async (req, params, b) => {
  const em = (b.email || "").trim().toLowerCase();
  const u = db.users.find(x => x.email === em);
  if (!u || !u.security) return { status: 404, body: { error: "No security question is set for that email." } };
  if (!verifyAnswer(b.answer, u.security.answerHash)) return { status: 401, body: { error: "That answer doesn't match. Try again." } };
  if (!b.newPassword || b.newPassword.length < 6) return { status: 400, body: { error: "Password must be at least 6 characters." } };
  u.pass = hashPw(b.newPassword);
  await saveDb();
  return { status: 200, body: { ok: true } };
});

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const u = new URL(req.url, "http://localhost");
  const pathname = u.pathname;

  if (!pathname.startsWith("/api/")) return serveStatic(req, res, pathname);

  const match = routes.find(r => r.method === req.method && r.regex.test(pathname));
  if (!match) return send(res, 404, { error: "Not found." });

  const m = pathname.match(match.regex);
  const params = {}; match.keys.forEach((k, i) => params[k] = m[i + 1]);

  try {
    const body = (req.method === "POST" || req.method === "PUT") ? await readJson(req) : {};
    const result = await match.handler(req, params, body);
    send(res, result.status, result.body);
  } catch (e) {
    send(res, e.status || 500, { error: e.message || "Something went wrong on the server." });
  }
});

(async () => {
  db = await loadDb();
  if (!Array.isArray(db.catalog)) db.catalog = [];
  db.catalog.forEach(c => { if (c.semester === undefined) c.semester = ""; });
  if (!Array.isArray(db.calendar)) db.calendar = [];
  db.users.forEach(u => { if (u.role === "student" && !Array.isArray(u.timetable)) u.timetable = []; });
  server.listen(PORT, () => console.log("LMS server running on port " + PORT + (mongoCol ? " (using MongoDB)" : " (using local data.json)")));
})().catch(e => { console.error("Failed to start:", e.message); process.exit(1); });
