# Pulse for Windows and Chrome · v1.1

[Download Windows app + Chrome extension](./Pulse-Windows-Chrome-v1.1.zip?raw=true) · [Open Pulse](https://pulse-blaackstring.vercel.app/) · [Windows source](./desktop/Pulse.cs) · [Chrome source](./extension/)

## Setup

1. Extract the ZIP into a permanent folder. Run the unsigned Windows app, **Pulse.exe**, or build it from source below.
2. On Pulse, choose **Create profile**. Save the private pairing key. Only share your public profile link.
3. Paste the private key into **Pulse Desktop** and click **Start sharing**. Remember is optional and encrypts the key for your Windows account.
4. In Chrome, open **chrome://extensions**, enable **Developer mode**, select **Load unpacked**, then choose the extracted **extension** folder containing manifest.json.
5. Copy the **Chrome code** from Pulse Desktop into the extension and choose **Connect and share**. Never enter your private pairing key in Chrome's extension popup. Reload existing YouTube tabs.
6. Open GitHub for 10 seconds and check your public link from another device. Expect Coding. Minimize Desktop to the tray to keep sharing.

## What gets shared

- Desktop checks the foreground app every five seconds. Chrome classifies active sites and YouTube titles locally, then sends the category and playback state to Desktop via localhost port 38675.
- Desktop sends the category to Render. Anyone with the public link can see live activity and recent history. No URLs, video titles, screenshots or keystrokes are uploaded.
- Optional **Share app names and YouTube status publicly** adds labels such as VS Code, Watching YouTube or Browsing YouTube. These labels require the updated backend and dashboard. The older deployment displays only categories. Turning this off does not erase previous entries.
- Five idle minutes normally mean Away. Foreground YouTube playback is an exception. Website manual overrides last 30 minutes.
- **Pause sharing** or exit Desktop to stop automatic updates. Allow about 20 seconds for expiry. Disconnecting Chrome alone still allows generic Browsing. Restart Desktop manually after reboot. Do not run tracker.ps1 alongside it.

## Build from source

From this directory in Windows PowerShell with .NET Framework 4.8 and its C# compiler installed:

~~~powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:desktop\Pulse.exe /r:System.Net.Http.dll /r:System.Security.dll /r:System.Web.Extensions.dll desktop\Pulse.cs
~~~

The extension is plain Manifest V3 JavaScript. Load the source folder directly. Activity detection is approximate. Free backend storage may reset.
