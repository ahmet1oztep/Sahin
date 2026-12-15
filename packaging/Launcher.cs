// Windows console launcher. Node and scripts remain in the portable folder.
using System;
using System.IO;
using System.Diagnostics;
class Launcher {
 static int Main(string[] args) {
  try {
   string root=AppDomain.CurrentDomain.BaseDirectory;
   string kind=File.ReadAllText(Path.Combine(root,"runtime-kind.txt")).Trim();
   if(kind!="local" && kind!="central") throw new Exception("Invalid runtime kind.");
   string node=Path.Combine(root,"runtime","node.exe");
   string entry=Path.Combine(root,"apps","runtime","start.mjs");
   string data=Path.Combine(root,"data");
   var start=new ProcessStartInfo(node,"\""+entry+"\" "+kind+" \""+data+"\""+(Array.IndexOf(args,"--check")>=0?" --check":"")+(Array.IndexOf(args,"--demo")>=0?" --demo":"")+(Array.IndexOf(args,"--maintenance")>=0?" --maintenance":""));
   start.UseShellExecute=false;start.WorkingDirectory=root;
   using(var p=Process.Start(start)){p.WaitForExit();return p.ExitCode;}
  } catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}
 }
}
