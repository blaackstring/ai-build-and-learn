chrome.runtime.onMessage.addListener((message, sender, reply) => {
 if (sender.id !== chrome.runtime.id || message.type !== 'pulsePlayback') return
 const btn = document.querySelector('[data-testid="control-button-playpause"]')
 const label = (btn?.getAttribute('aria-label') || '').toLowerCase()
 const mediaPlaying = Array.from(document.querySelectorAll('audio,video')).some(m => !m.paused && !m.ended)
 const playing = mediaPlaying || label === 'pause' || label.includes('pause')
 const title = document.querySelector('[data-testid="context-item-info-title"]')?.textContent?.trim() || ''
 const artist = document.querySelector('[data-testid="context-item-info-subtitles"]')?.textContent?.trim() || ''
 const fallback = document.title && !/^Spotify/i.test(document.title) ? document.title.replace(/\s*[•·]\s*/g, ' - ').trim() : ''
 const track = title && artist ? `${title} - ${artist}` : (title || fallback)
 reply({ playing, isMusic: true, source: 'Spotify', track })
})
