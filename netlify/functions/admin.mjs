// Зөвхөн танд: бүх төлбөр, эрхийн хугацаа, гараар нэмэх / сунгах / дугаар холбох
import { json, checkAdmin, listOrders, saveOrder, orders, normPhone, status, DAYS, bylCheckout } from "../lib/common.mjs";

async function intents() {
  const st = orders();
  const { blobs } = await st.list({ prefix: "i/" });
  return blobs.map((b) => b.key.slice(2)).sort().slice(-200).map((k) => {
    const [ts, phone] = k.split("-");
    return { at: new Date(Number(ts)).toISOString(), phone };
  });
}

// Сүүлийн 7 хоногийн алхам бүрийн тоо
async function funnel() {
  const st = orders();
  const { blobs } = await st.list({ prefix: "e/" });
  const out = {};
  for (const b of blobs) {
    const [, d, e] = b.key.split("/");
    (out[d] ||= {})[e] = (out[d][e] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort().slice(-7));
}

export default async (req) => {
  if (!process.env.ADMIN_PASSWORD) return json({ ok: false, error: "ADMIN_PASSWORD тохируулаагүй (Netlify-д нэмээд дахин deploy хийнэ үү)" }, 503);
  if (!checkAdmin(req)) return json({ ok: false, error: "Нууц үг буруу" }, 401);
  const st = orders();

  if (req.method === "GET") {
    const os = await listOrders();
    const byPhone = {};
    for (const o of os) if (o.phone) (byPhone[o.phone] ||= []).push(o);
    const people = Object.entries(byPhone).map(([phone, list]) => ({ phone, ...status(list), count: list.length, opens: list.reduce((a, o) => a + (o.opens || []).length, 0) }));
    return json({ ok: true, orders: os, people, intents: await intents(), days: DAYS, funnel: await funnel() });
  }

  let b = {};
  try { b = await req.json(); } catch {}

  if (b.action === "verify") return json({ ok: true, byl: await bylCheckout(String(b.id || "").trim()) });

  if (b.action === "save") {
    const id = String(b.id || "").trim() || `m${Date.now()}`;
    const prev = (await st.get(`o/${id}`, { type: "json" })) || {};
    const phone = normPhone(b.phone);
    if (prev.phone && prev.phone !== phone) await st.delete(`p/${prev.phone}/${id}`);
    const o = {
      ...prev,
      id,
      phone,
      days: Number(b.days) || prev.days || DAYS,
      amount: b.amount != null && b.amount !== "" ? Number(b.amount) : prev.amount ?? null,
      note: String(b.note ?? prev.note ?? ""),
      paid_at: prev.paid_at || new Date().toISOString(),
      source: prev.source || "гараар",
      opens: prev.opens || [],
    };
    await saveOrder(o);
    return json({ ok: true, order: o });
  }

  if (b.action === "extend") {
    const phone = normPhone(b.phone);
    if (!phone) return json({ ok: false, error: "Дугаар буруу" }, 400);
    const o = { id: `m${Date.now()}`, phone, days: Number(b.days) || DAYS, amount: 0, note: b.note || "Гараар сунгасан", paid_at: new Date().toISOString(), source: "сунгалт", opens: [] };
    await saveOrder(o);
    return json({ ok: true, order: o });
  }

  if (b.action === "delete") {
    const o = await st.get(`o/${b.id}`, { type: "json" });
    if (o?.phone) await st.delete(`p/${o.phone}/${o.id}`);
    await st.delete(`o/${b.id}`);
    return json({ ok: true });
  }

  if (b.action === "events") {
    const { blobs } = await st.list({ prefix: "ev/" });
    const last = blobs.map((x) => x.key).sort().slice(-10);
    return json({ ok: true, events: await Promise.all(last.map((k) => st.get(k))) });
  }

  return json({ ok: false, error: "unknown action" }, 400);
};

export const config = { path: "/api/admin" };
