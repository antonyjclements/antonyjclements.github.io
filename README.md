# antonyjclements.github.io

Personal blog of Antony Clements. Published via GitHub Pages.

## Publishing

New posts go in `posts/`. Update the homepage feature and writing list in
`index.html`, the RSS entry and `lastBuildDate` in `feed.xml`, the sitemap,
and the previous/next essay links. Keep publication dates consistent between
the article, homepage, and feed. Each indexed page has its own canonical,
Open Graph, and Twitter metadata. The shared link preview is
`assets/social-preview.png` (1200 × 630).

## Design and preview

Run `python3 -m http.server 8000` at the root and open
`http://localhost:8000`. No build step or package installation is needed.

The blog uses the Field Guide’s paper and violet palette, typography, and
light/dark colors. The Field Guide is a separate GitHub Pages project with
its own deployment. Do not add it to this site's sitemap.

The site header, favicon, and Wren Arcade use the Field Guide’s origami Wren. The arcade shares the paper and violet palette around its dark playing surface. Select **Arcade** in the footer or use
**↑ ↑ ↓ ↓ ← → ← → B A**. Escape closes it. **FX** toggles motion, and the
game pauses when its tab is hidden or unfocused.

## Checks

- `python3 -m unittest discover -s tests -p "test_*.py"`
- `node --test tests/arcade.test.cjs`
