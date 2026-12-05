---
name: HeartQuarters
description: John's contact sheet for running Heart Mind Fusion content work.
colors:
  charcoal: "#23262b"
  charcoal-raised: "#2d3036"
  film-black: "#1a1c20"
  sheet-grey: "#ecebe8"
  print-white: "#ffffff"
  ink: "#1f2125"
  muted: "#6b6f76"
  rule-line: "#d9d7d2"
  frame-text: "#e9e8e4"
  frame-muted: "#a2a6ad"
  grease-red: "#d2412f"
  red-wash: "#fbe9e5"
  safelight-amber: "#e3a23b"
  amber-text: "#8a5a0a"
  link-blue: "#34567a"
  control-edge: "#c4c2bd"
  done-green: "#2f7d4f"
  stop-red: "#b3261e"
  focus-blue: "#508ee2"
typography:
  headline:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "1.35rem"
    fontWeight: 700
  title:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 700
  section:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 600
  body:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 400
    lineHeight: 1.3
  small:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 400
  frame-label:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 700
    letterSpacing: "0.03em"
  label:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 700
    letterSpacing: "0.05em"
rounded:
  frame: "2px"
  tag: "4px"
  field: "6px"
  button: "7px"
  section: "8px"
  card: "10px"
  ring: "12px"
  pill: "999px"
spacing:
  xs: "0.2rem"
  sm: "0.4rem"
  md: "0.6rem"
  lg: "0.85rem"
  page: "1.25rem"
components:
  button:
    backgroundColor: "{colors.print-white}"
    textColor: "{colors.charcoal}"
    rounded: "{rounded.button}"
    padding: "0.1rem 0.75rem"
    height: "24px"
  button-main:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.print-white}"
    rounded: "{rounded.button}"
    padding: "0.1rem 0.75rem"
  button-chosen:
    backgroundColor: "{colors.red-wash}"
    textColor: "{colors.grease-red}"
    rounded: "{rounded.button}"
  text-action:
    textColor: "{colors.link-blue}"
    padding: "0.1rem 0.3rem"
  text-action-delete:
    textColor: "{colors.stop-red}"
  top-bar:
    backgroundColor: "{colors.charcoal}"
    textColor: "{colors.frame-text}"
    height: "54px"
  project-list:
    backgroundColor: "{colors.charcoal-raised}"
    textColor: "{colors.frame-text}"
    width: "290px"
  film-strip:
    backgroundColor: "{colors.film-black}"
    rounded: "{rounded.tag}"
  film-frame-label:
    textColor: "{colors.safelight-amber}"
    typography: "{typography.frame-label}"
  card:
    backgroundColor: "{colors.print-white}"
    rounded: "{rounded.card}"
    padding: "0.6rem 0.85rem"
  section:
    rounded: "{rounded.section}"
    padding: "0.6rem 0.8rem"
  text-input:
    backgroundColor: "{colors.print-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0.4rem 0.55rem"
---

# Design System: HeartQuarters

## Overview

**Creative North Star: "The Contact Sheet"**

HeartQuarters is laid out like a photographer's contact sheet: John's work sits in frames, and his choices are ringed in red grease pencil. A charcoal frame (the top bar and the project list) holds a neutral grey sheet with white panels. Versions and drafts appear as thumbnails on a strip of near-black film, each with an amber frame label.

It is a working tool for one person in long desktop sessions, so the world stays in its place: it lends colour, the film strip and the red ring, and never the layout. Navigation, sections, tables and controls are standard and familiar. Screens are dense, with small gaps, because John checks many things in one sitting.

The Video Projects page is the model screen. A new page should look like it belongs next to it.

**Key Characteristics:**
- Charcoal frame around a neutral grey sheet with white panels.
- Packaging versions and drafts shown as thumbnails on a film strip.
- Whatever is chosen or open is ringed in grease-pencil red.
- Flat controls; most actions are clickable text, few are buttons.
- Compact, Title Case, collapsible sections with the ▶ / ▼ triangle.

## Colors

A neutral photographic palette: charcoal and film black for the frame, grey and white for the sheet, one red for choices, amber for frame labels.

### Primary
- **Grease Red** (`grease-red`): the chosen or open thing, always as a ring or an outline: the open project, the chosen film frame, the active top tab's underline, chosen options in a group. Never a fill for large areas, never decoration.
- **Red Wash** (`red-wash`): the faint background behind a chosen button or option, always with a Grease Red border and text.

### Secondary
- **Safelight Amber** (`safelight-amber`): frame labels on the film strip (V01, D03), and the dot or bullet that marks work in progress. **Amber Text** (`amber-text`) is the readable dark amber for in-progress words on white.
- **Link Blue** (`link-blue`): clickable text.
- **Focus Blue** (`focus-blue`): the 3px keyboard focus outline.

