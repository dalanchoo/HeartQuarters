# HeartQuarters Backlog

**Core idea:** HeartQuarters is a GUI over the Google Drive folder.
Drive holds the truth. SQLite is only a cache that can be deleted and rebuilt.

**How features get built:** every job starts as a **skill** (instructions +
scripts) that works on its own, run by Claude or any other AI. A button in the
app comes later, once the skill has proven useful. Nothing waits on the app.

Automation levels:

- **Auto**: HeartQuarters does it end to end.
- **Prep**: HeartQuarters prepares everything (files + text); you drag, drop and paste.
- **Remind**: HeartQuarters tracks it and tells you when it's due.

## Current Focus and Decisions

- **Reviewing removed footage (John, 2026-12-05).** The Video Player has a Captions toggle that stays with the player in Full Screen and Pop Out. In YouTube Cut, the original timeline can scrub into removed ranges. Play Through Cuts includes that footage, with a red hatched border and a Removed Section label. Pop-out controls are sized for the separate window. Five older cut versions have locally transcribed `Removed Captions.srt` in original export time. 022 already has original export captions in `Subtitles`.

- **YouTube cut playback (John, 2026-12-05).** A longform version with a cut record offers Original and YouTube Cut in the Video Player. Cut playback uses the named local export, marks the removed ranges on its original timeline, and shows elapsed time in the shortened cut. The cut player's Full Screen and supported Pop Out modes keep the timeline with the video.

- **Packaging dates on the selected longform version (John, 2026-12-05).** Show YouTube title and thumbnail dates beneath the version filmstrip, above Notes. Read the dates from the version's existing notes, label possible matches, and distinguish saved snapshots from dated packaging changes.

- **Longform packaging history (John, 2026-12-05).** Added dated vidIQ title and thumbnail evidence to `Notes.md` for all 126 existing packaging versions across 33 longforms, including videos with no known trims. Dates use Pacific time. The notes flag shared titles and thumbnails, preserve unmatched video-level events, and record when vidIQ returned no history. Thumbnail evidence confirms 018's August 26 image matches V03. The dates show when packaging was observed and leave unknown edit dates unresolved.

- **Versioning YouTube cuts (John, 2026-12-05).** Save cumulative removed ranges in original export time in `Packaging\Vxx\YouTube Cuts.json`, with a matching caption snapshot when available. Use the packaging version that was live when the trim was made, or the latest packaging version if the date is unknown. Cloning a version copies its cut record and caption snapshot so a later trim can be added without changing the older cut. Longforms also have an **Edited on YouTube Studio** button (`POST /api/packaging/youtube-cut`) that clones the current version, merges the new removed ranges into `YouTube Cuts.json`, clears stale cut captions, and logs the trim in `Notes.md`.

- **YouTube Studio trim backfill (2026-12-05).** Audio matching refined the cut ranges for 001/V07 (0–12.0 s), 002/V08 (0–5.7 s), 003/V09 (0–6.0 s), 010E/V03 (8.9–21.0 s), 018/V04 (0–75.4 s), and 022/V02 (0–45.2 s and 67.6–78.7 s). The first five were already cut in the November 12 snapshot and use the latest-version fallback. John confirmed December 4, 2026 for both 022 cuts. The first five have caption copies inside their versions. The versioned files supersede the earlier estimates at the Packaging root, which were retained.

- **Contact Sheet look (John, 2026-12-04).** John chose the Contact Sheet look from Impeccable's options; DESIGN.md describes it. Built: charcoal top bar and project list, grey page, flat white buttons, choices ringed in red, versions and drafts as a film strip (`web/src/FilmStrip.tsx`) on Video Projects and Substack, most actions as clickable text. Each section's main action is a charcoal button (`main-action`). Work in progress is marked in amber (`in-progress`). Other pages still have many buttons that the button-or-text rule would turn into text.

- **Video packaging expression chooser (John, 2026-12-03).** Choose Expression shares the Expressions tab's category tree and filters. Suggested branches open and are highlighted, and category checkboxes let John browse several branches together. AI recommendations stay pinned above the scrolling library, with the ranking reason beside them and Full Size under each photo. The library offers Compact and Large sizes. A pair shows its chosen or top-ranked reference. A manual pick applies to that pair's Make Drafts button, while the automatic batch ranks all pairs as before. A generated draft shows the selected round's reference and has its own next-round choice, applied when John generates the next round.

- **Recut Shorts workflow (John, 2026-12-03).** Recut Shorts is the working path. Keep Propose Direct Shorts as a visibly labeled legacy fallback above it. Make and Regenerate use the approved plan and send recut segments in playback order for the edit and captions.

- **Cross-Post Shorts to Instagram & TikTok (John, 2026-12-03).** Connected `heartmindfusion` (Instagram) and `Heart Mind Fusion` (TikTok) in vidIQ via OAuth (`canPublish: true`). Added "Posted Where" tracking (`Instagram Link.txt` and `TikTok Link.txt` in each Short's Drive folder, holding the published URL or `skip`) in `server/social-links.ts` and `web/src/SocialLinksSection.tsx` under a Short's `Cross-Post` section. Next: build the Cross-Post skill/job to stage vidIQ drafts from `Instagram.md` / `TikTok.md` and record the published links.

- **Shorts Review (John, 2026-12-02).** John wants HeartQuarters to find out why some Shorts do well and others
  poorly, then update the clip picking in the `shorts-from-longform` skill. Step 1 done: Channel > Shorts Review
  scores each public Short's views against Shorts published within 45 days (`server/shorts-review.ts`,
  `web/src/ShortsReview.tsx`). Step 2 done: the AIs John picks each review the Strong and Weak ones, one combines
  them and writes a summary, with Style History, Discuss in Chat, Move Report to Trash and Open Analysis Folder
  (`server/shorts-analysis.ts`). Caption look (John): top and bottom captions stopped 2025-12-14, caption moved lower
  2026-02-18, no change in late March. Next: John approves lessons before any change to the skill in the Drive.
