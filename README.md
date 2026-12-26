# Quietly 2.1

Quietly is a personal, mobile-friendly PWA for daily planning, spiritual practice, mental resets and weekly reflection.

## Cost-conscious architecture

- **Vercel:** hosts the static PWA. The project uses a standard Vite build.
- **Supabase:** authentication and encrypted vault storage only. It syncs your private app data between devices.
- **Notifications:** browser-native local notifications. No Supabase Edge Function, Supabase Cron, VAPID keys, notification database tables, third-party push provider or paid scheduler is used.

Reminder schedules and task reminders are stored inside the encrypted vault, so settings sync between your devices. Each device independently checks those schedules while Quietly is running and has browser notification permission. Enable notifications separately on each device.

**Important limitation:** browser timers are not reliable after you fully close Quietly or the browser. A background tab or mobile operating system may pause the app to save battery. This free version therefore cannot guarantee a reminder when the app is closed or suspended. Reliable closed-app push notifications require a push sender/server or an external push service.

## 1. Reuse your existing Supabase project

You do not need another Supabase project. Keep your existing project URL, publishable/anon key, authentication user and encrypted vault passphrase.

For a new Supabase project only:

1. Create a project at <https://supabase.com/dashboard>.
2. In SQL Editor, run `supabase/schema.sql`.
3. In Authentication → Users, create your one user and disable public sign-ups.

For your existing project, if the previous Quietly version is already syncing and your encrypted vault exists, **do not drop, recreate or overwrite `quietly_vaults`**. This version continues to use that same table and existing account. You do not need to re-run SQL just to remove notification functionality.

### Optional cleanup of the previous notification setup

If you previously ran the old push-enabled schema or scheduler SQL, you can run `supabase/cleanup-old-push.sql` once in Supabase SQL Editor. It removes only Quietly's old push tables, function and named Cron job. It does not touch `quietly_vaults` or your encrypted vault data. If you never set up the old scheduler, you can skip this cleanup.

You can also delete the old `quietly-push` Edge Function from Supabase → Edge Functions if you deployed it previously. It is not called by this version.

## 2. Configure the local environment

Copy `.env.example` to `.env.local` and enter your existing project details:

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Use the publishable key (or legacy anon key), never a Supabase secret/service-role key in the browser.

Install and run locally:

```bash
npm install
npm run dev
```

## 3. Deploy to Vercel

1. Push this project to your private GitHub repository, or import the extracted folder through your normal Git workflow.
2. In <https://vercel.com/dashboard>, import the repository.
3. Use these build settings:
   - Framework: **Vite**
   - Install command: `npm install`
   - Build command: `npm run build`
   - Output directory: `dist`
4. In Vercel → Project → Settings → Environment Variables, add only:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy.
6. Open the HTTPS URL, sign in with your existing Supabase email/password, and unlock your existing vault with the same passphrase.

Do not configure `VITE_WEB_PUSH_PUBLIC_KEY`, VAPID secrets, Cron, Edge Functions or a notification provider. They are not part of this version.

## 4. Enable local browser notifications

1. Open Quietly on the device you want to receive reminders on.
2. Open Settings & reminders.
3. Choose **Enable on this device** and allow the browser permission.
4. Tap **Test this device** to confirm that the browser can display a notification.
5. Turn on **Deliver scheduled reminders** and choose your reminder times.
6. Create task reminders in Planner by setting a time and enabling “Remind me”.

Permission is device-specific. Repeat these steps on your computer and your phone. Your reminder schedules are encrypted with your vault and sync through Supabase; the actual reminder check runs locally on each device. If both devices are open at the due time, both may notify you.

### Install on a phone

**iPhone:** Open the deployment in Safari → Share → Add to Home Screen → Add. Open Quietly from its Home Screen icon, then enable notifications from Settings & reminders.

**Android:** Open the HTTPS deployment in Chrome → Install app (or Add to Home Screen). Open the installed app, then enable notifications.

## 5. How local reminders work

- The app checks reminder times every 15 seconds while it is running.
- Routine reminders respect configured quiet hours. Explicit task reminders are treated as intentional and may appear during quiet hours.
- A local per-browser history prevents the same reminder from repeating on every check.
- The service worker displays persistent browser notifications and handles notification clicks.
- No task titles, notes or reminder schedule metadata are sent to a notification service.

## Privacy and sync

- The browser encrypts your personal vault with AES-GCM before uploading it to Supabase.
- The vault passphrase is separate from the Supabase account password and is never sent to Supabase.
- The key is derived with PBKDF2-SHA256 (310,000 iterations). Use the same vault passphrase on each device.
- Supabase stores the encrypted vault only. It does not receive a separate notification schedule or push subscription from this app.
- A local encrypted cache supports offline use. Cloud changes are checked periodically and when the app regains focus.
- Cross-device vault sync is a single-snapshot, last-write-wins model. Avoid editing the same item on two devices at exactly the same time.
- Exported JSON backups are plaintext. Protect them carefully. The vault passphrase cannot be recovered.

## Scripts

- `npm run dev` — local Vite development server
- `npm run build` — production build
- `npm run preview` — preview the production build

## Limitations

- Local reminders require Quietly to be running. Browser/OS background throttling can delay or suppress reminders after the page is backgrounded, and reminders are not delivered when the app is fully closed.
- Browser notification permission must be granted separately on each device.
- The app's cloud sync is a last-write-wins encrypted snapshot, not field-level conflict resolution.
- Insights record your own observations; they do not diagnose conditions or establish that habits caused changes.
