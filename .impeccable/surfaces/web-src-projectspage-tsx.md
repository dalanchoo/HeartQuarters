---
version: 1
slug: "web-src-projectspage-tsx"
primary_target: "web/src/ProjectsPage.tsx"
related_targets: ["web/src/styles.css","web/src/App.tsx"]
---

# Video Projects (and the app shell)

Scope: the whole HeartQuarters app shell, starting from the Video Projects page, the model screen. Mode: Operate.
Audience and job: John alone, long desktop sessions, running video projects and choosing packaging.
Constraints: PRODUCT.md and DESIGN.md interface rules (compact, Title Case, ▶/▼ sections, white cards).

## Direction contract

THESIS: HeartQuarters as a contact sheet: John's work laid out like frames on film, his choices marked in red grease pencil. It refuses the grey dashboard with one pink accent.

OWN-WORLD: Charcoal shell (top bar and project list). Neutral sheet-grey working ground, white panels. Thumbnails and versions sit on a near-black film strip with amber frame labels. The chosen item is ringed in grease-pencil red; amber marks work in progress. Segoe UI throughout; flat controls; a section's main action is a charcoal button, everything else clickable text.

STORY: John sees which project he is in, what stage it has reached and which version is chosen, then acts on it.

FIRST VIEWPORT: Charcoal top bar with page tabs, the active one underlined in red. Charcoal project list on the left, the open project ringed in red. On the right the project title and facts, then its versions and drafts as a film strip with the chosen one ringed, then the collapsible sections. Signature interaction: the red ring is drawn on when something is chosen.

FORM: Contact Sheet, position 1 on the ordered list; seed:fd44f4111bae2a3e.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