- **Recut Shorts & Fetch Video Analytics (John, 2026-12-02).** Kept `shorts-from-longform` intact as **Propose Direct Clips** (`Shorts\Shorts Plan.json`) and added **Propose Recut Shorts** (`Shorts\Shorts Plan - Recut.json`, using the new `recut-shorts-from-longform` skill in Drive) with a `Direct Clips` / `Recut Shorts` switcher in `web/src/ShortsPlan.tsx`. `Propose Recut Shorts` auto-fetches YouTube analytics when the longform is linked (`prepareVideoSnapshot`) and passes `Stats.json` to the AI. Added a lightweight **Fetch Video Analytics** button on Video Detail (`web/src/AnalyticsAnalysis.tsx`, `POST /api/channel/video-analytics`, `fetchChannelVideoAnalytics` in `server/channel-workspace.ts`) so stats and retention can be downloaded without running a full AI analysis. Created the global Shorts media library manifest at `Assets\Global Assets\Shorts Library\manifest.json`. Next: John populates the Global Library with licensed music/sounds and runs a controlled comparison of Direct Clips vs. Recut Shorts on a new longform before deciding whether to add multi-segment support to `Shorts Plan.json` and the Python build scripts.
**John's goal:** Use YouTube data and AI to decide **what to make or change next**.
Compare the whole channel across topics, formats, and traffic sources. Help John
weigh a new video, a follow-up, a remake, new packaging, or a trim. Use the
script, video, packaging, and retention to investigate specific ideas. Explain
what the evidence supports, what is missing, and where judgment is involved.
John wants to discuss the recommendations and get feedback on ideas of his own.

- **Substack is compared inside View and Compare Packaging (John, 2026-12-02),** as a choice under Compare With, like
  YouTube in Video Projects; the separate Local vs Substack section is gone. A Secret Draft Link (saved to
  `Substack Draft Link.txt`) is read while the post link isn't public yet. HeartQuarters still only reads Substack.
- **Packaging has a Note (John, 2026-12-02).** The short Substack Note scheduled after a post goes out. Generate
  Packaging writes one; it is edited in an unlocked version in View and Compare Packaging (a version without one
  gets Add Note) or the last step of the Publish Checklist, and
  John pastes and schedules it in Substack himself. The substack-packaging skill in the Drive doesn't mention it yet.
- **A writing has Generate Packaging (2026-12-01, first pass).** An AI (John picks Claude, ChatGPT or Gemini) reads
  the draft and HeartQuarters saves its answer as the next packaging Draft (D01, D02..., like a video's) with a Substack.md: Title, Subtitle, SEO
  Title (under 60), SEO Description (50-160), Social Title (under 60), Social Description (under 160), Post URL
  and Tags, with any length problems listed in the draft's Notes. A draft is never a version: it shows first in
  View and Compare Packaging, and John copies fields into an unlocked version. Versions are never changed. Audience,
  comments, section and delivery stay John's choices in Substack.
- **Generate Packaging makes the thumbnail too, several drafts at once (John, 2026-12-01).** The thumbnail is made as
  part of the packaging, so the picture and the title work as a pair, like Video Projects' Make All Drafts. The text AI
  writes N options (1-5, three by default), each with all the fields plus Thumbnail Text (may be empty) and Thumbnail
  Idea; every option times each chosen image AI (ChatGPT, Gemini, both or neither) is one packaging draft holding
  Substack.md and `Thumbnail\Thumbnail.png`. John chooses his face (a starred photo, or No Face) before clicking. Options
  run one after another, the image AIs together; a failed thumbnail leaves the draft with its text and a note. Each
  thumbnail is a conversation in `Packaging\Thumbnail Drafts`; Thumbnail Changes sends a change request to it and the new
  image replaces the draft's thumbnail (the old one goes to Thumbnail\Backups). Words on a thumbnail are fine when they
  carry the idea (a speech bubble), short and in the middle, never repeating the title. The AI reads the
  `substack-packaging` skill in the Drive (Title Case; tags Title Case, trimmed; all posts free and open to comments).
  The image engine is `server/image-ai.ts`, shared with Make Thumbnail. Not done yet: the related videos' titles,
  thumbnail words and transcripts as context, photo ranking, a Discuss chat.
- **Generate Packaging is being rebuilt to match Video Projects' (John, 2026-12-01).** Same stages: Write Brief (a
  writer, up to two reviewers, a picker, notes with pasted screenshots) -> Top 3 packages -> Pick the Photo -> Make
  Thumbnail / Make All Drafts -> a conversation per draft; no vidIQ or Ask Studio (a writing has neither). Step 1
  done: the brief, picks and choice code in `server/brief.ts` works on any `BriefSubject` (`videoSubject`, and
  `substackSubject` in `server/substack-brief.ts`), a writing's files are `Packaging\Drafts\Brief.md`, `Picks.json`
  (each pick carries a `substack` package: subtitle, SEO and social text, post URL, tags) and `Choice.json`; the screen
  has "Brief, Top 3 and Make Drafts" inside Generate Packaging, sharing `web/src/BriefParts.tsx` with the video's.
  Step 3 done (John, 2026-12-01): Make Drafts turns each of the top 3 packages times each ticked image AI into a
  draft with its Substack.md and thumbnail (`server/substack-batch.ts`, `startDraftsFromPicks`); it replaced the
  one-click "Generate N Drafts". The face is chosen once (a starred photo, or No Face). Step 4 done (John, 2026-12-02):
  under Generate Packaging, Open Drafts Folder, Show Full Brief and one box per thumbnail conversation like the video's
  (image, rounds, title and thumbnail words, Pop Out, chat with Claude, ChatGPT or Gemini, Ask for Feedback, Generate
  With the conversation's own AI, Show Requests): `web/src/WritingConversations.tsx`, with the chat and pop-out shared
  with the video's (`ThumbnailChat.tsx`, `PopOutDraft.tsx`) and the discussion in `server/substack-discussion.ts`. It
  replaced Thumbnail Changes. Copy to Expression Inbox is not offered for a writing. Section decides the face (John,
  2026-12-02): Generate Packaging asks which section the post goes in (starts as its folder); only My Journey has John's
  face on its thumbnail (Make Drafts then needs a photo), the others never do and the prompts leave expressions out; a
  thumbnail may show people in a scene but never a close-up that could be taken for John (`NO_FACE_RULE`). Step 2 done
  (John, 2026-12-02): in a My Journey post, Choose on a package shows the video's photo ranking and picker for it
  (`web/src/PhotoPicker.tsx`, shared with the video's; `server/substack-photo-ranking.ts`, which reuses
  `photo-ranking.ts` with a `RankingPlace`). John's pick per package is `PackagingDraftsPackage Photos.json`; Make
  Drafts uses a package's pick, else its top-ranked photo (ranked then, in parallel), and a package with no suitable
  photo gets its drafts without a thumbnail. Section is also a package field (John, 2026-12-02): each top 3 package carries
  `substack.section` and each draft's Substack.md has a `## Section` field, both filled in by HeartQuarters from John's
  choice, never by the AIs; the "written for another kind of post" check reads it from the packages. Not built: Shot List "Generate a Look" for a writing. Next: related
  videos' titles, thumbnail words and stats as context for the brief.
- **A writing can use a related video's thumbnail (2026-12-01).** Compare Thumbnails (on the Substack page, after
  Versions) shows the writing's version thumbnails and each related Longform's newest version that has one, one or
  two at a time, always as the whole image (John, 2026-12-01: there is no Show Full Frame switch) with outlines of
  what Substack shows of it, each switched on or off by a checkbox: 1.91:1 in the post list and social previews, 3:2 in the
  public archive (measured from John's screenshots). Substack never stretches an image, but its image server crops
  with content-aware gravity (`c_fill,g_auto` in its image URLs), so the real crop can sit a little off the middle;
  the boxes are drawn centred and are approximate. The outlines alternate two colours so they show on any picture
  (John, 2026-12-01): red and white long dashes for 1.91:1, blue and black short dashes for 3:2.
  Copying a video's thumbnail works like View and Compare Packaging (John, 2026-12-01): the order is fixed, lower on the
  left (related videos' thumbnails first, then drafts, then versions), so the video starts on the left and the selected
  unlocked version on the right; No Copy / "video → V01" controls sit above, then a big blue box. The video's original
  is where you choose what to keep, with every control above it: **Fit Whole Image** (the whole thumbnail, centred on a
  blurred 1200 x 800 canvas, never moved), **Crop to 1.91:1** (drag the original up or down under a fixed 1.91:1 frame, as
  with an account photo, only as far as the picture's spare height allows; it is then centred on the blurred canvas, or
  saved alone as 1200 x 630 with Blurred Background switched off), Reset Position. Apply Changes sits above the version's picture on the right; there is no Discard Changes (No Copy cancels).
  The version's side shows what Apply Changes will make, with the same outlines (John, 2026-12-01: a plain crop cut
  his cheek and the T and D of a 16:9 thumbnail in the 3:2 archive, and a moved picture left unequal blur, so the clear
  part is always centred). There is no separate "Apply Changes Will" box. The empty "Compare With" choice now says
  "Nothing" (also in Video Projects). The video's original goes to `Thumbnail\Source`, a replaced thumbnail to
  `Thumbnail\Backups`, and Notes.md gets a line saying which was used.
- **AI conversations on a video's cards are kept (2026-11-30).** They're saved in `data/conversations.json` and
  survive page reloads and engine restarts; only Clear Conversation forgets one. This replaces the 2026-11-12
  decision that a page load starts with no old conversations. The Generate Video box also takes pasted or dropped
  files (saved in the Chat files folder; the AI gets their paths).
- **A writing's page follows a video's (2026-11-29).** Order: a collapsed Substack section (orange icon, link,
  Open on Substack), Related Videos, Versions, View and Compare Packaging, Submissions, Images, Draft, Reference.
  Versions is laid out like a video's (thumbnail and Open Writing Folder on the left; Import Thumbnail, Versions (n),
  Open Vxx Folder, Delete Version, Clone Vxx, Lock switch and Notes on the right). Older versions start locked.
  View and Compare Packaging reuses the video's version compare on Substack.md; there's no Substack column, since
  HeartQuarters can't send changes to Substack. Clone copies Substack.md only, so the new version gets its own image.
