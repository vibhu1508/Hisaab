<div align="center">

<img src="public/logo.svg" width="96" alt="Hisaab logo: a pixel-art rupee coin sliced in two">

# Hisaab

**Split trip money, fair and square.**

A trip expense splitter in ₹, with a black and white pixel-art look. Works offline. Runs in the browser and as an Android app.

[**Open the app**](https://hisaab-split.vercel.app) · [**Get the Android APK**](https://hisaab-split.vercel.app/hisaab.apk) · [**Watch with sound**](docs/hisaab.mp4)

<br>

<a href="docs/hisaab.mp4"><img src="docs/hisaab.webp" width="800" alt="A 53-second tour of Hisaab: opening the app, creating a trip, adding and splitting expenses, working offline, analytics and settling up"></a>

<sub>The full 53-second film, silent here. <a href="docs/hisaab.mp4"><b>▶ Play it with voiceover and music</b></a></sub>

</div>

## Screens

| Every expense | Add one | Where it went | Settle up |
| :---: | :---: | :---: | :---: |
| <img src="docs/trip.jpg" width="200" alt="Trip screen with the total, your share, what you owe and the expense list"> | <img src="docs/add.jpg" width="200" alt="Add expense sheet with Taxi picked automatically for Cab to Rohtang"> | <img src="docs/analytics.jpg" width="200" alt="Day by day spending chart, coloured by type"> | <img src="docs/settle.jpg" width="200" alt="Balances per person and the payments that settle them"> |

## What it does

**Start a trip**
- Name it, pick a cover, share one invite link. Friends join with just a name.
- Link a Google account to open your trips on any phone.
- A trip named after a place gets a photo of it behind the header.

**Log an expense**
- Type "Cab to Rohtang" and the Taxi category picks itself.
- Split equally, by percentage or in exact rupees, between everyone or only some of you.
- Several people paid one bill? Enter what each put in.
- Mark bus, train and flight tickets as going, return or both ways. Add a note or an earlier date.

**No network? Keep going**
- Expenses added offline show up at once and sync when you are back online.
- Friends get a notification when someone adds an expense.

**See where it went**
- Spending by type, by day and by person, for the whole trip or just you.
- Understands English, Hinglish and common Hindi names, such as "chai", "khana" and "कपड़े".

**Settle up**
- Hisaab works out who pays whom. Tap **Mark paid** and the balances update.

## How it is built

| Part | Made with |
| --- | --- |
| App | React 19, Vite, Framer Motion, Lucide icons |
| API | One Vercel function, [`api/rpc.js`](api/rpc.js) |
| Database | Neon Postgres |
| Sign-in | A name, or Google through Neon Auth |
| Offline and alerts | Service worker, IndexedDB queue ([`public/q.js`](public/q.js)), Web Push |
| Android | Trusted Web Activity in [`android/`](android) |

Money is stored as whole paise, so splits always add up to the exact total.

## Run it yourself

You need Node 22+, the [Vercel CLI](https://vercel.com/docs/cli) and a [Neon](https://neon.tech) database.

```bash
npm install
```

Put these in `.env.local`:

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL` | Everything. Tables are created on the first request. |
| `NEON_AUTH_BASE_URL` | Google sign-in |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Notifications. Make a pair with `npx web-push generate-vapid-keys`. |

```bash
npx vercel dev
```

`npm run dev` starts the interface alone, without the API.

Run the tests:

```bash
node src/split.test.js && node src/stats.test.js
```

## Credits

The film shows the real app with made-up demo data. The trip photo is [Manali City](https://commons.wikimedia.org/wiki/File:Manali_City.jpg) by Neerajsinghazm, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0), shown cropped and in black and white. The voice is AI-generated with [Chatterbox](https://github.com/resemble-ai/chatterbox). Sound effects are from [Pixabay](https://pixabay.com/sound-effects/).
