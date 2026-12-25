using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Net;
using System.Net.Sockets;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using Microsoft.Win32;

class Pulse : Form {
 const string Api="https://pulse-blaackstring.onrender.com", PublicSite="https://pulse-blaackstring.vercel.app";
 static readonly string Folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PulseActivity");
 static readonly string FileName=Path.Combine(Folder,"pair.dat");
 static readonly string[] Categories={"Coding","Studying","Designing","Browsing","Listening","Watching","Gaming","Meeting","Away","Other"};
 static readonly HttpClient Client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(85)};
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 [StructLayout(LayoutKind.Sequential)] struct Input {public uint size,tick;}
 [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Input info);
 readonly TextBox key=new TextBox(),code=new TextBox();
 readonly Label status=new Label(),browser=new Label();
 readonly Button toggle=new Button(),profile=new Button();
 readonly CheckBox details=new CheckBox();
 readonly CheckBox remember=new CheckBox();
 readonly NotifyIcon tray=new NotifyIcon();
 readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=5000};
 CancellationTokenSource session;
 TcpListener listener;
 string category="",profileId="";
 DateTime received;
 string youtube="",appName="",musicState="",musicSource="",musicTrack="";
 DateTime musicReceived;
 static string Friendly(string name){
  switch(name.ToLowerInvariant()){
   case "code":return "VS Code";
   case "msedge":return "Microsoft Edge";
   case "chrome":return "Chrome";
   case "spotify":return "Spotify";
   case "vlc":return "VLC";
   case "mpv":return "MPV";
   case "discord":return "Discord";
   case "idea64":return "IntelliJ IDEA";
   case "devenv":return "Visual Studio";
   case "windowsterminal":return "Windows Terminal";
   case "winword":return "Word";
   case "powerpnt":return "PowerPoint";
   case "explorer":return "File Explorer";
   case "acrord32":return "Adobe Reader";
   default:
    var safe=System.Text.RegularExpressions.Regex.Replace(name,@"[^\p{L}\p{N} ._()+-]","").Trim();
    return safe.Substring(0,Math.Min(36,safe.Length));
  }
 }
 bool busy,locked;
 static string RandomCode(){
  byte[] bytes=new byte[12];
  using(var rng=RandomNumberGenerator.Create()) rng.GetBytes(bytes);
  return BitConverter.ToString(bytes).Replace("-","");
 }
 static string AppCategory(string name) {
  switch(name.ToLowerInvariant()){
   case "code": case "cursor": case "idea64": case "pycharm64": case "webstorm64": case "devenv": case "windowsterminal": case "powershell": case "pwsh":return "Coding";
   case "chrome":case "msedge":case "brave":case "firefox":case "opera":return "Browsing";
   case "acrord32":case "acrobat":case "onenote":case "obsidian":case "sumatrapdf":return "Studying";
   case "figma":case "photoshop":case "illustrator":case "blender":return "Designing";
   case "spotify":case "applemusic":case "itunes":case "foobar2000":case "musicbee":case "aimp":return "Listening";
   case "vlc":case "mpv":case "potplayermini64":return "Watching";
   case "teams":case "ms-teams":case "zoom":return "Meeting";
   case "steam":case "minecraft":case "robloxplayerbeta":return "Gaming";
   case "lockapp":case "logonui":return "Away";
   default:return "Other";
  }
 }
 static bool SpotifyDesktopPlaying(out string track){
  track="";
  try{
   foreach(var p in Process.GetProcessesByName("Spotify")){
    using(p){
     var title=(p.MainWindowTitle??"").Trim();
     if(title==""||title.Equals("Spotify",StringComparison.OrdinalIgnoreCase)||
        title.Equals("Spotify Free",StringComparison.OrdinalIgnoreCase)||
        title.Equals("Spotify Premium",StringComparison.OrdinalIgnoreCase)||
        title.Equals("AngleHiddenWindow",StringComparison.OrdinalIgnoreCase)||
        title.Equals("Default IME",StringComparison.OrdinalIgnoreCase))continue;
     track=title.Length>96?title.Substring(0,96):title;
     return true;
    }
   }
  }catch{}
  return false;
 }
 string Current(){
  var input=new Input{size=8};
  appName="";
  if(locked)return "Away";
  bool idle=GetLastInputInfo(ref input)&&unchecked((uint)Environment.TickCount-input.tick)>=300000;
  int pid;
  if(GetWindowThreadProcessId(GetForegroundWindow(),out pid)==0||pid<=0)return "Away";
  try{
   using(var process=Process.GetProcessById(pid)){
    var name=process.ProcessName;
    bool chrome=name.Equals("chrome",StringComparison.OrdinalIgnoreCase)&&DateTime.UtcNow-received<TimeSpan.FromSeconds(12)&&category!="";
    bool mediaActive=chrome&&(youtube=="Watching"||youtube=="Listening");
    if(idle && !mediaActive)return "Away";
    var result=chrome?category:AppCategory(name);
    if(details.Checked && result!="Away"){
     if(chrome&&youtube!="")appName=youtube=="Listening"&&musicSource!=""?musicSource:youtube+" YouTube";
     else if(chrome&&result=="Listening"&&musicSource!="")appName=musicSource;
     else appName=Friendly(name);
    }
    return result;
   }
  }catch{return "Other";}
 }
 void Add(Control item,string caption,int x,int y,int width,int height,float size){
  item.SetBounds(x,y,width,height);item.Text=caption;
  item.Font=new Font("Segoe UI",size,item is Button?FontStyle.Bold:FontStyle.Regular);
  if(item is TextBox || item is Button){
   item.BackColor=Color.FromArgb(47,44,65);item.ForeColor=Color.White;
  }
  if(item is Button){var b=(Button)item;b.FlatStyle=FlatStyle.Flat;b.FlatAppearance.BorderSize=0;b.Cursor=Cursors.Hand;}
  Controls.Add(item);
 }
 Pulse(){
  Text="Pulse | Activity sharing";ClientSize=new Size(476,545);BackColor=Color.FromArgb(21,19,32);ForeColor=Color.WhiteSmoke;
  AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;
  FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  Add(new Label(),"Pulse",25,16,260,52,25);
  Add(profile,"Open profile",310,26,138,36,10);
  profile.Click+=(s,e)=>Process.Start(PublicSite+(profileId==""?"":"/?u="+Uri.EscapeDataString(profileId)));
  Add(new Label(),"Anyone with your public link can see your activity category and recent history. No screenshots or URLs are sent.",28,78,420,60,10);
  Add(new Label(),"Private pairing key",28,144,410,24,10);
  Add(key,"",28,170,420,32,13);key.UseSystemPasswordChar=true;
  Add(remember,"Remember on this Windows account",28,206,420,30,10);
  Add(toggle,"Start sharing",28,248,420,46,12);toggle.BackColor=Color.FromArgb(193,169,255);toggle.ForeColor=BackColor;
  Add(status,"Sharing is off",28,304,420,48,10);status.ForeColor=toggle.BackColor;
  Add(new Label(),"Chrome extension code",28,356,410,26,11);
  Add(code,RandomCode(),28,390,315,32,12);code.ReadOnly=true;
  var copy=new Button();Add(copy,"Copy",352,387,96,36,10);
  copy.Click+=(s,e)=>{try{Clipboard.SetText(code.Text);browser.Text="Copied. Paste this code into the Pulse extension.";}catch{code.SelectAll();code.Focus();}};
  Add(browser,"Optional. Connect Chrome after starting desktop sharing.",28,435,420,48,10);
  Add(details,"Share app names, YouTube & Spotify status publicly",28,486,425,36,10);
  try{
   if(File.Exists(FileName)){
    var data=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(FileName),null,DataProtectionScope.CurrentUser)).Split('\n');
    if(data.Length==2){key.Text=data[0];code.Text=data[1];remember.Checked=true;}
   }
  }catch{status.Text="Could not read saved credentials. Pair again.";}
  remember.CheckedChanged+=(s,e)=>{if(!remember.Checked)try{File.Delete(FileName);}catch{status.Text="Could not remove saved credentials.";remember.Checked=true;}};
  tray.Icon=SystemIcons.Information;tray.Text="Pulse";tray.DoubleClick+=(s,e)=>RestoreWindow();
  tray.ContextMenuStrip=new ContextMenuStrip();
  tray.ContextMenuStrip.Items.Add("Open Pulse",null,(s,e)=>RestoreWindow());
  tray.ContextMenuStrip.Items.Add("Pause sharing",null,(s,e)=>Stop("Sharing paused"));
  tray.ContextMenuStrip.Items.Add("Exit",null,(s,e)=>Close());
  Resize+=(s,e)=>{if(WindowState==FormWindowState.Minimized){tray.Visible=true;Hide();}};
  timer.Tick+=(s,e)=>Send();
  toggle.Click+=(s,e)=>{if(session!=null)Stop("Paused. Public status expires within 20 seconds.");else Start();};
  SystemEvents.SessionSwitch+=Switch;
  FormClosed+=(s,e)=>{SystemEvents.SessionSwitch-=Switch;Stop("");tray.Dispose();};
 }
 void Switch(object sender,SessionSwitchEventArgs e){
  if(e.Reason==SessionSwitchReason.SessionLock)locked=true;
  if(e.Reason==SessionSwitchReason.SessionUnlock)locked=false;
 }
 void RestoreWindow(){Show();WindowState=FormWindowState.Normal;Activate();tray.Visible=false;}
 void Stop(string message){
  timer.Stop();if(session!=null){session.Cancel();session.Dispose();session=null;}
  if(listener!=null){listener.Stop();listener=null;}
  category="";busy=false;musicState="";musicSource="";musicTrack="";toggle.Text="Start sharing";key.Enabled=remember.Enabled=true;
  status.Text=message;tray.Text="Pulse | Sharing off";browser.Text="Chrome connection off";
 }
 async Task<Dictionary<string,object>> Post(string path,string json,CancellationToken ct){
  using(var req=new HttpRequestMessage(HttpMethod.Post,Api+path)){
   req.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",key.Text.Trim());
   req.Content=new StringContent(json,Encoding.UTF8,"application/json");
   using(var response=await Client.SendAsync(req,ct)){
    if(response.StatusCode==HttpStatusCode.Forbidden)throw new UnauthorizedAccessException();
    response.EnsureSuccessStatusCode();
    return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
   }
  }
 }
 async void Start(){
  if(!System.Text.RegularExpressions.Regex.IsMatch(key.Text.Trim(),@"^pulse_[a-zA-Z0-9_-]{20,100}$")){status.Text="Enter the private key from your Pulse profile.";return;}
  session=new CancellationTokenSource();var ct=session.Token;
  key.Enabled=remember.Enabled=false;toggle.Text="Cancel";status.Text="Connecting to Render...";profileId="";
  try{
   var data=await Post("/pair","{}",ct);if(ct.IsCancellationRequested)return;
   profileId=(string)data["id"];
   if(remember.Checked){
    Directory.CreateDirectory(Folder);
    File.WriteAllBytes(FileName,ProtectedData.Protect(Encoding.UTF8.GetBytes(key.Text.Trim()+"\n"+code.Text),null,DataProtectionScope.CurrentUser));
   }
   status.Text="Paired with "+data["name"];toggle.Text="Pause sharing";
   listener=new TcpListener(IPAddress.Loopback,38675);listener.Start(8);
   Listen(listener,ct);timer.Start();Send();
  }catch(Exception e){if(!ct.IsCancellationRequested)Stop(e is UnauthorizedAccessException?"Invalid key. Check your profile.":e is SocketException?"Local port 38675 is busy. Close other Pulse windows.":"Could not connect or save settings. Retry.");}
 }
 async void Send(){
  if(session==null||busy)return;
  var ct=session.Token;busy=true;
  try{
   var value=Current();
   browser.Text=DateTime.UtcNow-received<TimeSpan.FromSeconds(12)?"Chrome connected":"Waiting for Chrome (optional)";
   object musicPayload=null;
   if(value!="Away"){
    string desktopTrack;
    if(SpotifyDesktopPlaying(out desktopTrack)){
     musicPayload=new {playing=true,source="Spotify",track=details.Checked?desktopTrack:""};
    }else if(DateTime.UtcNow-musicReceived<TimeSpan.FromSeconds(12)&&musicState=="Playing"){
     musicPayload=new {playing=true,source=musicSource!=""?musicSource:"Music",track=details.Checked?musicTrack:""};
    }else if(value=="Listening"){
     musicPayload=new {playing=true,source=appName!=""?appName:"Music",track=""};
    }
   }
   var payload=new JavaScriptSerializer().Serialize(new {auto=true,category=value,app=appName,music=musicPayload});
   var result=await Post("/status",payload,ct);
   if(ct.IsCancellationRequested)return;
   status.Text=result.ContainsKey("override")?"Manual status active":"Sharing  ·  "+value+(appName==""?"":" / "+appName);
   tray.Text="Pulse | "+value;
  }catch(UnauthorizedAccessException){if(!ct.IsCancellationRequested)Stop("Profile unavailable. Pair again.");}
  catch{if(!ct.IsCancellationRequested)status.Text="Update failed. Retrying...";}
  finally{if(!ct.IsCancellationRequested)busy=false;}
 }
 // Only accept tiny, authenticated category reports on loopback. Never expose the profile key.
 async void Listen(TcpListener server,CancellationToken ct){
  while(!ct.IsCancellationRequested){
   try{
    using(var socket=await server.AcceptTcpClientAsync())
    using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(ct))
    using(deadline.Token.Register(()=>socket.Close())){
     deadline.CancelAfter(1800);
     var stream=socket.GetStream();var buffer=new byte[4096];int n=0;string request="";
     while(n<buffer.Length){
      int count=await stream.ReadAsync(buffer,n,buffer.Length-n,deadline.Token);if(count==0)break;
      n+=count;request=Encoding.ASCII.GetString(buffer,0,n);
      if(request.Contains("\r\n\r\n"))break;
     }
     if(ct.IsCancellationRequested)return;
     var lines=request.Split(new[]{"\r\n"},StringSplitOptions.None);
     var parts=lines[0].Split(' ');
     bool ok=request.Contains("\r\n\r\n")&&parts.Length==3&&parts[0]=="POST"&&parts[1].StartsWith("/activity/")&&
      Array.Exists(lines,line=>line.Equals("Host: 127.0.0.1:38675",StringComparison.OrdinalIgnoreCase))&&
      Array.Exists(lines,line=>line.Equals("X-Pulse-Code: "+code.Text,StringComparison.OrdinalIgnoreCase));
     string cat=ok?parts[1].Substring(10):"";
     ok=ok&&(cat=="Clear"||Array.IndexOf(Categories,cat)>=0);
     if(ok){
      youtube=Array.Exists(lines,x=>x.Equals("X-Pulse-YouTube: Watching",StringComparison.OrdinalIgnoreCase))?"Watching":
       Array.Exists(lines,x=>x.Equals("X-Pulse-YouTube: Listening",StringComparison.OrdinalIgnoreCase))?"Listening":
       Array.Exists(lines,x=>x.Equals("X-Pulse-YouTube: Surfing",StringComparison.OrdinalIgnoreCase))?"Browsing":"";
      var ms=Array.Find(lines,x=>x.StartsWith("X-Pulse-Music-State:",StringComparison.OrdinalIgnoreCase));
      if(ms!=null&&ms.Substring(20).Trim().Equals("Playing",StringComparison.OrdinalIgnoreCase)){
       var msrc=Array.Find(lines,x=>x.StartsWith("X-Pulse-Music-Source:",StringComparison.OrdinalIgnoreCase));
       var mtrk=Array.Find(lines,x=>x.StartsWith("X-Pulse-Music-Track:",StringComparison.OrdinalIgnoreCase));
       musicState="Playing";
       musicSource=msrc!=null?msrc.Substring(21).Trim():"Music";
       try{musicTrack=mtrk!=null?Uri.UnescapeDataString(mtrk.Substring(20).Trim()):"";}catch{musicTrack="";}
       musicReceived=DateTime.UtcNow;
      }else{
       musicState="";musicSource="";musicTrack="";
      }
      category=cat=="Clear"?"":cat;received=DateTime.UtcNow;}
     var reply=Encoding.ASCII.GetBytes("HTTP/1.1 "+(ok?"204 No Content":"403 Forbidden")+"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
     await stream.WriteAsync(reply,0,reply.Length,deadline.Token);
    }
   }catch(Exception){if(ct.IsCancellationRequested)return;}
  }
 }
 [STAThread] static void Main(){
  ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12; Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
  Application.Run(new Pulse());
 }
}

