/**
 * POST /api/day-entry
 * Called from the app when a buyer submits day data.
 * Reads email config from Firestore, sends notification to admins.
 */

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore }                  = require('firebase-admin/firestore');

// Initialize Firebase Admin once
if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId:    process.env.FIREBASE_PROJECT_ID,
      clientEmail:  process.env.FIREBASE_CLIENT_EMAIL,
      privateKey:   process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  });
}

const db      = getFirestore();
const RESEND  = 'https://api.resend.com/emails';
const fmt$    = n => '$' + Math.round(n || 0).toLocaleString();
const closePct = (p, c) => c > 0 ? ((p / c) * 100).toFixed(1) + '%' : '—';

async function sendViaResend(to, subject, html) {
  const cfg  = await getEmailConfig();
  const resp = await fetch(RESEND, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      from: `${cfg.fromName || 'Jewelry Buyer Portal'} <${cfg.fromEmail}>`,
      to:   Array.isArray(to) ? to : [to],
      subject,
      html,
    }),
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Resend error: ${err}`);
  }
  return resp.json();
}

async function getEmailConfig() {
  const snap = await db.doc('settings/email').get();
  if (!snap.exists) throw new Error('Email not configured. Go to Admin Panel → Email Settings.');
  return snap.data();
}

function emailWrap(title, subtitle, body) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:system-ui,sans-serif;background:#f5f0e8;margin:0;padding:20px">
<div style="max-width:620px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.10)">
  <div style="background:#2D3B2D;padding:22px 28px">
    <div style="color:#7EC8A0;font-size:18px">◆</div>
    <div style="color:#fff;font-size:19px;font-weight:900;margin-top:4px">Estate Jewelry Buyer Portal</div>
    <div style="color:rgba(255,255,255,.4);font-size:12px;margin-top:2px">bebllp.com</div>
  </div>
  <div style="padding:24px 28px">
    <h2 style="margin:0 0 4px;font-size:20px;color:#1D1D1B">${title}</h2>
    <div style="font-size:13px;color:#737368;margin-bottom:20px">${subtitle}</div>
    ${body}
  </div>
  <div style="padding:14px 28px;background:#f5f0e8;font-size:11px;color:#9E9E92;text-align:center">
    Estate Jewelry Buyer Portal · bebllp.com · Automated notification
  </div>
</div>
</body></html>`;
}

function dayBlock(day) {
  const spend = (day.dollars10 || 0) + (day.dollars5 || 0);
  const comm  = (day.dollars10 || 0) * .10 + (day.dollars5 || 0) * .05;
  const srcs  = day.sources || {};
  const row   = (l, v, s) =>
    `<tr${s ? ' style="background:#faf7f2"' : ''}><td style="padding:7px 14px;color:#737368;width:55%">${l}</td><td style="padding:7px 14px;font-weight:700">${v}</td></tr>`;
  return `
<div style="font-weight:900;font-size:14px;color:#1D1D1B;margin-bottom:8px">Day ${day.day} — ${day.enteredByName || 'Unknown'}</div>
<table style="width:100%;border-collapse:collapse;margin-bottom:16px;border:1px solid #e8e1d5">
  ${row('Customers Seen', day.customers || 0)}
  ${row('Purchases Made', day.purchases || 0, true)}
  ${row('Close Rate', closePct(day.purchases, day.customers))}
  ${row('Total Spend', fmt$(spend), true)}
  ${row('Commission @ 10%', fmt$((day.dollars10 || 0) * .10))}
  ${row('Commission @ 5%', fmt$((day.dollars5 || 0) * .05), true)}
  ${row('Total Commission', fmt$(comm))}
</table>
<table style="width:100%;border-collapse:collapse;margin-bottom:20px;border:1px solid #e8e1d5">
  ${['VDP','Store Postcard','Social Media','Word of Mouth','Other'].map((s, i) =>
    `<tr${i % 2 ? '' : ' style="background:#faf7f2"'}><td style="padding:6px 14px;color:#737368">${s}</td><td style="padding:6px 14px;font-weight:700">${srcs[s] || 0}</td></tr>`
  ).join('')}
</table>`;
}

