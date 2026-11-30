# Visual degradation log

There are no visual changes in this review. The lite-mode setting has not been implemented, and no CSS changes or WebView2 flags have been applied.

Record each future experiment with its screen, code location, target hardware, trace, baseline and candidate numbers, and visible effect. Only ship measured improvements. Try adjustments in this order.

1. Shorten or remove nonessential animations.
2. Replace backdrop blur and large soft shadows with equivalent solid or translucent surfaces.
3. Simplify heavy gradients or filters.
4. Lower decorative image resolution.

Ship any approved effects behind one setting with an explicit **Auto / On / Off** override and one scoped CSS class. Auto can use available core and memory hints. Keep layout, type, spacing, information density and functionality identical, and preserve setting choice across restarts. Test the override in both themes and at all requested DPI levels.

## Intentional visual changes

| Item | Approved visual delta | Pending evidence |
|---|---|---|
| Brand | Manav product text, app/window and installer branding, and logo update if needed | Login, header, thumbnail, print, exported document and installer screenshots |
| Settings | Persistent Settings entry and new Settings views | Authorized and restricted users at all target viewport/DPI combinations |
| Tax removal | Remove GST and all other tax-specific fields, columns, lines and pages | POS, returns, invoices, A4/58/80 mm output, reports and export comparisons |

Each mask or changed screenshot region must be tied to a named intentional change. Adjacent layout, typography, spacing, colors and behavior are checked separately. None of these changes has been applied to the baseline UI.
