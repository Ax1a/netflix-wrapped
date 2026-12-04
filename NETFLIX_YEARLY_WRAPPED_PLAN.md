# Netflix Yearly Wrapped

**Product and implementation plan · December 4, 2026**

A viewer selects their Netflix history, picks a year, and gets a short, animated recap they can turn into an Instagram or Facebook story or feed post. The website should feel like opening night at a small cinema. The first screen invites you in, each scene reveals something about your year, and the last screen hands you a poster worth saving.

**Recommended first release.** Build a static Next.js app that reads the CSV on the viewer’s device. Use the ordinary profile export for the main experience, offer a second import path for recorded playback time, and ship three deliberately different PNG layouts. Use original artwork and an optional original soundtrack. The core experience needs no accounts, metadata subscriptions, database, or per-recap rendering service.

[Viewer journey](#1-the-viewers-journey) · [Metrics](#2-what-the-history-actually-measures) · [Art and storyboard](#3-visual-direction) · [Social layouts](#4-mobile-layout-and-social-exports) · [Architecture](#5-system-architecture) · [Privacy](#6-security-and-privacy) · [Caching](#7-caching-identical-history) · [Hosting and budgets](#8-deployment-cost-and-performance) · [Delivery and acceptance](#9-delivery-sequence)

## 1. The viewer’s journey

| Screen | What the viewer sees and does | What must happen |
| --- | --- | --- |
| Home | A dark cinema marquee with a sample year poster. Primary action **Choose my history**. Secondary action **Play a sample**. A nearby **Where do I get my file?** link opens the download guide. | State “Your file stays on this device” next to the picker. The sample uses invented titles and exercises the real story and export paths. |
| Import | On mobile, open the native Files picker. Desktop also accepts drag and drop. Show the detected format and any decisions needed. | Use one CSV at a time. For an ambiguous date, preview a real date from the file in both interpretations. For a detailed export, select one profile before showing any personal results. |
| Choose year | List years with entries, newest first, with their counts. Show the first and last recorded dates for the selection. | Default to the latest year present, even if it is an older year. Use “Your year so far” for the current year. An older export can also be partial, so show its observed date range. |
| Recap home | Lead with one personal finding, a **Play my recap** button, and a strip of chapter thumbnails such as **Your calendar**, **Returning titles**, and **Your poster**. | Make every available chapter reachable in one tap from the strip or a labeled list. **View all stats** opens a readable summary. |
| Story | One finding per scene. Tap Next or Back, jump to a chapter, control playback and sound, or choose **Make a post** on the current scene. | Preserve position on return from the export studio. An early exit still gives access to the final summary and exports. |
| Export studio | Choose a chapter or the year poster, a size, a palette, and whether to show title names. See the actual composition, then **Save PNG** or **Share image**. | A size change immediately recomposes the card. Display dimensions in pixels. Always provide a download path. |
| Return or reset | **Change year**, **Choose another file**, and **Clear my data** live together. Offer **Remember my recap on this device** with a shared-device explanation. | Reuse identical history as described in section 7. Reset also works after a reload or in another open tab. |

The download guide should work on a phone. In a browser, open Netflix Account → Profiles → choose a profile → Viewing activity → **Download all**. Then choose the CSV from Downloads or Files. The common quick-export filename is `NetflixViewingHistory.csv`. Detect by headers so renaming a file works. Place the longer account-data request under **Want playback hours?** and ask for the extracted viewing-activity CSV only. The account archive can contain unrelated personal information. [Netflix viewing history guide](https://help.netflix.com/en/node/101917) · [Netflix personal information requests](https://help.netflix.com/en/node/100624/) · [Kapwing’s quick CSV example](https://www.kapwing.com/netflix-wrapped)

## 2. What the history actually measures

| Input | Fields the app uses | Recap it can produce |
| --- | --- | --- |
| Profile viewing history, the default | Title and calendar date. The export belongs to the profile selected on Netflix. | Entry count, distinct logged titles, active days, busiest dates and months, streaks, returning titles, and explicitly recognizable episode groups. |
| Detailed viewing activity, optional | Profile Name, Start Time in UTC, Duration, Title, and Supplemental Video Type. Read Attributes when available for hidden entries and known non-interactive autoplay. | Profile-specific session counts and calendar patterns, plus recorded playback hours and start-time patterns. Confirm headers against a recent authorized, redacted sample before enabling this adapter. |

Netflix’s download guide establishes the profile CSV flow. Kapwing documents the two-column input its tool accepts. The historical Netflix data dictionary describes session duration, UTC start time, and supplemental clips in the detailed file. Detect and validate these capabilities at import. The quick export supplies no measured minutes, runtime, genre, cast, critic rating, or completion percentage. A date also cannot identify which title came first within a day. [Netflix download guide](https://help.netflix.com/en/node/101917) · [Kapwing CSV example](https://www.kapwing.com/netflix-wrapped) · [Netflix data dictionary, Table 7, archived by Consumer Reports](https://innovation.consumerreports.org/wp-content/uploads/2022/03/Netflix-data-dictionary-2021.pdf#page=9)

### Import and normalization

1. **Recognize the file.** Inspect size before reading. Initial supported envelope is one UTF-8 CSV, up to 10 MiB and 50,000 data rows, with a 2,048-character title limit. Enforce bounds during parsing. Explain the limits in the picker. For ZIPs, show how to extract the one supported file. For unknown headers, show the expected columns and offer the sample.
2. **Parse quoted CSV in a worker.** Handle a UTF-8 BOM, quoted commas, escaped quotes, embedded newlines, blank lines, CRLF/LF, and reordered columns. Match documented header aliases after trimming and case folding. Map only known columns. Show the accepted, excluded, and invalid row counts with plain-language reasons. Structural corruption that prevents reliable row boundaries stops the import.
3. **Resolve calendar dates explicitly.** Accept ISO dates and supported slash-date orders. Use an unambiguous value elsewhere in the file to select the order. If both orders fit, ask “Is 03/04 March 4 or April 3?” once for that file. Reject conflicting evidence and impossible dates. Document the two-digit year rule in the import preview, e.g. 00–69 means 2000–2069 and 70–99 means 1970–1999. Treat quick-export dates as civil dates without a timezone conversion.
4. **Scope detailed activity.** Let the viewer confirm a named IANA timezone, initially their device’s zone, and select a profile. Skip marked supplemental clips, hidden rows where flagged, and explicitly marked autoplay with no interaction. Validate UTC timestamps and positive duration in hours, minutes, and seconds. Report excluded rows. Group sessions by their *local start date*, assigning their full recorded duration to that date, including a session crossing New Year. Put this convention in “How we counted.” Ignore device, country, bookmarks, and account details.
5. **Preserve what the file says.** Trim outer whitespace and normalize titles to Unicode NFC. Preserve case, punctuation and the complete title for identity. Keep repeated valid rows with their original multiplicity. A repeated row counts toward entries, while the same title on the same date counts once toward return dates. Avoid claiming a repeat row proves a rewatch. Never merge the two export types.
6. **Handle imperfect data.** Offer to continue with the valid rows and their counts. If none qualify, keep the viewer in import with the reason and a way to change file, profile, or date settings. Distinct profile names in a detailed file are local choices and are never printed on a poster by default.

### Statistics and editorial rules

| On-screen finding | Calculation within the selected year | Editorial rule |
| --- | --- | --- |
| “You logged 84 entries on 42 days” | Count accepted quick rows and distinct calendar dates. Use “sessions” for accepted detailed rows. | Show the units everywhere, including compact cards. |
| “12 different titles appeared” | Count distinct complete title strings after normalization. | Call them *logged titles*. Episodes can have separate titles. |
| “Your longest run was 5 days” | Sort distinct civil dates, find consecutive days, and clip at the year boundary. | Show both endpoints. An isolated day contributes to active days. Feature a streak only from two days up. |
| “October had 28 entries” | Count entries or sessions per calendar month. Fill all twelve bins. For busiest day, group by date. | Show equal leaders as tied. If space is tight, show the earliest plus “tied with N others.” |
| “This title kept coming back” | Rank complete titles by distinct dates seen. Feature titles with two or more dates. | Label “logged on N days.” When all titles appear once, use a timeline or active-days card. |
| “One series, 9 different logged episodes” | Group only explicit, fixture-tested season/episode markers. Count distinct full episode titles with that group key. A colon alone is insufficient. | Describe the result as a *recognized series*. Keep ambiguous titles intact. Omit the chapter if grouping adds no insight. |
| “You logged 38 h 12 min of playback” | Detailed file only. Sum eligible session durations in integer seconds, then round once for display. | Use “recorded playback.” Overlapping sessions can add up. Do not infer attention or completion. A time-of-day card counts starts in labeled local time bands. |
| The year poster | Select active days, entries/sessions, and the strongest eligible third fact. Add a returning title when available and visible. | Use the same values as the story. For one-day histories, give the date and one real title room to breathe. |

Use competition ranks for ties (1, 1, 3). Order equally ranked titles deterministically by normalized title for display and label ties at the cutoff. Include all tied results in the text summary. Keep the year poster and exports intelligible with a single row. If there are several titles on the earliest or latest date, label the date and show examples without claiming playback order.

**Worked example for acceptance.** A synthetic quick export contains `Night Bus` twice on March 1, `North: Season 1: Signal` on March 2, `North: Season 1: Rain` on March 3, and `Night Bus` again on May 1, all in 2026. The recap has **5 entries, 3 distinct logged titles, 4 active days, and a 3-day streak**. March leads with four entries. Night Bus appeared on two dates. North has two recognized episode titles. Playback hours are unavailable. Add a December 2025 row to the fixture and verify the 2026 results stay the same.

## 3. Visual direction

**Working identity · After Credits.** The home screen feels like a dim auditorium. The personal artifact feels like a printed festival poster. Use a recurring ticket stub with one torn corner. On the landing page it frames the sample year. In the calendar each punched mark represents an active day. On the final poster the stub carries the year and the viewer’s leading number. This gives the interface an original visual identity even when a history has no recognizable artwork.

| Reference supplied | Detail to learn from | Application to After Credits |
| --- | --- | --- |
| Netflix screenshots 1–3 | A wide hero establishes a focal point. Numbered shelves make ranking readable. The featured collection changes the mood of an entire section. | Use an original ticket illustration and one personal stat in the hero. Chapter shelves have a visible next card on mobile. Give the export studio its own paper-colored surface. |
| Kapwing page and screenshot 4 | The long results page moves from broad totals to individual titles, with alternating dark and bright fields. A sample invites exploration before upload. | Start with activity, move to a habit, finish with a specific title. The text summary supports scrolling. Design each story chapter as a standalone print with a short caption. [Kapwing Netflix Wrapped](https://www.kapwing.com/netflix-wrapped) |
| Git Wrapped screenshot 5 and the 99-second screen recording | A staged reveal turns a streak into a large numeral. Later scenes animate a month chart and ranked list. The recording ends with a selectable poster and save/share controls. | Introduce a number, then show the dates or titles that earned it. Reuse the story’s last frame as the entry to the poster studio. Desktop arrows flank the stage. [Git Wrapped](https://git-wrapped.com/) |
| Spotify and the 100-second portrait recording | Dark pauses separate colored scenes. Large single values give way to a list, then an image-led moment. A share action appears inside the story. | Alternate quiet title cards with busier calendar scenes. Let the viewer export the scene they care about. Use newly drawn light and paper textures, our own motion timings and original audio. [Spotify’s Wrapped experience](https://newsroom.spotify.com/2026-12-02/2026-wrapped-user-experience/) |

**Color and type.** Use charcoal `#151317` for the auditorium, cream `#FFF2D8` for paper, vermilion `#FF634D` for actions, and lilac `#C9B6FF` for calendar scenes. Use charcoal lettering on the bright fills and cream on charcoal. Test final text, focus rings, and chart pairs for contrast. Use **Barlow Condensed ExtraBold** for the tall marquee numerals and **Bricolage Grotesque** for expressive mixed-case headlines and readable controls. Keep long titles in mixed case. Self-host licensed font files and include their licenses in the build. Allow system fallback glyphs for international titles. [Barlow Condensed font and license](https://github.com/google/fonts/tree/main/ofl/barlowcondensed) · [Bricolage Grotesque font and license](https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque)

**Artwork.** Use original illustrations of ticket punches, projector light and paper silhouettes. For a title card, set the actual title beautifully on a procedural cover, using a stable title-derived pattern from a small art-directed set. All artwork ships with the app. The references guide composition only. Use the project’s own wordmark, icons, illustrations and sounds, and identify it as an independent recap for Netflix viewing history.

### Storyboard, motion and sound

| Scene | Composition and motion | Example from the worked history |
| --- | --- | --- |
| Opening credits | The two halves of a ticket align to reveal the year. Settle to a still frame within 500 ms. | “Your 2026 in five entries.” |
| Showing days | Four punched marks appear, followed by the active-day count. For large histories, group marks by month and keep the total legible. | “4 days with something on.” |
| The streak | A short strip of consecutive dates unrolls under one large number. | “3 days in a row · March 1–3.” |
| By the month | Twelve short bars rise from a common baseline. Put a value and label on the leader. | “March had 4 of your 5 entries.” |
| The return | A typographic cover slides into a pool of light. On a detailed import, playback time can have its own scene. | “Night Bus came back · logged on 2 days.” |
| End credits | The hero number, title and calendar settle into a still year poster. | “Save your 2026 poster.” |

Use short transform/opacity transitions, approximately 180–350 ms, and reserve the longer reveal for the opener. Default to manual progression. Optional autoplay gives at least seven seconds per scene, pauses on explicit Pause, backgrounding or entry to the studio, and stays paused until requested. Reduced motion shows the final state immediately and starts in manual mode. Back, Next, Pause, sound and Close need visible controls and accessible names. Gestures are shortcuts. The text summary offers the same insights without timing. [W3C guidance on pausing moving content](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)

**Music is feasible in the browser.** Compose one original, soft instrumental loop around a muted bass note, a brushed pulse and a short ascending phrase for reveals. Ship it as a small same-origin audio file, loaded only when **Sound on** is tapped. Keep a sound toggle and volume control available, fade down on exit, and stop when the tab is hidden. A blocked or failed play request leaves the scene usable and the toggle off. PNGs are silent. An animated video export with an audio track is a later deliverable with its own mobile encoding and music-rights checks. [Browser autoplay behavior](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay)

## 4. Mobile layout and social exports

Design the interface at 360 CSS px first and check at 320 px. On phones use one column, a thumb-reachable action area respecting safe-area insets, and a story stage that fits the visible viewport. Keep a scrollable reading mode for text zoom and short screens. At tablet widths place chapter previews beside the hero when they fit. On desktop center the story at a comfortable phone-like width and put studio controls beside the preview. Keep touch targets at least 44 × 44 CSS px and support keyboard navigation, visible focus, 200% text zoom, and accessible chart summaries.

**Launch presets.** These are product canvases for common social uses. Their safe areas are design margins to validate with real Instagram and Facebook previews. The downloaded pixels are independent of the viewer’s screen size and pixel ratio.

| Preset | Year poster layout | How a chapter adapts |
| --- | --- | --- |
| **Story · 9:16 · 1080 × 1920** | Vertical ticket. Year at top, one oversized stat in the middle, featured title below, two supporting metrics in the footer. Keep essential content at least 80 px from the sides and 250 px from top/bottom. | A streak unfolds vertically. A ranking gets up to five single-line rows. Month charts use two labeled rows of six. |
| **Portrait feed · 4:5 · 1080 × 1350** | Compact masthead over an asymmetric split. Featured title at left, two stacked stats at right, month strip across the bottom. Start with 72 px outer margins. | A streak becomes a horizontal date strip. Rankings use a featured first row plus up to three compact rows below. The month chart uses twelve compact columns. |
| **Square feed · 1:1 · 1080 × 1080** | One headline and number across the top half. The bottom holds a short title and one supporting stat. Keep a 72 px border and move extra detail into the caption. | A streak shows number plus date range. Rankings use at most three rows. The peak-month chapter replaces the twelve-column chart with a named leader and its value. |

**Same history, three posters.** For the worked example, Story stacks “2026”, “4 active days”, the Night Bus cover, then “5 entries · 3-day streak”. Portrait gives Night Bus the left column, pairs “4 active days” with “5 entries” on the right, and highlights March along the base. Square reads “4 active days” above a single line, “Night Bus · logged on 2 days”. The preview must switch between those arrangements without cropping one master image.

**Fit and privacy rules.** Measure and wrap grapheme-safe text with the loaded fonts. Give important titles two lines, then use an approved shorter sentence, then ellipsize at a grapheme boundary. Keep full text in the accessible recap and optional copyable caption. Use an export text floor of 36 px for meaningful labels at 1080-wide output. In **Hide title names** mode, replace all title-bearing text, art and captions with aggregate facts and generic artwork. Keep controls, progress bars, profile names and filenames outside the artwork. Show the exact sanitized caption before copying.

**Rendering and sharing.** Each preset supplies its own layout function for each card family. It returns positioned text, shapes and artwork in output pixels. Use those same positions, fonts and final animation state to draw both the scaled studio preview and full-size Canvas 2D output. Provide a semantic HTML description beside the canvas. Wait for fonts and artwork, encode a PNG with `canvas.toBlob()`, and show an error or retry if encoding fails. Prepare the file before enabling **Share image** so a fresh tap calls `navigator.share({ files })` while the user gesture is active. Check `navigator.canShare({ files })`, keep **Save PNG** available, and treat share-sheet cancellation as a return to the studio. Use a neutral filename such as `after-credits-2026-square.png`. The viewer picks the social app from their device or uploads the saved file there. [Canvas PNG encoding](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) · [Web Share file support](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)

## 5. System architecture

```text
Static Next.js pages and same-origin assets → browser
  File picker → import worker → validated records → yearly statistics
                                      ↕                   ↓
                               local cache lookup     eligible story scenes
                                                          ├─ player + text summary
                                                          └─ format-specific layout → PNG → device share sheet
```

| Area | Choice and responsibility |
| --- | --- |
| Application | Next.js App Router, React, strict TypeScript and CSS Modules with shared design tokens. Pre-render the home, help, privacy, recap and studio shells. Put file, storage, audio and canvas APIs in client modules. Pin supported versions and the Node runtime in the lockfile and build config at kickoff. |
| Import and analytics | A dedicated module Web Worker runs Papa Parse in chunks, validates records, computes digests and aggregates by year. Use one worker per active import and plain TypeScript for counting. Keep original rows out of React state. [Papa Parse documentation](https://www.papaparse.com/docs) |
| Session state | A small client provider holds import status, selected year, annual results and player/studio settings across routes. Use a reducer for idle, reading, needs-input, ready, cancelled and failed. A new import supersedes the old request ID. |
| Storage | A memory cache serves the open session. A small IndexedDB adapter optionally persists versioned annual aggregates and lookup keys. Public static assets use browser/CDN HTTP caching. [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) |
| Graphics and sound | CSS transforms for the interactive scene, a shared layout model and Canvas 2D for still art, and one native audio element for the optional loop. Lazy-load studio rendering and audio. |
| Build and QA | Use pnpm with a frozen lockfile, ESLint, TypeScript checks, Vitest for domain logic and Playwright for browser workflows. Use fixed synthetic histories and local font assets for repeatable visual checks. |

### Suggested code organization

```text
src/
  app/                    layout and thin page entry points for /, /help, /privacy, /recap, /studio
  features/import/        picker, download guide, validation messages, worker protocol
  features/recap/         session provider, year selector, chapter rail, player, text summary
  features/studio/        format picker, palette, privacy controls, download and share
  domain/history/         quick and detailed CSV adapters, date rules, normalized records
  domain/stats/           pure calendar, title and duration aggregations, tie rules
  domain/story/           eligible scenes, copy and caption selection from annual stats
  rendering/              design tokens, font metrics, three format layouts, canvas painter
  platform/               IndexedDB, hashing, audio and browser capability checks
  workers/                history worker entry and cancellation handling
public/                   original artwork, local fonts, soundtrack and licenses
tests/fixtures/           invented histories and expected results
```

**Contracts.** An adapter emits a discriminated `HistoryRecord` with source kind, normalized title and civil date, plus validated UTC instant and integer seconds for detailed records. `computeYearStats(records, year, policy)` returns a versioned `YearStats` with counts, ranked items, ties, coverage and available metrics. `buildScenes(stats)` returns ordered `SceneModel` values with stable IDs, units and accessible descriptions. `layoutCard(scene, preset, theme, privacy)` produces a drawing description shared by preview and export. React components consume these contracts. Keep date parsing, counts and ranking logic independent of React, storage and canvas.

**Navigation and failure recovery.** Static routes use year and chapter from local state. Never put personal data or fingerprints into URLs. Opening or refreshing the studio resolves a locally remembered recap when available. Otherwise show **Choose my history** and **Play a sample**. If the worker errors or is cancelled, discard its partial result, keep the last successful recap available, and give the viewer a retry. A storage failure falls back to the in-memory session.

## 6. Security and privacy

- The browser reads the selected file. The host serves public assets. Keep raw CSV bytes, title searches, profile names, dates, derived fingerprints and poster files out of network requests, telemetry, URLs and exception reports. Ship fonts, artwork and audio from the same origin. Disable third-party analytics and session replay for launch.
- Treat CSV fields as untrusted text. Render using React text nodes or canvas text. Restrict titles to text sinks and ignore unrecognized columns. Store generated files under app-controlled names. Keep raw records transient and release worker buffers on completion, cancellation, reset or replacement.
- Deploy HTTPS and a tested Content Security Policy with same-origin scripts, workers, fonts and media, explicit sources needed for image previews, blocked object embedding, and framing disabled. Account for Next.js inline boot scripts in the exported HTML with build-generated hashes where needed. Test the production headers against navigation, import, music and export. Apply a restrictive referrer policy and disable unused browser permissions.
- Persistent results can reveal viewing habits to anyone using the same browser profile. Explain retention before opt-in and show exactly what **Clear my data** removes. File sharing is a separate, explicit OS action. Review the actual poster and caption before handing them to the device.
- Maintain a small asset manifest with author, license, attribution and permission for exported use. Keep launch costs and dependencies predictable with self-created artwork and original music. Genre, critic scores, cast, licensed posters and public share URLs would each require a new data or publishing decision.

## 7. Caching identical history

**Two different questions matter.** Has the viewer chosen these exact bytes before? And do different CSV bytes describe the same selected history? The first lookup can skip parsing. The second can reuse annual calculations after normalization. Both run locally.

1. Check the size limit, then compute a SHA-256 file digest in the worker. Web Crypto digests operate on a complete input buffer, so release this bounded buffer before chunk parsing. The exact-file lookup includes the importer version, source kind and confirmed import settings. For a new detailed import, resolve profile choice locally before revealing any cached results. [Web Crypto digest](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest)
2. On an exact hit with matching settings and current statistics version, return the stored years and annual aggregates. On a miss, parse and normalize. Build the second digest from a deterministic, sorted sequence of length-delimited records for the selected profile and source. Preserve repeated records. Include all stat-bearing inputs such as title, civil date, detailed start instant, duration and processing policy. A renamed file or reordered rows should produce the same stats. A changed viewing date or an additional repeated row should produce a new key.
3. Key annual results by canonical digest, profile scope, year, timezone/date policy as applicable, and analytics schema version. Keep file-specific validation counts and warnings with the exact-file lookup. Two files with the same accepted records can produce different import warnings. Save the alias and complete results in one transaction after a successful import. Overlapping writes for the same key are idempotent.
4. Use memory by default. With **Remember my recap** enabled, store only derived results and lookup metadata in IndexedDB for up to 30 days, capped at the five most recently used imports. Purge expired entries on open and before reads. A quota error, denied storage or private browsing keeps the current recap usable. Describe reuse as specific to the same browser, origin and device.
5. Changing size, palette, music or title visibility reuses the annual stats. Re-render from the selected scene. Keep only the current prepared image in memory, keyed by scene, format, theme, privacy, font/art and layout versions. Invalidate immediately on a settings change so Share cannot send an earlier image containing a hidden title.
6. **Clear my data** cancels active work, empties memory and IndexedDB, revokes generated object URLs, stops audio, and informs other open tabs to release their state. An import-generation token prevents an old worker or pending transaction from restoring deleted results. A cache schema or analytics change invalidates incompatible data, which the next import rebuilds.

## 8. Deployment, cost and performance

**Target operating cost is US$0/month for the static app on the included Pages subdomain.** Configure Next.js with `output: 'export'`, build with `pnpm build`, and publish `out/` to Cloudflare Pages. Use static asset URLs for original art. A viewer’s import, playback and PNG generation run on their device. No server-rendered export queue, user-file storage, or paid API call sits on the request path. A custom domain would add its registration cost. [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports) · [Cloudflare’s static Next.js guide](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/)

Cloudflare currently lists free, unlimited static asset requests, 500 builds per month on the Free plan, and a 25 MiB limit per site asset. These are hosting limits. The browser upload limit above is an app choice. Recheck provider terms at launch and before adding any server function. Keep HTML revalidatable and give immutable caching only to content-hashed scripts, fonts and artwork. Keep a known-good deployment for rollback. [Cloudflare static asset pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

| Initial performance budget | How to verify it before release |
| --- | --- |
| Landing LCP ≤ 2.5 s and CLS ≤ 0.1 in a repeatable mobile lab profile | Test the deployed production build with a cold cache. Reserve hero dimensions, preload only the essential face, and keep demo data, audio and export code off the landing path until needed. |
| 10,000 valid rows → first usable recap within 3 s on a named midrange Android test device | Time file selection through ready state after required choices. Also run the maximum supported file and verify cancellation, progress feedback and UI responsiveness. |
| Exact warm import under 1 s for the same 10,000-row fixture | Measure exact and canonical hits separately. An equivalent reordered file still pays parsing and canonicalization costs. |
| One 1080 × 1920 PNG in ≤ 2 s with fonts loaded on the same phone | Draw only the selected card at full resolution. Release canvases, blobs and obsolete preview URLs. Repeat ten exports and check for memory growth and stale images. |

Use synthetic smoke imports in CI and on the deployed preview. Publish only public build health and asset sizes. If a launch budget is missed, record the device and bottleneck, then reduce art weight, worker allocations or redundant draws before increasing infrastructure.

## 9. Delivery sequence

| Phase | Work in dependency order | Exit evidence |
| --- | --- | --- |
| 1 · Prove the input and art direction | Confirm supported headers and date examples with authorized redacted exports. Write the five-entry fixture above. Sketch home, player and the same year poster in all three formats, with long-title and one-row variants. | Data dictionary, hand-calculated outcomes, and three legible compositions at phone size. Keep implementation fixtures synthetic. |
| 2 · Ship the first vertical slice | Build the static Next.js shell, local picker, worker, quick adapter, year selector, annual stats, sample recap, and one end-to-end square PNG. | Select a CSV and save a correctly calculated image on mobile. Inspect network traffic during the entire flow. |
| 3 · Complete data and reuse | Add date disambiguation, exclusions, detailed activity adapter, profile/timezone selection, both cache paths, opt-in persistence and reset. | Known answers for both formats. Test warm hits, sorted equivalents, stale versions, multi-profile boundaries, storage denial and clearing. Enable detailed playback cards only when the redacted-file checks pass. |
| 4 · Complete the experience | Add the original chapter art, story sequence, manual/autoplay controls, accessible summary, reduced motion and optional licensed original loop. | Finish the recap with touch, keyboard, screen reader, muted audio and reduced motion. Replay and chapter jumping preserve the same numbers. |
| 5 · Complete the studio | Add 9:16 and 4:5 layouts, complete each card family in all three presets, add palette and title visibility controls, native share and PNG fallback. | Golden images, exact pixel dimensions, preview/export parity and successful manual Instagram/Facebook import checks. |
| 6 · Release | Pin dependencies and runtime, enforce CI, deploy a preview on Pages, check headers and caching, test direct-route loads, run device and cost checks, then promote the verified build. | Green release checklist below, known limitations in help, working rollback, and a documented baseline for future changes. |

### Release acceptance checklist

- [ ] Reconcile the worked example by hand. Also test a leap day, Dec 31–Jan 1, tied leaders, one row, a title containing a colon, a non-Latin title, repeated rows, quoted commas and ambiguous dates.
- [ ] Use a detailed two-profile fixture with a trailer, a flagged hidden view, an invalid duration and a session crossing local midnight. Verify filtering, local-year selection, recorded seconds and profile isolation. Opening the quick fixture afterwards must remove all duration-only scenes.
- [ ] Check the year boundary with a specific session. A 20-minute session starting December 31, 2025 at 15:50 UTC starts at 23:50 in Manila, so all 20 minutes belong to 2025 under the stated rule. In Tokyo it starts January 1 at 00:50 and belongs to 2026. A timezone change must recompute the recap or request the source file again if the underlying records have been released.
- [ ] Confirm reimport after rename, reordered rows, a changed row, switching year, changing timezone, outdated schema, two tabs, cache expiry, disabled storage and clear during processing. A repeat import produces the same numbers and never revives cleared data.
- [ ] Test at 320, 360 and 390 CSS px, tablet and desktop. Complete an actual import → story → export on Android Chrome and iOS Safari. Test text zoom, keyboard-only use, reduced motion, gesture alternatives, sound interruption and share cancellation.
- [ ] Export a summary, streak, calendar and ranked-title card in all three sizes with long titles, mixed scripts, ties and sparse data. Verify output dimensions, margins, glyphs and readable contrast. Compare the saved PNG with the preview. With title hiding enabled, inspect both image and caption.
- [ ] Try the story and feed PNGs in Instagram and Facebook draft previews on real devices. Check overlays and crops for each intended placement without publishing a personal recap. Record OS/app version, preset, screenshot and result.
- [ ] Inspect a production network trace from picker through export using distinctive synthetic titles and profile names. Requests may fetch public assets. Private values, raw history and digests must stay on-device. Verify opt-out leaves no persistent recap and reset clears prior results after reload.
- [ ] Build from a clean lockfile, serve the static output, test hard refresh at each route, validate the production CSP, and verify the host dashboard has no Functions or metered services on the recap path. Record performance against the budgets above.

**Release boundary.** The first release is complete when a viewer can turn the standard Netflix CSV into an accurate year recap and a legible, shareable PNG on both target phones. The detailed adapter adds recorded time when its schema has been verified. Rich catalog cards and downloadable music-backed video can build on the same scene model later. Neither is a prerequisite for an original, complete first experience.
