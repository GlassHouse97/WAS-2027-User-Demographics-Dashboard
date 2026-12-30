# Host both dashboards on one Cloudflare Worker

The same HTTPS address serves the public dashboard at `/` and the organizer sign-in at `/admin`. The Worker checks the organizer session before serving private data. It needs no database, KV namespace or Python runtime.

**Before publishing**, review the public summary for small groups that might identify people. Never serve the repository itself. Anyone can download files in `public/`. Keep sheet links, ticket exports, credentials and organizer data out of that directory and Git.

## Test Cloudflare locally

Use Node.js 24 and run these commands from the repository root in PowerShell.

```powershell
npm ci
npm test
npm run check:worker
npm run dev
```

The [Wrangler dry run](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) checks packaging without deploying. Open the localhost address printed by the last command. Stop the server with Ctrl+C.

For local testing on a private machine, an optional `.dev.vars` file next to `wrangler.jsonc` can hold the two settings below, one `NAME=value` per line. Use a separate test password. The file is ignored by Git but may still be copied by sync software. Only create it in an unsynced checkout.

## Publish through GitHub and Cloudflare

1. In [Workers & Pages](https://developers.cloudflare.com/workers/ci-cd/builds/), choose **Create application** and connect GitHub. Select `GlassHouse97/WAS-2027-User-Demographics-Dashboard`. Use one dashboard Worker separate from the submission site.
2. Apply these [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

   | Setting | Value |
   | --- | --- |
   | Worker name | `was-2027-user-demographics-dashboard` |
   | Production branch | `main` |
   | Root directory | Repository root (default) |
   | Build command | Leave blank |
   | Deploy command | `npx wrangler deploy` |

3. Confirm the Worker name matches [wrangler.jsonc](../wrangler.jsonc). Leave preview builds off. **Save and Deploy** publishes the bundled public snapshot at the Worker's HTTPS `workers.dev` address. With automatic deployments enabled, pushes to `main` also deploy.
4. In the Worker's **Settings → Variables and Secrets**, choose **Add** and select **Secret** for each of the two [runtime secrets](https://developers.cloudflare.com/workers/configuration/secrets/) below. Build variables cannot supply these values to the running Worker. Select **Deploy** to apply the changes.

| Runtime secret | Value | When absent |
| --- | --- | --- |
| `ADMIN_PASSWORD` | A unique password shared privately with organizers | Organizer sign-in is disabled. |
| `WAS_TICKET_SHEET` | Paste the full Google Sheets sharing link for the Ticket Sales spreadsheet. The file ID between `/d/` and `/edit` also works. | Only the bundled public snapshot is available. |

Use one **Secret** per row. Paste just the value, without quotes or a `NAME=` prefix. Copy the link directly from the spreadsheet. A Drive folder link will not work.

The live connection reads Ticket Sales with GET requests only. It never writes to the spreadsheet. While open, the dashboard checks for updates every 15 minutes. The refresh button requests an immediate check. If Google restricts access, use an approved private connection. Keep the sheet's sharing settings intact.

## Verify access

- In a private browser window, open `/` and confirm that `/admin` requires sign-in. While signed out, both `/api/admin/summary` and `/admin/snapshot.js` should return HTTP 401 with no organizer data.
- With both secrets configured, sign in, check the combined filters and refresh the dashboard. Sign out and confirm the two private URLs return 401 again.

The sign-in form sends the password by POST. A signed session cookie lasts eight hours. To invalidate all sessions, change `ADMIN_PASSWORD` and deploy the new secret. The `LOGIN_LIMITER` binding allows approximately 10 login attempts per minute per IP at each [Cloudflare location](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

## Public dashboard on another static host

Publish only `public/` with no build command, preserving its subfolders. Serve over HTTPS with `index.html` as the directory index. This option serves the public snapshot only. [Regenerate the snapshot](../README.md#refresh-from-a-new-ticket-export), review it and republish to update the figures. The organizer login and live refresh require a server.
