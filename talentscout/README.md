# TalentScout UI

React 19 + Vite workspace for the Talent Market Scout agent. `server.ts` serves the app and proxies `/api/*` (including SSE streams) to the FastAPI backend.

```powershell
npm install --legacy-peer-deps
copy .env.example .env     # optional: BACKEND_URL, PORT
npm run dev                # http://localhost:3000
npm run lint               # type check
npm run build              # production bundle in dist/
```

Start the backend first (see the root README). If it is not reachable, the UI shows a connection error screen with the URL it tried.
