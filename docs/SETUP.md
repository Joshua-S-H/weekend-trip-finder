# Setting the site up (free)

About 15 minutes. You'll end up with the site live at `weekend-trip-finder.<your-name>.workers.dev`, behind a login so only you and friends can use it.

Everything here is on free plans. Never paste API keys into chat, issues or code: they only go into Cloudflare's secret settings (step 4).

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

## 3. Lock it so only friends can get in (Cloudflare Access)

1. Turn on Zero Trust: in the dashboard open **Zero Trust**, pick a team name (anything), and choose the **Free** plan (up to 50 people). It may ask for a card for verification; the free plan isn't charged.
2. Back in **Workers & Pages**, open **weekend-trip-finder**, go to the **Access** tab (or Settings, Domains & Routes), and click **Protect this Worker behind Access**.
3. Choose **All traffic**, pick the **Cloudflare account** policy for now, and click **Apply Access**.
4. To let friends in: go to **Zero Trust → Access → Applications**, open the new weekend-trip-finder app, edit its policy, and add an **Include → Emails** rule with your address and your friends' addresses.
5. Test in a private browser window: the site should ask for an email, send a one-time code, then let you in.

## 4. SerpApi (live flight prices), when we get to that step

1. Sign up at https://serpapi.com/users/sign_up (free plan, 250 searches a month).
2. Verify your email. Your **API key** is on the dashboard at https://serpapi.com/manage-api-key.
3. In Cloudflare: **Workers & Pages → weekend-trip-finder → Settings → Variables and Secrets → Add**. Type **Secret**, name `SERPAPI_KEY`, paste the key, save.
4. Tell Claude it's done (don't send the key). The live-price code reads it from there.

## Optional: your own domain

If you own a domain (or buy one, about £10 a year), add it under **Workers & Pages → weekend-trip-finder → Settings → Domains & Routes → Add → Custom domain**. Access covers it automatically.

## If something goes wrong

- **Build fails:** open the failed build's log in Cloudflare and paste the error into the project chat.
- **Blank page:** check the build command is `npm run build` and that `wrangler.jsonc` is in the repo (it serves the `dist` folder).
- **Can't find the Access tab:** Zero Trust needs to be turned on first (step 3.1).
