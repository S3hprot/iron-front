const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "change-me";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UP_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "suggestions.json");
fs.mkdirSync(UP_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, "[]");

const load = () => JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
const save = (d) => fs.writeFileSync(DB_FILE, JSON.stringify(d, null, 2));
const clip = (s, n) => String(s || "").trim().slice(0, n);

const upload = multer({
  storage: multer.diskStorage({
    destination: UP_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString("hex")),
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// простая защита от спама: не чаще 5 отправок в минуту с одного IP
const hits = new Map();
function limiter(req, res, next) {
  const ip = req.ip, now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= 5) return res.status(429).json({ error: "Слишком часто, подожди минуту." });
  list.push(now); hits.set(ip, list); next();
}

app.post("/api/suggest", limiter, (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Файл больше 20 МБ." : "Ошибка загрузки." });
    const name = clip(req.body.name, 60), text = clip(req.body.text, 4000), contact = clip(req.body.contact, 100);
    if (!name) return res.status(400).json({ error: "Укажи имя." });
    if (!text && !req.file) return res.status(400).json({ error: "Напиши идею или приложи файл." });
    const item = { id: crypto.randomBytes(6).toString("hex"), name, contact, text, createdAt: Date.now(), done: false };
    if (req.file) { item.file = req.file.filename; item.fileName = clip(Buffer.from(req.file.originalname, "latin1").toString("utf8"), 150); item.fileSize = req.file.size; }
    const d = load(); d.push(item); save(d);
    res.json({ ok: true });
  });
});

function auth(req, res, next) {
  const given = Buffer.from(String(req.get("x-admin-password") || ""));
  const real = Buffer.from(ADMIN_PASSWORD);
  if (given.length === real.length && crypto.timingSafeEqual(given, real)) return next();
  res.status(401).json({ error: "Неверный пароль" });
}

app.get("/api/admin/list", auth, (req, res) => res.json(load().sort((a, b) => b.createdAt - a.createdAt)));
app.post("/api/admin/done/:id", auth, (req, res) => {
  const d = load(), it = d.find((x) => x.id === req.params.id);
  if (it) { it.done = !it.done; save(d); }
  res.json({ ok: true });
});
app.delete("/api/admin/:id", auth, (req, res) => {
  const d = load(), it = d.find((x) => x.id === req.params.id);
  if (it && it.file) fs.rmSync(path.join(UP_DIR, it.file), { force: true });
  save(d.filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});
app.get("/api/admin/file/:id", auth, (req, res) => {
  const it = load().find((x) => x.id === req.params.id);
  if (!it || !it.file) return res.sendStatus(404);
  res.download(path.join(UP_DIR, it.file), it.fileName);
});

app.listen(PORT, () => console.log("Iron Front on port " + PORT));
