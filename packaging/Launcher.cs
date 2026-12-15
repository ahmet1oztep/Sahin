// Console and Windows Service Control Manager launcher, same runtime.
using System;
using System.IO;
using System.Diagnostics;
using System.ServiceProcess;
class Launcher {
 internal static ProcessStartInfo Command(string root,string kind,string flags) {
  string node=Path.Combine(root,"runtime","node.exe"),entry=Path.Combine(root,"apps","runtime","start.mjs"),data=InstallPaths.Data(root);
  var s=new ProcessStartInfo(node,"\""+entry+"\" "+kind+" \""+data+"\""+flags);
  s.UseShellExecute=false;s.WorkingDirectory=root;return s;
 }
 static int Main(string[] args) {
  try {
   string root=AppDomain.CurrentDomain.BaseDirectory,kind=File.ReadAllText(Path.Combine(root,"runtime-kind.txt")).Trim();
   if(kind!="local" && kind!="central") throw new Exception("Invalid runtime kind.");
   if(Array.IndexOf(args,"--service")>=0){ServiceBase.Run(new SahinService(root,kind));return 0;}
   string flags=(Array.IndexOf(args,"--check")>=0?" --check":"")+(Array.IndexOf(args,"--demo")>=0?" --demo":"")+(Array.IndexOf(args,"--maintenance")>=0?" --maintenance":"")+(Array.IndexOf(args,"--recovery")>=0?" --recovery":"");
   using(var p=Process.Start(Command(root,kind,flags))){p.WaitForExit();return p.ExitCode;}
  }catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}
 }
}
sealed class SahinService:ServiceBase {
 readonly string root,kind,stopFile,failureFile;Process child;volatile bool stopping;
 public SahinService(string root,string kind){
  this.root=root;this.kind=kind;ServiceName=kind=="local"?"SahinMarket":"SahinMerkez";
  stopFile=Path.Combine(InstallPaths.Data(root),"service.stop");failureFile=Path.Combine(InstallPaths.Data(root),"service.failure");CanStop=true;CanShutdown=true;AutoLog=true;
 }
 protected override void OnStart(string[] args){
  if(!File.Exists(Path.Combine(InstallPaths.Data(root),"config.json")))throw new Exception("Run first-time setup before installing the service.");
  if(File.Exists(stopFile))File.Delete(stopFile);
  if(File.Exists(failureFile))File.Delete(failureFile);
  stopping=false;
  var info=Launcher.Command(root,kind," --service-child");info.CreateNoWindow=true;info.RedirectStandardError=true;
  child=new Process();child.StartInfo=info;child.EnableRaisingEvents=true;
  child.ErrorDataReceived+=delegate(object sender,DataReceivedEventArgs e){
   if(String.IsNullOrEmpty(e.Data))return;
   // Persist only allowlisted diagnostic codes, never stack traces, credentials or paths.
   string code=null;
   if(e.Data.Contains("EADDRINUSE"))code="SERVICE_PORT_IN_USE";
   else if(e.Data.Contains("EACCES"))code="SERVICE_BIND_DENIED";
   else if(e.Data.Contains("DATABASE_MISSING"))code="DATABASE_MISSING";
   else if(e.Data.Contains("RECOVERY_PENDING"))code="RECOVERY_PENDING";
   else if(e.Data.Contains("RUNTIME_LOCK_REVIEW")||e.Data.Contains("RUNTIME_RUNNING"))code="RUNTIME_LOCK_REVIEW";
   if(code!=null)try{File.WriteAllText(failureFile,code);}catch{}
  };
  if(!child.Start())throw new Exception("Runtime could not start.");
  child.BeginErrorReadLine();
  var runningChild=child;
  System.Threading.ThreadPool.QueueUserWorkItem(delegate{
   try{runningChild.WaitForExit();if(!stopping){if(!File.Exists(failureFile))try{File.WriteAllText(failureFile,"SERVICE_RUNTIME_FAILED");}catch{}Environment.Exit(1);}}
   catch(ObjectDisposedException){}
  });
 }
 protected override void OnStop(){StopChild();}
 protected override void OnShutdown(){StopChild();}
 void StopChild(){
  stopping=true;if(child==null)return;
  try{File.WriteAllText(stopFile,"stop");if(!child.HasExited){RequestAdditionalTime(25000);if(!child.WaitForExit(20000)){child.Kill();child.WaitForExit(3000);}}}
  finally{child.Dispose();child=null;if(File.Exists(stopFile))File.Delete(stopFile);}
 }
}
