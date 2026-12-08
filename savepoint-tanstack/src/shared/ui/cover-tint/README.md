# cover-tint

Tinted surface driven by a cover hue (`--tint-wash`, `--tint-deep`, `--tint-ink`, chroma capped at 0.04). Contrast is proven in `src/shared/ui/contrast.test.ts` (every hue 0-359, chroma at `COVER_TINT_CHROMA_CAP`, Light and Dark).

## Text on tints

Worst contrast across the hue sweep:

| Text               | On `--tint-wash` (Light / Dark) | On `--tint-deep` (Light / Dark) |
| ------------------ | ------------------------------- | ------------------------------- |
| `foreground`       | 13.88 / 13.03                   | 12.05 / 10.84                   |
| `--tint-ink`       | 6.00 / 8.42                     | 5.21 / 7.04                     |
| `muted-foreground` | 5.02 / 4.99                     | 4.36 / 4.15                     |

- AA-safe for body text (4.5:1): `foreground` and `--tint-ink` on `--tint-wash` and `--tint-deep`; `muted-foreground` on `--tint-wash`.
- Large text only (3:1): `muted-foreground` on `--tint-deep`.
- Decorative only: `--tint-deep` as a fill (bars, tracks, dividers); never put small `muted-foreground` text on it.
- `data-tint="off"` falls back to `--card` with `--foreground` (covered by `contrast.test.ts`); `--tint-deep` becomes `--border`, so dividers and pill borders drawn in deep stay visible on the plain surface.
