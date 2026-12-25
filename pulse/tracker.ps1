param([string]$Server="http://127.0.0.1:8765")
if ($Server -notmatch '^https://' -and $Server -ne 'http://127.0.0.1:8765') { throw 'Use HTTPS for remote tracking' }
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class PulseWindow {
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
 [StructLayout(LayoutKind.Sequential)] struct Input {public uint size, tick;}
 [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Input info);
 public static int Current(){
  Input info = new Input {size=8};
  if (!GetLastInputInfo(ref info) || unchecked((uint)Environment.TickCount-info.tick)>=300000) return 0;
  uint id; GetWindowThreadProcessId(GetForegroundWindow(),out id); return (int)id;
 }
}
"@
$secret = Read-Host 'Your private Pulse pairing key' -AsSecureString
$token = [System.Net.NetworkCredential]::new('', $secret).Password
Write-Host 'Activity sharing ON. Press Ctrl+C to stop.'
while ($true) {
 $idNow = [PulseWindow]::Current()
 $name = (Get-Process -Id $idNow -ErrorAction SilentlyContinue).ProcessName
 $category = switch -Regex ($name) {
  '^(Code|Cursor|devenv|idea64|pycharm64|WindowsTerminal|webstorm64|powershell|pwsh)$' {'Coding'}
  '^(chrome|msedge|firefox|brave|opera)$' {'Browsing'}
  '^(AcroRd32|Acrobat|Obsidian|ONENOTE|SumatraPDF)$' {'Studying'}
  '^(Figma|Photoshop|Illustrator|Blender)$' {'Designing'}
  '^(Spotify|AppleMusic|MusicBee|foobar2000|aimp)$' {'Listening'}
  '^(vlc|mpv|PotPlayerMini64)$' {'Watching'}
  '^(Teams|ms-teams|Zoom)$' {'Meeting'}
  '^(Steam|Minecraft|RobloxPlayerBeta)$' {'Gaming'}
  '^(Idle|LockApp|LogonUI)$' {'Away'}
  default {'Other'}
 }
 if (!$idNow) { $category='Away' }
 $music=$null
 if ($category -ne 'Away') {
  $sp = Get-Process -Name Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle -notmatch '^(Spotify( Free| Premium)?|AngleHiddenWindow|Default IME)$' } | Select-Object -First 1
  if ($sp) {
   $t = $sp.MainWindowTitle.Trim()
   if ($t.Length -gt 96) { $t = $t.Substring(0,96) }
   $music = @{playing=$true;source='Spotify';track=$t}
  } elseif ($category -eq 'Listening') {
   $music = @{playing=$true;source=if($name){$name}else{'Music'};track=''}
  }
 }
 try {
  $payload = @{category=$category;auto=$true}
  if ($music) { $payload.music = $music }
  $body = $payload | ConvertTo-Json -Compress
  $result = Invoke-RestMethod "$Server/status" -Method Post -ContentType application/json -Headers @{Authorization="Bearer $token"} -Body $body -TimeoutSec 5
  if ($result.override) { Write-Host 'Manual override active' } else { Write-Host $category }
 } catch { Write-Warning 'Update failed. Check server and key.' }
 Start-Sleep -Seconds 5
}

