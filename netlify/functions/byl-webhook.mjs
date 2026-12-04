// Byl төлбөр ормогц энд мэдэгдэл ирнэ → 30 хоногийн эрх бүртгэнэ (AzuJoy-тэй ижил загвар)
import crypto from "node:crypto";
import { json, normPhone, saveOrder, orders, DAYS, bylCheckout, findPhone } from "../lib/common.mjs";

function validSig(raw, header) {
  const secret = (process.env.BYL_WEBHOOK_SECRET || "").trim().replace(/^["\']|["\']$/g, "");
  if (!secret || !header) return false;
  const h = header.replace(/^sha256=/i, "").trim();
  const digest = crypto.createHmac("sha256", secret).update(raw).digest();
  for (const cand of [digest.toString("hex"), digest.toString("base64")]) {
    if (cand.length === h.length && crypto.timingSafeEqual(Buffer.from(cand), Buffer.from(h))) return true;
  }
  return false;
}

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const raw = await req.text();
  const signed = validSig(raw, req.headers.get("byl-signature"));

  let ev;
  try { ev = JSON.parse(raw); } catch { return json({ ok: false }, 400); }
  try { await orders().set(`ev/${Date.now()}-${ev.id || "x"}`, JSON.stringify({ signed, ev })); } catch {}

  if (ev.type !== "checkout.completed") return json({ ok: true, ignored: ev.type });
  let c = ev.data?.object || {};
  if (!c.id) return json({ ok: true, ignored: "no id" });

  // Гарын үсэг таарахгүй бол payload-д итгэхгүй — Byl API-аас өөрөөс нь шалгана
  if (!signed) {
    const b = await bylCheckout(c.id);
    if (b.error || b.status !== "complete") {
      console.log("webhook rejected", c.id, b.error || b.status);
      return json({ ok: false, error: "unverified" }, 401);
    }
    c = { id: c.id, phone_number: b.phone, customer_email: b.email, amount_total: b.amount };
  }

  const prev = await orders().get(`o/${c.id}`, { type: "json" });
  await saveOrder({
    ...(prev || {}),
    id: String(c.id),
    phone: normPhone(c.phone_number) || findPhone(c) || prev?.phone || "",
    email: c.customer_email || prev?.email || "",
    amount: c.amount_total ?? prev?.amount ?? null,
    days: prev?.days || DAYS,
    paid_at: prev?.paid_at || ev.created_at || new Date().toISOString(),
    source: prev?.source || "byl",
    note: prev?.note || "",
    opens: prev?.opens || [],
  });
  return json({ ok: true });
};

export const config = { path: "/api/byl-webhook" };
