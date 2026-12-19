# My Sick Buffalo · The Comic · Pain.bet Originals

Self-contained HTML5 story game. No build step, no server code.

## Files
- `index.html` — the game (loads its media from `assets/`)
- `assets/` — comic panels, characters, voice clips and sounds referenced by `index.html`
- `My_Sick_Buffalo_single_file.html` — the same game with every asset embedded (works from a double-click)
- `.nojekyll` — tells GitHub Pages to serve the files exactly as they are

## Deploy on GitHub Pages
1. Create a repository and upload this whole folder, keeping `index.html` at the root (lower-case name).
2. Settings → Pages → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → Save.
3. The game is live at `https://<user>.github.io/<repo>/` within a minute or two.

Any static host works the same way (GitLab Pages, Netlify, S3, nginx): serve the folder as static files.

## Notes
- Demo balance only; the maths and provably fair system run in the browser.
- Fonts load from Google Fonts; everything else is local.
