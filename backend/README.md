# FINNI backend

This is the server-side integration boundary for FINNI providers. It keeps API keys out of browser code, validates query input, caches repeated requests for one minute, sanitizes provider errors, and applies a basic in-memory rate limit.

## Run

Requires Node.js 18+.

```powershell
Copy-Item .env.example .env
# Set GOOGLE_API_KEY and GOOGLE_CSE_ID in .env to enable Google web search.
npm start
```

Create a Google Programmable Search Engine, enable its web-wide search option, and enable the Custom Search API in the associated Google Cloud project. Put its API key in `GOOGLE_API_KEY` and its Search Engine ID (`cx`) in `GOOGLE_CSE_ID`. Keep both values in the backend `.env` file; never add them to `INDEX.HTML`.

When both Google values are configured, `/api/search` uses Google Custom Search and falls back to DuckDuckGo if Google is unavailable or has no results. Without the credentials, the existing DuckDuckGo behavior remains. In production, set `FINNI_ALLOWED_ORIGIN` to the exact frontend origin instead of `*`.

Routes:

- `GET /api/health`
- `GET /api/search?q=python&safe=true&date=w`
- `GET /api/smart?q=what%20is%20python`
- `GET /api/deep?q=electric%20cars`
- `GET /api/suggestions?q=python`
- `GET /api/images?q=cats`
- `GET /api/places?q=restaurants%20in%20Dhaka`

News, videos, AI answers, and shopping should be added here as provider-specific services when credentials are configured. The frontend currently uses public fallbacks for those verticals so the file-based app remains usable.
