# Estate Jewelry Buyer Portal — Vercel Deployment

## Project Structure

```
jewelry-vercel/
├── public/
│   └── index.html          ← Your full app
├── api/
│   ├── day-entry.js        ← Email notification when buyer submits day
│   ├── test-email.js       ← Test email from admin panel
│   └── daily-report.js     ← Morning report (runs via Vercel Cron)
├── package.json
├── vercel.json             ← Vercel config + cron schedule
├── .env.example            ← Environment variable template
└── .gitignore
```

---

## Deploy in 5 Steps

### Step 1 — Push to GitHub

Create a new GitHub repo called `jewelry-portal` and push this folder:

```bash
cd jewelry-vercel
git init
git add .
git commit -m "Initial deploy"
git branch -M main
git remote add origin https://github.com/YOURUSERNAME/jewelry-portal.git
git push -u origin main
```

### Step 2 — Connect to Vercel

1. Go to **vercel.com** and sign in
2. Click **Add New Project**
3. Select your `jewelry-portal` GitHub repo
4. Click **Deploy** — Vercel auto-detects everything

### Step 3 — Get Firebase Service Account Key

This lets your Vercel API routes talk to Firestore securely.

1. Go to **console.firebase.google.com**
2. Select your project `jewelry-buyer-portal-56b2f`
3. Click the gear icon → **Project Settings**
4. Click **Service Accounts** tab
5. Click **Generate New Private Key**
6. Click **Generate Key** — a JSON file downloads
7. Open that JSON file — you need 3 values from it:
   - `project_id`
   - `client_email`
   - `private_key`

### Step 4 — Add Environment Variables in Vercel

1. In Vercel → your project → **Settings** → **Environment Variables**
2. Add these one at a time:

| Name | Value |
|---|---|
| `FIREBASE_PROJECT_ID` | `jewelry-buyer-portal-56b2f` |
| `FIREBASE_CLIENT_EMAIL` | the `client_email` from your JSON file |
| `FIREBASE_PRIVATE_KEY` | the entire `private_key` from your JSON file (including `-----BEGIN...`) |
| `CRON_SECRET` | any random string you make up (e.g. `mysecret123abc`) |

3. Click **Save** after each one
4. Go to **Deployments** → click the 3 dots on your latest deploy → **Redeploy**

### Step 5 — Add Custom Domain (optional)

1. Vercel → your project → **Settings** → **Domains**
2. Type `portal.bebllp.com`
3. Vercel gives you a DNS record to add at your domain registrar
4. Add it — SSL provisions automatically within minutes

---

## After Deployment

### Set Up Email

1. Sign in to your portal at `your-project.vercel.app`
2. Go to **Admin Panel → Email Settings**
3. Select **Resend** as provider
4. Paste your Resend API key: `re_cTgwb6D9_JnQX8gZUyNgMBTtah2tCMywW`
5. Enter sending email and name
6. Click **Save Settings**
7. Click **Send Test Email to Me** — check your inbox

### Set Up First Admin Users

1. Go to **console.firebase.google.com** → Firestore
2. Create a `users` collection
3. Add a document for Max:
   ```
   Document ID: (auto — update after first sign-in)
   name: Max Goldberg
   email: max@bebllp.com
   role: admin
   active: true
   notify: true
   phone: +1xxxxxxxxxx
   ```
4. Repeat for Joe

### Daily Report Schedule

The daily report runs automatically at **7am Eastern** every day.
This is configured in `vercel.json`:
```json
"schedule": "0 12 * * *"   ← 12:00 UTC = 7am Eastern
```

---

## Making Changes

Edit any file → push to GitHub → Vercel auto-deploys in ~30 seconds:

```bash
git add .
git commit -m "Your change description"
git push
```

---

## Troubleshooting

**App loads but data doesn't show**
→ Check Firestore security rules allow your domain

**Emails not sending**
→ Go to Admin Panel → Email Settings → Send Test Email
→ Check Vercel logs: vercel.com → project → Logs

**Daily report not arriving**
→ Check Vercel Cron: vercel.com → project → Settings → Cron Jobs
→ Make sure CRON_SECRET env var is set

**"Email not configured" error**
→ Go to Admin Panel → Email Settings and save your Resend API key
