function classify(tab, meta) {
 if (!tab || tab.incognito) return 'Clear'
 let url
 try { url = new URL(tab.url) } catch { return 'Clear' }
 if (!['http:', 'https:'].includes(url.protocol)) return 'Clear'
 const is = (...domains) => domains.some(d => url.hostname === d || url.hostname.endsWith('.' + d))

 if (is('open.spotify.com', 'soundcloud.com', 'music.apple.com', 'jiosaavn.com', 'gaana.com', 'wynk.in', 'bandcamp.com', 'tidal.com')) {
  return 'Listening'
 }

 if (is('youtube.com', 'youtu.be')) {
  if (url.hostname === 'music.youtube.com') return 'Listening'
  const isVideo = url.hostname === 'youtu.be'
   ? url.pathname.length > 1
   : /^\/(watch|shorts\/|live\/)/.test(url.pathname)
  if (!isVideo) return 'Browsing'

  const title = (meta && meta.track) || tab.title || ''
  const channel = (meta && meta.channel) || ''
  const text = (title + ' ' + channel).trim()

  if (/\b(leetcode|codeforces|hackerrank|codechef|coding|programming|developer|software\s*engineer|system\s*design|javascript|typescript|python|java|c\+\+|rust|golang|reactjs|react|nextjs|nodejs|sql|docker|kubernetes|git|github|api|backend|frontend|fullstack|dsa|data\s*structures?|algorithms?|machine\s*learning|deep\s*learning|ai\s*agent|langgraph|langchain|llm|rag|vscode|vim|linux|devops|web\s*dev|app\s*dev)\b|कोडिंग|प्रोग्रामिंग/i.test(text)) {
   return 'Coding'
  }
  if (/\b(figma|ui[\s/]*ux|ux\s*design|ui\s*design|web\s*design|graphic\s*design|photoshop|illustrator|blender|3d\s*model|after\s*effects|premiere\s*pro|davinci\s*resolve|canva|typography|color\s*theory|design\s*system|wireframe|prototype|sketching)\b|डिजाइन/i.test(text)) {
   return 'Designing'
  }
  if (/\b(gaming|gameplay|walkthrough|playthrough|speedrun|esports|tournament|minecraft|valorant|fortnite|bgmi|pubg|gta|cs2|csgo|dota|league\s*of\s*legends|elden\s*ring|zelda|fifa|roblox|genshin|apex\s*legends)\b|गेमिंग/i.test(text)) {
   return 'Gaming'
  }
  if ((meta && meta.isMusic) ||
   / - Topic$|vevo$/i.test(channel) ||
   /\b(song|songs|music|audio|lyrics?|lyric\s*video|official\s*video|official\s*audio|lofi|lo-fi|chill\s*beats|study\s*beats|beats\s*to|remix|mashup|cover|acoustic|unplugged|jukebox|playlist|album|ost|soundtrack|bgm|theme\s*song|rap|hip[\s-]*hop|ghazal|qawwali|bhajan|naat|concert|live\s*session|mv|t-series|coke\s*studio|ncs|monstercat|sony\s*music|zee\s*music|saregama|spotify)\b|गाना|गीत|सॉन्ग|म्यूजिक|संगीत|लोफी/i.test(text)) {
   return 'Listening'
  }
  if (/\b(tutorial|lecture|course|lesson|study|explained|exam|revision|class|chapter|ncert|upsc|jee|neet|gate|mit\s*ocw|stanford|cs50|math|physics|chemistry|biology|history|economics|philosophy|documentary|how\s*to|crash\s*course|one\s*shot|notes|syllabus|learning)\b|पढ़ाई|व्याख्यान|लेक्चर|रिवीजन|क्लास/i.test(text)) {
   return 'Studying'
  }
  return 'Watching'
 }

 if (is('netflix.com', 'primevideo.com', 'hotstar.com', 'jiocinema.com', 'twitch.tv', 'crunchyroll.com', 'vimeo.com')) return 'Watching'
 if (is('github.com', 'gitlab.com', 'leetcode.com', 'codeforces.com', 'stackoverflow.com', 'codesandbox.io', 'replit.com', 'developer.mozilla.org', 'codepen.io', 'vercel.com', 'dashboard.render.com', 'npmjs.com', 'pypi.org', 'huggingface.co', 'localhost')) return 'Coding'
 if (is('figma.com', 'canva.com', 'photopea.com', 'dribbble.com', 'behance.net')) return 'Designing'
 if (is('meet.google.com', 'teams.microsoft.com', 'zoom.us', 'webex.com')) return 'Meeting'
 if (is('udemy.com', 'coursera.org', 'khanacademy.org', 'edx.org', 'classroom.google.com', 'wikipedia.org', 'arxiv.org', 'scholar.google.com', 'geeksforgeeks.org', 'notion.so', 'nptel.ac.in', 'pw.live', 'unacademy.com') || /\.pdf$/i.test(url.pathname)) return 'Studying'
 if (is('poki.com', 'chess.com', 'lichess.org', 'crazygames.com')) return 'Gaming'
 return 'Browsing'
}
