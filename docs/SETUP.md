# Setting the site up (free)

About 15 minutes. You'll end up with the site live at `weekend-trip-finder.<your-name>.workers.dev`, open to anyone with the link, with live price searches behind a shared passcode.

Everything here is on free plans. Never paste API keys into chat, issues or code: they only go into Cloudflare's secret settings (step 3).

## 1. Make a Cloudflare account

1. Go to https://dash.cloudflare.com/sign-up and sign up (free plan).
2. Verify your email.

## 2. Put the site live from GitHub

1. In the Cloudflare dashboard, open **Workers & Pages** (left menu, under Compute).
2. Click **Create application**, then choose to **import a repository** (Connect to Git / Workers Builds).
3. Connect your GitHub account when asked, and allow access to **Joshua-S-H/weekend-trip-finder** only.
4. Settings:
   - **Project / Worker name:** `weekend-trip-finder`
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Deploy command:** leave the default, `npx wrangler deploy`
   - **Root directory:** leave blank
5. Click **Save and Deploy**. The first build takes a minute or two.
6. When it's done, open the `*.workers.dev` link it shows. You should see the map.

From now on, every push to `main` updates the site by itself.

## 3. Passcode and live prices

The site itself is open to anyone with the link. Live price searches (which use up the 250 free SerpApi searches a month) need a shared passcode, typed once per device and then remembered for a year.

If you turned on Cloudflare Access earlier, switch it off: **Workers & Pages → weekend-trip-finder → Access** (or Settings → Domains & Routes) → remove protection.

1. Sign up at https://serpapi.com/users/sign_up (free plan). Your **API key** is at https://serpapi.com/manage-api-key.
2. In Cloudflare: **Workers & Pages → weekend-trip-finder → Settings → Variables and Secrets → Add**, and add two **Secrets** (set **Type** to **Secret**, not Text: secrets stay put when a new version deploys):
   - `SERPAPI_KEY`: the SerpApi key
   - `SITE_PASSCODE`: one easy word to give friends (not case sensitive). Changing it later logs every device out.
3. Click **Deploy** if Cloudflare asks, then open the site, type the passcode in the Flights card and press **Get live prices for these dates**.

Limits built in: 225 live searches a month for everyone (25 kept spare), 15 a day per device, and any search a friend already ran in the last 12 hours is free. The shared cache lives in a Workers KV store that the first deploy creates automatically.

## 4. Make the repo public (for train and taxi times)

Train and taxi times come from Transitous, a free, open route planner that only serves open-source projects. Nothing secret is in the repo (keys live in Cloudflare), and it has an MIT licence.

1. On GitHub open **weekend-trip-finder → Settings → General**, scroll to **Danger Zone**, click **Change visibility → Make public**, and confirm.
2. Open the **Actions** tab, pick **Route times**, and click **Run workflow** to start straight away (it also runs by itself every night).

Each run works out times for 300 airports, nearest to the UK first, and commits them, which redeploys the site. All of Europe is done after the first couple of runs and the whole world in about 9 days. Until an airport is done, its taxi times show as estimates (≈) and it has no train time.

## Optional: your own domain

If you own a domain (or buy one, about £10 a year), add it under **Workers & Pages → weekend-trip-finder → Settings → Domains & Routes → Add → Custom domain**.

## If something goes wrong

- **Build fails:** open the failed build's log in Cloudflare and paste the error into the project chat.
- **Blank page:** check the build command is `npm run build` and that `wrangler.jsonc` is in the repo (it serves the `dist` folder).
- **Passcode box says live prices aren't switched on:** both secrets in step 3 need to be set.
- **Passcode or key keeps disappearing:** it was saved as Text. Delete it and add it again with Type **Secret**.
