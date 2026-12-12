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

The Dockerfile in the folder above runs the tests and the build for every deploy.
