const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const DATA_FILE = path.join(__dirname, "data.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = process.env.PORT || 3000;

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

/* ---------- data ---------- */
function seedData() {
  const C = (sem, list) => list.map(x => ({ name: x[0], credits: x[1], grade: x[2], sem }));
  return {
    uni: { name: "UET Lahore — Student Practice Portal", tagline: "Learning Management System", logo: "" },
    users: [
      { email: "2026me64@uet.edu.pk", pass: hashPw("dar@01*A"), role: "admin", name: "Registrar Office" },
      {
        email: "ali@uni.edu", pass: hashPw("student123"), role: "student", name: "Ali Raza",
        roll: "BSCS-22-014", program: "BS Computer Science", from: "2022", to: "2026",
        courses: [].concat(
          C("Fall 2022", [["Programming Fundamentals", 4, "A"], ["Calculus I", 3, "B+"]]),
          C("Spring 2023", [["Discrete Mathematics", 3, "A-"], ["Object Oriented Programming", 4, "A"]]),
          C("Fall 2023", [["Data Structures", 4, "A"], ["Linear Algebra", 3, "B"]]),
          C("Spring 2024", [["Database Systems", 3, "B"], ["Computer Organization", 3, "B+"]]),
          C("Fall 2024", [["Operating Systems", 3, "B+"], ["Computer Networks", 3, "A-"]]),
          C("Spring 2025", [["Software Engineering", 3, "A"], ["Artificial Intelligence", 3, "A-"]]),
          C("Fall 2025", [["Web Engineering", 3, "A"], ["Final Year Project I", 3, "A-"]]),
          C("Spring 2026", [["Final Year Project II", 3, "A-"], ["Professional Practices", 2, "A"]])
        )
      }
    ]
  };
}
function loadDb() {
  if (!fs.existsSync(DATA_FILE)) { const d = seedData(); fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); return d; }
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); }
  catch (e) { const d = seedData(); fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); return d; }
}
function saveDb() { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }

let db = loadDb();
const sessions = new Map(); // token -> email

function publicUser(u) {
  if (!u) return null;
  if (u.role === "admin") return { email: u.email, role: "admin", name: u.name };
  const { pass, ...rest } = u;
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
  db.users.push(rec); saveDb();
  return { status: 200, body: publicUser(rec) };
});
route("PUT", "/api/students/:email", async (req, params, b) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  const u = db.users.find(x => x.email === em && x.role === "student");
  if (!u) return { status: 404, body: { error: "Student not found." } };
  ["name", "roll", "program", "from", "to"].forEach(k => { if (k in b) u[k] = b[k]; });
  if (Array.isArray(b.courses)) u.courses = b.courses.map(c => ({ name: String(c.name || ""), credits: Number(c.credits) || 0, grade: c.grade || "F", sem: String(c.sem || "") }));
  saveDb();
  return { status: 200, body: publicUser(u) };
});
route("PUT", "/api/students/:email/password", async (req, params, b) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  const u = db.users.find(x => x.email === em && x.role === "student");
  if (!u) return { status: 404, body: { error: "Student not found." } };
  const p = b.password || "";
  if (p.length < 6) return { status: 400, body: { error: "Password must be at least 6 characters." } };
  u.pass = hashPw(p); saveDb();
  return { status: 200, body: { ok: true } };
});
route("DELETE", "/api/students/:email", async (req, params) => {
  requireAdmin(req);
  const em = decodeURIComponent(params.email).toLowerCase();
  db.users = db.users.filter(x => !(x.email === em && x.role === "student"));
  saveDb();
  return { status: 200, body: { ok: true } };
});
route("PUT", "/api/uni", async (req, params, b) => {
  requireAdmin(req);
  if ("name" in b) db.uni.name = b.name;
  if ("tagline" in b) db.uni.tagline = b.tagline;
  if ("logo" in b) db.uni.logo = b.logo;
  saveDb();
  return { status: 200, body: db.uni };
});
route("POST", "/api/reset", async (req) => {
  requireAdmin(req);
  db = seedData(); saveDb(); sessions.clear();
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

server.listen(PORT, () => console.log("LMS server running on port " + PORT));
