/**
 * POST /api/test-email
 * Called from Admin Panel → Email Settings → "Send Test Email"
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

const db = getFirestore();

async function getEmailConfig() {
  const snap = await db.doc('settings/email').get();
  if (!snap.exists) throw new Error('Email not configured. Go to Admin Panel → Email Settings.');
  return snap.data();
}

async function sendViaResend(cfg, to, subject, html) {
  const resp = await fetch('https://api.resend.com/emails', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      from: `${cfg.fromName || 'Jewelry Buyer Portal'} <${cfg.fromEmail}>`,
      to:   Array.isArray(to) ? to : [to],
      subject,
      html,
    }),
  });
  if (!resp.ok) throw new Error(`Resend error: ${await resp.text()}`);
  return resp.json();
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { to } = req.body;
    if (!to) return res.status(400).json({ error: 'to email required' });

    const cfg = await getEmailConfig();

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:system-ui,sans-serif;background:#f5f0e8;margin:0;padding:20px">
<div style="max-width:580px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.10)">
  <div style="background:#2D3B2D;padding:22px 28px">
    <div style="color:#7EC8A0;font-size:18px">◆</div>
    <div style="color:#fff;font-size:19px;font-weight:900;margin-top:4px">Estate Jewelry Buyer Portal</div>
    <div style="color:rgba(255,255,255,.4);font-size:12px;margin-top:2px">bebllp.com</div>
  </div>
  <div style="padding:32px 28px;text-align:center">
    <div style="font-size:48px;margin-bottom:12px">✓</div>
    <h2 style="margin:0 0 8px;font-size:22px;color:#1D1D1B">Email is working!</h2>
    <p style="color:#737368;font-size:14px;margin:0 0 24px">Your email settings are configured correctly.<br>Day reports, event summaries, and daily morning reports will now be delivered.</p>
    <div style="background:#e8f4ee;border-radius:8px;padding:16px;text-align:left">
      <div style="font-size:13px;color:#155234;line-height:2">
        📧 <strong>Day report</strong> — sent when a buyer submits day data<br>
        📧 <strong>Day 3 summary</strong> — includes full 3-day totals<br>
        📧 <strong>Daily morning report</strong> — sent at 7am with all active events
      </div>
    </div>
  </div>
  <div style="padding:14px 28px;background:#f5f0e8;font-size:11px;color:#9E9E92;text-align:center">
    Estate Jewelry Buyer Portal · bebllp.com
  </div>
</div>
</body></html>`;

    await sendViaResend(cfg, to, '✓ Test — Jewelry Portal Email is Working', html);
    return res.status(200).json({ sent: true, to });

  } catch (err) {
    console.error('test-email error:', err);
    return res.status(500).json({ error: err.message });
  }
};
