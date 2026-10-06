---
name: OhMyFiles
description: A warm, clean workbench for private local file tools.
colors:
  primary: "#315c40"
  primary-hover: "#264a33"
  ground: "#f8f9f5"
  surface: "#fff"
  ink: "#292c26"
  muted: "#62685e"
  line: "#dfe3d8"
  pdf-surface: "#f4e7de"
  pdf-ink: "#9c442f"
  image-surface: "#e8eddb"
  image-ink: "#506a32"
  audio-surface: "#eee8f3"
  audio-ink: "#6d4e8d"
  video-surface: "#e1ebf0"
  video-ink: "#386783"
  selected-surface: "#e5eadb"
  selected-ink: "#395330"
  focus: "#617e3b"
typography:
  headline:
    fontFamily: "Manrope, sans-serif"
    fontWeight: 600
  title:
    fontFamily: "Manrope, sans-serif"
    fontWeight: 700
    fontSize: "14px"
    letterSpacing: "-0.2px"
  body:
    fontFamily: "DM Sans, sans-serif"
    fontWeight: 400
    fontSize: "12px"
  label:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "11px"
rounded:
  field: "5px"
  compact: "6px"
  icon: "8px"
  panel: "12px"
spacing:
  compact: "8px"
  row: "12px"
  grid: "16px"
  inset: "20px"
  panel: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "7px"
    padding: "12px 20px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.compact}"
    padding: "9px 13px"
  filter-selected:
    backgroundColor: "{colors.selected-surface}"
    textColor: "{colors.selected-ink}"
    rounded: "{rounded.compact}"
    padding: "8px 15px"
  category-card:
    rounded: "{rounded.panel}"
    padding: "24px"
---

# Design System: OhMyFiles

## Overview

**Creative North Star: "The Warm Local Workbench"**

The warm, clean utility workbench pairs pale green paper with charcoal text, compact functional controls and colorful file categories.
Manrope gives headings a friendly geometric voice while DM Sans keeps dense settings and tool descriptions readable.

Privacy is visible through the recurring file-to-browser-to-download diagram and quiet green assurance panels.
Rounded category planes and restrained SVG outlines supply the playful character.

**Key Characteristics:**

- Warm pale green ground with white processing surfaces.
- Four consistent category color pairs.
- Compact interface copy and geometric headings.
- Visible local processing reassurance.

## Colors

The palette uses restrained forest green actions, warm neutral surfaces and distinct pastel file categories.

### Primary

- **Forest green:** Primary file selection, processing and download actions.
- **Deep forest green:** Primary button hover.
- **Olive focus:** Shared keyboard focus indicator.

### Secondary

- **Clay PDF:** Warm surface and dark clay ink for PDF cards, tool symbols and upload icons.
- **Leaf image:** Pale leaf surface and olive ink for image tools.
- **Lavender audio:** Muted lavender surface and purple ink for audio tools.
- **Sky video:** Pale blue surface and blue ink for video tools.

### Neutral

- **Warm ground:** Page canvas and offline drawer.
- **White surface:** Processing workspace and secondary buttons.
- **Charcoal ink:** Main text.
- **Muted olive gray:** Supporting descriptions and metadata.
- **Pale divider:** Workspace outlines and list separators.
- **Selected leaf:** Filter selection uses a subdued leaf surface and darker green text.

**The Category Pair Rule.** Carry each file category’s surface and ink pair from directory cards into tool symbols and upload icons.

## Typography

**Heading Font:** Manrope, with sans-serif fallback.
**Body Font:** DM Sans, with sans-serif fallback.

Both families are self-hosted through Fontsource.
Manrope uses loaded weights 600 and 700; DM Sans uses 400, 500 and 600.

### Hierarchy

- **Hero headline:** Manrope 600, 64px desktop with 1.12 line height and tight tracking; intermediate widths use 58px and 49px, and the final mobile override uses 40px with 1.08 line height.
- **Page heading:** Manrope 600, 42px desktop, 34px tablet for tool headings and 32px mobile.
- **Section heading:** Manrope 600, typically 21-25px, with larger privacy headings.
- **Tool title:** Manrope 700, 14px desktop and 13px at narrower widths.
- **Body:** DM Sans, typically 12-16px depending on context, with generous 1.65-1.9 line height in descriptive copy.
- **Label:** DM Sans, typically 10-12px for settings, filters and metadata.