### Neutral
- **Charcoal** (`charcoal`): the top bar. **Charcoal Raised** (`charcoal-raised`): the project list. Inside both, text is **Frame Text** and secondary text **Frame Muted**.
- **Film Black** (`film-black`): the film strip.
- **Sheet Grey** (`sheet-grey`): the page behind the white panels; table heading rows.
- **Print White** (`print-white`): cards, sections, buttons, text boxes.
- **Ink** (`ink`) and **Muted** (`muted`): main and secondary text on the sheet.
- **Rule Line** (`rule-line`): borders and dividers. **Control Edge** (`control-edge`): button and dropdown borders.

### Status
- **Done Green** (`done-green`) and **Stop Red** (`stop-red`): success and errors; Stop Red is also the delete text. Status pills keep soft tinted backgrounds with dark matching text (linked green, review amber, clean blue, unknown grey). The video-steps bar uses #1d9e75 for finished steps.

### Named Rules
**The Grease Pencil Rule.** Red means "this one is chosen or open", and it is drawn as a ring or outline around the thing, never as a block of colour.

**The Frame Rule.** Charcoal belongs only to the frame (top bar, project list) and the film strip. Content always sits on the grey sheet and white panels.

## Typography

**Body Font:** Segoe UI (with system-ui, sans-serif). The root size is 14px.
**Mono Font:** Consolas, only for file names, codes and paths (0.8rem).

**Character:** The Windows system font, so the app reads as a native tool on John's computer. Hierarchy comes from size and weight only.

### Hierarchy
- **Headline** (700, 1.35rem): the page or project title ("023 SDAM & Grief").
- **Title** (700, 1.15rem): a heading inside a page.
- **Section** (600, 1.05rem): the summary line of a top-level collapsible section.
- **Body** (400, 0.9rem, line-height 1.3): table and list text, buttons, fields, clickable text.
- **Small** (400, 0.8rem): hints, dates and table headings. Not for main content.
- **Frame Label** (700, 0.78rem, 0.03em spacing, tabular figures, Safelight Amber): the name under a film frame.
- **Label** (700, 0.72rem, uppercase, 0.05em spacing, Muted): small group labels such as "NOTES".

### Named Rules
**The Title Case Rule.** Labels, buttons and section headings use Title Case ("Open Video Folder"). Explanatory sentences use sentence case.

**The Readable Row Rule.** Main content in tables and lists stays around 0.9rem.

## Layout

A charcoal top bar (about 54px) holds the brand, the page tabs and the AI sign-in status. Below it most pages split into a resizable charcoal project list (default 290px) and a scrolling grey content area (padding 1rem 1.25rem); the two scroll separately.

Content sits on white cards with collapsible sections inside. Spacing is compact: rows 0.13 to 0.35rem apart, sections 0.6rem. Fields side by side line up as label, box, then help text. Long tables scroll inside their own box with a sticky heading row and wrap long text instead of scrolling sideways. The film strip wraps its frames onto new rows and is only as wide as its frames. The app is built for a large desktop window; there is no phone layout.

## Elevation & Depth

Flat. Depth comes from the charcoal frame against the grey sheet, and white panels on grey with thin borders. No control or panel casts a shadow; buttons do not move when pressed. Shadows appear only on things that float.

### Shadow Vocabulary
- **Floating** (`0 2px 8px rgba(0,0,0,0.12)`): pop-up messages and menus.
- **Dialog** (`0 6px 18px #0002`): modal windows.

### Named Rules
**The Flat Sheet Rule.** Nothing on the sheet casts a shadow. State is shown by colour, border and the red ring.

## Shapes

Gently rounded. Film frames 2px, tags 4px, fields and links 6px, buttons 7px, sections 8px, cards 10px. The red ring around a chosen thing is rounder (10 to 12px) than the thing itself, so it reads as drawn around it. Borders are 1px.

## Components

### The Film Strip (signature)
Packaging versions and drafts on Video Projects and Substack writings (`FilmStrip.tsx`).
- **Film:** Film Black, 4px radius, wraps frames onto rows, as wide as its frames.
- **Frame:** the version's thumbnail (`Thumbnail/Thumbnail.png`, else its first picture) at 7.5rem wide, 16:9, with the amber Frame Label under it. A version with no picture shows an empty frame marked "No Thumbnail".
- **Hover:** a grey outline around the frame. **Chosen:** a 3px Grease Red ring, offset 3px, drawn on with a short shrinking animation (none when reduced motion is on).
- Each frame is a real button with `aria-pressed`, so choosing works by keyboard.

