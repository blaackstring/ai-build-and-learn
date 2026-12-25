importScripts('classify.js')
const storage = chrome.storage.local
let queue = Promise.resolve()
async function send(code, category, mode='None') {
 const r = await fetch('http://127.0.0.1:38675/activity/'+category,{
  method:'POST',headers:{'X-Pulse-Code':code,'X-Pulse-YouTube':mode},credentials:'omit',
  redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500)
 })
 if (!r.ok) throw Error('Pairing failed')
}
async function refresh() {
 const {enabled,code}=await storage.get(['enabled','code'])
 if(!enabled||!code)return
 let label
 try {
  const win=await chrome.windows.getLastFocused()
  const tab=win.focused && !win.incognito ? (await chrome.tabs.query({windowId:win.id,active:true}))[0] : null
  const category=classify(tab)
  let mode='None'
  if(category!=='Clear' && /(^|\.)youtube\.com$/.test(new URL(tab.url).hostname)){
   mode='Surfing'
   if(/^\/(watch|shorts\/|live\/)/.test(new URL(tab.url).pathname)){
    try{
     const result=await chrome.tabs.sendMessage(tab.id,{type:'pulsePlayback'},{frameId:0})
     if(result?.playing)mode='Watching'
    }catch{} // Previously open tabs need one reload after extension installation.
   }
  }
  await send(code,category,mode)
  label=category==='Clear'?'Waiting for an active web page':mode==='None'?category:mode+' YouTube / '+category
 } catch { label='Check desktop app and connection code' }
 await chrome.action.setBadgeText({text:label.startsWith('Check')?'!':'ON'})
 await chrome.action.setBadgeBackgroundColor({color:label.startsWith('Check')?'#994711':'#6440ad'})
 const last=await chrome.storage.session.get('label')
 if(last.label!==label)await chrome.storage.session.set({label})
}
function run(fn=refresh) {
 queue=queue.then(fn).catch(()=>{})
 return queue
}
let interval
async function configure(){
 clearInterval(interval)
 const {enabled}=await storage.get('enabled')
 if(!enabled){await chrome.alarms.clear('heartbeat');return}
 interval=setInterval(()=>run(),5000)
 await chrome.alarms.create('heartbeat',{periodInMinutes:0.5})
 await refresh()
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html'))return
 run(async()=>{
  const old=await storage.get('code')
  if(msg.enable && /^[A-F0-9]{24}$/.test(msg.code)){
   await storage.set({enabled:true,code:msg.code})
  }else{
   await storage.clear()
   await chrome.storage.session.clear()
   await chrome.action.setBadgeText({text:''})
   if(old.code)try{await send(old.code,'Clear')}catch{}
  }
  await configure()
 }).then(()=>respond(true))
 return true
})
chrome.alarms.onAlarm.addListener(()=>run())
chrome.windows.onFocusChanged.addListener(()=>run())
chrome.tabs.onActivated.addListener(()=>run())
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
 if(tab.active && (change.url || change.title || change.status==='complete'))run()
})
run(configure)
