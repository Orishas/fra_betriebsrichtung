# FRA dashboard card

Use Home Assistant's card surface, typography, primary text and divider tokens in both themes. The host owns the frame and radius. Use the same timeline encoding in both layouts and the legend.

| Token | Default | Use |
| --- | --- | --- |
| --fra-noise-color | #c24a34 | Aircraft noise, diagonal lines |
| --fra-quiet-color | #087c71 | Quiet direction, solid |
| --fra-mixed-color | #97610b | Direction change, dots |
| --fra-track-color | HA divider | Missing forecast, dashed outline |
| --fra-muted | 78% primary text on the card surface | Secondary copy |
| --fra-day | 6.5em | Day column and scale inset |
| --fra-step | 4px | Spacing unit |

Keep the heading, current direction and next change above the chart. Set primary values at 24px, supporting copy at 13px and tick labels at 12px. Keep time figures tabular. Make all details keyboard accessible with an inset focus ring on segments. Use a single column for the summary on narrow cards.

## 0.7.0 weather and aviation direction

Use a sky wash mixed from `--fra-sky-color` (#55b7dc) at 24% over the
theme surface. Place the 34–48px direction and the schematic runway plan
side by side. The aircraft points along the 07/25 axis. Animate an actual
change of direction only when the viewer accepts motion.

Use the same interval encodings in daily totals, time bars, the legend and
day disclosures. Use 36px day controls and keep the compact date strip
scrollable. The default Sections width is 12 columns with automatic height.