### Clickable Text
- **The rule (John, 2026-12-04):** a button is only for the one main thing a section exists to do and for choosing one of a group. Everything else is clickable text: opening things, Rename, Edit, Clone, Delete.
- **Look:** Link Blue, 600 weight, no box. Hover turns it Grease Red. Delete is Stop Red text, darker on hover, and always asks for confirmation.
- **One look per row:** actions sitting together share the same look.
- It is always underlined (a soft underline that turns solid on hover), so it never looks like plain text (John, 2026-12-05).
- In code it is a `<button className="text-action">` (add `delete-action` for delete).

### Buttons
- **Shape:** 7px radius, 24px minimum height, padding 0.1rem 0.75rem, 600 weight, 0.9rem.
- **Default:** Print White, Charcoal text, Control Edge border. Flat.
- **Hover / Press:** border turns Charcoal; pressing darkens the face (#e6e4e0). Focus: 3px Focus Blue outline.
- **Main action:** one per section, the thing the section exists for (Make All Drafts, Propose Recut Shorts, Generate, Upload, Create): Charcoal face and border, white text; hover lifts to #3a3d44. In code `className="main-action"`. Never in the charcoal frame, where it would disappear, and never on a destructive action.
- **Chosen:** Red Wash background, Grease Red text and border.
- **Disabled:** half opacity.
- **AI send buttons** keep their own tints (orange Claude, green Codex, blue Gemini), flat.

### Dropdowns
Native `<select>` styled like buttons, with a small charcoal triangle on the right.

### Cards and Sections
- **Card:** Print White, 1px Rule Line border, 10px radius, padding 0.6rem 0.85rem. Every page's content sits on one.
- **Collapsible section:** a `<details className="yt-section">` with a 1px border, 8px radius, padding 0.6rem 0.8rem and a 600-weight summary. The triangle sits before the title; counts and dates follow in Muted ("Drafts (10)").

### Inputs
Print White, 1px Rule Line border, 6px radius, the app font. Focus turns the border Grease Red with a Red Wash ring.

### Navigation
- **Top tabs:** Frame Text on Charcoal. Hover lightens the background. The active tab is white with a 3px Grease Red underline.
- **Project list:** compact rows of number, title and grey counts on Charcoal Raised. The open project is ringed in Grease Red (12px radius), drawn on when chosen. Children indent beneath their parent.

### Chat List
The Chat page's left list works like other AI chat tools (John, 2026-12-04): plain text rows, no boxes.
- **New Chat** and **New Folder** are rows with a small line icon (plus, folder-plus); the hide-list toggle is an icon beside New Chat.
- **Folders** show a folder icon that is open or closed with the folder, in place of the ▶/▼ triangle. A folder's New, Rename and Delete (red) appear as small clickable text only while the pointer or keyboard is on its row; otherwise the row shows its chat count.
- **Chats** are text rows with their message count; hover lightens the row, and the open chat is ringed in Grease Red.
- Small "Folders" and "Chats" labels separate the two groups. The open chat's Rename, Clear and Delete sit in its header as clickable text.

### Tables
`channel-table`: plain-text headings on Sheet Grey that stick to the top, 1px row dividers, numbers right-aligned in tabular figures. Sortable headings are a borderless control with ▼/▲, Grease Red on hover.

### Work in Progress
Anything an AI or a job is doing right now: a Short's "AI is working…" or "copying the CapCut project…", a brief step that is working, a running analysis or Shorts review. Amber Text in 600 weight, led by a small Safelight Amber dot that pulses gently (still when reduced motion is on); in a list, the bullet itself turns amber. In code `className="in-progress"`. Finished is Done Green and failed is Stop Red, so a status reads amber, then green or red.

### Notices
Error, next-step and upload-hint boxes have a full 1px border and a tinted background (red, amber, blue), never a stripe down one side.

## Do's and Don'ts

### Do:
- **Do** put a page's content on white cards on the grey sheet, like Video Projects.
- **Do** show packaging versions and drafts with `FilmStrip`, never as a row of version buttons.
- **Do** ring the chosen or open thing in Grease Red.
- **Do** use clickable text for everything except a section's main action and choosing one of a group; Delete is red text.
- **Do** use `<details className="yt-section">` with the triangle for anything collapsible, counts and dates in Muted after the title.

### Don't:
- **Don't** fill large areas with Grease Red or use it for headings or decoration.
- **Don't** use charcoal for content areas; it belongs to the frame and the film strip.
- **Don't** add shadows to panels, sections, tables or buttons.
- **Don't** put a stripe down one side of a box; use a full border and a tint.
- **Don't** imitate materials (fake grain, hand-drawn wobble on the ring, sprocket holes).
- **Don't** build a collapsible area from a button with ▶/▼ inside it.