- **Substack.md is filled from the published posts (2026-11-29).** `npm run import-substack-packaging` reads
  Substack's archive list (it pages with `nextCursor`; `SubstackDownloader.py` was fixed the same way, original in
  `.bak`), pairs each writing with its post, and fills only blank Title, Subtitle, SEO Title, SEO Description,
  Social Title and Tags, plus Substack Link.txt. Run on 2026-11-29: 38 writings filled. SDAM & Grief has no post.
  Posts with no writing folder: Coming soon, From Logic to Heart, Start Here, One Bite. Pure Joy., A Glimpse of
  Pure Joy, the 2026-01-20 update.
- **Writings keep source material in Reference (2026-11-29).** `Drafts` holds the post; brainstorms, transcripts
  and a video's script go in the writing's `Reference` folder, shown in its own Reference section on the Substack page.
- **Writings move to Packaging versions (2026-11-29; done).** All 37 writings with Substack Metadata were moved
  with `npm run migrate-writing-packaging` (John chose Ocean of Sadness → Thumbnail.png, San Pedro Day 1 →
  Petroglyphs.jpg, Hulks → Manual.png). No Substack Metadata folders remain. The moved writings' Substack.md
  Title/Subtitle are blank for John to fill in. The Substack page has a
  Packaging section: Start Packaging, version buttons, New Version (copies Substack.md, not the image), the
  version's thumbnail or Add Thumbnail, Title/Subtitle fields with Copy and Check Writing, and Notes. The old
  Substack Metadata preview shows at the top until a version has a thumbnail. Each writing gets
  `Packaging\V01\` like a video: `Substack.md` (Title, Subtitle and other post settings), `Notes.md`, and one
  image in `Thumbnail\Thumbnail.png` with its art in `Thumbnail\Source\`. It replaces `Substack Metadata`.
  Keep `Drafts`; new Submissions go at the writing's top level (inside `Drafts` still works). "Writing" is the
  word for one post folder (the code says "piece"). Steps, each its own commit: (1) let the video packaging
  engine work on the Writing folder too, and have the Substack page read versions, preferring the newest
  version's thumbnail; (2) show versions, fields with Copy buttons, Notes and the thumbnail on the Substack page,
  without the YouTube-only parts; (3) New Writing also creates `Packaging\V01\Substack.md` with the working title as its Title; (4) a migration script
  that previews by default and needs `--apply` to move old `Substack Metadata` files. Writings with several
  candidate images (Hulks, both San Pedro days, Ocean of Sadness) wait for John to choose.
- **Related Writing lives inside Longform (2026-11-29).** Link from Longform's Related Writing or from a Substack piece's Related Videos. In Substack, expand Find a Video in HeartQuarters to search available Longforms or filter by Topic and Angle. Shorts in that project open the same list via Longform. New links are to Longforms, and any older links on projects without one can still be opened or unlinked. Links stay in `Related Writing.json` inside the video project folder. Longform, Shorts and Make Shorts use white cards. The 008 shorts-only collection stays where it is.
- **Scripts and Substack drafts support hyperlinks (2026-11-29).** Select text or place the cursor in the editor and use Link or Ctrl+K. Web and email links save in the Word document, and the same control edits or removes an existing link.
- **Writing tracks submissions by Word file (2026-11-29).** Put the copies sent to other outlets in the piece's Submissions folder. HeartQuarters shows each file and its status separately from the drafts. John can mark the historical submissions as Not Accepted.
- **Substack drafts use the Video Projects editor (2026-11-29).** New Writing takes a working title, section and optional event date and creates a blank `Drafts\Draft.docx` plus `Packaging\V01\Substack.md`. Edit it in HeartQuarters with the same toolbar, Check Writing and pop-out as a video script. Copy Script and Copy Draft carry paragraph breaks and formatting between editors. Save updates the draft on Drive, and Select in Explorer shows where it lives. The first save keeps the original Word file beside the draft as a `.docx.bak` copy. The downloader archive in `HMF_SYS\Generated\Substack` is available for a later step linking a project to its published post.
- **Ideas can link directly to saved Channel reports.** The report picker spans the Links and Files columns and puts each dropdown on its own row. Choose a What to Make Next report or a report from a research topic. The saved link opens that exact report.
- **Ideas has separate Section and Status dropdowns (2026-11-28).** Section sits next to Delete and moves an idea between Active, Backlog and Done. Status is Raw or Processed and stays the same when moving sections. Older Made and Dropped ideas appear under Done. Older Brainstorming, Researching, Packaged, Filming, Made and Dropped statuses appear as Processed.
- **Ideas uses Chat for brainstorming (2026-11-28).** A Brainstorms list below Files shows every chat started from the idea; New Brainstorm starts a separate thread when an old one grows too long for an AI to read. The old sidebar and its API were retired. Its saved conversation files remain in `_HeartQuarters\Brainstorms`.
- **Check Writing marks the script itself (2026-11-29).** The sentences the AI would rewrite are underlined in the script editor, like other edit boxes; clicking one shows the rewrite to Accept (typed in, so Undo works, saved with Save) or Dismiss. The marks don't change the Word document. The review no longer repeats the whole script below.
- **The Script toolbar has color swatches (2026-11-28).** The Colors button offers Text Color and Background Color for selected text, with Default Color and No Background to reset them independently. Both colors save in the script's Word document. Save is the leftmost toolbar control.
- **Chat uses Enter to send and Shift+Enter for a new line (2026-11-28).** The most recent AI in the conversation is the default send button. Sending with a different button switches the default. The outline marks the default in that AI's own color.
- **Expressions are being simplified by merging (2026-11-28).** Acceptance is merged into Calm and
  Welcoming into Warmth. `npm run merge-expression -- <from> <to>` previews; add `--apply` to do it. It
  moves photos and sidecars, rewrites tag guesses and the Shot List, joins the definitions, and trashes the
  old folder. Free-text wording in the Shot List is left as written. Shot List backups now go in
  `Expressions\_Backups`. If Drive locks the Shot List file, close Google Drive and Explorer windows and retry.
  The Expressions search box now filters the expression list, not photos.
- **Start with the channel's own evidence.** Compare longform and Shorts
  across the whole catalog using views, watch time, search and browse
  traffic, impressions and CTR, and retention curves where available.
  Use existing Topic and Angle values and treat missing counts as unknown.
- **Channel is the home for analytics.** Overview refreshes the catalog and
  channel snapshot together. The tabs are ordered Overview, Video Detail, What to Make Next, Research, then Comments.
  What to Make Next opens the newest completed report
  and lets John browse reports across stats snapshots. New Report starts a separate run.
  Move Report to Trash sits beside Open Analysis Folder in the report header. It removes the selected report and keeps the stats snapshot available.
  Video Detail continues to show the reports for its video. Detailed analysis reuses stats from the last 24
  hours or downloads them as needed. The channel review pulls retention,
  transcripts, and packaging for up to three linked videos it shortlists.
  Video Projects links to Channel from a linked video's YouTube card.
  Video Detail filters a visible list and clears the selection when it falls
  outside the results. The list uses the shared sidebar width and linked
  videos can play their local exports in place from the Published Packaging
  thumbnail.
  Research is topic-level (`#Channel/Research/<topic>`, using the existing
  Topic values). **Your Channel Evidence** is built: it gathers downloaded
  viewer comments and transcripts for every video tagged with the topic, and
  Claude, ChatGPT or Gemini writes a report (Unanswered Questions, What
  Resonates, Gaps, Video Ideas, Evidence Limits). New reports and follow-up updates
  are saved individually in `_HeartQuarters\Research\<topic>\Reports`, with no count limit.
  The Saved Report picker opens one report and its conversation at a time. Older
  reports remain readable from the original `<topic>.json`. **Outside Demand** stays a separate section: keep outside
  demand distinct from what Heart Mind Fusion's own viewers watch. Reddit was
  dropped (API needs approval; public feeds refuse automated requests).
  Outside Demand is YouTube + vidIQ, built in steps: (1) done: search words,
  Longform/Shorts/Both, English Only or Worldwide (translated in reports),
  a vidIQ checkbox, and a YouTube search scan saved to
  `_HeartQuarters\Research\Outside\<topic>\<date time>\YouTube Videos.json`;
  (2) comments from the top videos; (3) Outside Demand Report with
  follow-up; (4) vidIQ via Claude with only the vidIQ tools (check the
  connector works when the app starts Claude); (5) Compare With My Channel.
  Later sources: Wikipedia page views, PubMed, Bluesky, news.
  Analyses run in the engine while you browse other tabs. Incomplete runs
  explain how to start again and show the failed stage when it was recorded.
