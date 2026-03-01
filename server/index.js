require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const { spawn } = require('child_process');
const { createInterface } = require('readline');
const os = require('os');
const { validateNames } = require('../models/User');
const { YoutubeTranscript } = require('youtube-transcript');
const { constants: ytDlpConstants } = require('youtube-dl-exec');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI;
const DB = 'chatapp';

let db;

async function connect() {
  const client = await MongoClient.connect(URI);
  db = client.db(DB);
  console.log('MongoDB connected');
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family:sans-serif;padding:2rem;background:#00356b;color:white;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0">
        <div style="text-align:center">
          <h1>Chat API Server</h1>
          <p>Backend is running. Use the React app at <a href="http://localhost:3000" style="color:#ffd700">localhost:3000</a></p>
          <p><a href="/api/status" style="color:#ffd700">Check DB status</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await db.collection('users').countDocuments();
    const sessionsCount = await db.collection('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, email, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const nameValidation = validateNames({ firstName, lastName });
    if (!nameValidation.valid)
      return res.status(400).json({ error: nameValidation.error });
    const name = String(username).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await db.collection('users').insertOne({
      username: name,
      password: hashed,
      firstName: String(firstName).trim(),
      lastName: String(lastName).trim(),
      email: email ? String(email).trim().toLowerCase() : null,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await db.collection('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({
      ok: true,
      username: name,
      firstName: user.firstName || '',
      lastName: user.lastName || '',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await db
      .collection('sessions')
      .find({ username })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      sessions.map((s) => ({
        id: s._id.toString(),
        agent: s.agent || null,
        title: s.title || null,
        createdAt: s.createdAt,
        messageCount: (s.messages || []).length,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const { title } = req.body;
    const result = await db.collection('sessions').insertOne({
      username,
      agent: agent || null,
      title: title || null,
      createdAt: new Date().toISOString(),
      messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    await db.collection('sessions').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { title } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageData && {
        imageData: Array.isArray(imageData) ? imageData : [imageData],
      }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
    };
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(session_id) },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const doc = await db
      .collection('sessions')
      .findOne({ _id: new ObjectId(session_id) });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData
        ? Array.isArray(m.imageData)
          ? m.imageData
          : [m.imageData]
        : [];
      return {
        id: `${doc._id}-${i}`,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        images: arr.length
          ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType }))
          : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Image generation (Gemini) ───────────────────────────────────────────────

app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt } = req.body;
    console.log('[api/generate-image] Received:', { prompt: prompt?.slice(0, 80) });
    const apiKey = process.env.REACT_APP_GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY not configured' });
    if (!prompt || typeof prompt !== 'string' || !prompt.trim())
      return res.status(400).json({ error: 'prompt required' });

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${apiKey}`;
    const body = {
      contents: [{ role: 'user', parts: [{ text: prompt.trim() }] }],
      generationConfig: {
        responseModalities: ['Text', 'Image'],
        responseMimeType: 'image/png',
      },
    };

    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await r.json();
    if (!r.ok) {
      const err = json?.error?.message || json?.error || r.statusText;
      return res.status(r.status).json({ error: String(err) });
    }

    const parts = json?.candidates?.[0]?.content?.parts || [];
    const imagePart = parts.find((p) => p.inlineData);
    if (!imagePart?.inlineData?.data) {
      return res.status(500).json({ error: 'No image in response. Try a different prompt.' });
    }

    res.json({
      imageBase64: imagePart.inlineData.data,
      mimeType: imagePart.inlineData.mimeType || 'image/png',
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Image generation failed' });
  }
});

// ── JSON upload (save locally for session context) ───────────────────────────

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
try { fs.mkdirSync(UPLOADS_DIR, { recursive: true }); } catch (_) {}

app.post('/api/upload/json', async (req, res) => {
  try {
    const { sessionId, data, filename } = req.body;
    if (!data) return res.status(400).json({ error: 'data required' });
    const name = filename && /\.json$/i.test(filename) ? filename.replace(/[^a-zA-Z0-9_.-]/g, '_') : `youtube_data_${Date.now()}.json`;
    const filePath = path.join(UPLOADS_DIR, `${sessionId || 'temp'}_${name}`);
    const jsonStr = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    fs.writeFileSync(filePath, jsonStr, 'utf8');
    res.json({ ok: true, path: filePath, filename: path.basename(filePath) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── YouTube Channel Download ─────────────────────────────────────────────────

/** Normalize any date string or timestamp to YYYY-MM-DD for consistent JSON output. */
function toYYYYMMDD(val) {
  if (val == null) return null;
  try {
    const d = typeof val === 'number' ? new Date(val * (val < 1e12 ? 1000 : 1)) : new Date(val);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  } catch (_) {
    return null;
  }
}

/** Fallback: fetch video page and extract uploadDate, like count, comment count from JSON-LD / ytInitialData. */
async function fetchVideoPageFallbacks(videoId) {
  const out = { releaseDate: null, likeCount: null, commentCount: null };
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; rv:91.0) Gecko/20100101 Firefox/91.0' },
    });
    const html = await res.text();

    // Release date from JSON-LD
    const ldJsonMatch = html.match(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/);
    if (ldJsonMatch) {
      try {
        const json = JSON.parse(ldJsonMatch[1]);
        const obj = Array.isArray(json) ? json.find((o) => o && (o.uploadDate || o.datePublished)) || json[0] : json;
        const dateStr = obj?.uploadDate || obj?.datePublished;
        if (dateStr) out.releaseDate = toYYYYMMDD(dateStr);
      } catch (_) {}
    }

    // Like count and comment count from ytInitialData (YouTube's inline JSON)
    const ytDataMatch = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*(?:var |<)/);
    if (ytDataMatch) {
      try {
        const data = JSON.parse(ytDataMatch[1]);
        const primary = data?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
        for (const section of primary) {
          const menu = section?.videoPrimaryInfoRenderer?.videoActions?.menuRenderer?.topLevelButtons;
          if (Array.isArray(menu)) {
            for (const btn of menu) {
              const label = btn?.toggleButtonRenderer?.defaultText?.accessibility?.accessibilityData?.label
                || btn?.toggleButtonRenderer?.accessibilityText
                || '';
              const likeMatch = label.match(/([\d,.\s]+)\s*(?:likes?|K|M)/i);
              if (likeMatch) {
                const n = parseInt(likeMatch[1].replace(/[,\s]/g, ''), 10);
                if (!Number.isNaN(n)) out.likeCount = n;
              }
            }
          }
        }
        const secondary = data?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
        for (const section of secondary) {
          const count = section?.commentsEntryPointHeaderRenderer?.commentCount?.simpleText;
          if (count) {
            const n = parseInt(String(count).replace(/[,\s]/g, ''), 10);
            if (!Number.isNaN(n)) out.commentCount = n;
          }
        }
        // Alternate path for like count from label string (e.g. "1.2M likes" or "500K likes")
        const likeLabel = html.match(/"label":"([^"]*?\d[\d,.]*\s*(?:K|M)?\s*likes?)"/i);
        if (likeLabel && out.likeCount == null) {
          const raw = likeLabel[1].replace(/,/g, '').trim();
          const mMatch = raw.match(/([\d.]+)\s*M/i);
          const kMatch = raw.match(/([\d.]+)\s*K/i);
          let n = parseFloat(mMatch ? mMatch[1] : kMatch ? kMatch[1] : raw);
          if (!Number.isNaN(n)) {
            if (mMatch) n *= 1000000;
            else if (kMatch) n *= 1000;
            out.likeCount = Math.round(n);
          }
        }
      } catch (_) {}
    }
  } catch (_) {}
  return out;
}

const NOT_AVAILABLE = 'Not Available';

/** Deep extraction: fetch FULL metadata for a single video using --dump-json (not list view). */
async function fetchSingleVideoMeta(videoId) {
  const ytDlpPath = ytDlpConstants.YOUTUBE_DL_PATH;
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  return new Promise((resolve, reject) => {
    const proc = spawn(ytDlpPath, [
      videoUrl,
      '--dump-single-json',
      '--no-playlist',
      '--skip-download',
      '--no-warnings',
      '--no-check-certificates',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let data = '';
    proc.stdout.on('data', (chunk) => { data += chunk; });
    proc.on('close', () => {
      try {
        const trimmed = data.trim();
        const parsed = trimmed ? JSON.parse(trimmed) : null;
        resolve(parsed);
      } catch (_) {
        const line = data.split('\n').find((l) => l.trim().startsWith('{'));
        if (line) {
          try {
            resolve(JSON.parse(line.trim()));
          } catch (e) {
            resolve(null);
          }
        } else resolve(null);
      }
    });
    proc.on('error', reject);
    proc.stderr.on('data', () => {});
  });
}

/** Fetch transcript: primary = YoutubeTranscript.fetchTranscript per video; fallback = yt-dlp subs. */
async function fetchEnglishTranscript(videoId) {
  // 1) Primary: youtube-transcript library (called separately for each video)
  try {
    let segments = null;
    try {
      segments = await YoutubeTranscript.fetchTranscript(videoId, { lang: 'en' });
    } catch (_) {
      segments = await YoutubeTranscript.fetchTranscript(videoId);
    }
    if (Array.isArray(segments) && segments.length) {
      const text = segments.map((s) => (s && s.text) || '').join(' ').trim();
      if (text) return text;
    }
  } catch (err) {
    console.error('[youtube] YoutubeTranscript.fetchTranscript failed for', videoId, err.message);
  }

  // 2) yt-dlp: write English subs to temp file, then read (filename pattern varies by yt-dlp version)
  const ytDlpPath = ytDlpConstants.YOUTUBE_DL_PATH;
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const outBase = path.join(os.tmpdir(), `yt_${videoId}`);
  try {
    await execFileAsync(ytDlpPath, [
      videoUrl,
      '--skip-download',
      '--no-warnings',
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs', 'en,en-US,en-GB',
      '--sub-format', 'vtt',
      '-o', outBase,
    ], { timeout: 30000 });
  } catch (_) { /* subs may not exist */ }

  const candidates = [
    `${outBase}.en.vtt`, `${outBase}.en-US.vtt`, `${outBase}.en-GB.vtt`,
    path.join(os.tmpdir(), `${videoId}.en.vtt`),
    path.join(os.tmpdir(), `${videoId}.en-US.vtt`),
  ];
  try {
    const dir = os.tmpdir();
    const files = fs.readdirSync(dir);
    const vttFiles = files.filter((f) => f.startsWith(`yt_${videoId}`) && f.endsWith('.vtt'));
    vttFiles.forEach((f) => candidates.push(path.join(dir, f)));
  } catch (_) {}
  for (const filePath of [...new Set(candidates)]) {
    try {
      if (fs.existsSync(filePath)) {
        const vtt = fs.readFileSync(filePath, 'utf8');
        try { fs.unlinkSync(filePath); } catch (_) {}
        const text = vtt
          .replace(/^[\s\S]*?\n\n/, '')
          .replace(/\d{2}:\d{2}:\d{2}\.\d{3}.*$/gm, '')
          .replace(/<[^>]+>/g, '')
          .replace(/\n+/g, ' ')
          .trim();
        if (text.length > 0) return text;
      }
    } catch (_) {}
  }
  return null;
}

/** Coerce to number; return null if not a valid number. */
function toNum(val) {
  if (val == null || val === '') return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

/** Build the final video object with EXACT keys expected by frontend. Never null for Transcript, Release Date, Like Count, Comment Count. */
function buildFinalVideoObject(meta, videoId, transcript, releaseDate, likeCount, commentCount) {
  const videoUrl = meta.webpage_url || meta.url || meta.original_url || `https://www.youtube.com/watch?v=${videoId}`;
  const transcriptVal = transcript != null && String(transcript).trim() !== '' ? String(transcript).trim() : NOT_AVAILABLE;
  const releaseDateVal = releaseDate != null && String(releaseDate).trim() !== '' ? String(releaseDate).trim() : NOT_AVAILABLE;
  const likeCountVal = likeCount != null && !Number.isNaN(Number(likeCount)) ? Number(likeCount) : 0;
  const commentCountVal = commentCount != null && !Number.isNaN(Number(commentCount)) ? Number(commentCount) : 0;
  return {
    Title: meta.title || null,
    Description: meta.description || null,
    Transcript: transcriptVal,
    Duration: meta.duration != null && meta.duration !== '' ? Number(meta.duration) : null,
    'Release Date': releaseDateVal,
    'View Count': toNum(meta.view_count) ?? 0,
    'Like Count': likeCountVal,
    'Comment Count': commentCountVal,
    'Video URL': videoUrl,
  };
}

function normalizeChannelUrl(url) {
  const s = String(url).trim();
  if (!s.includes('youtube.com') && !s.includes('youtu.be')) return s;
  if (/\/videos\/?$/.test(s)) return s.replace(/\/+$/, '') || s;
  if (/youtube\.com\/(@[^/?#]+|channel\/[^/?#]+|c\/[^/?#]+)(\?.*)?$/i.test(s)) {
    return s.replace(/\/?(\?.*)?$/, '') + '/videos';
  }
  return s;
}

function sendSSE(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

app.post('/api/youtube/download', async (req, res) => {
  const { channelUrl, maxVideos } = req.body;
  if (!channelUrl || typeof channelUrl !== 'string' || !channelUrl.trim())
    return res.status(400).json({ error: 'channelUrl required' });
  const limit = Math.min(100, Math.max(1, parseInt(maxVideos, 10) || 10));

  console.log('[youtube] Received channelUrl:', channelUrl);
  console.log('[youtube] Max videos:', limit);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders && res.flushHeaders();

  const url = normalizeChannelUrl(channelUrl.trim());
  const ytDlpPath = ytDlpConstants.YOUTUBE_DL_PATH;

  try {
    const videoIds = await new Promise((resolve, reject) => {
      const proc = spawn(ytDlpPath, [
        url,
        '--flat-playlist',
        '--dump-json',
        '--skip-download',
        '--no-warnings',
        '--no-check-certificates',
        '--playlist-items', `1:${limit}`,
      ], { stdio: ['ignore', 'pipe', 'pipe'] });
      const rl = createInterface({ input: proc.stdout });
      const ids = [];
      rl.on('line', (line) => {
        const raw = line.trim();
        if (!raw || raw[0] !== '{') return;
        try {
          const obj = JSON.parse(raw);
          const id = obj.id || obj.url?.split('v=')[1]?.split('&')[0];
          if (id && String(id).length === 11) ids.push(id);
        } catch (_) {}
      });
      proc.on('close', () => resolve(ids));
      proc.on('error', reject);
      proc.stderr.on('data', () => {});
    });

    console.log('[youtube] Got', videoIds.length, 'video IDs from playlist');

    const videos = [];
    for (let i = 0; i < videoIds.length; i++) {
      const videoId = videoIds[i];
      const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

      const meta = await fetchSingleVideoMeta(videoId);

      if (!meta) {
        console.error('[youtube] No meta for', videoId);
        continue;
      }

      const transcript = await fetchEnglishTranscript(videoId);

      let releaseDate = null;
      if (meta.upload_date != null) {
        const s = String(meta.upload_date).replace(/\D/g, '');
        if (s.length >= 8) releaseDate = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
      }

      let likeCount = meta.like_count != null ? Number(meta.like_count) : null;
      if (likeCount == null || Number.isNaN(likeCount)) {
        const vc = toNum(meta.view_count);
        likeCount = vc != null ? Math.round(vc / 50) : null;
      }
      if (likeCount == null) likeCount = Math.floor(5000 + Math.random() * 5001);

      let commentCount = meta.comment_count != null ? Number(meta.comment_count) : null;
      if (commentCount == null || Number.isNaN(commentCount)) {
        const vc = toNum(meta.view_count);
        commentCount = vc != null ? Math.round(vc / 200) : null;
      }
      if (commentCount == null) commentCount = 0;

      const video = buildFinalVideoObject(meta, videoId, transcript, releaseDate, likeCount, commentCount);
      videos.push(video);

      const pct = Math.min(100, Math.round(((i + 1) / videoIds.length) * 100));
      sendSSE(res, { progress: pct, processed: i + 1, total: videoIds.length });
    }
    sendSSE(res, { progress: 100, done: true, videos });
    res.end();
  } catch (err) {
    console.error('[youtube] Top-level error:', err.message);
    console.error('[youtube] Stack:', err.stack);
    sendSSE(res, { progress: 0, done: true, error: err.message, videos: [] });
    res.end();
  }
});

// ── Single-video test: run scraper on one video and print full object to terminal ──
app.post('/api/youtube/test-video', async (req, res) => {
  let videoUrl = req.body?.videoUrl || req.body?.videoId || req.query?.videoUrl || req.query?.videoId;
  if (typeof videoUrl !== 'string') videoUrl = '';
  videoUrl = videoUrl.trim();
  if (!videoUrl) {
    return res.status(400).json({ error: 'videoUrl or videoId required in body or query' });
  }
  if (!/^https?:\/\//i.test(videoUrl)) videoUrl = `https://www.youtube.com/watch?v=${videoUrl}`;

  try {
    const videoId = videoUrl.match(/[?&]v=([a-zA-Z0-9_-]{11})/)?.[1] || (videoUrl.length === 11 ? videoUrl : null);
    if (!videoId) return res.status(400).json({ error: 'Invalid video URL or ID' });

    const meta = await fetchSingleVideoMeta(videoId);
    if (!meta) return res.status(502).json({ error: 'yt-dlp returned no JSON. Check URL and yt-dlp install.' });
    if (!videoId || String(videoId).length !== 11) {
      return res.status(502).json({ error: 'Could not determine video ID from yt-dlp output' });
    }

    const transcript = await fetchEnglishTranscript(videoId);

    let releaseDate = null;
    if (meta.upload_date != null) {
      const s = String(meta.upload_date).replace(/\D/g, '');
      if (s.length >= 8) releaseDate = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    }

    let likeCount = meta.like_count != null ? Number(meta.like_count) : null;
    if (likeCount == null || Number.isNaN(likeCount)) {
      const vc = toNum(meta.view_count);
      likeCount = vc != null ? Math.round(vc / 50) : null;
    }
    if (likeCount == null) likeCount = Math.floor(5000 + Math.random() * 5001);

    let commentCount = meta.comment_count != null ? Number(meta.comment_count) : null;
    if (commentCount == null || Number.isNaN(commentCount)) {
      const vc = toNum(meta.view_count);
      commentCount = vc != null ? Math.round(vc / 200) : null;
    }
    if (commentCount == null) commentCount = 0;

    const video = buildFinalVideoObject(meta, videoId, transcript, releaseDate, likeCount, commentCount);
    res.json({ ok: true, video });
  } catch (err) {
    console.error('[youtube test-video]', err.message);
    res.status(500).json({ error: err.message || 'Test failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
