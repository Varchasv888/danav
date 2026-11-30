# Visual degradation log

There are no visual changes in this review. The lite-mode setting has not been implemented, and no CSS changes or WebView2 flags have been applied.

Record each future experiment with its screen, code location, target hardware, trace, baseline and candidate numbers, and visible effect. Only ship measured improvements. Try adjustments in this order.

1. Shorten or remove nonessential animations.
2. Replace backdrop blur and large soft shadows with equivalent solid or translucent surfaces.
3. Simplify heavy gradients or filters.
4. Lower decorative image resolution.

Ship any approved effects behind one setting with an explicit **Auto / On / Off** override and one scoped CSS class. Auto can use available core and memory hints. Keep layout, type, spacing, information density and functionality identical, and preserve setting choice across restarts. Test the override in both themes and at all requested DPI levels.
