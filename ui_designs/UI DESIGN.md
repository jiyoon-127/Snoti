# Snoti Design System

> Canonical UI reference for Snoti's mobile-first web app. This file consolidates the visual language established by the Home, Calendar, Add Task, and AI Schedule screens.

## Codex UI Rule

Before implementing or modifying any UI:

1. Read this file first.
2. Search the codebase for a reusable component before creating one.
3. Reuse the tokens below; do not add near-duplicate values.
4. Extend an existing component with a variant before creating a visually similar component.
5. Keep AI features inside the normal planner UI. Do not introduce a separate chatbot visual language.
6. If a new token or pattern is genuinely necessary, document the reason and add it here.

## 1. Visual Direction

Snoti is a clean, practical student planner with a light, calm visual tone. It supports relatively dense schedule information without feeling crowded.

Preserve these principles:

- Mobile-first layout with fast one-handed scanning.
- White canvas, soft blue interaction color, and restrained semantic colors.
- Compact typography and consistent vertical rhythm.
- Mostly flat surfaces with subtle borders; shadows are reserved for floating elements.
- Rounded components, but not excessively pill-shaped.
- AI appears as a small label, recommendation, or schedule state—not a conversation.
- Primary actions are obvious; secondary actions remain visually quiet.

Avoid:

- Gradients, glassmorphism, heavy shadows, and glossy effects.
- Decorative illustrations that displace useful information.
- Oversized headings or cards.
- Multiple competing accent colors in one section.
- Chat bubbles, assistant avatars, and chatbot-style AI panels.
- New colors, spacing values, radii, or text styles that duplicate an existing token.

## 2. Design Tokens

Values labeled **estimated** were inferred from the reference screens and should be replaced only after checking the original Figma properties.

### 2.1 Colors

| Token | Value | Use |
| --- | --- | --- |
| `color.primary` | `#4EA7E8` | Main actions, active navigation, links, selected dates |
| `color.primaryPressed` | `#3B96D6` **estimated** | Pressed primary actions |
| `color.primarySoft` | `#EAF5FC` | AI badge, soft blue surfaces, lightweight emphasis |
| `color.background` | `#FFFFFF` | App background |
| `color.surface` | `#FFFFFF` | Cards and controls on white canvas |
| `color.surfaceSubtle` | `#F7F9FC` **estimated** | Neutral schedule blocks and subdued panels |
| `color.textPrimary` | `#111827` **estimated** | Titles and primary content |
| `color.textSecondary` | `#7D8999` **estimated** | Metadata and supporting text |
| `color.textMuted` | `#B6C0CD` **estimated** | Disabled and de-emphasized content |
| `color.border` | `#E2E8F0` **estimated** | Card borders, input borders, separators |
| `color.divider` | `#E8EDF3` **estimated** | Timeline and list dividers |
| `color.overlay` | `rgba(17, 24, 39, 0.40)` **estimated** | Modal scrim only |
| `color.white` | `#FFFFFF` | Text/icons on filled primary controls |

### 2.2 Schedule and State Colors

Use strong semantic colors mainly for slim leading borders, labels, icons, and small indicators. Use pale tints for large surfaces.

| Token | Value | Use |
| --- | --- | --- |
| `color.schedule.class` | `#94A3B8` **estimated** | Class indicator |
| `color.schedule.classSoft` | `#F5F7FA` **estimated** | Class block background |
| `color.schedule.study` | `#4EA7E8` | Study indicator and AI-planned study |
| `color.schedule.studySoft` | `#EAF5FC` | Study block background |
| `color.schedule.assignment` | `#F59E0B` **estimated** | Assignment indicator |
| `color.schedule.assignmentSoft` | `#FFF9E8` **estimated** | Assignment block background |
| `color.schedule.exam` | `#EF4444` **estimated** | Exam indicator |
| `color.schedule.examSoft` | `#FFF0F0` **estimated** | Exam block background |
| `color.schedule.personal` | `#8B5CF6` **estimated** | Personal event indicator |
| `color.schedule.personalSoft` | `#F3F0FF` **estimated** | Personal event block background |
| `color.success` | `#22C55E` **estimated** | Success and completed confirmation |
| `color.warning` | `#F59E0B` **estimated** | Warning or due-soon state |
| `color.error` | `#EF4444` **estimated** | Error and overdue state |

