# Wrapflix

Wrapflix turns a year of Netflix viewing history into a short, playable season. Each episode tells you something about your year, from your longest viewing streak to the titles you came back to. Pick an episode and turn it into a poster to save or share. Your browser reads the CSV, calculates the stats, and draws the artwork on your device.

## Run locally

The project uses Node.js 22 and pnpm 10.30.0. From the directory containing `package.json`, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). Select **Watch a sample** to try the player and poster studio with invented viewing history.

## Make your own season

1. Open **Get your file** in Wrapflix for the Netflix download instructions. For a standard profile export, choose **Download all** at the bottom of your profile’s **Viewing activity** page.
2. Select **Play my year** on Home and choose the CSV, or drop it onto the page. If the file covers several years, choose the season you want to watch.
3. Open any episode to play it directly. You can step through the story, enable autoplay, or mute the soundtrack.
4. Select **Make a post** to choose an episode, color theme, and PNG size. The studio offers story (1080 × 1920), portrait feed (1080 × 1350), and square feed (1080 × 1080) layouts. Turn off **Show title names** for a poster with aggregate stats.

### Supported CSV files

| Export | Required columns | What it adds to your recap |
| --- | --- | --- |
| Profile viewing history | `Title`, `Date` | Entries, active days, streaks, calendar patterns, and returning titles |
| Detailed viewing activity (beta) | `Profile Name`, `Start Time`, `Duration`, `Title` | Recorded playback hours and time-of-day patterns for the profile and time zone you select |

Wrapflix accepts one UTF-8 CSV at a time, up to 10 MiB and 50,000 data rows. It recognizes the format by its columns, so the filename can vary. For a detailed account export, extract the viewing-activity CSV from the ZIP first.

The five-row example produces four active days and a three-day streak. Its two *Night Bus* rows on March 1 count as two entries on one active day. [Example CSV](tests/fixtures/worked-example.csv)

## Local storage and privacy

**Save my CSV and recap in this browser** is enabled by default. Wrapflix uses IndexedDB to keep up to five recent imports. Saved recaps expire after 30 days of inactivity. Your latest personal season reappears on Home after a reload, and anyone using that browser profile can open it.

Turn local saving off before importing to keep the recap in tab memory only. Turning it off also deletes previously saved copies. To remove both the open season and stored history, choose **My season → Your data → Clear my data**.

### Movie and TV artwork

Episodes and the posters you save or share show TMDB artwork for the titles featured in your recap. Wrapflix sends only those title names to TMDB through its host. Unmatched titles, and posters with **Show title names** turned off, use plain covers. The sample uses invented titles, so it never looks anything up.

Posters come from a Cloudflare Pages Function (`functions/api/artwork.ts`) that holds the TMDB token on the server. The browser never sees it. `pnpm dev` does not run that function, so episodes use plain covers there.

1. Sign in at [themoviedb.org](https://www.themoviedb.org), open **Settings → API**, and copy the **API Read Access Token** (the long token, not the short API key). [TMDB application authentication](https://developer.themoviedb.org/docs/authentication-application)
2. **Locally:** copy `.dev.vars.example` to `.dev.vars` (git-ignored), paste the token after `TMDB_READ_ACCESS_TOKEN=`, stop `pnpm dev`, then run `pnpm preview:functions` and open http://localhost:8788. This builds the export and serves it together with the artwork and ratings endpoints.
3. **On Cloudflare Pages:** add `TMDB_READ_ACCESS_TOKEN` as an encrypted variable under **Settings → Variables and Secrets** for Production (and Preview if you use it), then redeploy. Or run `npx wrangler pages secret put TMDB_READ_ACCESS_TOKEN --project-name wrapflix`.

Posters and "no match" answers are cached on Cloudflare's network (7 days and 1 day), so a popular title reaches TMDB once per data centre instead of once per viewer. Browsers never cache them. To check it is working, open `/api/artwork`: it returns `{"available":true}` when the token is set.

### Ratings counter

Home has a "Box office" board: a split-flap counter of every season wrapped, a schedule of seasons and posters for the last hour, today, 7 days, 30 days and all time, and the top countries. A Cloudflare Pages Function (`functions/api/stats.ts`) keeps the counts in a Cloudflare D1 database.

- **What is counted:** one `wrap` when a season is built from a viewer's own file (once per file per tab, not for the sample or a re-opened saved season), and one `poster` when a poster from a personal season is saved or shared.
- **What is stored:** hourly totals per event and two-letter country code from Cloudflare's network. There are no IP addresses, cookies, titles or stats. Browsers sending Global Privacy Control or Do Not Track are skipped.
- **Reads:** the public numbers are cached at the edge for 60 seconds, so busy pages make about one database read per minute per data centre.

The `wrapflix-stats` database is bound as `STATS_DB` in `wrangler.jsonc`, so every `pnpm run deploy` attaches it. The table is created on first use, and `/api/stats` returns `"available":true` once the binding works. For a fork, create your own database with `npx wrangler d1 create <name>` and put its ID in `wrangler.jsonc`.

Locally, `pnpm preview:functions` uses a throwaway local copy of the database, kept in `.wrangler/state`. Under `pnpm dev`, Home hides the ratings.

The counter accepts writes only from the site's own pages, but a determined visitor could still inflate it. That is why the total is shown as a "+" figure.

## Development

Wrapflix uses Next.js App Router, TypeScript, and CSS Modules. A Web Worker parses the CSV with Papa Parse. The story player and poster studio share the same scene models and Canvas 2D renderer.

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run the Vitest suite for CSV import, statistics, poster layout, and local storage |
| `pnpm typecheck` | Check TypeScript types |
| `pnpm lint` | Run ESLint |
| `pnpm build` | Generate the static site in `out/` and its Cloudflare Pages `_headers` file |
| `pnpm start` | Serve the production build locally on port 3000 |
| `pnpm preview:functions` | Build and serve the site with its Cloudflare functions on port 8788 |
| `pnpm run deploy` | Build, deploy to the `wrapflix` Cloudflare Pages project (production), and check the new deployment |
| `pnpm deploy:check <url>` | Check that a deployment’s ratings counter and poster artwork respond |

For a production preview, stop the development server before running `pnpm build` and `pnpm start`.

### Deploying

The site runs on Cloudflare Pages as the `wrapflix` project (https://wrapflix.pages.dev). Sign in once with `npx wrangler login`, then run `pnpm run deploy` from `main`. Project settings and bindings live in `wrangler.jsonc`; secrets such as the TMDB token are set with `npx wrangler pages secret put TMDB_READ_ACCESS_TOKEN --project-name wrapflix`. After uploading, the deploy script calls the new deployment’s `/api/stats` and `/api/artwork` and fails if either reports `"available":false`. The deployment is live by then, so run `pnpm run deploy` again, and if it still fails, check the bindings and secrets.

Font licenses and credits for the original artwork, soundtrack, and sample history are listed in the [asset manifest](public/licenses/ASSETS.txt).

Wrapflix is an independent, unofficial fan project for Netflix viewers.
