# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One user: John, who makes the Heart Mind Fusion YouTube channel and Substack. He uses HeartQuarters alone, on his Windows computer, in a large desktop browser window. No phones and no other people. He keeps it open for long working sessions and checks many things in one sitting.

## Product Purpose

HeartQuarters is one window for all Heart Mind Fusion content work: video projects, Shorts, Substack writing, packaging (titles, descriptions, thumbnails), the expressions photo library, channel analytics and research. It does two jobs, equally important:

- Run the work: see projects, edit metadata, watch videos, start jobs ("make Shorts for this longform", "generate packaging", "publish this").
- Decide what to make next: use YouTube data and AI to compare the channel across topics, formats and traffic sources, and weigh a new video, follow-up, remake, new packaging or trim, with clear notes on what the evidence supports and where judgment is involved.

Success means John can do his content work and make those decisions without leaving the app.

## Positioning

A personal window over John's own Google Drive folder. Drive is the truth; the app only shows it, edits it and starts jobs. The jobs themselves are skills (plain instructions plus scripts) that any AI or a person can run without the app.

## Operating Context

- Content lives in `D:\Google Drive\HeartMind` (Video Projects, Writing, Assets\Expressions, HMF_SYS). See ARCHITECTURE.md for the full map.
- Work is done with several AIs (Claude, ChatGPT, Gemini), CapCut, YouTube, Substack, Instagram and TikTok (through vidIQ).
- Packaging is versioned (V01, V02...) with AI drafts (D01, D02...) that never overwrite versions.

## Capabilities and Constraints

- Local only: React + TypeScript screens (`web/`), Node engine (`server/`) on 127.0.0.1.
- Never delete, move or overwrite anything in Drive without John's OK; deleted things go to `D:\HeartQuarters Trash`.
- Restarting the engine cuts off a running YouTube upload.
- Terms John uses: "writing" (a Substack piece), "longform", "Shorts", "packaging", "version", "draft", "expression".

## Brand Commitments

- Name: HeartQuarters, for the channel Heart Mind Fusion.
- John's interface preferences in AGENTS.md are binding (Title Case labels, compact screens, ▶/▼ collapsible sections, white cards, ordinary buttons, readable tables). The Video Projects page is the model screen.
- Plain, unabbreviated wording: full sentences, units spelled out.

## Evidence on Hand

Real content only: John's own videos, Shorts, Substack posts, thumbnails, expression photos and YouTube analytics in Drive. No sample or invented data in screens.

## Product Principles

1. Drive is the truth; the app is a window and must lose nothing if deleted.
2. Dense and calm for long sessions: lots of information per screen, little wasted space.
3. Show the evidence and the uncertainty, so John makes the call.
4. Keep the familiar: one consistent pattern per kind of thing, modelled on Video Projects.
5. Safe by default: drafts never overwrite versions, nothing in Drive is destroyed silently.