- **Video Projects gives Shorts their source.** A Short clipped from a
  longform follows the project grouping. `999 - Shorts` are standalone
  projects. The later cross-post picker should judge whether any Short works
  without the longform, including a Short that came from one.
- **Skip manual data entry for this workflow.** Exact end screen destinations
  and playlist enrichment are parked. Existing end screen activity is available
  as secondary evidence. The Nov 23 refresh returned one reporting day and no
  activity rows, so live clicks are still unverified.
  See the [detailed handoff](#video-analysis-and-recommendation-phase-what-is-left-handoff-2026-11-22).
- **Every AI button has its own AI choice (2026-11-24).** No app-wide AI. Write Brief
  chooses the 1st (writes), 2nd and 3rd (review) AIs, each with a vidIQ box, and the AI
  that picks the top 3; Channel analysis chooses reviewers and the combiner; expression
  assessment chooses which AIs assess. ChatGPT and Gemini can use vidIQ's research tools
  when ticked (each AI signs in to vidIQ separately).
- **Published packaging research requires the transcript.** The question for vidIQ and Ask Studio tells them to stop with an uppercase warning if they cannot read the spoken transcript and to ask John to paste it.
- **Generated YouTube tags use Title Case and real search phrasing.** Use vidIQ evidence when available, drop phrases with zero scores, and leave dialogue and title hooks out of tags.
- **Record packaging changes in the version's Notes.** Uploads and updates sent through HeartQuarters
  record the Pacific date and the title, description, tags, or thumbnail that YouTube confirmed.
- **The Expression Shot List fills itself and stays free of duplicates (2026-11-25).** Goal: flesh out the
  expressions library with AI photos until John reshoots the missing and bad ones; the Shot List's
  descriptions make better AI photos than Generate & Review's generic folder definitions. Every expression a
  brief and its picks suggest is added after Pick Top 3 (the picker AI compares new looks with the ones in
  the same folder and merges duplicates, keeping their wording and pictures). Merge Duplicates on the Shot
  List does the same for the whole list after saving a copy. A look already photographed stays done when
  suggested again. Merges are automatic; John doesn't approve them. Each Shot List folder shows the
  library's Liked and Meh photos, real and AI apart; Disliked and unrated photos don't count. Folders with
  the fewest Liked come first, and from 5 Liked a folder is "Well covered" and greyed (a guide, not a limit).
  Generate AI photos from the Shot List; giving Generate & Review the Shot List's descriptions was
  considered and skipped (2026-11-25).
  An AI fills in each look's Framing, Pose & Gaze and Morphology tags from its description, plus the tags
  it rules out ("no squint" → Squint), only ever adding: for new looks after a brief, and with Fill In Tags
  for the rest. Ruled-out tags go into the picture prompt as "Avoid" and into the tag file as disconfirmed.
  Every AI picture's tag file keeps a record of what it was asked for ("# Generated by/look/description/
  with/without" lines), kept apart from the three-AI assessment's scores of what the picture shows.
- **Prefer suitable camera photos for thumbnails.** New rankings check the photo's emotional fit,
  lighting, color, and readability at phone size. AI photos are labeled fallbacks when no camera photo
  fits. Ratings still apply. Rankings search the whole library for expression tags, giving John's
  confirmed tags priority. Folders and stars still count. Older rankings can be refreshed with
  Rank Again. New picks can request gaze and mouth attributes when the concept calls for them.
  Confirmed matches get priority and photos with missing tags stay eligible. Packaging favors a
  natural expression that fits the story and avoids a strongly negative look when a more inviting
  one also fits. Longform briefs compare the overall look with the previous numbered episode and
  use the current episode's thumbnail as revision context. Each idea includes a supporting visual
  that helps tell the story. The top three use distinct compositions, and image generation follows
  the chosen concept's layout.
- **Best Photos filter by expression, not stars (2026-11-25).** The candidates are the pair's
  expression (confirmed tag, folder, suggested tag). Stars only break ties; starred photos of other
  expressions are no longer added. Thumbs-down photos are left out, and so are photos where John
  marked a requested cue as not there (DISCONFIRMED) or confirmed an opposite gaze. Untagged photos
  stay in. When nothing fits, **Generate a Look for This Pair** opens the pair's Shot List look.
  Pictures made there carry `# Generated shot: <id>` in their tag file. Once moved to the Inbox and
  confirmed, they show as **Made for This Pairing**: only for pairs asking for that exact expression,
  with their rank or "Not Ranked". They are offered to the ranking first as normal candidates, not
  AI fallbacks. A pick's photo cues travel into its look (Pose/Morphology tags) and the image
  prompt; looks with a different gaze are never merged.
  Rankings are saved per pair: switching pairs never asks an AI again, only Rank Again does. A
  ranking remembers the photos it was shown, and the picker notes when they have changed since.
- **Packaging must be literally true (2026-11-25).** Every claim in a title and the thumbnail words,
  alone and as a pair, must be literally true to the transcript: no inflated amounts or finality,
  no joining separate moments, and the supporting visual shows what the words refer to. The
  writer, reviewers (Accuracy section first), picker, Ask for Feedback and the first image request
  carry this rule, and so does the thumbnails-and-titles skill's hard rule 2 (on Drive).
- **One persistent chat per thumbnail draft (2026-11-26).** Each draft card now has one
  always-open chat box instead of separate Discuss, Ask for Feedback, and Ask for Changes boxes:
  switch between **Ask Claude**, **Ask ChatGPT**, and **Ask Gemini** in the same thread, click
  **Ask for Feedback** to insert an editable review prompt, paste/drop images directly, and click
  **Generate New Round** to make the next round (`05`, `06`, ...) while keeping the chat open.
  Removed **Use Thumbnail**, **Use Title**, **Use Both** (drafts already archive as `D01`...) and
  **Add a draft as reference...**.
- **Packaging follows each thumbnail round (2026-11-27).** The agreed title,
  thumbnail words, and visual idea are saved with the new image and its D-numbered
  YouTube.md. The card and AI feedback use the round being viewed. Later rounds
  carry forward fields that did not change. Already archived drafts can be
  corrected in Packaging by unlocking the relevant draft.
- **Make All 6 Drafts from the Top 3 (2026-11-26).** **Make All 6 Drafts** on the Top 3 picks
  each pair's #1 photo (reusing a fresh saved ranking or running Photo Ranking with the chosen AI)
  and generates one draft with ChatGPT and one with Gemini for every pair, skipping any pair with
  no matching photo so John can see all options and iterate from there.
- **Script in a separate window (2026-11-26).** The pop-out icon at the right of
  the Script toolbar moves the active editor and its unsaved changes out of
  Video Projects. The down-right arrow beside Copy Script brings the editor
  back, as does closing the window. The Save icon sits next to the formatting tools.
  The toolbar highlights formatting at the cursor or selection, and Text Style
  shows a dropdown arrow in both windows.
  One tab at a time can open the editor in the same browser. The engine rejects
  saves from stale editors, including when the script changed outside the app.

---

## Done: Milestone 1, the project dashboard (v0.1)

- Projects: every `Video Projects` folder, with Longform, Shorts and Portrait Longform;
  exports play in the app; covers shown; `Packaging\Vxx\*.md` split into fields
  with Copy buttons; Open folder buttons. (Metadata already lives in
  `Packaging\Vxx\YouTube.md`, so no new `project.md` file was needed.)
- Guides: read the editing skills (channel-basics, longform-edit, shorts-from-longform) and the longform scripts README.
- Tools: Run buttons with live output for UpdateContentArchive,
  VideoMetaPackager, SubstackDownloader.

## Done since v0.1

- Expression shot list: review expression suggestions from packaging briefs and final picks, add the looks still needed, and mark shots photographed in Expressions.
- Icon (shortcut, browser tab, header) and taskbar pinning.
- Ideas tab: John's own list of videos he might make, in `Video Projects\Video Ideas.json`. Add, edit title and notes,
  set a status (Raw, Processed, Brainstorming, Researching, Packaged, Filming, Made, Dropped; Raw and Processed were
  separate sections until 2026-11-25), mark it Longform or Short, put it on Up Next, reorder, delete. First step of the
  idea workflow: research (#21, vidIQ, Reddit), then brainstorm (#22), then packaging before filming.
- Browse every packaging version (Legacy, V01, V05 Shock...).
- Collapsible packaging fields; Copy with a fallback.
- "Projects" tab renamed "Video Projects".
- Substack tab: the Writing folder by section; Word drafts readable in the
  app; preview image, photos, videos; Google Doc links.
- Auto-reload: engine restarts and screens rebuild when code changes.
- Expressions tab: category tree with definitions and reference images,
  photo grid with cached previews, tag search, full-size viewer with tags,
  Copy file path. (Browsing only; tagging/favourites still to do.)
- Security fixes from ChatGPT's review: other websites can't trigger actions
  (header + origin + host checks), Drive files served sandboxed, junction-proof
  path check, Word drafts cleaned with DOMPurify. Also: fast-click race fixed,
  en-dash project names, empty drafts, clear message if Drive is offline.
- Unit tests (Vitest): `npm test`, 35 tests.
- "+ New" buttons in Video Projects: new video, new part of a series, new
  short for a video, new standalone short. Each copies the right
  `--- ... TEMPLATE` folder with the next number filled in, and copies an empty
  CapCut draft (`--- LONGFORM TEMPLATE` / `--- SHORTS TEMPLATE` in CapCut's
  drafts folder) under the same name. A new short can instead duplicate the
  long-form's CapCut draft (picked by default). "+ New video" can also make
  a series: the series folder plus its first part (`023 - X\023A - Y\Longform`). Only ever adds folders;
  refuses names that already exist.
- Rename and Delete buttons on videos, series, parts, shorts and standalone
  shorts, each with a confirmation box. Rename also renames the matching
  CapCut drafts and fixes the file links inside every draft that uses the
  folder. Delete moves the folder (and ticked drafts) to
  `D:\HeartQuarters Trash`, outside Google Drive; nothing is really deleted. Both refuse to
  touch drafts while CapCut is open.

- Skills tab: every skill in `HMF_SYS\Skills` (`HMF_Skills\` and `Downloaded\`),
  with a checkbox per AI (Claude Code, Codex, Gemini CLI; listed in
  `skillTargets` in config.json). A tick creates a link (Windows junction) in
  that AI's skills folder; unticking removes only the link. Things installed in
  those folders some other way are listed and left alone.

- "Edit with Claude" on a longform video's page: runs Claude Code in the
  background on the longform-edit skill, writing into the video's CapCut
  project, and shows the conversation; John's notes go to the same
  conversation (kept in memory only; a page reload clears it). Tools are allowed up front
  (acceptEdits, plus the skills and CapCut drafts folders).

- "Propose shorts" on a longform video's page: Claude chooses clips with the
  shorts skill, looking at the pictures as well as the words, and writes
  `Shorts\Shorts Plan.json`. Each short and near miss is a collapsible row: edit
  it, read all its words, play it from the export, move it between the two
  lists. A retention graph pasted with Ctrl+V is saved beside the plan for
  Claude to use. Proposing again keeps the old list as a separate file.
- Setting a clip's range: a trim bar under the video with two drag handles (they
  snap to word edges, and the arrow keys move them a tenth of a second), or select
  words in the transcript and click the button to make them the clip. A button
  goes back to the times Claude proposed, which the plan file keeps.
- After each turn on a short, HeartQuarters runs `check_short.py` itself and shows
  the result in the conversation, not relying on the AI's report of it.
- "Open CapCut" on a longform and each short: starts CapCut and copies the
  project's name. CapCut can't be told which project to open.
- A video's page runs: the longform (with Edit and its YouTube URL), the existing
  shorts, then making more. Each part folds away and stays as you left it.
- "Write YouTube metadata" on each short's card, beside its fields: the picked AI
  fills in its YouTube.md from the short's words, with no export needed. The
  longform's URL box keeps it in `Shorts\Longform URL.txt`.
- An AI selector at the top of the app: Claude, ChatGPT (OpenAI's Codex) or Gemini
  (Antigravity CLI, limited: no CapCut builds) does the jobs the buttons start. Picking the other AI and sending a note hands over
  a conversation. Tried on small jobs, not yet on a whole CapCut project.
- Packaging fields are edited where they're shown, for every platform: a field
  saves when you leave it and only that field changes in the `.md` file. YouTube
  comes first, other platforms under its Description, blank ones on one line.
- Two checkboxes on a YouTube.md (the music is AI-generated, some B-roll is
  AI-generated) that add or remove those lines in its Description. A line like
  "Full video:" inside a Description no longer splits it into two fields.
- "Make this short" on a row: makes the short's folder and a copy of the
  longform's CapCut project, then Claude cuts it to the clip and turns it 9:16,
  with its own conversation for John's notes. "Regenerate" moves that short to
  the trash and makes it again from a fresh copy, to try changed instructions.
- Channel tab (2026-11-21): every video on the channel (30 longform, 209 Shorts) with lifetime numbers, sortable, with filters for
  Kind, Topic, Angle and text. Each name links to that video's card in Video Projects (so checking a video
  adds no YouTube view), with a small separate YouTube link. The list is a cache in `data\channel-video-list.json` that Refresh From YouTube
  rebuilds. Code: `server/channel-videos.ts`, `web/src/ChannelPage.tsx`.
- One shared answer to "which YouTube video is this folder" (`server/video-links.ts`), kept in Drive as `YouTube Link.txt` in each piece's
  folder; the upload records in `data\youtube-uploads` are rebuilt from those files when the engine starts. The Expressions reference photo
  lists and the shot reference pictures moved from `data\` into the Expressions library in Drive. Rule added to ARCHITECTURE.md:
  the `data\` folder must always be safe to delete.
- About This Video: a section on every video card in Video Projects, and the same record on the Channel tab. A main and a second Topic, a main and
  a second Angle, and a note, saved as `About This Video.json` in the video's folder. Topics: Communication, SDAM, Aphantasia, Psychedelics,
  Emotions, Relationships, Kink, Healing, Meaning. Angles: My Story, Wisdom, Explainer. All 239 videos were classified from their transcripts
  and descriptions and reviewed by John. A row you edit stays on screen until a filter changes. Ordering convention (data only, not enforced by the app): Psychedelics first when present,
  otherwise SDAM first. Code: `server/video-profile.ts`, `web/src/AboutVideoSection.tsx`.
- Captions: every video has `<number>-captions.srt` and `.txt` in `Subtitles\`. Twelve mis-numbered sets were renamed, and 196 old YouTube `.vtt`
  files were moved to `D:\HeartQuarters Trash`. The Captions row works like the other rows: No Copy, send to YouTube (no download needed
  first), or copy down from YouTube (writes the `.srt` and `.txt`; needs the version unlocked; may replace local files). It prefers `.srt` over
  `.vtt`. Five longforms (001, 002, 003, 018, 010E) were trimmed or cut in YouTube Studio's editor, so their `.srt` files are timed to the live
  videos and each has a note in About This Video. `999-2026-01`'s export has sped-up pauses that the live video doesn't. Code: `server/caption-save.ts`.
- Fixes found on the way: duplicate videos in the Channel list, the thumbnail copy-down check that always failed, and standalone Shorts now
  filed under the year in their name (`999-2025-01` goes in `2025\`).

## Later (from code review)

- Large-folder scans run on the engine's main thread, so a slow Drive scan can
  pause other requests. Fine at today's sizes (~0.3 s); move to background
  work with a cache if folders grow a lot.

## Now

| # | Item | Level | Notes |
|---|---|---|---|
| 2 | Project status (idea / editing / packaged / published) | Auto | Decide where it's stored: in Drive, not only in the app. |

## Next

| # | Item | Level | Notes |
|---|---|---|---|
| 5 | Publish long-form to YouTube: upload video, fill metadata from `project.md`, upload thumbnail, schedule | Auto | YouTube API supports all of this. Start as a script. |
| 6 | Pinned comment at go-live | Remind | The API can't pin comments. HQ can post the comment and remind you to pin it, or just remind you. |
| 7 | "Make first cut": the `longform-edit` skill run on prepared takes, ending in a CapCut project; then a button that runs it | Auto (Claude-assisted) | The skill folders exist (`HMF_SYS\Skills\HMF_Skills\`). Next: the first-cut steps in the skill, tested on short test takes in 023; then the button. |
| 7a | "Prepare Video" button (sync, pop repair, Adobe Enhance when needed) into `Longform\Intermediate\Takes\` | Prep | Placeholder button first. Raw\ stays untouched originals. |
| 7c | AI chat panel inside the app, aware of the open project | n/a | Pick Option A or B from ARCHITECTURE.md first. |
| 8 | Expressions library: browse thumbnail photos of you, tag them by emotion, mark favourites | Auto | Pure GUI over one folder. Tags stored in a file in Drive. |
| 20 | Thumbnail and title generator, for longform and Shorts | Auto (AI-assisted) | Plan below. |
| 21 | Use the whole YouTube catalog to decide what to make or change next | Auto | **Partly done (2026-11-23).** Channel brings the catalog, channel snapshots, recommendations, and individual video evidence together. Next: compare recent momentum and research outside demand. |
| 22 | Analysis follow-up chat: ask questions about a finished analysis and get feedback on John's own video ideas | n/a | Build on the recommendations and research in #21. Part of #7c. |

### Video analysis and recommendation phase: what is left (handoff, 2026-11-22)

**Goal:** recommend what to make or change next using the channel's performance
and timely outside demand. Use the existing Topic and Angle review.

**Still to do, in order**
1. Try **Refresh YouTube Data**, **What to Make Next**, and **Video Detail** in
   Channel (#21). Compare recent performance over the same period when the
   reports support it.
2. Add research on the leading topics using vidIQ or Ask Studio where connected,
   plus relevant Reddit discussions and news. Bring sources and dates into the
   recommendations. Topic and Angle filters in Video Projects are later.
3. Add Analysis follow-up chat (#22) for questions about results and John's ideas.
4. Shorts picker (#13): judge which Shorts work on their own from swipe-away and watch time; John approves the list. Check whether vidIQ can
   already post to Instagram and TikTok before building anything. Needs #10 (cross-post pack) and #12 ("posted where" tracker).
5. Ideas, research, brainstorm, packaging: the research step (what worked for John and for others: vidIQ, Reddit, other channels),
   a brainstorm chat for a chosen idea, and a small packaging skill for the title and thumbnail before filming. The Ideas tab still
   has its own old category list; decide whether to move it to Topic and Angle.
   Done (2026-11-25): a brainstorm always gives the AI the transcript (or script) of every `#Videos/` video linked to the idea.
   Web links are still only passed as addresses. Next (John's call): bring his Substack writing into the brainstorm, then
   decide whether the AI should read ordinary web links.

**Loose ends needing John's decision**
- A note for `999-2026-01` about its sped-up pauses.
- Review the Topic and Angle for the Protein Bar video (`999-2025-01`: Psychedelics, My Story).
- Check the shot reference pictures in Expressions, then clear the old copies in `data\shot-references`. Also the old 2026-11-12 files in `data\`
  (`channel-videos.json`, `list-channel-videos.ts`, `link-matches.json`, `link-matches-apply.mjs`, `packaging-split-plan.txt`), only with John's OK.
- Upload the 239 `.srt` files to YouTube, spread over several days (each send costs several hundred quota units).
- John mentioned more workflow ideas that were not captured: ask him.

**Rules to carry over**
- Drive is the source of truth; `data\` must stay safe to delete.
- A copy-down John chooses on purpose may replace local files, with no extra warnings or backups. Nothing is confirmed automatically.
- Never re-upload videos (views and comments would be lost). The file in `Exports\` can differ from what is live (trims made in YouTube
  Studio's editor), so caption timing must match the live video.
- Interface: Title Case labels, compact screens, the big triangle for collapsible areas. Explain each change in plain language, add tests,
  commit each change on its own.

### Plan for #20: thumbnail and title generator

**Tested on 2026-11-13:** ChatGPT (through Codex) and Gemini (through Antigravity), run by HeartQuarters on John's
subscriptions with no API keys, both made a thumbnail with John's real face from an expressions-library photo.
ChatGPT stays closer to the photo; Gemini changes the pose more. Codex saves the image where it's asked to. Gemini
keeps it in its own folder (`.gemini\antigravity-cli\brain\<conversation>\`), and HeartQuarters copies it from
there. Only Claude has vidIQ connected today.

**Where it lives:** in each video's Packaging section, not a new tab. Shorts get the same thing in their own
Packaging section, with 9:16 covers.

**Drafts are not versions.** A version is something worth trying on YouTube. Everything made along the way is a
draft, kept in `Packaging\Drafts\` (a scratchpad):
- `Brief.md`: what this thumbnail and title should be (the idea, the text on the image, the expression photo,
  the title ideas). John can edit it.
- One folder per AI conversation (for example `ChatGPT 01\`, `Gemini 01\`), holding every image it made in order
  and the change requests John sent it.

**How a round goes:**
1. HeartQuarters sends the same request to ChatGPT and Gemini: the channel's thumbnail rules (a skill, the same for
   every video) plus this video's `Brief.md` and the chosen photo.
2. Each sends back an image. John asks each one for specific changes ("bigger text", "less clutter"), as many
   times as he likes. Each answer is a new draft image; nothing is thrown away.
3. When John likes one, **Use Thumbnail**, **Use Title** or **Use Both** puts it into the version selected on the
   card, like editing that version (John, 2026-11-14). Each draft shows the title it was made for beside it.

**How a draft is used:**
- The image, enlarged to full size, becomes `Thumbnail\Thumbnail.png`; a thumbnail that was there moves into
  `Thumbnail\Source\` ("Replaced ..."), with the draft, the photo, the brief and the requests.
- Use Title sets the Title in that version's `YouTube.md`; using the thumbnail also sets Thumbnail text and idea.
- `Notes.md` gets a line saying which draft was used, and what the title was before.
- New versions only come from **Copy Vxx to New Version**, which copies everything and marks the copy
  **On YouTube: not yet**.

**Old versions are locked:** any version that isn't the newest is greyed out and can't be changed (fields, Import
Thumbnail, Use buttons, Delete) until John clicks Unlock. Notes and Push stay available.

**On YouTube, in Notes.md:** whenever HeartQuarters pushes a version's title or thumbnail to YouTube, it writes
the date in that version's `Notes.md` ("On YouTube: from 2026-11-20"), and when another version replaces it, the
end date. Versions from before this can be marked by hand.

**How the existing buttons fit:**
- **Copy Vxx to New Version** (was + New Version) stays: a copy of a version, for changing a title or a thumbnail.
- **Write YouTube Metadata** fills description and tags into the latest version that isn't on YouTube yet, and
  leaves a title that's already there alone. If every version is on YouTube already, it makes a new one.
- **Add Thumbnail Planning Fields** goes away: the template gets the Thumbnail text and Thumbnail idea fields, and
  Use Thumbnail fills them.

**Before recording:** the thumbnail and title often come first. Then the brief is made from the video's idea or
script instead of the transcript, and V01 holds just the title and thumbnail. Write YouTube Metadata fills in the
rest into that same V01 later, once there's a transcript.

**Steps.** Each one is a skill first, then a button, as with every other job:
1. **Thumbnail rules skill:** the channel's rules for thumbnails and titles, written with John, nothing about one
   episode.
2. **Brief, by three AIs in turn:** Claude writes `Brief.md` from the source (the transcript after recording, John's
   script or bullet points before) plus vidIQ research; then ChatGPT and Gemini each read the source and the brief
   and add a review under their own name, with their ranking and at least one title and thumbnail idea of their
   own. A paste box takes Ask Studio or vidIQ text. A checkbox, off by default, also lets an AI watch the video
   (Gemini can). Format in the `thumbnails-and-titles` skill; tried by hand on 022 (Claude's part only so far).
   To check: whether Codex can connect to vidIQ too.
3. **Expression:** the AI names expressions that fit, such as Surprise or Doubt. HeartQuarters shows those photos
   from the library, and John clicks one.
4. **Drafts:** send to ChatGPT and Gemini together, show both results side by side, and a change box under each.
5. **Use Thumbnail / Use Title / Use Both** and the lock on old versions (done 2026-11-14), the On YouTube notes, and
   the button changes above.
6. **Shorts:** the same steps with a 9:16 cover and Shorts-style titles.

## Later

| # | Item | Level | Notes |
|---|---|---|---|
| 9 | "Make Shorts for this long-form" skill: use YouTube retention data to pick moments, create portrait CapCut drafts, adapt motion graphics and B-roll | Auto (Claude-assisted) | Hardest item. Builds on #7. Retention comes from the YouTube Analytics API; no need to scrape Studio. |
| 10 | Cross-post pack for each Short: video + caption file per platform in one folder | Prep | For TikTok, Instagram, LinkedIn. |
| 11 | Publish Shorts to YouTube | Auto | Same as #5. |
| 12 | "Posted where" tracker for each Short | Auto | Recorded in `project.md`. Required for #13. |
| 13 | Find standalone Shorts not yet on TikTok / Instagram and build packs for them | Prep | Uses #10, #12 and #21. Look at every Short, judge which work without the longform, weigh their numbers (swipe-aways, watch time); John approves the list. Then post them: check whether the vidIQ connection (Instagram Reels, some TikTok) can do the posting before building our own. |
| 14 | YouTube stats: pull analytics, show insights | Auto | YouTube Analytics API. |
| 15 | Stats from other platforms | Prep | Probably by importing CSV exports. Their APIs are limited. |
| 16 | Substack backups (posts + subscriber list) | Auto/Prep | Bring in the existing ChatGPT-written tools. The subscriber export may stay manual. |
| 17 | Substack Notes queue: write ahead, get reminded on the day, copy with one click | Remind | No scheduling API exists. |
| 18 | SDAM support group checklist: draft Reddit reminder posts, check Eventbrite and Zoom links work | Prep/Remind | You post to Reddit yourself. Reddit is strict about automated self-promotion. |
| 19 | Notebook: make CapCut projects open there (path fix-up script) | n/a | Only if needed. The `H:` mapping didn't work; CapCut saved real `D:` paths. |

## Parked (not until there's a real need)

- Remote access to the desktop (Tailscale)
- Phone or tablet app
- Desktop wrapper (Electron)
- Running HeartQuarters on the notebook