### 2.3 Spacing

Use this scale only.

| Token | Value |
| --- | ---: |
| `spacing.2xs` | `2px` |
| `spacing.xs` | `4px` |
| `spacing.sm` | `8px` |
| `spacing.md` | `12px` |
| `spacing.lg` | `16px` |
| `spacing.xl` | `20px` |
| `spacing.2xl` | `24px` |
| `spacing.3xl` | `32px` |

Canonical layout rules:

- Screen horizontal padding: `16px`.
- Section-to-section spacing: `20px`.
- Default card padding: `16px`.
- Compact card/list padding: `12px`.
- Default inline gap: `8px`.
- Default stacked field gap: `12px`.
- Minimum touch target: `44px × 44px`.

### 2.4 Radius

| Token | Value | Use |
| --- | ---: | --- |
| `radius.xs` | `4px` | AI badge and tiny labels |
| `radius.sm` | `8px` | Inputs, chips, compact controls |
| `radius.md` | `10px` | Buttons and schedule blocks |
| `radius.card` | `12px` | Default cards and panels |
| `radius.lg` | `16px` | Modal or emphasized sheet |
| `radius.full` | `9999px` | Date circles, FAB, circular icon controls |

Do not use different radii for visually equivalent cards. `12px` is the canonical card radius.

### 2.5 Typography

Use the project's existing Korean sans-serif. If none is configured, use:

```css
font-family: Pretendard, "Noto Sans KR", -apple-system, BlinkMacSystemFont,
  "Segoe UI", sans-serif;
```

| Token | Size / line-height | Weight | Use |
| --- | --- | ---: | --- |
| `typography.appTitle` | `20px / 24px` **estimated** | `700` | Snoti wordmark in app header |
| `typography.pageTitle` | `18px / 24px` | `700` | Page or date title |
| `typography.sectionTitle` | `14px / 20px` | `600` | Section headings |
| `typography.cardTitle` | `14px / 20px` | `600` | Card and task titles |
| `typography.body` | `13px / 19px` | `400` | Default body text |
| `typography.bodyStrong` | `13px / 19px` | `600` | Emphasized body text |
| `typography.label` | `12px / 16px` | `500` | Form labels, compact actions |
| `typography.caption` | `11px / 15px` | `400` | Metadata and timestamps |
| `typography.badge` | `10px / 14px` | `600` | AI and compact status badges |
| `typography.navLabel` | `10px / 14px` **estimated** | `500` | Bottom navigation labels |

Rules:

- Use normal letter spacing unless the source component specifies otherwise.
- Do not use more than three weights on one screen: `400`, `500/600`, and `700`.
- Use color and weight before increasing font size to create hierarchy.

### 2.6 Borders and Elevation

- Default border: `1px solid color.border`.
- Dividers: `1px solid color.divider`.
- Cards normally have no shadow.
- Bottom navigation uses a top divider, not a heavy shadow.
- FAB shadow: `0 4px 12px rgba(78, 167, 232, 0.28)` **estimated**.
- Modal/sheet shadow: `0 12px 32px rgba(17, 24, 39, 0.12)` **estimated**.
- Never combine a strong border and strong shadow on the same component.

## 3. Layout

### 3.1 Mobile Frame

- Reference viewport: approximately `390px` wide.
- The layout must remain usable from `360px` upward.
- Main content is a single column.
- Content scrolls vertically beneath the header and above the bottom navigation.
- Respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- Do not hard-code iPhone-specific chrome or device frame dimensions.

### 3.2 App Shell

