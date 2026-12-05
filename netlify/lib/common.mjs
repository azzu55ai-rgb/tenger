import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

export const DAYS = 365;         // Нэг удаагийн төлбөр = 1 жилийн эрх
export const PRICE = 4900;
const DAY = 864e5;

export const orders = () => getStore({ name: "tz-orders", consistency: "strong" });

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// "+976 9988-8622" -> "99888622"
export const normPhone = (s) => { const d = String(s || "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };

export function checkAdmin(req) {
  const want = (process.env.ADMIN_PASSWORD || "").trim().replace(/^["']|["']$/g, "");
  const got = req.headers.get("x-admin-pass") || "";
  if (!want || got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function saveOrder(o) {
  const st = orders();
  await st.setJSON(`o/${o.id}`, o);
  if (o.phone) await st.set(`p/${o.phone}/${o.id}`, "1");
}

export async function listOrders() {
  const st = orders();
  const { blobs } = await st.list({ prefix: "o/" });
  const all = await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })));
  return all.filter(Boolean).sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at)));
}

export async function ordersByPhone(phone) {
  const st = orders();
  const { blobs } = await st.list({ prefix: `p/${phone}/` });
  const ids = blobs.map((b) => b.key.split("/").pop());
  const all = await Promise.all(ids.map((id) => st.get(`o/${id}`, { type: "json" })));
  return all.filter((o) => o && o.phone === phone);
}

// Төлбөрүүдийг дарааллаар нь залгаж эрх дуусах огноог тооцно.
// Эрх идэвхтэй байхад дахин төлбөл шинэ 30 хоног нь хуучны төгсгөлөөс эхэлнэ.
export function expiry(os) {
  let end = 0;
  for (const o of [...os].sort((a, b) => String(a.paid_at).localeCompare(String(b.paid_at)))) {
    const t = new Date(o.paid_at).getTime();
    if (isNaN(t)) continue;
    end = Math.max(t, end) + (Number(o.days) || DAYS) * DAY;
  }
  return end;
}

// Багцын түвшин: "full" = бүх 7 тайлал (4,900₮, эсвэл 1,900₮ + 3,000₮, эсвэл гараар нэмсэн), "one" = зөвхөн Сахиусны захиа (1,900₮)
export function tier(os) {
  const since = Date.now() - DAYS * DAY;
  const recent = os.filter((o) => new Date(o.paid_at).getTime() > since);
  if (!recent.length) return null;
  const amt = (o) => Number(o.amount);
  if (recent.some((o) => !amt(o) || amt(o) >= PRICE)) return "full"; // гараар нэмсэн (дүнгүй) эсвэл бүтэн багц
  const sum = recent.reduce((a, o) => a + (amt(o) || 0), 0);
  return sum >= PRICE ? "full" : "one";
}

export function status(os) {
  const end = expiry(os);
  const left = Math.ceil((end - Date.now()) / DAY);
  const active = end > Date.now();
  return { active, tier: active ? tier(os) : null, expires: end ? new Date(end).toISOString() : null, daysLeft: Math.max(0, left) };
}

// Byl API-аас checkout-ийг шууд шалгана (webhook-ийн гарын үсэг таарахгүй үед ч үнэн эсэхийг баталгаажуулна)
export async function bylCheckout(id) {
  const tok = (process.env.BYL_TOKEN || "").trim().replace(/^["']|["']$/g, "");
  const pid = (process.env.BYL_PROJECT_ID || "").trim().replace(/^["']|["']$/g, "");
  if (!tok || !pid) return { error: "BYL_TOKEN / BYL_PROJECT_ID тохируулаагүй" };
  const r = await fetch(`https://byl.mn/api/v1/projects/${pid}/checkouts/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" },
  });
  if (!r.ok) return { error: `Byl ${r.status}` };
  const d = (await r.json()).data || {};
  return { status: d.status, amount: d.amount_total, email: d.customer_email, phone: findPhone(d), created_at: d.created_at, raw: d };
}

// Byl-ийн өгөгдлийн аль ч түвшинд "phone" гэсэн талбараас утасны дугаар хайна
export function findPhone(o, depth = 0) {
  if (!o || typeof o !== "object" || depth > 5) return "";
  for (const [k, v] of Object.entries(o)) {
    if (/phone|utas|mobile/i.test(k) && (typeof v === "string" || typeof v === "number")) { const p = normPhone(v); if (p) return p; }
  }
  for (const v of Object.values(o)) { const p = findPhone(v, depth + 1); if (p) return p; }
  return "";
}
