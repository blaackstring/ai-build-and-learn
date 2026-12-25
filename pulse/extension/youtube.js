// Classify YouTube playback & music cues locally; only report state/track when requested.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
 if (sender.id !== chrome.runtime.id || message.type !== 'pulsePlayback') return
 const host = location.hostname
 if (host === 'music.youtube.com') {
  const btn = document.querySelector('#play-pause-button')
  const label = (btn?.getAttribute('aria-label') || btn?.getAttribute('title') || '').toLowerCase()
  const videoPlaying = Array.from(document.querySelectorAll('video,audio')).some(v => !v.paused && !v.ended && v.readyState >= 2)
  const playing = videoPlaying || label.includes('pause')
  const title = document.querySelector('ytmusic-player-bar .title')?.textContent?.trim() || ''
  const artist = document.querySelector('ytmusic-player-bar .byline')?.textContent?.split('•')[0]?.trim() || ''
  const track = title && artist ? `${title} - ${artist}` : title
  reply({ playing, isMusic: true, source: 'YouTube Music', track })
  return
 }

 const playing = document.visibilityState === 'visible' &&
  Array.from(document.querySelectorAll('video')).some(v =>
   !v.paused && !v.ended && v.readyState >= 2 && v.getClientRects().length)
 const channel = (
  document.querySelector('#owner ytd-channel-name #text, #attributed-channel-name')?.textContent || ''
 ).trim()
 const genre = document.querySelector('meta[itemprop="genre"]')?.getAttribute('content') || ''
 const hasMusicCard = Boolean(document.querySelector('ytd-horizontal-card-list-renderer [title*="Music"], ytd-metadata-row-container-renderer'))
 const isMusic = /^music$/i.test(genre) || / - Topic$|vevo$/i.test(channel) || (hasMusicCard && /music|song|lyrics/i.test(document.title))
 const rawTitle = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1')?.textContent?.trim() || document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/i, '').trim()
 reply({ playing, isMusic, channel, source: 'YouTube', track: rawTitle })
})
