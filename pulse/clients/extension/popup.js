const field=document.querySelector('input'),button=document.querySelector('button')
let active=false
async function draw(){
 active=!!(await chrome.storage.local.get('enabled')).enabled
 document.querySelector('#field').hidden=active
 field.disabled=active
 button.textContent=active?'Disconnect Chrome':'Connect and share'
 document.querySelector('output').textContent=active?(await chrome.storage.session.get('label')).label||'Connecting…':'Disconnected'
}
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 button.disabled=true
 try{
  await chrome.runtime.sendMessage({enable:!active,code:field.value.trim().toUpperCase()})
  field.value=''
  await draw()
 }finally{button.disabled=false}
}
chrome.storage.onChanged.addListener(draw)
draw()
