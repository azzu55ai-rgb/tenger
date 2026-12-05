// Алхам бүрийн тоо (хувийн мэдээлэлгүй): visit → spin → bag_seen → price_seen → pay_click → pay_go
import { json, orders } from "../lib/common.mjs";
const OK = new Set(["visit", "spin", "bag_seen", "price_seen", "pay_click", "pay_go"]);
export default async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  let b = {};
  try { b = await req.json(); } catch {}
  if (!OK.has(b.e)) return json({ ok: false }, 400);
  const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); // Улаанбаатарын өдөр
  try { await orders().set(`e/${d}/${b.e}/${Date.now()}${Math.random().toString(36).slice(2, 6)}`, "1"); } catch {}
  return json({ ok: true });
};
export const config = { path: "/api/ev" };
