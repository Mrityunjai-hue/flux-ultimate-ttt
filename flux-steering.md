# FLUX style and engineering rules

Save this file as `.kiro/steering/flux-style.md` in your project.

## Stack
- Plain HTML, CSS, JavaScript (ES modules). No frameworks, no build step.
- Game logic lives in /src/engine as pure functions with no DOM access.
- The CPU search runs in a Web Worker (type: module).

## Theme (AWS Builder identity)
- Pure black canvas, flat saturated tiles, hard edges, glow only on active elements.
- Tokens only: never hard-code colors in components, always use CSS variables from styles/tokens.css.
- Palette: bg #000000, X purple #b44dff, O green #6ce04b, accents pink #ff4f8b, orange #ff7a1a, blue #1a7cff.
- Claimed boards become a flat color tile with a black glyph.
- Never draw or reproduce the AWS logo.
- Fonts: Space Grotesk for headings, IBM Plex Mono for UI labels and counters.

## Motion
- Animate only transform and opacity.
- Easing: spring cubic-bezier(0.34,1.56,0.64,1) for pops, cubic-bezier(0.22,1,0.36,1) for glides.
- Every state change must have a matching animation. No instant snaps.
- Animations under 400ms except board claim and game win.
- Never block input while an animation plays.
- Honor prefers-reduced-motion and the Skip animations setting.
- Use one requestAnimationFrame loop for particles, with pooled objects.

## UX
- If a rule or state change is not obvious from the screen alone, add a visual cue.
- The board to play in and the next-to-vanish mark must always be visible.
- No confirmation dialogs. Provide undo instead.
- 44px minimum tap targets. Color is never the only signal.

## Code quality
- Keep functions small. Comment any non-obvious rule.
- Every engine rule needs a unit test.
- Do not add dependencies.
