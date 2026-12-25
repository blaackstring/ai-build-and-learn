importScripts('classify.js')
const storage = chrome.storage.local
let queue = Promise.resolve()

function cleanTrack(raw) {
 return String(raw || '').replace(/^\(\d+\)\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 96)
}

function parseTabTrack(tab, host) {
 const title = cleanTrack(tab.title || '')
 if (!title) return ''
 if (host === 'open.spotify.com') {
  if (/^Spotify(\s*[–-]\s*Web Player.*)?$/i.test(title)) return ''
  return title.replace(/\s*[•·]\s*/g, ' - ')
 }
 if (host === 'music.youtube.com') {
  if (/^YouTube Music$/i.test(title)) return ''
  return title.replace(/\s*-\s*YouTube Music$/i, '').trim()
 }
 if (host.endsWith('youtube.com')) {
  return title.replace(/\s*-\s*YouTube$/i, '').trim()
 }
 return title
}

async function queryTabMeta(tabId) {
 try {
  return await chrome.tabs.sendMessage(tabId, { type: 'pulsePlayback' }, { frameId: 0 })
 } catch {
  return null
 }
}

async function findMusicState(activeTab, activeMeta, activeCategory) {
 if (activeTab && !activeTab.incognito) {
  let activeHost = ''
  try { activeHost = new URL(activeTab.url).hostname } catch {}
  if (activeCategory === 'Listening' && (activeMeta?.playing || activeTab.audible)) {
   const source = activeMeta?.source || (activeHost === 'open.spotify.com' ? 'Spotify' : activeHost === 'music.youtube.com' ? 'YouTube Music' : 'YouTube')
   const track = cleanTrack(activeMeta?.track || parseTabTrack(activeTab, activeHost))
   return { state: 'Playing', source, track }
  }
 }
 const tabs = await chrome.tabs.query({})
 for (const tab of tabs) {
  if (!tab || tab.incognito || !tab.url) continue
  let url
  try { url = new URL(tab.url) } catch { continue }
  const host = url.hostname
  const isSpotify = host === 'open.spotify.com'
  const isYTMusic = host === 'music.youtube.com'
  const isAudioSite = /(^|\.)(soundcloud\.com|music\.apple\.com|jiosaavn\.com|gaana\.com|wynk\.in|bandcamp\.com|tidal\.com)$/.test(host)
  const isYouTubeSong = (host.endsWith('youtube.com') || host === 'youtu.be') && classify(tab) === 'Listening'
  if (!(isSpotify || isYTMusic || isAudioSite || isYouTubeSong)) continue

  let meta = null
  if (isSpotify || isYTMusic || isYouTubeSong) meta = await queryTabMeta(tab.id)
  if (!(tab.audible || meta?.playing)) continue

  const source = meta?.source || (isSpotify ? 'Spotify' : isYTMusic ? 'YouTube Music' : isYouTubeSong ? 'YouTube' : host.replace(/^www\./, ''))
  const track = cleanTrack(meta?.track || parseTabTrack(tab, host))
  return { state: 'Playing', source, track }
 }
 return { state: 'None', source: '', track: '' }
}

async function send(code, category, mode = 'None', music = { state: 'None', source: '', track: '' }) {
 const headers = {
  'X-Pulse-Code': code,
  'X-Pulse-YouTube': mode,
  'X-Pulse-Music-State': music.state || 'None'
 }
 if (music.source) headers['X-Pulse-Music-Source'] = music.source
 if (music.track) headers['X-Pulse-Music-Track'] = encodeURIComponent(music.track)
 const r = await fetch('http://127.0.0.1:38675/activity/' + category, {
  method: 'POST', headers, credentials: 'omit',
  redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2500)
 })
 if (!r.ok) throw Error('Pairing failed')
}

async function refresh() {
 const { enabled, code } = await storage.get(['enabled', 'code'])
 if (!enabled || !code) return
 let label
 try {
  const win = await chrome.windows.getLastFocused()
  const tab = win.focused && !win.incognito ? (await chrome.tabs.query({ windowId: win.id, active: true }))[0] : null
  let host = '', pathname = ''
  if (tab && tab.url) {
   try { const u = new URL(tab.url); host = u.hostname; pathname = u.pathname } catch {}
  }
  const canProbe = tab && !tab.incognito && (/(^|\.)youtube\.com$/.test(host) || host === 'open.spotify.com')
  const meta = canProbe ? await queryTabMeta(tab.id) : null
  const category = classify(tab, meta)
  let mode = 'None'
  if (category !== 'Clear' && /(^|\.)youtube\.com$/.test(host)) {
   mode = 'Surfing'
   if (host === 'music.youtube.com') {
    mode = (meta?.playing || tab.audible) ? 'Listening' : 'Surfing'
   } else if (/^\/(watch|shorts\/|live\/)/.test(pathname)) {
    if (meta?.playing || tab.audible) mode = category === 'Listening' ? 'Listening' : 'Watching'
   }
  }
  const music = await findMusicState(tab, meta, category)
  await send(code, category, mode, music)
  if (category === 'Clear') {
   label = music.state === 'Playing' ? `${music.source} playing in background` : 'Waiting for an active web page'
  } else {
   const base = mode === 'None' ? category : `${mode} YouTube / ${category}`
   label = music.state === 'Playing' && category !== 'Listening' ? `${base} · ${music.source}` : base
  }
 } catch { label = 'Check desktop app and connection code' }
 await chrome.action.setBadgeText({ text: label.startsWith('Check') ? '!' : 'ON' })
 await chrome.action.setBadgeBackgroundColor({ color: label.startsWith('Check') ? '#994711' : '#6440ad' })
 const last = await chrome.storage.session.get('label')
 if (last.label !== label) await chrome.storage.session.set({ label })
}

function run(fn = refresh) {
 queue = queue.then(fn).catch(() => {})
 return queue
}
let interval
async function configure() {
 clearInterval(interval)
 const { enabled } = await storage.get('enabled')
 if (!enabled) { await chrome.alarms.clear('heartbeat'); return }
 interval = setInterval(() => run(), 5000)
 await chrome.alarms.create('heartbeat', { periodInMinutes: 0.5 })
 await refresh()
}
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
 if (sender.url !== chrome.runtime.getURL('popup.html')) return
 run(async () => {
  const old = await storage.get('code')
  if (msg.enable && /^[A-F0-9]{24}$/.test(msg.code)) {
   await storage.set({ enabled: true, code: msg.code })
  } else {
   await storage.clear()
   await chrome.storage.session.clear()
   await chrome.action.setBadgeText({ text: '' })
   if (old.code) try { await send(old.code, 'Clear') } catch {}
  }
  await configure()
 }).then(() => respond(true))
 return true
})
chrome.alarms.onAlarm.addListener(() => run())
chrome.windows.onFocusChanged.addListener(() => run())
chrome.tabs.onActivated.addListener(() => run())
chrome.tabs.onUpdated.addListener((id, change, tab) => {
 if (change.audible !== undefined || (tab.active && (change.url || change.title || change.status === 'complete'))) run()
})
run(configure)
