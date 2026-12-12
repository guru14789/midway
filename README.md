# Midway – Meet in the Middle

Smart meet-in-the-middle planner powered by Google Maps Platform (Maps JS, Places New, Routes, Geocoding) and Firebase Firestore.

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite dev server runs on `http://localhost:3000`.

## Deploying to Vercel

This repository is pre-configured for Vercel via `vercel.json`, `api/index.ts`, and `.vercelignore`.

### 1. Import Project
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the repository in the [Vercel Dashboard](https://vercel.com/new) (or run `vercel` via the Vercel CLI).
3. Vercel automatically uses the build settings in `vercel.json`:
   - **Framework**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **API Routes**: `/api/maps/*` served by `api/index.ts`

### 2. Configure Environment Variables
In **Vercel Project Settings -> Environment Variables**, add:

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | Yes | Used by the browser map & Places Autocomplete, and as a fallback for server routes. |
| `GOOGLE_MAPS_API_KEY` | Optional | Separate server-side key for `/api/maps/*` serverless functions if you restrict `VITE_GOOGLE_MAPS_API_KEY` to browser HTTP referrers. |

> **Important:** If you restrict `VITE_GOOGLE_MAPS_API_KEY` by HTTP Referrer in Google Cloud Console, server-to-server requests from Vercel Serverless Functions do not send a browser referrer—so set a separate `GOOGLE_MAPS_API_KEY` (with API restrictions only, no HTTP referrer restriction) for the backend.

### 3. Google Cloud & Firebase Domain Setup
- **Google Cloud Console**: Ensure **Maps JavaScript API**, **Places API (New)**, **Routes API**, and **Geocoding API** are enabled on your key's project. If using HTTP referrer restrictions on `VITE_GOOGLE_MAPS_API_KEY`, add `https://*.vercel.app/*` and your custom domain.
- **Firebase Console**: Go to **Authentication -> Settings -> Authorized domains** and add your Vercel deployment domain (e.g., `your-project.vercel.app`) so Google Sign-In works for saving favorites.
