---
category: Games
---

The one way to show a game cover. Always 2:3, rounded, with a hairline ring and a soft shadow.

- `src` is an IGDB image id or an HTTPS URL. A path segment such as `/t_thumb/` is rewritten to the requested IGDB size on any host. With `null`, or if the image fails, it shows the game name on a muted tile. In a design without artwork, pass `null`; never draw a fake cover.
- `size`: `fluid` fills its column (default), `xs` is 48px for list rows, `lg` is the game page.
- `children` are overlays; position them with `absolute`.
- Hover comes from the parent: put `group` on the link around it.
