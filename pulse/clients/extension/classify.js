function classify(tab) {
 if (!tab || tab.incognito) return 'Clear'
 let url
 try { url = new URL(tab.url) } catch { return 'Clear' }
 if (!['http:', 'https:'].includes(url.protocol)) return 'Clear'
 const is = (...domains) => domains.some(d => url.hostname === d || url.hostname.endsWith('.'+d))
 if (is('youtube.com','youtu.be')) {
  if (url.hostname==='music.youtube.com' || !/^\/(watch|shorts\/|live\/)/.test(url.pathname)) return 'Browsing'
  const title = tab.title || ''
  if (/\b(gaming|gameplay|minecraft|valorant|fortnite|bgmi|gta)\b/i.test(title)) return 'Gaming'
  if (/\b(leetcode|codeforces|coding|programming|javascript|typescript|python|dsa|langgraph|reactjs|nodejs|sql)\b/i.test(title)) return 'Coding'
  if (/\b(tutorial|lecture|course|lesson|study|explained|exam|revision|class|how to)\b|पढ़ाई|व्याख्यान/i.test(title)) return 'Studying'
  return 'Browsing'
 }
 if (is('github.com','gitlab.com','leetcode.com','codeforces.com','stackoverflow.com','codesandbox.io','replit.com','developer.mozilla.org','codepen.io','vercel.com','dashboard.render.com')) return 'Coding'
 if (is('figma.com','canva.com','photopea.com','dribbble.com')) return 'Designing'
 if (is('meet.google.com','teams.microsoft.com','zoom.us','webex.com')) return 'Meeting'
 if (is('udemy.com','coursera.org','khanacademy.org','edx.org','classroom.google.com','wikipedia.org','arxiv.org','scholar.google.com','geeksforgeeks.org') || /\.pdf$/i.test(url.pathname)) return 'Studying'
 if (is('poki.com','chess.com','lichess.org','crazygames.com')) return 'Gaming'
 return 'Browsing'
}
