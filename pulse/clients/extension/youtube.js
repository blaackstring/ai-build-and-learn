// Only return playback state. Never send video metadata.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
 if (sender.id !== chrome.runtime.id || message.type !== 'pulsePlayback') return
 const playing = document.visibilityState === 'visible' &&
  Array.from(document.querySelectorAll('video')).some(v =>
   !v.paused && !v.ended && v.readyState >= 2 && v.getClientRects().length)
 reply({playing})
})
