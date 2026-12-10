# University LMS (Practice) — self-hosted server

A small Node.js server with its own data file, serving the LMS website as its
frontend. Data (accounts, grades, branding) is stored on the server, so it's
the same for everyone who opens the site, from any device.

## Run it on your own computer

Requires Node.js 18 or newer (download from nodejs.org).

```
cd lms-server
npm install
npm start
```

Open http://localhost:3000 in a browser.

Default accounts (created automatically the first time it runs):
- Admin: `2026me64@uet.edu.pk` / `dar@01*A`
- Demo student: `ali@uni.edu` / `student123`

All data is saved in `data.json` next to `server.js`. Back that file up if
you care about keeping the data.

## Put it on the internet (free options)

### Render.com (easiest)
1. Create a free account at render.com.
2. Put this folder in a GitHub repository (or use Render's "upload" option
   if offered).
3. New → Web Service → connect the repo.
4. Build command: `npm install`. Start command: `npm start`.
5. Render gives you a public `https://...onrender.com` address automatically,
   with HTTPS included.

Note: Render's free tier can restart your service after it's been idle, and
a restart clears any files that weren't part of your original upload —
`data.json` created while running will be reset on restart on some free
plans. For data that must survive restarts reliably, add a persistent disk
(Render offers small paid disks) or use Railway.app, which has an easier
free persistent volume.

### Railway.app
Same idea: connect the repo, it detects `npm start` automatically, and you
can attach a persistent volume mounted at the project folder so `data.json`
survives restarts and redeploys.

### Your own server / VPS
Copy this folder to the server, run `npm install` once, then keep it running
with a process manager such as `pm2`:
```
npm install -g pm2
pm2 start server.js --name lms
pm2 save
```
Put it behind a reverse proxy (nginx or Caddy) for a real domain and HTTPS.

## Important notes

- This is a practice/demo tool, not a production system. Passwords are
  hashed, but there's no email verification, rate limiting, or account
  recovery beyond the admin resetting a student's password.
- Always run it behind HTTPS once it's reachable from outside your own
  computer — otherwise passwords travel in plain text over the network.
- The footer keeps a small note that this is a practice portal, not an
  official UET Lahore system. Please don't remove that note or use it to
  collect real students' real university passwords.
- "Reset demo data" on the University page wipes everything back to the two
  starter accounts. Use it only when you mean to.
