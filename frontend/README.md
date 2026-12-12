# Front end

The React site for stevecodeguy.com, built with [Vite](https://vite.dev). Run these from this folder on the laptop:

| Command | What it does |
|---|---|
| `npm ci` | Install the exact package versions in `package-lock.json` |
| `npm start` | Serve the site on this laptop, updating as you edit. The demos need the Go server running on port 8080 |
| `npm test` | Run the tests once |
| `npm run build` | Make the finished files in `build/` |

The Dockerfile in the folder above runs the tests and the build for every deploy.
