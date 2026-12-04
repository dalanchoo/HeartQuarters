---
name: HeartQuarters
description: John's studio workbench for running Heart Mind Fusion content work.
colors:
  warm-paper: "#f6f5f2"
  card-white: "#ffffff"
  ink: "#1f1d1a"
  pencil-grey: "#77726a"
  rule-line: "#e4e1db"
  heart-rose: "#b5476b"
  rose-wash: "#f6e6ec"
  done-green: "#2f7d4f"
  stop-red: "#b3261e"
  tool-face: "#edf1f7"
  tool-face-hover: "#dce8f8"
  tool-edge: "#b5bdc9"
  tool-navy: "#273b58"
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
  label:
    fontFamily: "Segoe UI, system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 700
    letterSpacing: "0.05em"
rounded:
  tag: "4px"
  field: "6px"
  button: "7px"
  section: "8px"
  card: "10px"
  pill: "999px"
spacing:
  xs: "0.2rem"
  sm: "0.4rem"
  md: "0.6rem"
  lg: "0.85rem"
  page: "1.25rem"
components:
  button:
    backgroundColor: "{colors.tool-face}"
    textColor: "{colors.tool-navy}"
    rounded: "{rounded.button}"
    padding: "0.1rem 0.75rem"
    height: "24px"
  button-hover:
    backgroundColor: "{colors.tool-face-hover}"
  button-chosen:
    backgroundColor: "{colors.rose-wash}"
    textColor: "{colors.heart-rose}"
  card:
    backgroundColor: "{colors.card-white}"
    rounded: "{rounded.card}"
    padding: "0.6rem 0.85rem"
  section:
    rounded: "{rounded.section}"
    padding: "0.6rem 0.8rem"
  text-input:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "0.4rem 0.55rem"
  nav-tab-active:
    backgroundColor: "{colors.rose-wash}"
    textColor: "{colors.heart-rose}"
    rounded: "{rounded.field}"
  table-heading:
    backgroundColor: "{colors.warm-paper}"
    textColor: "{colors.pencil-grey}"
    typography: "{typography.small}"
---

# Design System: HeartQuarters

## Overview

**Creative North Star: "The Studio Workbench"**

HeartQuarters is a calm, well-organised desk for one person who works at it for hours. Everything is within reach, a lot fits on one screen, and nothing shouts. The page is warm paper; the work sits on white cards; sections open and close with a triangle so John decides what is on the desk right now.

The look is quiet and practical. Colour carries meaning, not decoration: Heart Rose marks what is chosen or active, green marks what is done, red marks what is wrong. Everything else is ink, pencil grey and thin rule lines. Screens are dense, with small gaps between rows and sections, because John checks many things in one sitting.

The Video Projects page is the model screen. A new page should look like it belongs next to it.

**Key Characteristics:**
- Warm paper background, white cards, thin warm-grey borders.
- Dense: small gaps, readable 0.9rem text, little empty space.
- Rose accent only for the chosen, active or current thing.
- Collapsible sections with the ▶ / ▼ triangle and grey counts in the heading.
- Title Case for labels, buttons and headings.

## Colors

A warm neutral desk with one rose accent and a cool blue-grey reserved for buttons.

