# Pocket Arcade V5 — online setup

The website and extension work without a server for local games, coins, cosmetics and Spotify embeds. The optional online hub adds anonymous, browser-bound player profiles and owner-issued gifts. It is **not** real-time multiplayer, shared gameplay progress, or a secure cloud economy. Local game coins are not server-authoritative. Gifts are applied once per gift ID to the local wallet; the same profile is not intended to be copied between browsers. The online hub has no chat, public profile directory, real names, email collection or player-to-player trading.

## Configure online mode

1. With a parent/guardian if required by the service, create a Supabase project at https://supabase.com/dashboard. Review its terms, usage limits and privacy settings. Do not publish personal information.
2. In Authentication settings, enable anonymous sign-ins. Keep this to a small trusted group; enable appropriate abuse protections and rate limits before sharing publicly. This simple client does not implement CAPTCHA; if CAPTCHA is required, sign-in will fail until a suitable integration is added.
3. Open the SQL Editor. Paste and run the contents of `backend/setup.sql`. The tables have RLS enabled and no direct client access; the server functions check the signed-in identity and admin role. Run this SQL only in a project you control.
4. Open `online-config.js`. Insert the project URL (e.g. `https://YOURPROJECT.supabase.co`) and the public publishable key or legacy anon key. Never use a secret/service-role key or password. Save the file and deploy it with the rest of the website. For the extension, edit the same file before loading/reloading the unpacked extension.
5. Open Online > Create online profile. Copy your own player code. Keep the browser data to retain the anonymous profile. A profile cannot currently be recovered if its session data is lost.
6. Back in your private Supabase SQL Editor, grant your own profile admin access. Replace the example UUID with **your own copied player code** and run:

```sql
update public.arcade_profiles
set admin = true
where code = '00000000-0000-0000-0000-000000000000'::uuid;
```

Check that exactly one row was updated. Never grant admin to an unknown player. This statement belongs in the private SQL Editor, not in GitHub, not in the browser console.

7. Return to the Online hub and click Refresh gifts. The Administrator panel should appear. A friend creates their own profile and gives you their player code. Enter that code, select coins or a cosmetic, then send. They open Online and click Refresh gifts to receive it. Sending a gift is not a real-money transaction.
8. To revoke admin access, run the same SQL with `set admin = false` for the relevant code. To disable online mode in the app, remove the config values. Disable anonymous sign-ins in Supabase if you want to stop new profiles.

## Limitations

Online mode requires your own configured backend, which has not been deployed or tested against a live project. Test with two separate browser profiles before sharing. Admin authority lives in the server database, but local gameplay rewards and purchases remain editable by the player; they are not competitive or financially valuable. Do not treat them as real money. The browser session is stored locally. Use a trusted repository and do not install untrusted scripts on the same site. The Spotify embed is loaded only after the user enters a supported Spotify link; Spotify controls playback and availability. Some browsers or users may get previews instead of full playback; the full-tab extension view is recommended for music.
