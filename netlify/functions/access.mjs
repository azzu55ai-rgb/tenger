// Хэрэглэгч: утасны дугаараар 30 хоногийн эрхээ шалгана.
// action "intent": төлөх товч дарахаас өмнө оруулсан дугаарыг тэмдэглэнэ — дугааргүй ирсэн төлбөрийг админд тааруулахад тусална.
import { json, normPhone, ordersByPhone, saveOrder, status, orders } from "../lib/common.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let b = {};
  try { b = await req.json(); } catch {}
  const phone = normPhone(b.phone);
  if (!phone) return json({ ok: false, error: "Утасны дугаараа 8 оронтойгоор оруулна уу" }, 400);

  if (b.action === "intent") {
    try { await orders().set(`i/${Date.now()}-${phone}`, phone); } catch {}
    return json({ ok: true });
  }

  const os = await ordersByPhone(phone);
  const s = status(os);
  if (s.active && !b.peek) {
    const now = new Date().toISOString();
    const last = os.sort((a, c) => String(c.paid_at).localeCompare(String(a.paid_at)))[0];
    if (last) { last.opens = [...(last.opens || []), now].slice(-30); await saveOrder(last); }
  }
  return json({ ok: true, phone, ...s, everPaid: os.length > 0 });
};

export const config = { path: "/api/access" };
