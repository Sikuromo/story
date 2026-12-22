# story

Source for the story site. This repository is meant to stay **private**.

Readers use a separate **public** site repository that only holds the scrambled
(obfuscated) build, the story text (`story.json`) and its media (`assets/`).
The workflow in `.github/workflows/publish-site.yml` rebuilds and pushes the code
there whenever `index.html`, `sw.js` or `vendor/` change here.

- Build locally: `npm install && npm run build` (output in `dist/`).
- The writer (`#write`) signs in to the **public** site repository, so story saves go
  straight there and show up for readers without a rebuild.
