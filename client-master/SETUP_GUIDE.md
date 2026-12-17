# Setup guide (online mode) – for beginners

Total time: about 15 minutes. You need: a computer, Chrome or Edge, and your email.

## Step 1 – Create a free Supabase account and project
1. Open **https://supabase.com** and click **Start your project**.
2. Sign up (with GitHub or with your email).
3. Click **New project**.
   - Name: `shah-investments`
   - Database password: click **Generate a password**, then save it somewhere safe.
   - Region: **South Asia (Mumbai)**
   - Click **Create new project** and wait 1–2 minutes.

✅ Check: you see your project's home page.

## Step 2 – Create the database tables
1. In the left menu click **SQL Editor**, then **New query**.
2. Open `supabase/setup.sql`, copy everything, paste it into the editor.
3. On the **last line**, replace `your-email@example.com` with the email you will log in with.
4. Click **Run**.

✅ Check: it says **Success. No rows returned**.

## Step 3 – Create your login
1. Left menu: **Authentication** > **Users** > **Add user** > **Create new user**.
2. Enter the same email as Step 2 and a strong password. Tick **Auto Confirm User**. Click **Create user**.
3. Left menu: **Authentication** > **Sign In / Providers**. Turn **off** "Allow new users to sign up". Click **Save**.

✅ Check: your email is listed under Users.

## Step 4 – Copy two values and send them to Claude
1. Left menu: **Project Settings** (gear) > **API Keys** (or **Data API**).
2. Copy the **Project URL** (looks like `https://abcd1234.supabase.co`).
3. Copy the **anon public** key or the **publishable** key (starts with `eyJ` or `sb_publishable_`).
   Never share the **service_role / secret** key.
4. Send both to Claude. Claude puts them in `src/config.js` and gives you the final file.

## Step 5 – Open the software
1. Double-click `Shah_Investments_Client_Master.html` (open it with Chrome or Edge).
2. Sign in with the email and password from Step 3.
3. To try it with sample data: **Backup & Settings** > **Load sample data**. Erase it before adding real clients.

## Adding an RM / staff member later
1. Supabase > **SQL Editor** > run: `insert into staff (email, full_name) values ('rm@example.com', 'RM Name');`
2. **Authentication** > **Users** > **Add user** with that email.
