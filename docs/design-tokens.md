# Design tokens

All visual values live in `src/renderer/styles/tokens.css` as CSS custom
properties. Components reference tokens; no literal colours or sizes appear
in component files. The direction is compact, calm, desktop-first accounting
software: information-dense, long-session friendly, not a marketing site.

## Typography

System font stack (`Segoe UI Variable Text`, `Segoe UI`, `system-ui`, …); no
downloaded fonts. Base body size is 13px.

| Token               | Use                      | Value           |
| ------------------- | ------------------------ | --------------- |
| `--text-app-title`  | Top bar application name | 600 14px        |
| `--text-page-title` | Workspace page header    | 600 17px        |
| `--text-display`    | Home title               | 600 27px        |
| `--text-metric`     | Summary card figures     | 600 26px        |
| `--text-card-title` | Card headings            | 600 15.5px      |
| `--text-eyebrow`    | Uppercase context labels | 600 10.5px      |
| `--text-section`    | Section headings         | 600 13px        |
| `--text-body`       | Body copy                | 400 13px / 1.45 |
| `--text-secondary`  | Supporting text          | 400 12px        |
| `--text-table`      | Future table cells       | 400 12.5px      |
| `--text-label`      | Labels, badges           | 500 12px        |
| `--text-meta`       | Compact metadata         | 400 11px        |
| `--text-nav`        | Sidebar items            | 500 13px        |
| `--text-control`    | Buttons                  | 500 12.5px      |

`--font-mono` (Cascadia Mono / Consolas) with tabular numerals is used for
addresses, versions and times via the `.mono` utility.

## Spacing and layout

4px scale: `--space-1` 4, `-2` 8, `-3` 12, `-4` 16, `-5` 20, `-6` 24, `-7` 28,
`-8` 32. Top bar 56px, page header 44px, sidebar 236px (208px below 1024px
wide), navigation row 34px, controls 28px (small 24px). Radii 4/6/10px:
`--radius-lg` is for cards and surfaces, `--radius-md` for controls. Home uses
28–32px page padding, 24px between sections, 16–20px between cards and 20px of
card padding; overview table rows are 44px, register rows stay 30px.

## Colour

| Group     | Tokens                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces  | `--color-app-bg` #eef0ed, `--color-workspace-bg` #f6f7f5, `--color-surface` #fff, `--color-surface-muted` #f2f4f1               |
| Sidebar   | `--color-sidebar-bg` #fff, border #e3e7e2, text #34423c, muted #7c8a83, hover #f1f4f0, active `--color-primary` with white text |
| Text      | `--color-text` #1c2622, `--color-text-secondary` #5b6862, `--color-text-muted` #66716c                                          |
| Borders   | `--color-border` #e3e7e2, `--color-border-strong` #c8d0ca                                                                       |
| Elevation | `--shadow-card` (1px hairline lift for cards), `--shadow-elevated` (dialogs, menus)                                             |
| Focus     | `--color-focus` #2563eb (light surfaces), `--color-focus-on-dark` #9ec5ff                                                       |
| Actions   | `--color-primary` #24573f (+hover/active), `--color-danger` #b42318                                                             |
| Semantics | `--color-success` #1f7a45, `--color-warning` #b54708, `--color-info` #175cd3                                                    |
| Badges    | `--color-badge-{neutral,success,warning,danger,info}-{bg,text}`                                                                 |

The green of the previous desktop was kept as a direction but desaturated and
darkened into a neutral accounting palette. Following the approved reference
(`docs/design-reference/home-dashboard.png`) the navigation rail became a
light surface and the green is now spent only where it means something: the
current destination, the primary action, focus and positive status. Text/background pairs used in the
shell meet 4.5:1 or better; inert sidebar entries are deliberately subdued.

## Buttons

`.btn` with `--primary`, `--secondary`, `--ghost`, `--danger` and `--sm`.
28px tall, 12px horizontal padding, 12.5px medium text. `Button` defaults to
`type="button"`.

## Status badges

`.badge` with `--success`, `--warning`, `--danger`, `--info` (neutral by
default). 20px pill, 12px medium text, decorative dot plus mandatory text so
status never depends on colour alone.

## Focus

`:focus-visible` paints a 2px outline offset 1px everywhere; the sidebar
switches to the on-dark focus colour. Mouse focus does not paint a ring.
Browser outlines are never removed without this replacement.

## Notices and empty states

`.notice` is a single compact row with a 3px semantic left border, title,
one sentence and an action slot. `.empty-state` is a dashed, centred block.
Neither is a page-sized card.
