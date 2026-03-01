import { useState } from 'react';
import './GeneratedImageCard.css';

export default function GeneratedImageCard({ imageBase64, mimeType, prompt }) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const src = imageBase64 ? `data:${mimeType || 'image/png'};base64,${imageBase64}` : null;

  const handleDownload = () => {
    if (!imageBase64) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = `generated_${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!src) return null;

  return (
    <>
      <div className="generated-image-card">
        <button
          type="button"
          className="generated-image-wrap"
          onClick={() => setLightboxOpen(true)}
          aria-label="Click to enlarge"
        >
          <img src={src} alt={prompt || 'Generated image'} />
        </button>
        <div className="generated-image-actions">
          <button type="button" className="generated-image-download" onClick={handleDownload}>
            Download
          </button>
        </div>
      </div>
      {lightboxOpen && (
        <div
          className="generated-image-lightbox"
          onClick={() => setLightboxOpen(false)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Escape' && setLightboxOpen(false)}
        >
          <img src={src} alt={prompt || 'Generated image (enlarged)'} onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
}