- Header content height: `56px` **estimated**, excluding safe area.
- Bottom navigation content height: `64px` **estimated**, excluding safe area.
- Bottom navigation is fixed to the viewport bottom.
- Scroll content needs bottom padding equal to bottom navigation height plus `24px`.
- FAB sits `16px` from the right content edge and `16px` above the bottom navigation.
- Centered header title stays visually centered even when side actions differ in width.

### 3.3 Vertical Rhythm

- Start each page section on the `20px` section rhythm.
- Place a section header `8–12px` above its content.
- Keep repeated list rows consistent in height and alignment.
- Separate related content with spacing; use dividers only within dense lists or time grids.

## 4. Iconography

- Use one outline icon family throughout the app.
- Default stroke width: `1.5–2px` **estimated**.
- Default sizes: `16px`, `20px`, and `24px` only.
- Inactive icons use `color.textMuted`; active icons use `color.primary`.
- Filled icons may be used only for selected states or compact semantic markers.
- Pair unfamiliar icons with a text label.

## 5. Reusable Components

### 5.1 `AppHeader`

Structure:

- Left: page context, back action, or date summary.
- Center: Snoti wordmark or page title.
- Right: up to two icon actions.

Rules:

- Use `typography.pageTitle` for contextual titles.
- Keep all icon actions at least `44px × 44px`.
- Avoid adding a second header row unless the page requires calendar navigation.

### 5.2 `BottomNavigation`

Canonical destinations: `친구`, `홈`, `학기`, `리포트`.

- Four equal-width items.
- `24px` outline icon above `typography.navLabel`.
- Active icon and label: `color.primary`.
- Inactive icon and label: `color.textMuted`.
- White background with a `1px` top divider.
- Do not change labels or ordering between screens.

### 5.3 `FloatingActionButton`

- Size: `48–52px` **estimated**; use `52px` as the canonical implementation size.
- Circular with `color.primary` background and white `24px` plus icon.
- Use only one FAB per screen.
- Keep it above the fixed navigation and out of the primary content reading path.
- Hide it on screens that already have a fixed primary submit action.

### 5.4 `SectionHeader`

- Left: `typography.sectionTitle` in `color.primary` or `color.textPrimary`, depending on hierarchy.
- Right: optional compact action such as `전체 보기 ›`.
- Reuse this component instead of hand-building section title rows.

### 5.5 `Card`

Base:

- Background: `color.surface`.
- Border: `1px solid color.border`.
- Radius: `radius.card`.
- Padding: `16px`.
- No shadow.

Variants:

- `softBlue`: `color.primarySoft`, usually without a border.
- `stat`: compact information card with one icon, small label, and large value.
- `list`: one container holding repeated rows and internal dividers.
- `recommendation`: soft blue emphasis; AI badge stays small and secondary.

### 5.6 `TaskRow`

Structure:

- Leading checkbox or semantic icon.
- Center: title and one metadata line.
- Trailing: due label, countdown, or small status.

States:

- `default`: normal title and secondary metadata.
- `completed`: checked control; title may use a line-through and muted color.
- `dueSoon`: orange trailing label.
- `overdue`: red trailing label.
- `disabled`: reduce contrast; keep text readable.

Do not encode status through color alone; pair color with text or iconography.

### 5.7 `ScheduleRow`

- Fixed time column on the left.
- Thin semantic marker between time and content.
- Main title with compact metadata below.
- AI state appears as a small `AI 추천` label, not a separate card style.
- Past items may be de-emphasized; current and next items remain high contrast.

### 5.8 `CalendarScheduleBlock`

- Background uses the category's soft semantic color.
- Left border uses the category's strong semantic color.
- Radius: `radius.md`.
- Padding: `8–10px` **estimated**.
- Title uses `typography.cardTitle`; time uses `typography.caption`.
- AI-planned blocks use the normal study style plus a small `AI` badge at the upper right.
- Overlapping blocks must be laid out side by side rather than visually stacked.

