import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

export const DAYS = 30;          // Нэг төлбөр = 30 хоногийн эрх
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

export function status(os) {
  const end = expiry(os);
  const left = Math.ceil((end - Date.now()) / DAY);
  return { active: end > Date.now(), expires: end ? new Date(end).toISOString() : null, daysLeft: Math.max(0, left) };
}
