# MSGSTUDIO repository work

- Treat this GitHub repository as the source for requested work. Preserve the current design and touch only the requested pages or behavior.
- Edit public HTML/CSS/JS and assets at repository root. `msgstudio-review-site/site/` is a build mirror; `npm run build` refreshes it from root.
- Admin UI lives in `msgstudio-review-site/studio/`; server and auth live in `msgstudio-review-site/worker/`.
- Use Node.js 24 or newer. Install dependencies with `npm --prefix msgstudio-review-site ci` when needed.
- Validate meaningful changes using `npm run validate`, or focused existing checks when appropriate. Report actual results and any checks not run.
- Local previews use fixture data. Never claim that fixture tests prove production login, database access, or deployment.
- Do not commit `.data/`, `.env*`, auth keys, credentials, database files, runtime uploads, or backups. The legacy `msgstudio-admin-review/` folder is excluded from this repository.
- Keep this repository private. Do not broaden repository access as part of code work.
- Preserve existing Sites project identity, D1/R2 bindings, administrator policy, and review noindex behavior.
- A GitHub commit is not a production deployment. Report these outcomes separately. Use the authorized Sites publishing workflow when deployment is requested.
- GitHub tools can read and write repository files without a local clone. Do not describe this as a configured Codex Cloud environment unless that environment has actually been created and tested.

## Publishing policy
- Publish public and editor frontend changes only through main and GitHub Pages. Verify the Pages build and deployed files. Never sync local previews to Sites.
- /admin/ is the trusted Sites login. After authentication /admin/ui/ serves the GitHub Pages editor via a fixed same-origin gateway. Keep API requests, secrets, login and media on the existing server. Treat repository write access as administrator-level trust.
- Edit existing studio/admin and studio/shared assets in GitHub. New gateway paths, login logic or backend changes require separate explicit authorization for a Sites release. Preserve DB and BUCKET.