### Primary
- **Heart Rose** (`heart-rose`): the brand colour. The HeartQuarters name, the active top tab, the chosen item in a group, sort headings on hover, trim handles. Never a large fill.
- **Rose Wash** (`rose-wash`): the soft background behind a chosen or active thing (the open project in the sidebar, the active tab, a chosen option, John's chat messages).

### Secondary
- **Tool Face / Tool Navy / Tool Edge** (`tool-face`, `tool-navy`, `tool-edge`, hover `tool-face-hover`): the cool blue-grey family used only by buttons and dropdowns, so things you press are told apart from content.
- **Focus Blue** (`focus-blue`): the 3px keyboard focus outline on buttons, links and summaries.

### Neutral
- **Warm Paper** (`warm-paper`): the page background, table heading rows, quiet inner boxes (transcripts, chat replies).
- **Card White** (`card-white`): cards, the top bar, the sidebar, text boxes.
- **Ink** (`ink`): main text.
- **Pencil Grey** (`pencil-grey`): counts, dates, hints, table headings, the triangle.
- **Rule Line** (`rule-line`): every border and divider.

### Status
- **Done Green** (`done-green`) and **Stop Red** (`stop-red`): success and errors. Status pills use soft tinted backgrounds with dark matching text (linked green, review amber, clean blue, unknown grey). The video-steps bar uses a stronger teal-green (#1d9e75) for finished steps.

### Named Rules
**The One Rose Rule.** Heart Rose means "this one is chosen or active". It is never used for decoration, headings or plain emphasis.

## Typography

**Body Font:** Segoe UI (with system-ui, sans-serif). The root size is 14px.
**Mono Font:** Consolas, only for file names, codes and paths (0.8rem).

**Character:** The Windows system font, so the app feels like a native tool on John's computer. Hierarchy comes from size and weight, never from a second display font.

### Hierarchy
- **Headline** (700, 1.35rem): the page or project title ("023 SDAM & Grief"), with a grey note beside it.
- **Title** (700, 1.15rem): a heading inside a page.
- **Section** (600, 1.05rem): the summary line of a top-level collapsible section.
- **Body** (400, 0.9rem, line-height 1.3): table and list text, buttons, fields. Tables may use 0.85rem.
- **Small** (400, 0.8rem): hints, secondary details, dates and table headings. Not for main content.
- **Label** (700, 0.72rem, uppercase, 0.05em spacing, Pencil Grey): small group labels such as "NOTES".

### Named Rules
**The Readable Row Rule.** Main content in tables and lists stays around 0.9rem. Small text is for hints only.

**The Title Case Rule.** Labels, buttons and section headings use Title Case ("Reference Photo", "Open Video Folder"). Explanatory sentences use normal sentence case.

## Layout

A fixed top bar (about 54px) holds the brand, the page tabs and the AI sign-in status. Below it most pages split into a resizable left list (default 290px, white) and a scrolling content area on Warm Paper (padding 1rem 1.25rem). The list and the content scroll separately.

Content sits on white cards (margin-bottom 0.6rem) with collapsible sections inside. Spacing is compact: rows are 0.13 to 0.35rem apart, sections 0.6rem. Fields that sit side by side line up as label on top, box, then help text underneath. Long tables scroll inside their own box with a sticky heading row and wrap long text instead of scrolling sideways. Some panels narrow to one column below about 800px, but the app is built for a large desktop window.

## Elevation & Depth

The workbench is flat. Cards, sections, tables, the sidebar and buttons have no shadow; depth comes from white cards on Warm Paper and thin Rule Line borders. Shadows appear only on things that float (menus, pop-up messages, dialogs).

### Shadow Vocabulary
- **Floating** (`0 2px 8px rgba(0,0,0,0.12)`): small pop-up messages and menus.
- **Dialog** (`0 6px 18px #0002`): modal windows.

### Named Rules
**The Flat Desk Rule.** Nothing that holds content casts a shadow. Only things floating above the page do.

## Shapes

Gently rounded throughout. Small tags and step markers 4px, fields and links 6px, buttons 7px, sections 8px, cards 10px, round dots and pills fully round. Borders are always 1px Rule Line; a chosen card or item swaps its border to Heart Rose.

## Components

### Clickable Text (new direction, John, 2026-12-04)
John finds the app has too many buttons. Going forward, many actions become plain clickable text instead of buttons.
- **Look:** text in Tool Navy, no box, no border. On hover it turns Heart Rose and shows the pointer. Keyboard focus shows the Focus Blue outline.
- **The rule (John, 2026-12-04):** a button is only for the one main thing a section exists to do (Make Drafts, Generate, Create V01) and for choosing one of a group (V01, V02). Everything else is clickable text: opening things, Rename, Edit, Clone, and Delete.
- **Delete is red clickable text** (Stop Red, darker on hover). It still asks for confirmation before it does anything.
- **One look per row:** actions sitting together in a row share the same look, so a row never mixes buttons and text without a reason from the rule above.
- It is still a real `<button>` (or link) in the code, styled as text, so the keyboard and screen readers treat it correctly.

### Buttons
- **Character:** flat tools (John, 2026-12-04): no shadow and no press movement. The blue-grey face and border are what make a button read as a button.
- **Shape:** 7px radius, 24px minimum height, padding 0.1rem 0.75rem, 600 weight, 0.9rem.
- **Default:** Tool Face background, Tool Navy text, Tool Edge border.
- **Hover / Press / Focus:** hover turns Tool Face Hover with a bluer border; pressing darkens it a step further (#cbdcf3). Focus is a 3px Focus Blue outline.
- **Chosen (one of a group):** Rose Wash background, Heart Rose text and border.
- **Disabled:** half opacity.
- **AI send buttons** keep their own tinted faces (orange Claude, green Codex, blue Gemini), also flat.

### Dropdowns
Native `<select>` styled to match buttons, with a small navy triangle on the right.

### Cards and Sections
- **Card:** white, 1px Rule Line border, 10px radius, padding 0.6rem 0.85rem. Every page's content sits on one.
- **Collapsible section:** a `<details>` with a 1px border, 8px radius, padding 0.6rem 0.8rem, and a 600-weight summary. The triangle sits before the title; counts and dates follow in Pencil Grey ("Drafts (10)", "About This Video · SDAM + Meaning").

### Inputs
White, 1px Rule Line border, 6px radius, app font (never a code font). Focus turns the border Heart Rose with a Rose Wash ring. Read-only fields are light grey. Inline-edit fields stay borderless until hover.

### Navigation
- **Top tabs:** plain text links, 6px radius. The active tab is Rose Wash with Heart Rose 600-weight text.
- **Sidebar list:** compact rows with a number, title and grey counts; hover is Warm Paper, the open item is Rose Wash. Children indent beneath their parent.

### Tables
`channel-table` style: plain-text grey headings on Warm Paper that stick to the top, 1px row dividers, numbers right-aligned in tabular figures. Sortable headings are a borderless sort control with ▼/▲, Heart Rose on hover. Headings are never buttons with a bubble.

### Status Pills
Small rounded tags (5px radius, 0.72rem, 700 weight) with a soft tinted background and dark matching text. The video-steps bar is a row of small boxes, grey when not done and green when done.

## Do's and Don'ts

### Do:
- **Do** put a page's content on a white card on the Warm Paper page, like Video Projects.
- **Do** use `<details className="yt-section">` with a triangle for anything collapsible, counts and dates in grey after the title.
- **Do** use clickable text (Tool Navy, Heart Rose on hover) for everything except a section's main action and choosing one of a group; Delete is red clickable text.
- **Do** show the chosen one of a group in Rose Wash with Heart Rose text and border.
- **Do** keep tables at about 0.9rem with sticky headings and wrapping text.
- **Do** keep buttons and dropdowns flat: colour and border show state, never a shadow.

### Don't:
- **Don't** put a button on every action; a row of buttons is a sign some should be clickable text.
- **Don't** invent other control looks (bordered links, pills as buttons, bubbles in table headings).
- **Don't** use Heart Rose for decoration or headings.
- **Don't** add shadows to cards, sections or tables.
- **Don't** build a collapsible area from a button with ▶/▼ inside it.
- **Don't** use the browser's code font in text boxes.
