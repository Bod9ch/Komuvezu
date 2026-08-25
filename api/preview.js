// Vercel Serverless Function — /api/preview?url=…
// Забирає сторінку товару на сервері (без CORS) і віддає назву + фото.

const BLOCKED = /^(localhost$|127\.|10\.|192\.168\.|169\.254\.|0\.|\[?::1)/i;

function meta(html, names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']|` +
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`, "i");
    const m = html.match(re);
    if (m) return (m[1] || m[2] || "").trim();
  }
  return "";
}

export default async function handler(req, res) {
  const raw = (req.query && req.query.url) || "";
  let target;
  try {
    target = new URL(raw);
    if (!/^https?:$/.test(target.protocol) || BLOCKED.test(target.hostname)) throw new Error("bad host");
  } catch (e) {
    return res.status(400).json({ error: "Потрібне коректне http(s) посилання" });
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(target.href, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; GiftListBot/1.0; +https://vercel.com)",
        "accept": "text/html,application/xhtml+xml",
        "accept-language": "uk,en;q=0.8"
      }
    });
    clearTimeout(timer);
    if (!r.ok) throw new Error("upstream " + r.status);

    const html = (await r.text()).slice(0, 400000);

    let image = meta(html, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]);
    let title = meta(html, ["og:title", "twitter:title"]);
    if (!title) {
      const t = html.match(/<title[^>]*>([^<]{2,160})<\/title>/i);
      if (t) title = t[1].trim();
    }
    if (image) image = new URL(image, r.url).href;

    title = title
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ").replace(/\s+/g, " ")
      .replace(/\s*[|\u2013\u2014-]\s*(Amazon\.com|Amazon|Walmart|Target|Best Buy|eBay|Etsy)[^|]*$/i, "")
      .trim().slice(0, 90);

    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).json({ title, image, site: target.hostname.replace(/^www\./, "") });
  } catch (e) {
    return res.status(502).json({ error: "Не вдалося прочитати сторінку" });
  }
}