function summaryBlock(t) {
  return `
<div style="background:#e8f4ee;border-radius:8px;padding:18px 20px;margin-top:16px">
  <div style="font-weight:900;font-size:16px;color:#155234;margin-bottom:12px">3-Day Event Summary</div>
  <table style="width:100%">
    <tr><td style="padding:4px 0;color:#737368">Total Customers</td><td style="font-weight:700;text-align:right">${t.customers}</td></tr>
    <tr><td style="padding:4px 0;color:#737368">Total Purchases</td><td style="font-weight:700;text-align:right">${t.purchases}</td></tr>
    <tr><td style="padding:4px 0;color:#737368">Overall Close Rate</td><td style="font-weight:700;text-align:right;color:#1D6B44">${closePct(t.purchases, t.customers)}</td></tr>
    <tr><td style="padding:4px 0;color:#737368">Total Spend</td><td style="font-weight:700;text-align:right">${fmt$(t.spend)}</td></tr>
    <tr><td style="padding:4px 0;color:#737368">Total Commission</td><td style="font-weight:900;text-align:right;font-size:17px;color:#1D6B44">${fmt$(t.commission)}</td></tr>
  </table>
</div>`;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { eventId, day } = req.body;
    if (!eventId || !day) return res.status(400).json({ error: 'eventId and day required' });

    const [evSnap, daysSnap] = await Promise.all([
      db.doc(`events/${eventId}`).get(),
      db.collection(`events/${eventId}/days`).get(),
    ]);
    if (!evSnap.exists) return res.status(404).json({ error: 'Event not found' });

    const ev      = evSnap.data();
    const days    = daysSnap.docs.map(d => d.data()).sort((a, b) => a.day - b.day);
    const thisDay = days.find(d => d.day === day);
    if (!thisDay) return res.status(404).json({ error: 'Day not found' });

    const storeSnap = await db.doc(`stores/${ev.storeId}`).get();
    const store = storeSnap.exists
      ? storeSnap.data()
      : { name: ev.storeName || 'Unknown', city: '', state: '' };

    const admSnap  = await db.collection('users')
      .where('role', '==', 'admin')
      .where('notify', '==', true)
      .where('active', '==', true)
      .get();
    const toEmails = admSnap.docs.map(d => d.data().email).filter(Boolean);
    if (!toEmails.length) return res.status(200).json({ sent: 0, reason: 'No admins with notifications on' });

    const isDay3 = day === 3 && days.length === 3;
    let subject, bodyHtml;

    if (isDay3) {
      const totals = days.reduce((t, d) => ({
        customers:  t.customers  + (d.customers  || 0),
        purchases:  t.purchases  + (d.purchases  || 0),
        spend:      t.spend      + (d.dollars10  || 0) + (d.dollars5 || 0),
        commission: t.commission + (d.dollars10  || 0) * .10 + (d.dollars5 || 0) * .05,
      }), { customers: 0, purchases: 0, spend: 0, commission: 0 });
      subject  = `[3-Day Complete] ${store.name} — ${ev.startDate} — ${fmt$(totals.spend)}`;
      bodyHtml = days.map(d => dayBlock(d)).join('<hr style="border:none;border-top:1px solid #e8e1d5;margin:16px 0">') + summaryBlock(totals);
    } else {
      subject  = `[Day ${day}] ${store.name} — ${ev.startDate} — ${fmt$((thisDay.dollars10 || 0) + (thisDay.dollars5 || 0))}`;
      bodyHtml = dayBlock(thisDay);
    }

    await sendViaResend(
      toEmails,
      subject,
      emailWrap(isDay3 ? '3-Day Event Complete — Full Summary' : `Day ${day} Report`, `${store.name} · ${store.city}, ${store.state} · ${ev.startDate}`, bodyHtml)
    );

    await db.collection('notifications').add({
      type: isDay3 ? 'day3-summary' : 'day-entry',
      eventId, day, storeName: store.name,
      sentTo: toEmails,
      sentAt: new Date().toISOString(),
    });

    return res.status(200).json({ sent: toEmails.length });

  } catch (err) {
    console.error('day-entry error:', err);
    return res.status(500).json({ error: err.message });
  }
};
