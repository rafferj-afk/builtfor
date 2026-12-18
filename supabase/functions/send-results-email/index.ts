// @ts-nocheck — Deno runtime file, not Node.js

const ALLOWED_ORIGINS = new Set([
  "https://builtfor.fit",
  "https://www.builtfor.fit",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://builtfor.fit";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const { email, topResults, totalAnalysed } = await req.json();
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail) || !Array.isArray(topResults) || topResults.length === 0) {
      return new Response(JSON.stringify({ error: "invalid payload" }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const safeResults = topResults.slice(0, 5).map((r) => ({
      sport: String(r?.sport ?? "Sport").slice(0, 80),
      position: String(r?.position ?? "").slice(0, 80),
      total: Math.max(0, Math.min(100, Number(r?.total) || 0)),
      builtFor: Math.max(0, Math.min(100, Number(r?.builtFor) || 0)),
    }));
    const sportCount = Math.max(1, Math.min(500, Math.round(Number(totalAnalysed) || 75)));

    const html = buildEmail(safeResults, sportCount);
    const topSport = safeResults[0].sport.replace(/[\r\n]/g, " ");
    const from = Deno.env.get("SENDER_EMAIL") ?? "BUILTFOR <contact@builtfor.fit>";

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: cleanEmail,
        subject: `Your BUILTFOR results: ${topSport} is your #1 match`,
        html,
      }),
    });

    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error(e);
    return new Response(
      JSON.stringify({ ok: false, error: (e as Error).message }),
      { status: 500, headers: { ...cors, "Content-Type": "application/json" } }
    );
  }
});

// ── Biometric match bands (synced with index.html bandForScore: 90 / 80 / 68) ─

function getBand(score: number): { label: string; fg: string; bg: string } {
  if (score >= 90) return { label: "ELITE OVERLAP", fg: "#1ee3a4", bg: "#0f2e25" };
  if (score >= 80) return { label: "STRONG FIT",    fg: "#1ee3a4", bg: "#142725" };
  if (score >= 68) return { label: "SOLID MATCH",   fg: "#dce6ef", bg: "#1b2632" };
  return                  { label: "PLAYABLE FIT",  fg: "#ff7a45", bg: "#2b1c18" };
}

function buildEmail(results: Array<{ sport: string; position: string; total: number; builtFor: number }>, totalAnalysed: number): string {
  const rows = results
    .map((r, i) => {
      const score = Math.round(r.total);
      const { label, fg, bg } = getBand(score);
      const filled = Math.round(score * 3);
      const empty = 300 - filled;
      const sportName = escapeHtml(r.sport);
      const posLine = r.position
        ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#8fa3b8;margin-bottom:8px;">${escapeHtml(r.position)}</div>`
        : "";

      return `
    <tr>
      <td style="padding:20px 0;border-bottom:1px solid #243242;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td width="40" valign="top" style="padding-right:14px;padding-top:4px;">
              <span style="font-family:Arial,Helvetica,sans-serif;font-size:30px;font-weight:900;color:#1ee3a4;line-height:1;">${i + 1}</span>
            </td>
            <td valign="top">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:900;color:#f0f4f8;text-transform:uppercase;letter-spacing:0.02em;line-height:1;margin-bottom:6px;">${sportName}</div>
              ${posLine}
              <table cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
                <tr>
                  <td style="width:${filled}px;height:5px;background:${fg};border-radius:2px 0 0 2px;"></td>
                  <td style="width:${empty}px;height:5px;background:#1b2632;border-radius:0 2px 2px 0;"></td>
                </tr>
              </table>
              <table cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="background:${bg};color:${fg};font-family:'Courier New',Courier,monospace;font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;padding:3px 8px;border-radius:3px;">${label}</td>
                  <td style="width:12px;"></td>
                  <td style="font-family:'Courier New',Courier,monospace;font-size:11px;color:#8fa3b8;">Frame fit:&nbsp;${Math.round(r.builtFor)}/100</td>
                </tr>
              </table>
            </td>
            <td width="58" valign="top" align="right">
              <span style="font-family:Arial,Helvetica,sans-serif;font-size:44px;font-weight:900;color:${fg};line-height:1;">${score}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Your BUILTFOR results</title>
</head>
<body style="margin:0;padding:0;background:#0d1117;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0d1117;">
  <tr>
    <td align="center" style="padding:48px 16px 64px;">
      <table width="100%" style="max-width:560px;" cellpadding="0" cellspacing="0" border="0">

        <tr>
          <td style="padding-bottom:28px;border-bottom:1px solid #243242;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td>
                  <span style="font-family:Arial,Helvetica,sans-serif;font-size:26px;font-weight:900;color:#f0f4f8;text-transform:uppercase;letter-spacing:0.04em;">BUILT</span><span style="font-family:Arial,Helvetica,sans-serif;font-size:26px;font-weight:900;color:#1ee3a4;letter-spacing:0.04em;">FOR</span>
                </td>
                <td align="right" valign="middle">
                  <span style="font-family:'Courier New',Courier,monospace;font-size:10px;color:#8fa3b8;letter-spacing:0.14em;text-transform:uppercase;">ATHLETIC BLUEPRINT</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:36px 0 10px;">
            <div style="font-family:Arial,Helvetica,sans-serif;font-size:34px;font-weight:900;color:#f0f4f8;text-transform:uppercase;line-height:1.05;letter-spacing:0.01em;">YOUR TOP FRAME MATCHES</div>
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:28px;">
            <span style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#8fa3b8;line-height:1.6;">${totalAnalysed} sports analysed against your physical frame using 103 peer-reviewed studies. Here are your top ${results.length}.</span>
          </td>
        </tr>

        <tr>
          <td>
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              ${rows}
            </table>
          </td>
        </tr>

        <tr>
          <td style="padding:40px 0 8px;">
            <a href="https://builtfor.fit" style="display:block;background:#1ee3a4;color:#061a12;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:900;text-transform:uppercase;letter-spacing:0.08em;text-decoration:none;padding:18px 28px;border-radius:10px;text-align:center;">EXPLORE LOCAL IRISH CLUBS &#8594;</a>
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:40px;text-align:center;">
            <span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#8fa3b8;">Compare weight scenarios and view Ireland club finders &amp; Day-1 guides at builtfor.fit.</span>
          </td>
        </tr>

        <tr>
          <td style="padding-top:24px;border-top:1px solid #243242;">
            <p style="font-family:'Courier New',Courier,monospace;font-size:10px;color:#64778b;line-height:2;text-transform:uppercase;letter-spacing:0.1em;margin:0;">
              BUILTFOR &nbsp;·&nbsp; ${totalAnalysed} sports · 103 studies · Ireland club playbooks<br>
              <a href="https://builtfor.fit" style="color:#8fa3b8;text-decoration:none;">builtfor.fit</a>
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}
