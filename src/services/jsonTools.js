// ── JSON/YouTube tool declarations (Gemini function calling) ──────────────────

const JSON_FIELD_NOTE =
  'Use the exact field name as it appears in the JSON data (e.g. "View Count", "Duration", "Like Count", "Release Date"). ' +
  'YouTube JSON typically has: Title, Description, Transcript, Duration, Release Date, View Count, Like Count, Comment Count, Video URL. ' +
  'The data array is supplied automatically by the system — pass only the field/column names.';

export const JSON_TOOL_DECLARATIONS = [
  {
    name: 'generateImage',
    description:
      'Triggers the image generation component on the frontend. Use this IMMEDIATELY when the user asks for a thumbnail, image, or to generate/draw/create an image. Do not describe or apologize — call this function directly. The frontend will render the actual image component.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: {
          type: 'STRING',
          description: 'Detailed text description of the image to generate (e.g. "A cat wearing a chef hat cooking pasta")',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'plot_metric_vs_time',
    description:
      'Use this tool to render a Recharts line chart. The system supplies the full JSON data array from the user\'s uploaded file — pass only metric_column and time_column. Plot a numeric metric (e.g. View Count, Like Count, Duration) against time (Release Date). Call when the user asks for a chart, trend, or plot of any metric over time. Never use Python for this — invoke via Function Calling only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric_column: {
          type: 'STRING',
          description: 'Numeric field to plot on Y-axis. ' + JSON_FIELD_NOTE,
        },
        time_column: {
          type: 'STRING',
          description: 'Date/time field for X-axis. Default "Release Date" if not specified.',
        },
      },
      required: ['metric_column'],
    },
  },
  {
    name: 'play_video',
    description:
      'The system supplies the JSON data. Pass video_index (0-based) or video_url + title. Renders a clickable video card. Use when the user asks to play or watch a video. Invoke via Function Calling only — never Python.',
    parameters: {
      type: 'OBJECT',
      properties: {
        video_index: {
          type: 'NUMBER',
          description: '0-based index of the video in the loaded JSON array (e.g. 0 for first video)',
        },
        video_url: {
          type: 'STRING',
          description: 'Direct video URL (alternative to video_index)',
        },
        title: {
          type: 'STRING',
          description: 'Video title for display (required if using video_url)',
        },
      },
      required: [],
    },
  },
  {
    name: 'compute_stats_json',
    description:
      'The system supplies the full JSON data array from the user\'s uploaded file. Pass only the field name (e.g. "View Count", "Like Count"). Calculate Mean, Median, Std, Min, Max for that numeric field. Use when the user asks for stats, averages, or summary. Invoke via Function Calling only — never Python.',
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description: 'Numeric field to analyze. ' + JSON_FIELD_NOTE,
        },
      },
      required: ['field'],
    },
  },
];

// ── Resolve JSON field (handles keys with spaces, case-insensitive) ───────────
// YouTube JSON uses "View Count", "Like Count", "Release Date" etc.

function resolveField(item, name) {
  if (!item || typeof item !== 'object') return name;
  const keys = Object.keys(item);
  if (!keys.length) return name;
  if (keys.includes(name)) return name;
  const norm = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, '');
  const target = norm(name);
  const found = keys.find((k) => norm(k) === target);
  return found != null ? found : name;
}

// ── Math helpers ──────────────────────────────────────────────────────────────

function numericValues(arr, field, resolve) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((r) => {
      const key = resolve(r, field);
      const val = r != null && typeof r === 'object' ? r[key] : undefined;
      const num = typeof val === 'number' ? val : parseFloat(val);
      return isNaN(num) ? null : num;
    })
    .filter((v) => v != null);
}

const median = (sorted) =>
  sorted.length % 2 === 0
    ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : sorted[Math.floor(sorted.length / 2)];

const fmt = (n) => +Number(n).toFixed(4);

// ── Execute JSON tools ────────────────────────────────────────────────────────

const TOOL_NAME_MAP = {
  generate_image: 'generateImage',
  plot_metric_vs_time: 'plot_metric_vs_time',
  play_video: 'play_video',
  playVideo: 'play_video',
  compute_stats_json: 'compute_stats_json',
};

