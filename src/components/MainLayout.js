import { useState } from 'react';
import Chat from './Chat';
import YouTubeChannelDownload from './YouTubeChannelDownload';
import './MainLayout.css';

export default function MainLayout({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('chat');

  return (
    <div className="main-layout">
      <nav className="main-nav" aria-label="Main navigation">
        <div className="nav-tabs">
          <button
            className={`nav-tab${activeTab === 'chat' ? ' active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            Chat
          </button>
          <button
            className={`nav-tab${activeTab === 'youtube' ? ' active' : ''}`}
            onClick={() => setActiveTab('youtube')}
          >
            YouTube Channel Download
          </button>
        </div>
      </nav>

      <div className="main-content">
        <div className="main-content-inner">
          {activeTab === 'chat' ? (
            <Chat user={user} onLogout={onLogout} />
          ) : (
            <YouTubeChannelDownload />
          )}
        </div>
      </div>
    </div>
  );
}
