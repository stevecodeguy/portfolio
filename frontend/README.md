# Front end

The React site for stevecodeguy.com, written in TypeScript and built with [Vite](https://vite.dev). Run these from this folder on the laptop:

| Command | What it does |
|---|---|
| `npm ci` | Install the exact package versions in `package-lock.json` |
| `npm start` | Serve the site on this laptop, updating as you edit. The demos need the Go server running on port 8080 |
| `npm run types` | Check the types: that each piece of code is given the kind of data it expects |
| `npm test` | Check the types, then run the tests once |
| `npm run build` | Make the finished files in `build/` |

`src/api.ts` describes every reply from the Go server. If you change a reply in `server/`, change it there too.

## Updating the résumé

The site shows `public/resume.pdf`. To replace it:

1. Make a copy of the résumé and **delete the phone number** from the copy. This repository is public, and anything committed stays in its history.
2. Export the copy as a PDF (in OnlyOffice: File, then Save as, then PDF).
3. Save it over `public/resume.pdf`.

The Dockerfile in the folder above runs the tests and the build for every deploy.
