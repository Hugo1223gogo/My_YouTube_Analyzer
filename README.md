# YouTube AI Analyzer

A full-stack React/Node app that scrapes YouTube channel data and uses Google Gemini for multimodal analysis. Upload channel JSON or scrape directly from a channel URL, then ask the AI to plot metrics, generate thumbnails, play videos, or compute statistics.

## Features

- **User Personalization** — Login with username/password, personalized greetings, and session-based chat history stored in MongoDB.
- **Smooth Progress Bar** — Real-time SSE progress when scraping YouTube channels; see videos populate as they’re processed.
- **JSON Data Injection** — Load YouTube data via upload or channel scrape; the AI automatically receives the full dataset for tool calls.
- **React-based Tool Calling** — Gemini Function Calling powers interactive components:
  - **Charts** — Recharts line charts (e.g., View Count vs Release Date)
  - **Video Cards** — Clickable cards that open YouTube videos in a new tab
  - **Image Generation** — Generate thumbnails or images via Gemini’s image API
  - **Statistics** — Mean, median, std, min, max for any numeric field

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   
   Create a `.env` file in the project root:
   ```
   REACT_APP_GEMINI_API_KEY=your_gemini_api_key
   REACT_APP_MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/
   ```

3. **Start the app**
   ```bash
   npm start
   ```

   - **Frontend**: http://localhost:3000  
   - **Backend**: http://localhost:3001  

The React dev server proxies `/api` to the backend.

## Tech Stack

- **Frontend**: React, Recharts, @google/generative-ai
- **Backend**: Node.js, Express
- **Database**: MongoDB
- **AI**: Google Gemini (chat, function calling, image generation)
- **Data**: yt-dlp for YouTube scraping, youtube-transcript for captions

## License

MIT
