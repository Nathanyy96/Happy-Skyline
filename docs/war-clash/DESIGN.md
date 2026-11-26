---
name: War Clash
description: Traditional Chinese full-screen 3D military command surface
colors:
  background: "#111d20"
  panel: "#142326ed"
  text: "#eef1df"
  muted: "#a7b9b5"
  accent: "#d9ee91"
  line: "#ffffff20"
  primary-ink: "#1b2b24"
  primary-hover: "#efffc0"
  hostile: "#e89d83"
typography:
  display:
    fontFamily: 'Barlow, "Microsoft JhengHei", sans-serif'
    fontSize: "31px"
    fontWeight: 900
    letterSpacing: "0.4px"
  body:
    fontFamily: '"Segoe UI", "Microsoft JhengHei", sans-serif'
    fontSize: "14px"
  headline:
    fontSize: "38px"
    fontWeight: 800
    letterSpacing: "2px"
  label:
    fontSize: "11px"
rounded:
  square: "0px"
spacing:
  compact: "8px"
  regular: "12px"
  control: "16px"
  panel: "20px"
  edge: "32px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.square}"
    padding: "13px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  panel-target:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    padding: "20px"
    width: "246px"
  equipment-card:
    rounded: "{rounded.square}"
    padding: "12px 15px"
    width: "165px"
---

# Design System: War Clash

## Overview

**Creative North Star: "The Battlefield Command Surface"**

The implemented interface surrounds a full-screen 3D battlefield with dense, restrained command tools. Dark teal panels, pale operational text and lime commands maintain separation from olive ground and faction-colored models. This name describes the existing surface rather than a newly approved brand identity.

A grounded military material direction is requested, but current procedural geometry and terrain remain prototype/toy-like. This system records the public-test implementation; it does not certify realism, crisp output or commercial finish.

**Key Characteristics:**
- Map-led command with edge-aligned overlays.
- Square, thin-bordered operational controls.
- Traditional Chinese functional copy and condensed Latin branding.
- Collapsible mobile information with persistent help access.

## Colors

### Primary

Command lime is used for primary actions, selected production tabs, progress and friendly status. Primary ink gives these filled actions dark readable labels. The primary-hover token brightens the action on hover.

### Secondary

Hostile peach marks enemy defense bars. Nearby hostile labels use related local CSS shades; preserve their actual semantics when extracting additional tokens.

### Neutral

Background is deep teal. Panel is an alpha-bearing dark teal, not the old opaque approximation. Warm pale text and muted gray-green labels establish hierarchy; translucent white lines separate controls without heavy boxes.

**The Command Accent Rule.** Use command lime for actionable or friendly state, and hostile peach for enemy defense.

## Typography

The brand uses a locally served Barlow Condensed Bold file registered as `Barlow`; its implemented CSS requests weight 900 although the supplied face is 700. Preserve this documented distinction until typography is deliberately adjusted. Body controls use Segoe UI followed by Microsoft JhengHei and a generic sans-serif fallback; Chinese text depends on platform fonts.

Display is the Latin wordmark, headline is the mission title, and label is dense supporting information. The mobile wordmark becomes 22px, its subtitle 10px, and the collapsed mission title 22px. Main controls generally use 12–14px; many supporting labels remain 11px. These are observed sizes, not an accessibility certification.

## Layout

The canvas fills the viewport. Desktop uses an 86px resource header, mission panel on the left, 246px target panel on the right, and a production dock 32px from each horizontal edge. Equipment cards scroll horizontally at 165px width. The footer sits below the dock. Map navigation floats above the battlefield; catalog mode pauses gameplay and presents model inspection controls.

At 900px, header and edge spacing compact and the catalog stacks. At 560px, cards become 145px, minimap hides, mission/target sit at 134px, and panels collapse to preserve map space. Help remains visible. Mobile map navigation, tactical controls, pause and sound have at least 44px targets; quick tools use 40px, so do not claim all controls meet 44px. Expanded logistics scroll within a bounded height.

## Elevation & Depth

Depth comes primarily from translucent tonal layers, thin borders and the 3D world, not floating card shadows. City labels use a subtle `0 3px 12px #0002` shadow. The vignette darkens the scene edges. Layering keeps labels below command panels, catalogs above ordinary panels, and help above the header. Exact motion, breakpoints and snippets live in the sidecar.

## Shapes

Command panels, buttons and cards have square corners. Small round live-status dots and rotated resource diamonds are deliberate exceptions. Equipment icons are thin outlined silhouettes; the actual unit models carry faction palettes. Do not confuse procedural model detail with photorealism.

## Components

Primary actions are lime-filled, dark-text and bold, with no border. Secondary buttons are transparent with a translucent line; hover lightens their surface and border. Keyboard focus uses a lime 2px outline offset by 4px. Disabled buttons reduce opacity to 0.4.

Target panels use the panel token, thin line border and compact defense/income information. Production cards have right-side separators, text hierarchy, inline prices and an accent-tinted selected surface. Navigation tabs use muted text and a lime underline for selection. Resource counts use tabular numerals.

Native selectors provide equipment categories and catalog options. Account identity is handled by the integrated lobby; this surface's cloud controls expose explicit upload/download and conflict/overwrite decisions. Do not invent an in-game login form as a visual primitive.

## Do's and Don'ts

### Do:
- Do preserve map visibility while keeping mobile help reachable.
- Do use square controls, thin separators and the established focus outline.
- Do keep Traditional Chinese labels and text status alongside color cues.

### Don't:
- Don't describe prototype geometry as photorealistic or commercially finished.
- Don't claim all controls meet 44px or that current screenshots certify crisp rendering.
- Don't replace platform Chinese fallbacks with a Latin-only display face.
