import './VideoCard.css';

export default function VideoCard({ url, title, thumbnailUrl }) {
  const handleClick = () => {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="video-card" onClick={handleClick} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && handleClick()}>
      <div className="video-card-thumb">
        {thumbnailUrl ? (
          <img src={thumbnailUrl} alt={title || 'Video thumbnail'} />
        ) : (
          <div style={{ width: '100%', height: '100%', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center' }} />
        )}
        <div className="video-card-play" aria-hidden>▶</div>
      </div>
      <div className="video-card-title">{title || 'Video'}</div>
      <div className="video-card-hint">Click to open in new tab</div>
    </div>
  );
}
