# Hosting the WAS dashboard

Publish only the contents of `public/`. Python prepares the snapshot before publication. The web host serves files and needs no Google credentials, workbook, database or Python runtime.

**Check the audience before publishing.** This GitHub repository is public. Anyone can download its files, including earlier commits. Anyone with site access can also download every file in `public/`, including data behind filters. Review small groups for identifiability before committing a snapshot. Keep organizer previews outside the repository and the public site.

## Test Cloudflare locally

Use Node.js 24 and run these commands from the repository root in PowerShell.

```powershell
npm ci
npm run check:worker
npm run dev
```

The [Wrangler dry run](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) checks packaging without deploying. Open the localhost address printed by the last command. Stop the server with Ctrl+C.

## Publish through GitHub and Cloudflare

1. In **Workers & Pages**, choose **Create application** and **GitHub**. Select `GlassHouse97/WAS-2027-User-Demographics-Dashboard`. Use a separate Worker for this dashboard.
2. Apply these [Workers Builds settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

   | Setting | Value |
   | --- | --- |
   | Worker name | `was-2027-user-demographics-dashboard` |
   | Production branch | `main` |
   | Root directory | Repository root (default) |
   | Build command | Leave blank |
   | Deploy command | `npx wrangler deploy` |

3. **Save and Deploy** publishes the checked-in snapshot to the Worker's `workers.dev` address. Open the URL, confirm the snapshot date and test the filters. Leave [preview builds](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) off for other branches unless needed.

The [Worker name must match](https://developers.cloudflare.com/workers/ci-cd/builds/) [wrangler.jsonc](../wrangler.jsonc). That file sets the [static asset directory](https://developers.cloudflare.com/workers/static-assets/binding/). Each push to `main` triggers a deployment. To refresh the published numbers, [regenerate the snapshot](../README.md), review the files and push the changes. Editing the Google Sheet alone leaves the site unchanged.

## Move to the summit website

Choose a static site with `public/` as the publish directory and no build command, or copy that directory's contents to the web server. Keep subfolders intact. For a URL such as `/attendees/`, place `index.html` directly inside `attendees/` and redirect `/attendees` to `/attendees/` so relative links resolve. Serve over HTTPS, enable `index.html` as the directory index and verify the map and filters on the final URL. Future updates follow the same file-copy process.