### 5.9 `Chip`

- Minimum height: `32px` **estimated**.
- Horizontal padding: `12px`; radius: `radius.sm`.
- Default: white surface, border, secondary text.
- Selected: soft semantic background, semantic/primary text, and visible border when needed.
- Do not use fully saturated fills for large groups of chips.

### 5.10 `InputField`

- Minimum height: `44px`.
- Padding: `12px` horizontal.
- Radius: `radius.sm`.
- Border: `1px solid color.border`.
- Focus: `color.primary` border with a subtle soft-blue ring.
- Error: `color.error` border and a text explanation below.
- Placeholder: `color.textMuted`.
- Labels sit above the field; do not rely on placeholder text as the only label.

### 5.11 `NaturalLanguageInput`

- Textarea-style field with enough room for two to four lines.
- Keep photo and voice actions as compact icon+label secondary controls.
- Do not style the field like a chat composer.
- Parsed results should appear as editable structured fields, not conversational replies.

### 5.12 Buttons

`PrimaryButton`:

- Height: `48px` **estimated**.
- Full width for screen-level confirmation.
- `color.primary` background, white label, `radius.md`.
- Pressed: `color.primaryPressed`.
- Disabled: muted background and text; no shadow.

`SecondaryButton`:

- White or transparent background.
- `1px` border and primary/secondary label.
- Same height and radius as the paired primary control when shown together.

Use one visually dominant action per screen.

### 5.13 `AIBadge`

- Background: `#EAF5FC`.
- Radius: `4px`.
- Typography: `10px / 14px`, weight `600`.
- Text: `AI`, `AI 추천`, or another short state label.
- AI is conveyed through this badge and contextual copy—not gradients, sparkles, avatars, or chat bubbles.

## 6. Screen Patterns

### 6.1 Home

Recommended order:

1. Header with date/context and quick actions.
2. Today's schedule as the primary content, with current and next items emphasized.
3. Existing setup, missed-study, and class check-in content when applicable.
4. Focus shortcut, upcoming assignments, and exam preparation.
5. Compact condition check-in at the bottom, with a persistent completed state.

Rules:

- Preserve high information density with clear section headers.
- Use a filled primary card only for the most important next action.
- Keep task groups inside one bordered list card rather than many separate cards.
- The condition check-in may use emoji, but it should remain visually secondary.
- The home timeline shows the previous, current, and next KST hour, including empty hours. Keep calendar date navigation independent.
- Timeline geometry: `144px` per hour (`2.4px` per minute), for a `432px` three-hour grid. This scale preserves actual event duration while keeping the main timeline visible on mobile.
- Clip blocks at the window boundaries and place overlapping blocks side by side. Keep blocks proportional; events under 40 minutes or groups over two columns also receive readable list rows with full-size touch targets.
- Refresh the current-time indicator each minute and the range each hour, including midnight and returning from a background tab.
- Home content has a `768px` maximum width and self-hosts Pretendard; existing colors, dark mode, and unrelated screens remain scoped to their current styles.
- Condition options remain at least `44px` square. Reserve room on mobile so the fixed FAB cannot cover the options.

### 6.2 Calendar

Structure:

1. Month/title and previous/next controls.
2. Seven-day selector.
3. Category legend.
4. Hour-based time grid.
5. Fixed bottom navigation and FAB.

Rules:

- Selected day uses a primary-blue filled circle with white date text.
- Today may use a soft-blue background if it is not selected.
- Current-time indicator uses a thin primary line and small circular origin marker.
- Hour labels remain muted and aligned to the grid.
- Category legend uses small color squares or dots with compact labels.
- Calendar blocks must remain readable at narrow widths; truncate secondary text before titles.

### 6.3 Add Task

Recommended hierarchy:

1. Page header.
2. Natural-language input.
3. Optional photo and voice input actions.
4. Task type chips.
5. Editable parsed fields: title, date/time, duration, course/category, and priority.
6. Collapsible optional settings: reminder, repeat, and notes.
7. Fixed or clearly placed primary confirmation button.

