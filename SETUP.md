# LOCKD.IN — Beginner Setup & Local Development Guide

Welcome to **LOCKD.IN** ("Your semester. Your study zone. Lock in.").

This guide will walk you through setting up and running LOCKD.IN on your computer from scratch, even if you are a beginner.

---

## 1. Prerequisites

Before starting, make sure you have:

- **Node.js**: Version 18.18 or higher (v20+ recommended). Check by opening a terminal and running:
  ```bash
  node -v
  npm -v
  ```
- **A Web Browser**: Google Chrome, Edge, Brave, or Firefox.
- **Git**: (Optional, for version control).

---

## 2. Quick Local Demo Run (Zero Configuration Required)

LOCKD.IN includes a built-in synthetic demonstration layer. You can immediately run and test the complete user experience, the 1v1 Battle Arena, the Notes Vault, and the Admin Control Center without setting up any cloud accounts first!

1. Open your terminal in the `lockdin` folder:
   ```bash
   cd "lockdin"
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Open your browser and navigate to:
   ```
   http://localhost:3000
   ```

4. Click **"Enter Study Zone"** or **"Launch Dashboard"**.
   - To test as a **Student**, sign in with the 1-click **"Demo Student"** button.
   - To test as an **Administrator**, sign in with the 1-click **"Demo Admin"** button.

---

## 3. Connecting Your Own Dedicated Supabase Project (Production Setup)

When you are ready to connect a real cloud PostgreSQL database with live Google OAuth:

### Step 3.1: Create a Free Supabase Project
1. Go to [supabase.com](https://supabase.com) and click **"Start your project"**.
2. Sign up or log in.
3. Click **"New Project"**.
4. Name your project: `lockdin-tapmi`
5. Set a strong Database Password and choose a region close to your users (e.g., `South Asia (Mumbai)`).
6. Click **"Create new project"**.

### Step 3.2: Apply Database Migrations & Seed Data
1. In your Supabase dashboard, go to the **SQL Editor** tab (left sidebar icon with `>_`).
2. Open each file from your `supabase/migrations/` directory in numerical order and run them:
   - `00001_core_schema.sql`
   - `00002_content_schema.sql`
   - `00003_doubt_schema.sql`
   - `00004_quiz_schema.sql`
   - `00005_battle_schema.sql`
   - `00006_gamification_schema.sql`
   - `00007_rls_policies.sql`
   - `00008_functions_triggers.sql`
3. Finally, paste and run `supabase/seed.sql` to populate the 5 BBA subjects and Accounting 1v1 questions.

### Step 3.3: Configure Google OAuth in Supabase
1. In Supabase, go to **Authentication** > **Providers** > **Google**.
2. Toggle Google to **Enabled**.
3. Create a Google Cloud Project at [console.cloud.google.com](https://console.cloud.google.com).
4. Create an **OAuth Client ID** (Web Application).
5. Copy the **Authorized Redirect URI** provided by Supabase into your Google Cloud console.
6. Copy your **Client ID** and **Client Secret** from Google Cloud into the Supabase Google Provider settings and click **Save**.

### Step 3.4: Set Your Environment Variables
In your `lockdin` folder, copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Fill in the values from your Supabase project settings (**Settings** > **API**):
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
```

---

## 4. Configuring Google Gemini AI Question Generation

1. Go to [aistudio.google.com](https://aistudio.google.com/apikey).
2. Click **"Create API Key"**.
3. Copy your key and add it to `.env.local`:
   ```env
   GEMINI_API_KEY=your-key-here
   GEMINI_MODEL=gemini-2.0-flash
   ```

*Note: If `GEMINI_API_KEY` is not provided, the platform functions normally, and the Admin Question Generator clearly indicates that AI integration is unconfigured rather than failing silently.*

---

## 5. Bootstrapping Your First Administrator

To promote your first authenticated user to Administrator:
1. Log in once via Google.
2. In Supabase **Authentication** > **Users**, copy your `User UID`.
3. In the Supabase SQL Editor, run:
   ```sql
   SELECT public.bootstrap_admin('PASTE_YOUR_USER_UID_HERE');
   ```
4. Refresh LOCKD.IN — you now have full access to `/admin`.

