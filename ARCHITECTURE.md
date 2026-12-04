# HeartQuarters Architecture

HeartQuarters is a personal app for running Heart Mind Fusion content work:
see your projects, edit metadata, watch videos, and run jobs
("make Shorts for this long-form", "publish this") without leaving one window.

## Three layers

```
┌─────────────────────────────────────────────────────────┐
│  HeartQuarters app   (the window: view, edit, click,    │
│                       later: chat with an AI)           │
├─────────────────────────────────────────────────────────┤
│  Skills & tools      (the jobs: instructions + scripts, │
│                       runnable by any AI or by hand)    │
├─────────────────────────────────────────────────────────┤
│  Google Drive        (the truth: media, CapCut drafts,  │
│                       Packaging metadata)               │
└─────────────────────────────────────────────────────────┘
```

1. **Google Drive is the truth.** Everything that matters lives in
   `D:\Google Drive\HeartMind`. If HeartQuarters disappeared tomorrow, nothing
   would be lost.
2. **Skills and tools do the work.** The app is just a nice way to start them
   and see the results.
3. **The app is a window.** It shows what's in Drive, lets you edit it and
   starts jobs.

## Where things live

| What | Where |
|---|---|
| Video projects | `D:\Google Drive\HeartMind\Video Projects\NNN - Title\` |
| App-managed channel data | `Video Projects\_HeartQuarters\`: `Analytics\`, `Chat\`, `Comments\<videoId>.json`, `Ideas\`, `Research\<topic>\Reports\` (topic reports and follow-ups), `Shorts Review\<date>\` (what separates Strong from Weak Shorts: each AI's review, recommendations, summary and evidence, beside John's `Style History.txt`), `Templates\`. Legacy research reports are read from `Research\<topic>.json`. `Brainstorms\` holds conversations from the retired Ideas sidebar. |
| Metadata for each video | `...\Packaging\Vxx\YouTube.md` (and `TikTok.md`, `Instagram.md`, ... for Shorts). Already in use; the app reads these. Versions are numbered V01, V02, ... with no words in the name; `Notes.md` in a version holds what it tried (shown and edited in its own Notes box). One thumbnail per version: `Vxx\Thumbnail\Thumbnail.png` (or .jpg), with `Thumbnail\Source\` for `Thumbnail.psd` and the art it was made from. No Metadata, Covers or Exports folders. |
| Editing rules (skills) | `D:\Google Drive\HeartMind\HMF_SYS\Skills\HMF_Skills\` (`channel-basics`, `longform-edit`, `shorts-from-longform`, each a `SKILL.md` + `scripts\`); other people's skills in `HMF_SYS\Skills\Downloaded\`. `Video Projects\CLAUDE.md` (and `AGENTS.md`, `GEMINI.md`) only point there. |
| An episode's own edit settings | `NNN - Title\Longform\AI\project\episode.json` while editing; kept in `Longform\Intermediate\Edit Scripts\` afterwards |
| Substack writing | `D:\Google Drive\HeartMind\Writing\<My Journey / My Reflections / My Wisdom>\<piece>\` (John calls one a "writing") with `Drafts\*.docx` and `Packaging\Vxx\` laid out like a video's: `Substack.md`, `Notes.md`, `Thumbnail\Thumbnail.png` with `Thumbnail\Source\` for the art. The newest version's thumbnail is the preview. Older writings keep `Substack Metadata\Preview.png`, which is still read until they're moved. |
| Writing reference material | Brainstorms, transcripts, a video's script and other material behind a post live in `<piece>\Reference\`. They're listed separately and never offered as drafts. |
| Writing submissions | Submitted Word files live under `<piece>\Submissions\`. `<piece>\Submission Statuses.json` stores statuses by file path within the piece. |
| Links between Longforms and Substack writing | `<video project>\Related Writing.json` stores Writing-relative piece paths. Both tabs read it, and the Longform's Shorts share those same links. |
| Expressions library (thumbnail photos) | `D:\Google Drive\HeartMind\Assets\Expressions\<Category>\<Sub>\` with `<Name>.txt` (definition), `_<Name>.png` (reference), photos + `<photo>.txt` tags |
| Expression shot list | `D:\Google Drive\HeartMind\Assets\Expressions\Expression Shot List.json`; suggested looks, their video sources, and whether they have been photographed |
| Expression reference photo lists | `...\Assets\Expressions\Expression Starred Photos.json` (stars) and `Expression Reference Photos.json` (photos that show the AI what John looks like) |
| Video packaging expression choices | `Packaging\Drafts\Pair Expressions.json` stores manual picks for a pair's Make Drafts button. Each draft's `Conversation.json` stores the next-round choice and the references used by newer rounds. Older rounds read their references from `Requests.md`. |
| Shot reference pictures | `...\Assets\Expressions\_ShotReferences\<shot id>\` (AI target-look pictures and their job file) |
| Which YouTube video a piece is | `<piece folder>\YouTube Link.txt` (one line, the video address). The upload records in `data\youtube-uploads` are rebuilt from it when the engine starts. |
| Expression inbox | `D:\Google Drive\HeartMind\Assets\Expressions\_Inbox\`; photos and sidecars awaiting assessment and classification |
| Photo previews (cache) | `C:\Dev\HeartQuarters\data\thumbs` (made by FFmpeg; safe to delete) |
| Downloaded Substack archive | `HMF_SYS\Generated\Substack` (made by SubstackDownloader.py; not shown in the app yet) |
| Tools (standalone Python scripts the Tools tab runs) | `D:\Google Drive\HeartMind\HMF_SYS\Tools\` |
| Things deleted in the app | `D:\HeartQuarters Trash`, outside Drive so it isn't synced. Keep it on the same drive as Drive: deleting moves folders by renaming them. |
| HeartQuarters code | `C:\Dev\HeartQuarters` (Git), outside Drive |
| App cache and working files | `C:\Dev\HeartQuarters\data\` (ignored by Git; see the rule below: deleting it must lose nothing) |
| Per-machine settings | `C:\Dev\HeartQuarters\config.json` (made from `config.example.json`) |

**The skills stay in Drive** (`HMF_SYS\Skills`), not in Git: they are part of
the content work, and Drive keeps them backed up with the rest.

## Skills

A skill is a folder with a `SKILL.md` (plain-language instructions: what the
job is, how you like it done, with a `name` and `description` header) plus any
scripts it needs, in the open "Agent Skills" format that Claude Code, Codex and
Gemini CLI all read. There is one real copy of each skill, in `HMF_SYS\Skills`;
each AI on this computer gets a link (a Windows junction) in its own skills
folder (Claude Code: `C:\Users\dalan\.claude\skills\<name>`), so every AI sees
the same, current version. Gemini's Antigravity doesn't follow those links: it
reads a list file, `C:\Users\dalan\.gemini\config\skills.json`, naming the skill
folders to load, and the Skills page turns skills on and off in that file.

- **Never about one episode.** Skills and their scripts contain no episode's
  number, name, paths or settings. Those live in the episode's own files.

- **Plain files, no lock-in.** Markdown + scripts, so Claude, ChatGPT, Gemini
  or a person can follow them.
- **Scripts do the mechanical parts.** Instructions cover the judgement calls.
- **One job per skill.** Small and combinable.
- **Write about the job, not the AI tool** ("read the CapCut draft", not
  "use Claude's Read tool").

## The app

| Part | Choice |
|---|---|
| Screens | React + TypeScript (`web/`), served as a local web page |
| Engine | Node.js + TypeScript (`server/`), listening on 127.0.0.1 only |
| Cache | None yet. SQLite later if needed; always rebuildable from Drive. |
| Tools | Python scripts run as-is from the tools folder |

## AI inside the app

Buttons run an AI program John already has, in the background, using his own
subscription rather than an API key: Claude Code, OpenAI's Codex (ChatGPT) or
Google's Antigravity CLI (Gemini; the older Gemini CLI no longer serves personal accounts).
He picks the AI next to each button (`web/src/AiChoice.tsx`); each button remembers its
last choice in the browser, and the request carries it. There is no app-wide AI setting.
Jobs with several AIs let him choose each one: Write Brief (1st writes, 2nd and 3rd
review, each with its own vidIQ box, then the AI that picks the top 3), Channel analysis
(which AIs review, which one combines), and expression assessment (which AIs assess).
The top of the app shows each AI's sign-in and the model it uses (kept in
`data/ai-choice.json`).

- **vidIQ** is only for jobs with a vidIQ box, and only its read-only research tools
  (`VIDIQ_RESEARCH_TOOLS` in `server/ai.ts`). Claude uses John's claude.ai connector;
  Codex has `vidiq` in `~/.codex/config.toml` but every call turns it off unless the job
  asks; Gemini's Antigravity CLI has it in `~/.gemini/config/mcp_config.json` and only gets
  permission for those tools when ticked. Each AI has its own vidIQ sign-in.

- Each job has one conversation, saved in `data/conversations.json` so a page reload or an engine restart
  keeps it (John, 2026-11-30). Only Clear conversation on a card forgets one. A turn cut off by a restart
  shows as stopped; a note carries it on in the same AI session. A conversation stays with its AI.
  If John picks another AI for a note, that AI takes over with the
  conversation's text and the files, but none of the first AI's memory. So
  anything that must last belongs in Drive, not only in a conversation.
- Codex can only write in the video's folder, CapCut's drafts folder, and its
  temporary and download folders. `server/ai.ts` sets this.
- Gemini is limited. Its commands run in a sandbox that can't write to Drive, and
  only its file-writing tool can write, only in the video's folder. So it can
  choose clips and write text, and Edit, Make and Regenerate refuse it up front.
  Never give it a `command(...)` allow rule: tested, that lets it re-run refused
  commands outside the sandbox. `geminiArgs` in `server/ai.ts` sets this.
- Claude has no such limit today: only its instructions keep it in its folders.
- Codex is installed in `C:\Progs\codex`, not with `npm install -g`. Run from
  inside the Claude desktop app (a Windows Store app), a global install lands in
  a private copy of `AppData` that HeartQuarters can't see. To update it:
  `npm install --prefix C:\Progs\codex @openai/codex@latest`.
- The names `claude.ts`, `ClaudeChat` and `/api/claude` are from before there
  was a choice. They now mean whichever AI is picked.

## Rules

- **Nothing important lives only in the app.** Metadata stays in the Packaging
  files in Drive.
- **The `data\` folder must always be safe to delete.** It may hold only things the
  app can rebuild (photo previews, AI scratch folders, the YouTube quota count,
  the Channel tab's saved list, upload records rebuilt from `YouTube Link.txt`) or
  that are disposable (unaccepted expression drafts, thumbnail reviews, the AI
  choice). Anything John chose, linked or would mind losing goes in Drive. A new
  feature that saves something must say which of the two it is, and if it is the
  second, store it in Drive and add a test that deletes `data\` and loses nothing.
- **Never overwrite or delete originals.** The app only reads, except where a
  feature is explicitly about writing (and then it writes new files or asks).
- **Git is for code only.** Media stays in Drive.
- **Secrets** (YouTube login, API keys) go in the Windows credential store,
  never in Git, Drive or chat.
- **Carbonite** should cover `C:\Dev`.

## Parked until there's a real need

Electron wrapper · remote access · phone app · running the app on the notebook