export async function executeJsonTool(toolName, args, jsonData) {
  const normalized = TOOL_NAME_MAP[toolName] || toolName;
  const data = Array.isArray(jsonData) ? jsonData : [];
  const resolve = (item, name) => resolveField(item, name);

  console.log('[jsonTools] executeJsonTool', { toolName, normalized, args, jsonDataLength: data.length, firstKeys: data[0] ? Object.keys(data[0]) : [] });

  switch (normalized) {
    case 'generateImage': {
      const prompt = args.prompt || '';
      if (!prompt.trim()) return { error: 'Prompt is required' };
      try {
        const res = await fetch('/api/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: prompt.trim() }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          return { error: err.error || res.statusText || 'Image generation failed' };
        }
        const { imageBase64, mimeType } = await res.json();
        return {
          _chartType: 'generated_image',
          imageBase64,
          mimeType: mimeType || 'image/png',
          prompt: prompt.trim(),
        };
      } catch (err) {
        return { error: err.message || 'Image generation failed' };
      }
    }

    case 'plot_metric_vs_time': {
      const metricCol = args.metric_column || args.metricColumn || '';
      const timeCol = args.time_column || args.timeColumn || 'Release Date';
      if (!metricCol) return { error: 'metric_column is required' };

      const first = data[0];
      const metricKey = first ? resolveField(first, metricCol) : metricCol;
      const timeKey = first ? resolveField(first, timeCol) : timeCol;

      // Normalize date to YYYY-MM-DD for consistent sorting and X-axis display
      function normalizeDateStr(val) {
        if (val == null || val === '') return null;
        const s = String(val).trim();
        const digits = s.replace(/\D/g, '');
        if (digits.length >= 8) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
        try {
          const d = new Date(s);
          if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
        } catch (_) {}
        return s;
      }

      const points = data
        .map((item) => {
          const raw = item[metricKey];
          const metricVal = typeof raw === 'number' ? raw : parseFloat(raw);
          const timeVal = item[timeKey];
          if (isNaN(metricVal) || timeVal == null || timeVal === '') return null;
          const dateStr = normalizeDateStr(timeVal);
          if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
          return {
            [timeKey]: dateStr,
            [metricKey]: metricVal,
          };
        })
        .filter(Boolean)
        .sort((a, b) => String(a[timeKey] || '').localeCompare(String(b[timeKey] || '')));

      console.log('[jsonTools] plot_metric_vs_time', { metricKey, timeKey, pointsLength: points.length, sample: points[0] });

      if (!points.length)
        return { error: `No valid data for metric "${metricCol}" and time "${timeCol}". Available keys: ${first ? Object.keys(first).join(', ') : 'none'}` };

      return {
        _chartType: 'metric_vs_time',
        data: points,
        metricColumn: metricKey,
        timeColumn: timeKey,
      };
    }

    case 'play_video': {
      let item = null;
      if (args.video_index != null && data[args.video_index] != null) {
        item = data[args.video_index];
      } else if (args.video_url && args.title) {
        item = { 'Video URL': args.video_url, Title: args.title };
      } else if (args.video_index != null) {
        return { error: `Video index ${args.video_index} out of range. Loaded ${data.length} videos.` };
      } else {
        return { error: 'Provide either video_index or both video_url and title' };
      }

      const url = item['Video URL'] || item.videoUrl || item.url || args.video_url || '';
      const title = item.Title || item.title || args.title || 'Video';
      const videoId = url.match(/(?:v=|\/)([a-zA-Z0-9_-]{11})(?:\?|&|$)/)?.[1] || '';
      const thumbnailUrl = videoId
        ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
        : '';

      return {
        _chartType: 'video_card',
        url,
        title,
        thumbnailUrl,
      };
    }

    case 'compute_stats_json': {
      const field = args.field || '';
      if (!field) return { error: 'field is required' };

      const first = data[0];
      const key = first ? resolve(first, field) : field;
      const vals = numericValues(data, field, resolve);

      console.log('[jsonTools] compute_stats_json', { field, key, valsLength: vals.length, valsSample: vals.slice(0, 5), availableKeys: first ? Object.keys(first) : [] });

      if (!vals.length || !Array.isArray(vals))
        return { error: `No numeric values found for field "${field}". Available keys: ${first ? Object.keys(first).join(', ') : 'none'}` };

      const validVals = vals.filter((v) => typeof v === 'number' && !isNaN(v));
      if (!validVals.length) return { error: `All values for "${field}" are non-numeric.` };

      const sum = validVals.reduce((a, b) => a + b, 0);
      const mean = sum / validVals.length;
      const sorted = [...validVals].sort((a, b) => a - b);
      const variance = validVals.reduce((a, b) => a + (b - mean) ** 2, 0) / validVals.length;

      return {
        field: key,
        count: validVals.length,
        mean: fmt(mean),
        median: fmt(median(sorted)),
        std: fmt(Math.sqrt(variance)),
        min: Math.min(...validVals),
        max: Math.max(...validVals),
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}
