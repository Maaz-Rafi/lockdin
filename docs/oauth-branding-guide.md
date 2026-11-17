# Official Google & Supabase OAuth Branding Guide (`tapmi_lockd.in`)

> **Status:** Documentation only — no OAuth credentials, DNS records, or domain purchases have been modified.

When students click **Continue with Google**, Google displays the **redirect URI host** (`<project-ref>.supabase.co`) unless both the **Google Cloud OAuth Consent Screen** and a **Supabase Custom Domain** are configured.

---

## Why `<project-ref>.supabase.co` Appears Today

Supabase Auth initiates the OAuth callback at `https://<project-ref>.supabase.co/auth/v1/callback`. Google's sign-in screen shows:
1. The **App name** configured in Google Cloud Console → OAuth Consent Screen (e.g., `tapmi_lockd.in`).
2. The **host domain** of the authorized redirect URI (`hlhjukqalaprooxxqqje.supabase.co` on staging or `cbspfkhtjigovxjhfrst.supabase.co` on Production) — unless Supabase is served behind a custom domain (such as `auth.<your-domain>`).

---

## Step 1 — Update Google Cloud OAuth Consent Screen Branding (Free, No Domain Purchase Required)

1. Open [Google Cloud Console → Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding) in the project owning the OAuth client.
2. Set **App name** to `tapmi_lockd.in`.
3. Upload the official app logo (optional; note that adding a logo triggers Google's OAuth branding verification review for public/external apps).
4. Set **User support email** and **Developer contact email** to the approved administrator email.
5. Under **App domain**:
   - **Application home page:** `https://<approved-production-host>`
   - **Privacy policy link:** `https://<approved-production-host>/privacy` (publish before requesting Google verification)
   - **Terms of service link:** `https://<approved-production-host>/terms` (optional, recommended for paid subscriptions)
6. Add the approved application domain under **Authorized domains**.
7. Save changes. *(This updates the display name on the consent screen immediately, while the domain line remains `<project-ref>.supabase.co` until Step 2 is completed.)*

---

## Step 2 — Replace the Displayed `*.supabase.co` Domain (Requires Custom Domain + Supabase Custom Domains Add-on)

To make Google display `Continue to tapmi_lockd.in` with your own domain (e.g., `auth.<your-domain>`) instead of `<project-ref>.supabase.co`:

1. **Prerequisites (require explicit owner approval before purchase):**
   - An owned custom domain (e.g., `lockd.in` or `tapmilockd.in`).
   - A Supabase **Pro** plan plus the **Custom Domains** add-on (currently paid add-on on Supabase Pro).
2. **Configure Supabase Custom Domain** ([Supabase Custom Domains docs](https://supabase.com/docs/guides/platform/custom-domains)):
   - Choose a dedicated subdomain such as `auth.<your-domain>`.
   - Create the DNS `CNAME` and verification `TXT` records provided by Supabase.
   - Verify and activate the custom domain in Supabase Dashboard → Project Settings → Custom Domains.
3. **Update Google Cloud OAuth Client:**
   - In Google Cloud Console → Credentials → OAuth 2.0 Client ID → **Authorized redirect URIs**, add:
     `https://auth.<your-domain>/auth/v1/callback`
   - Keep `https://<project-ref>.supabase.co/auth/v1/callback` temporarily during cutover, then remove it once verified.
   - Ensure `<your-domain>` is verified in Google Search Console and listed under **Authorized domains** on the OAuth Consent Screen.
4. **Update Application & Supabase Auth URLs:**
   - Set `NEXT_PUBLIC_SUPABASE_URL` in the target hosting environment to `https://auth.<your-domain>`.
   - Update `scripts/check-preview-database.mjs` and `src/lib/ai/provider.ts` allowlisted URLs for the approved environment before deploying.
   - In Supabase Dashboard → Authentication → URL Configuration, verify **Site URL** is `https://<approved-host>` and **Redirect URLs** include `https://<approved-host>/auth/callback` and `https://<approved-host>/auth/callback?next=/admin`.
5. **Complete Google OAuth App Verification** (if the app is External and serves general student accounts outside a single Google Workspace org):
   - Only non-sensitive scopes (`openid`, `email`, `profile`) are requested by `tapmi_lockd.in`, which keeps Google verification streamlined once the domain, privacy policy, and branding match.

---

## Important Safeguards
- Keep **staging** (`hlhjukqalaprooxxqqje`) and **Production** (`cbspfkhtjigovxjhfrst`) OAuth clients and redirect URLs strictly separated.
- Never commit OAuth client secrets or Supabase service-role keys to Git.
