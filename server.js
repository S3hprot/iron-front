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

// защита от спама: не чаще N запросов в минуту с одного IP
const buckets = {};
const limiter = (name, max) => (req, res, next) => {
  const key = name + req.ip, now = Date.now();
  const list = (buckets[key] || []).filter((t) => now - t < 60000);
  if (list.length >= max) return res.status(429).json({ error: "Слишком часто, подожди минуту." });
  list.push(now); buckets[key] = list; next();
};

// ---------- публичная часть ----------
app.post("/api/suggest", limiter("s", 5), (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Файл больше 20 МБ." : "Ошибка загрузки." });
    const name = clip(req.body.name, 60), text = clip(req.body.text, 4000), contact = clip(req.body.contact, 100);
    if (!name) return res.status(400).json({ error: "Укажи имя." });
    if (!text && !req.file) return res.status(400).json({ error: "Напиши идею или приложи файл." });
    const item = {
      id: crypto.randomBytes(6).toString("hex"),
      code: crypto.randomBytes(4).toString("hex").toUpperCase(),
      name, contact, text, createdAt: Date.now(), done: false, public: false, reply: "", replyAt: 0,
    };
    if (req.file) {
      item.file = req.file.filename;
      item.fileName = clip(Buffer.from(req.file.originalname, "latin1").toString("utf8"), 150);
      item.fileSize = req.file.size;
    }
    const d = load(); d.push(item); save(d);
    res.json({ ok: true, code: item.code });
  });
});

// статус своей заявки по коду
app.get("/api/status/:code", limiter("c", 30), (req, res) => {
  const it = load().find((x) => x.code === String(req.params.code).toUpperCase());
  if (!it) return res.status(404).json({ error: "Заявка не найдена" });
  res.json({ text: it.text, fileName: it.fileName || "", createdAt: it.createdAt, reply: it.reply, replyAt: it.replyAt, done: it.done });
});

// «Идеи игроков» — только то, что админ выставил на сайт
app.get("/api/public", (req, res) => {
  const list = load().filter((x) => x.public).sort((a, b) => b.createdAt - a.createdAt)
    .map((x) => ({ name: x.name, text: x.text, reply: x.reply, createdAt: x.createdAt, done: x.done }));
  res.json(list);
});

// ---------- админка ----------
function auth(req, res, next) {
  const given = Buffer.from(String(req.get("x-admin-password") || ""));
  const real = Buffer.from(ADMIN_PASSWORD);
  if (given.length === real.length && crypto.timingSafeEqual(given, real)) return next();
  res.status(401).json({ error: "Неверный пароль" });
}
const find = (d, id) => d.find((x) => x.id === id);

app.get("/api/admin/list", auth, (req, res) => res.json(load().sort((a, b) => b.createdAt - a.createdAt)));

app.post("/api/admin/done/:id", auth, (req, res) => {
  const d = load(), it = find(d, req.params.id);
  if (it) { it.done = !it.done; save(d); }
  res.json({ ok: true });
});

app.post("/api/admin/public/:id", auth, (req, res) => {
  const d = load(), it = find(d, req.params.id);
  if (it) { it.public = !it.public; save(d); }
  res.json({ ok: true });
});

app.post("/api/admin/reply/:id", auth, (req, res) => {
  const d = load(), it = find(d, req.params.id);
  if (!it) return res.sendStatus(404);
  it.reply = clip(req.body.text, 3000);
  it.replyAt = it.reply ? Date.now() : 0;
  save(d);
  res.json({ ok: true });
});

app.delete("/api/admin/:id", auth, (req, res) => {
  const d = load(), it = find(d, req.params.id);
  if (it && it.file) fs.rmSync(path.join(UP_DIR, it.file), { force: true });
  save(d.filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

app.get("/api/admin/file/:id", auth, (req, res) => {
  const it = find(load(), req.params.id);
  if (!it || !it.file) return res.sendStatus(404);
  res.download(path.join(UP_DIR, it.file), it.fileName);
});

app.listen(PORT, () => console.log("Iron Front on port " + PORT));
