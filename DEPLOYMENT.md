# LOCKD.IN — Production Deployment Guide (Vercel)

This guide explains how to deploy LOCKD.IN to Vercel for free with high performance and global edge delivery.

---

## 1. Preparing Your GitHub Repository

1. Initialize git in your project if not already done:
   ```bash
   git init
   git add .
   git commit -m "feat: complete LOCKD.IN production release"
   ```
2. Create a new private or public repository on [github.com](https://github.com).
3. Link and push your project:
   ```bash
   git remote add origin https://github.com/your-username/lockdin.git
   git branch -M main
   git push -u origin main
   ```

---

## 2. Deploying to Vercel

1. Go to [vercel.com](https://vercel.com) and log in with your GitHub account.
2. Click **"Add New..."** > **"Project"**.
3. Select your `lockdin` repository and click **Import**.
4. In **Environment Variables**, add the variables from your `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL`: `gemini-2.0-flash`
   - `NEXT_PUBLIC_APP_URL`: Your Vercel domain (e.g., `https://lockdin.vercel.app`)
5. Click **"Deploy"**.
6. Wait 60–90 seconds for the build to finish.

---

## 3. Post-Deployment Supabase Configuration

Once your Vercel deployment is live:

1. Copy your Vercel URL (e.g. `https://lockdin.vercel.app`).
2. Go to your Supabase Project: **Authentication** > **URL Configuration**.
3. Set **Site URL** to: `https://lockdin.vercel.app`
4. In **Redirect URLs**, add:
   - `https://lockdin.vercel.app/**`
   - `https://lockdin.vercel.app/auth/callback`
5. Click **Save**.

Your production deployment is now live and fully configured!

