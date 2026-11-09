# Study workspace layout

The existing Study Companion keeps its source selection, chat requests, citation previews,
and six Studio artifact renderers. The presentation layer now uses a flexible workspace.
No authentication, database, retrieval, or Gemini server code is changed.

- The student navigation toggles between its existing 256px layout and a 64px icon rail.
- Sources, chat, and Studio collapse independently. Hidden content stays mounted.
- Focus temporarily hides Sources and Studio; Restore returns to the previous arrangement.
- Sources and Studio default to approximately 22% each. Chat receives the remaining space.
- Drag either divider to resize. Arrow keys also resize; Home or double-click resets a divider.
- Below 960px of **available workspace width**, accessible tabs replace the columns.
  This responds to the navigation width as well as the viewport width.
- Chat messages scroll independently of the composer. Markdown tables, code, and math
  scroll inside their own containers when necessary. Raw model HTML is not executed.
- Generated artifacts can open in a larger modal. Escape closes it without losing content.

Navigation and panel preferences are stored in `lockdin.sidebar.v1` and
`lockdin.study-layout.v1`. Invalid values use defaults. Blocked storage falls back to memory.
Focus mode, conversations, sources, and generated artifacts are not stored as layout preferences.

## Verification

`npm run test:workspace` runs the workspace interaction checks using a local approved-student fixture.
`node tests/auth/integration.mjs --workspace` also runs the full authentication integration journey. It temporarily needs port 3001;
it does not change `.env.local`, real accounts, or the hosted database. Screenshots are
saved under the ignored `test-results/workspace` directory.

Coverage includes all panel toggles, both resize handles, keyboard resizing, focus restoration,
source selection, request context, citations, six Studio tools, expanded artifacts, malformed
and blocked storage, hydration errors, and layouts from 320px to 1920px.

Also run `npx tsc --noEmit` and `npm run build`.
