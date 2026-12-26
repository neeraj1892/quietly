# Quietly — private personal dashboard

Quietly is a single-user, installable Progressive Web App for daily planning, spiritual practice, wellbeing check-ins and journaling. It can sync between your computer and phone through a private Supabase project.

## Privacy and sync model

- The app has no public sign-up screen. Create your one account manually in Supabase Authentication → Users.
- The browser signs in with your email and password.
- Your entries are encrypted in the browser with AES-GCM before upload. The vault passphrase is separate from your account password and is never sent to Supabase.
- The encryption key is derived with PBKDF2-SHA256 (310,000 iterations). The vault passphrase is required on each new device/browser.
- Supabase stores only the encrypted vault and a timestamp. Row Level Security restricts access to the authenticated account's own row.
- An encrypted local copy is kept in browser storage for offline use. Sync resumes when the device reconnects.
- The app checks for updates from another device every 12 seconds and when the app regains focus.

**Important:** The vault passphrase cannot be reset or recovered. Keep it in a trusted password manager. If it is lost, the cloud copy cannot be decrypted. Exported JSON backups are plaintext; protect them accordingly. This is client-side encryption, but it does not protect an already-unlocked device from someone who can use that browser session.

## 1. Create your private Supabase project

1. Create a project at https://supabase.com/dashboard.
2. In the project, open **SQL Editor** and run the contents of `supabase/schema.sql`.
3. Open **Authentication → Users** and add your own email/password user. Confirm the user if the dashboard offers that option.
4. In **Authentication** settings, turn off public sign-ups / new user registrations. Only keep the account you created.
5. Open **Project Settings → API** (or the API Keys page) and copy the Project URL and the publishable key (or legacy anon key). Never use a `service_role` or secret key in this frontend app.

## 2. Configure locally

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Then run:

```bash
npm install
npm run dev
```

Open the local URL shown by Vite. Sign in with your Supabase account. On the first device, choose a vault passphrase of at least 10 characters. On your phone and every additional browser, sign in with the same account and enter the same vault passphrase.

## 3. Deploy to Vercel

1. Push this project to a private GitHub repository and import that repository into Vercel, or deploy from the project folder using the Vercel CLI.
2. In Vercel → Project → **Settings → Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Add them to Production and Preview as needed, then redeploy.
4. Open the deployed HTTPS URL on your computer and sign in. Create the vault passphrase if this is the first device.
5. Open the same URL on your phone, sign in, and unlock with the same vault passphrase.

Do not commit `.env.local` to GitHub. The `.gitignore` already excludes it. Do not place a Supabase `service_role` key in Vercel environment variables for this frontend app; the publishable/anon key is used with the RLS policies.

## 4. Install on your phone

- **iPhone:** Open the deployed site in Safari → Share → Add to Home Screen.
- **Android:** Open the deployed site in Chrome → browser menu → Install app / Add to Home screen.

The service worker caches the app shell for reopening; your encrypted local copy remains available offline after the vault has been unlocked on that device. Cloud changes sync once connectivity returns.

## Sync behaviour

Each change is encrypted and saved locally after a short pause, then uploaded to the vault. Other devices check for cloud changes approximately every 12 seconds and when brought to the foreground. The app uses a single-vault, last-write-wins model for simultaneous edits. Avoid editing the same daily entry on two devices at the exact same time; the most recently saved full snapshot will win.

## Scripts

- `npm run dev` — local development server
- `npm run build` — production build
- `npm run preview` — preview the production build
