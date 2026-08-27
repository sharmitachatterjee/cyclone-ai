# Cyclone AI

Cyclone AI is an Express and EJS web application with JWT authentication and a protected live cyclone monitoring page.

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Set `MONGO_URI` and `JWT_SECRET` in `.env`.

3. Start the server:

   ```bash
   npm start
   ```

4. Open `http://localhost:5000`.

Do not start a second server while one is already using the configured port.

## Live cyclone map

After signing in, click **Live cyclone map** in the dashboard header. The page is available at `/live-cyclones` and uses Leaflet with OpenStreetMap tiles. Storm positions are loaded from the National Hurricane Center's public `CurrentStorms.json` feed. If the feed is unavailable or no storms are active, the map shows a status message instead of failing silently.

## Project structure

- `app.js`: Express application entry point
- `routes/auth.js`: authentication and protected page routes
- `middleware/auth.js`: JWT cookie authentication
- `views/`: EJS pages and shared partials
- `public/css/style.css`: application styles
- `public/js/live-cyclones.js`: map rendering and live feed loading
