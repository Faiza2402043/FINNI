# FINNI backend

This is the server-side integration boundary for FINNI providers. It keeps future API keys out of browser code, validates query input, caches repeated requests for one minute, sanitizes provider errors, and applies a basic in-memory rate limit.

## Run

Requires Node.js 18+.

```powershell
Copy-Item .env.example .env
npm start
```

Routes:

- `GET /api/health`
- `GET /api/search?q=python&safe=true&date=w`
- `GET /api/smart?q=what%20is%20python`
- `GET /api/deep?q=electric%20cars`
- `GET /api/suggestions?q=python`
- `GET /api/images?q=cats`
- `GET /api/places?q=restaurants%20in%20Dhaka`

News, videos, AI answers, and shopping should be added here as provider-specific services when credentials are configured. The frontend currently uses public fallbacks for those verticals so the file-based app remains usable.