Rules:

- Optimize for minimal manual entry.
- Show only the fields needed for the chosen task type.
- If AI parsing is used, label the result succinctly as `AI가 정리한 정보` and keep every field editable.
- Do not repeat the same confirmation action inside both the AI result card and page footer.

### 6.4 AI Schedule

Recommended hierarchy:

1. Task summary and constraints.
2. Recommended schedule option.
3. Up to two alternatives, such as `여유롭게` and `빠르게 끝내기`.
4. Editable schedule blocks.
5. Confirmation action.

Rules:

- `추천` is a compact badge, not a decorative hero treatment.
- Use normal calendar/task components so generated plans feel native to Snoti.
- Clearly show date, start/end time, and session duration.
- Allow editing before confirmation.
- Explain tradeoffs in one short line per option.
- Avoid confidence percentages unless they have a meaningful product definition.

## 7. Interaction States

Every interactive component should define:

- `default`
- `hover` for pointer devices only
- `pressed`
- `focus-visible`
- `selected` where applicable
- `disabled`
- `loading` for async actions
- `error` for failed input/actions

Additional domain states:

- `completed`: muted, checked, and optionally struck through.
- `overdue`: error color plus explicit overdue text.
- `upcoming`: default styling with due metadata.
- `aiGenerated`: normal component plus `AIBadge`.
- `editable`: visible edit affordance; do not rely on hidden gestures.

Use `:focus-visible` with a `2px` primary outline and `2px` offset **estimated**. Respect `prefers-reduced-motion`.

## 8. Accessibility and Content

- Maintain WCAG AA contrast for text and meaningful icons.
- Do not use muted gray for essential task titles or deadlines.
- All icon-only buttons need accessible labels.
- Touch targets must be at least `44px` square.
- Use Korean date/time labels consistently.
- Keep button copy action-oriented: `추가하기`, `일정에 반영`, `수정하기`.
- Keep AI copy factual and brief: state what was inferred or changed.
- Never communicate task category or status through color alone.

## 9. Implementation Contract

### Component-first workflow

Before coding a screen:

1. Map the screen to existing components in this document.
2. Reuse `AppHeader`, `BottomNavigation`, `SectionHeader`, `Card`, and relevant row/block components.
3. Use CSS variables or Tailwind theme tokens rather than raw values in JSX.
4. Add a component variant when structure is shared and only style/state differs.
5. Test at `360px`, `390px`, and `430px` widths.

### Token mapping example

```css
:root {
  --color-primary: #4ea7e8;
  --color-primary-soft: #eaf5fc;
  --color-background: #ffffff;
  --color-text-primary: #111827;
  --color-text-secondary: #7d8999;
  --color-border: #e2e8f0;

  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 12px;
  --space-lg: 16px;
  --space-xl: 20px;
  --space-2xl: 24px;

  --radius-sm: 8px;
  --radius-md: 10px;
  --radius-card: 12px;
}
```

### Definition of done for UI changes

- Existing reusable components were checked first.
- No unnecessary raw hex, spacing, radius, or font-size values were introduced.
- The new UI matches Home, Calendar, Add Task, and AI Schedule.
- Fixed navigation, safe areas, and FAB placement work on mobile.
- Loading, empty, error, selected, disabled, and completed states are covered where relevant.
- Keyboard focus and accessible labels are present.
- AI features look like part of the planner, not a separate assistant product.

## 10. Source Notes

Canonical values already established from the existing Snoti specification:

- Primary blue: `#4EA7E8`.
- Screen horizontal padding: `16px`.
- Section spacing: `20px`.
- Default card radius: `12px`.
- AI badge: `#EAF5FC`, `4px` radius, `10px / 600` typography.

All values marked **estimated** should be verified against Figma Inspect before treating them as immutable implementation tokens.
