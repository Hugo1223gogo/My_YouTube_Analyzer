import { useState, useRef } from 'react';
import './YouTubeChannelDownload.css';

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const FAKE_PROGRESS_DURATION_MS = 2500;
const FAKE_PROGRESS_TARGET = 90;
const FAKE_PROGRESS_INTERVAL_MS = 60;

export default function YouTubeChannelDownload() {
  const [channelUrl, setChannelUrl] = useState('');
  const [maxVideos, setMaxVideos] = useState(10);
  const [progress, setProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState(null);
  const fakeIntervalRef = useRef(null);

  const handleDownload = async () => {
    if (!channelUrl.trim()) return;
    setIsDownloading(true);
    setProgress(0);
    setError(null);

    // Frontend fake progress: smoothly move to 90% over 2–3 seconds so the bar never snaps
    const steps = Math.max(1, Math.floor(FAKE_PROGRESS_DURATION_MS / FAKE_PROGRESS_INTERVAL_MS));
    const stepPct = FAKE_PROGRESS_TARGET / steps;
    let step = 0;
    fakeIntervalRef.current = setInterval(() => {
      step += 1;
      setProgress((prev) => {
        const next = Math.min(prev + stepPct, FAKE_PROGRESS_TARGET);
        return next;
      });
      if (step >= steps && fakeIntervalRef.current) {
        clearInterval(fakeIntervalRef.current);
        fakeIntervalRef.current = null;
      }
    }, FAKE_PROGRESS_INTERVAL_MS);

    try {
      const res = await fetch('/api/youtube/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelUrl: channelUrl.trim(), maxVideos }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || res.statusText || 'Request failed');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalVideos = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const m = part.match(/^data:\s*(.+)$/m);
          if (m) {
            try {
              const data = JSON.parse(m[1]);
              if (data.done) finalVideos = Array.isArray(data.videos) ? data.videos : [];
              if (data.error) throw new Error(data.error);
            } catch (e) {
              if (e instanceof SyntaxError) continue;
              throw e;
            }
          }
        }
      }

      if (buffer) {
        const m = buffer.match(/^data:\s*(.+)$/m);
        if (m) {
          try {
            const data = JSON.parse(m[1]);
            if (data.done) finalVideos = Array.isArray(data.videos) ? data.videos : [];
          } catch (_) {}
        }
      }

      if (fakeIntervalRef.current) {
        clearInterval(fakeIntervalRef.current);
        fakeIntervalRef.current = null;
      }
      setProgress(100);

      if (Array.isArray(finalVideos)) {
        const m = channelUrl.match(/@([^/?]+)|channel\/([^/?]+)|c\/([^/?]+)/i);
        const slug = m ? (m[1] || m[2] || m[3] || 'channel').replace(/\s+/g, '_') : 'youtube_data';
        downloadJson(finalVideos, `${slug}.json`);
      }
    } catch (err) {
      setError(err.message || 'Download failed');
      if (fakeIntervalRef.current) {
        clearInterval(fakeIntervalRef.current);
        fakeIntervalRef.current = null;
      }
    } finally {
      setIsDownloading(false);
      setProgress(0);
    }
  };

  const handleMaxVideosChange = (e) => {
    const val = parseInt(e.target.value, 10);
    if (Number.isNaN(val)) return;
    setMaxVideos(Math.min(100, Math.max(1, val)));
  };

  return (
    <div className="youtube-download">
      <div className="youtube-download-card">
        <h2 className="youtube-download-title">YouTube Channel Download</h2>
        <p className="youtube-download-desc">
          Enter a YouTube channel URL and the maximum number of videos to download.
        </p>

        <div className="youtube-form">
          <label htmlFor="channel-url" className="youtube-label">
            Channel URL
          </label>
          <input
            id="channel-url"
            type="url"
            className="youtube-input"
            placeholder="https://www.youtube.com/@channelname or https://www.youtube.com/channel/..."
            value={channelUrl}
            onChange={(e) => setChannelUrl(e.target.value)}
            disabled={isDownloading}
          />

          <label htmlFor="max-videos" className="youtube-label">
            Max Videos (1–100)
          </label>
          <input
            id="max-videos"
            type="number"
            min={1}
            max={100}
            value={maxVideos}
            onChange={handleMaxVideosChange}
            className="youtube-input youtube-input-numeric"
            disabled={isDownloading}
          />

          <button
            type="button"
            className="youtube-download-btn"
            onClick={handleDownload}
            disabled={!channelUrl.trim() || isDownloading}
          >
            {isDownloading ? 'Downloading…' : 'Download Channel Data'}
          </button>

          {error && (
            <div className="youtube-error" role="alert">
              {error}
            </div>
          )}

          <div
            className={`youtube-progress-wrap${isDownloading ? ' visible' : ''}`}
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-hidden={!isDownloading}
          >
            <div className="youtube-progress-bar" style={{ width: `${progress}%` }} />
            <span className="youtube-progress-text">{progress}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