The ramp is context-sensitive rather than a single mathematical scale.
Tiny artwork labels and diagram notes are not reusable typography roles.

## Layout

Main content has a maximum width of 1184px; the header and footer reach 1280px.
Desktop gutters are 48px, tablet gutters are 28px, and mobile gutters are 20px.
Category cards use four columns, then two columns at 650px.
Tool directories use three columns, two at 900px, and one at 650px.
Processing screens pair a flexible workspace with a 270px guide; the guide narrows to 210px at 900px and stacks below the workspace at 650px.
Settings remain a two-column grid, while result statistics change from four to two columns on mobile.

The recurring spacing vocabulary is compact control gaps, generous panel insets and clear separation between major sections.
At mobile widths, the file artwork disappears and a compact privacy diagram precedes search.
Desktop category navigation is hidden at the same breakpoint.

## Elevation & Depth

Most structure comes from tonal layering and thin borders.
Search carries a shallow ambient shadow, file artwork casts diffuse shadows and the offline drawer uses a broad side shadow against a translucent backdrop.

### Shadow Vocabulary

- **Search lift:** `0 7px 20px -16px #33462b60`.
- **File artwork:** `0 14px 27px -16px #33352a50`.
- **Drawer separation:** `-10px 0 50px #20291e20`.

**The Quiet Structure Rule.** Use thin separators and tonal surfaces to organize workspaces; reserve soft shadows for search, floating file artwork and the offline drawer.

## Shapes

Panel and category surfaces use gently rounded 12px corners.
Small icon containers use 8px corners, fields use 5px corners and compact secondary controls use 6px corners.
Primary buttons use a slightly distinct 7px radius.
Upload regions pair dashed outlines with 8px corners.
Status and success indicators are circular.
Icons are inline SVG with rounded stroke caps and joins, ordinarily a 1.7px stroke on a 24px view box.

## Components

### Buttons

Primary actions are compact forest green buttons with white text and a darker hover surface.
Secondary buttons use white surfaces, green text and a pale green border; hover adds a pale green fill.
Text actions are quiet green with transparent backgrounds.
All controls share a 3px olive focus outline offset by 4px.
Disabled buttons retain their shape and reduce opacity to 0.45.

### Chips

Category filters use understated rounded controls with transparent unselected surfaces.
Selection introduces a pale leaf fill, a pale green border and dark green text.
Workspace status labels use smaller tonal rectangles and sentence case.

### Cards / Containers

Category cards pair pastel surfaces with category ink and a subtle brightness change on hover.
Processing containers use white surfaces, pale borders and clipped rounded corners.
Tool directory rows are separated by bottom borders, with colored icon blocks and a small right arrow.
Their headings turn green on hover and the arrow moves 3px.

### Inputs / Fields

Search uses a white outlined panel, a leading SVG icon and a flexible borderless input.
Settings fields use pale near-white backgrounds, thin green gray outlines and compact rounded corners.
Native sliders and checkboxes use green accents.
Focus remains visible through the shared outline.

### Navigation

Desktop category navigation uses plain 14px links with generous spacing.
Hover and current location use olive green.
The compact Offline Status button remains visible on mobile when category navigation is hidden.

### Local Privacy Diagram

The signature diagram connects file, browser and download with SVG outlines and arrows.
A pale green backing and thin separator keep its privacy statements readable without turning them into a promotional banner.
Its compact mobile variant replaces the larger category artwork.

### Motion and Feedback

File artwork lifts and straightens on hover using a 220ms easing curve.
Drag targets change their surface, and processing uses native progress or a sliding indeterminate bar.
Reduced motion disables animation and transitions globally.

## Do's and Don'ts

### Do:

- **Do** use category color pairs consistently across cards, symbols and upload icons.
- **Do** keep the visible focus outline and respect reduced motion.
- **Do** use quiet separators for tool rows and settings structure.
- **Do** preserve the local processing diagram and privacy reassurance.

### Don't:

- **Don’t** use category colors as interchangeable decoration.
- **Don’t** remove visible keyboard focus from compact controls.
- **Don’t** promote one-off hero artwork geometry into shared component tokens.

Not canonized: Unicode arrow glyphs in file reorder buttons are a build defect under the SVG icon standard; tiny one-off illustration and diagram labels are not reusable type roles.
