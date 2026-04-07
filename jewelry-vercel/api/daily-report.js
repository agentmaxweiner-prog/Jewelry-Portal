/**
 * GET /api/daily-report
 * Called automatically by Vercel Cron every morning at 7am Eastern.
 * Sends summary of all active events + YTD stats to all admins.
 */

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore }                  = require('firebase-admin/firestore');

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId:   process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey:  process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  });
}

const db      = getFirestore();
const fmt$    = n => '$' + Math.round(n || 0).toLocaleString();
const closePct = (p, c) => c > 0 ? ((p / c) * 100).toFixed(1) + '%' : '—';

async function getEmailConfig() {
  const snap = await db.doc('settings/email').get();
  if (!snap.exists) throw new Error('Email not configured.');
  return snap.data();
}

async function sendViaResend(cfg, to, subject, html) {
  const resp = await fetch('https://api.resend.com/emails', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      from: `${cfg.fromName || 'Jewelry Buyer Portal'} <${cfg.fromEmail}>`,
      to:   Array.isArray(to) ? to : [to],
      subject, html,
    }),
  });
  if (!resp.ok) throw new Error(`Resend error: ${await resp.text()}`);
  return resp.json();
}

module.exports = async function handler(req, res) {
  // Allow Vercel cron (GET) or manual trigger (POST)
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Protect endpoint with a secret so only Vercel cron can trigger it
  const cronSecret = req.headers['x-cron-secret'] || req.query.secret;
  if (cronSecret !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const cfg = await getEmailConfig();

    const admSnap  = await db.collection('users').where('role', '==', 'admin').where('active', '==', true).get();
    const toEmails = admSnap.docs.map(d => d.data().email).filter(Boolean);
    if (!toEmails.length) return res.status(200).json({ sent: 0, reason: 'No admins found' });

    const today  = new Date();
    const yyyymm = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const yr     = String(today.getFullYear());
    const evSnap = await db.collection('events').get();

    let ytdSpend = 0, ytdCust = 0, ytdPurch = 0, ytdComm = 0, ytdEvts = 0;
    const rows = [];

    for (const evDoc of evSnap.docs) {
      const ev    = evDoc.data();
      const dSnap = await db.collection(`events/${evDoc.id}/days`).get();
      const days  = dSnap.docs.map(d => d.data());

      if ((ev.startDate || '').startsWith(yr)) {
        ytdEvts++;
        days.forEach(d => {
          ytdSpend += (d.dollars10 || 0) + (d.dollars5 || 0);
          ytdCust  += d.customers || 0;
          ytdPurch += d.purchases || 0;
          ytdComm  += (d.dollars10 || 0) * .10 + (d.dollars5 || 0) * .05;
        });
      }

      if ((ev.startDate || '').startsWith(yyyymm)) {
        const sSnap = await db.doc(`stores/${ev.storeId}`).get();
        const s = sSnap.exists ? sSnap.data() : { name: ev.storeName || '?' };
        const t = days.reduce(
          (acc, d) => ({ c: acc.c + (d.customers || 0), p: acc.p + (d.purchases || 0), sp: acc.sp + (d.dollars10 || 0) + (d.dollars5 || 0) }),
          { c: 0, p: 0, sp: 0 }
        );
        rows.push(`<tr>
          <td style="padding:9px 14px;font-weight:700">${s.name}</td>
          <td style="padding:9px 14px">${ev.startDate}</td>
          <td style="padding:9px 14px">${days.length}/3</td>
          <td style="padding:9px 14px">${t.c}</td>
          <td style="padding:9px 14px">${t.p}</td>
          <td style="padding:9px 14px;font-weight:700">${fmt$(t.sp)}</td>
          <td style="padding:9px 14px;font-weight:700;color:#1D6B44">${closePct(t.p, t.c)}</td>
        </tr>`);
      }
    }

    const th = s => `<th style="padding:9px 14px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;color:#737368;background:#f0ebe1">${s}</th>`;
    const dateStr = today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:system-ui,sans-serif;background:#f5f0e8;margin:0;padding:20px">
<div style="max-width:680px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.10)">
  <div style="background:#2D3B2D;padding:22px 28px">
    <div style="color:#7EC8A0;font-size:18px">◆</div>
    <div style="color:#fff;font-size:19px;font-weight:900;margin-top:4px">Estate Jewelry Buyer Portal</div>
    <div style="color:rgba(255,255,255,.4);font-size:12px;margin-top:2px">bebllp.com</div>
  </div>
  <div style="padding:24px 28px">
    <h2 style="margin:0 0 4px;font-size:20px;color:#1D1D1B">Daily Report — ${dateStr}</h2>
    <div style="font-size:13px;color:#737368;margin-bottom:22px">All Active Events · ${fmt$(ytdSpend)} spent year-to-date</div>
    <div style="background:#e8f4ee;border-radius:8px;padding:16px 20px;margin-bottom:22px">
      <div style="font-weight:900;font-size:14px;color:#155234;margin-bottom:10px">Year-to-Date ${yr}</div>
      <table style="width:100%">
        <tr><td style="padding:4px 0;color:#737368">Total Spend</td><td style="font-weight:700;text-align:right">${fmt$(ytdSpend)}</td></tr>
        <tr><td style="padding:4px 0;color:#737368">Total Commission</td><td style="font-weight:700;text-align:right;color:#1D6B44">${fmt$(ytdComm)}</td></tr>
        <tr><td style="padding:4px 0;color:#737368">Events This Year</td><td style="font-weight:700;text-align:right">${ytdEvts}</td></tr>
        <tr><td style="padding:4px 0;color:#737368">Overall Close Rate</td><td style="font-weight:700;text-align:right">${closePct(ytdPurch, ytdCust)}</td></tr>
      </table>
    </div>
    <div style="font-weight:900;font-size:14px;color:#1D1D1B;margin-bottom:10px">Active Events This Month</div>
    <table style="width:100%;border-collapse:collapse;border:1px solid #e8e1d5;border-radius:8px;overflow:hidden">
      <thead><tr>${['Store','Start','Days','Customers','Purchases','Spend','Close%'].map(th).join('')}</tr></thead>
      <tbody>${rows.length ? rows.join('') : '<tr><td colspan="7" style="padding:20px;text-align:center;color:#9E9E92">No active events this month</td></tr>'}</tbody>
    </table>
  </div>
  <div style="padding:14px 28px;background:#f5f0e8;font-size:11px;color:#9E9E92;text-align:center">
    Estate Jewelry Buyer Portal · bebllp.com · Daily automated report
  </div>
</div>
</body></html>`;

    await sendViaResend(cfg, toEmails, `Daily Report — ${today.toLocaleDateString()} — ${fmt$(ytdSpend)} YTD`, html);

    await db.collection('reports').add({
      type: 'daily',
      date: today.toISOString().split('T')[0],
      sentTo: toEmails,
      sentAt: new Date().toISOString(),
      ytdSpend, ytdComm, ytdEvts,
    });

    return res.status(200).json({ sent: toEmails.length, to: toEmails });

  } catch (err) {
    console.error('daily-report error:', err);
    return res.status(500).json({ error: err.message });
  }
};
