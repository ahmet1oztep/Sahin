using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Reflection;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

// User-scoped installation. Never changes machine ACL, services or firewall.
internal static class QuickInstall {
    static string UserAppData(){string path=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);if(String.IsNullOrEmpty(path)||!Path.IsPathRooted(path))throw new IOException("QUICK_PROFILE_REQUIRED");return path;}
    internal static string Root {get{return Path.Combine(UserAppData(),"SahinMarketQuick");}}
    internal static string Local(string root){return Path.Combine(root,"market");}
    internal static string Client(string root){return Path.Combine(root,"desktop");}
    internal static bool Configured(string root){return File.Exists(Path.Combine(Local(root),"data","config.json"));}
    internal static bool ProfessionalExists(){
        string target=InstallFiles.Destination("local");
        if(Directory.Exists(target))return true;
        if(Directory.Exists(Path.GetDirectoryName(target)))foreach(string path in Directory.GetDirectories(Path.GetDirectoryName(target),Path.GetFileName(target)))
            if(String.Equals(path,target,StringComparison.OrdinalIgnoreCase))return true;
        using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\SahinMarket"))return key!=null;
    }
    static void EnsureComponent(string package,string target,string role){
        if(Directory.Exists(target)){
            if(!InstallFiles.OwnedInstall(target,role))throw new IOException("INSTALL_NOT_MANAGED");
            return;
        }
        InstallFiles.Install(Path.Combine(package,InstallFiles.Source(role)),target,role,true);
    }
    static Mutex OpenMutex(out bool first){return new Mutex(true,@"Local\SahinQuick-"+System.Security.Principal.WindowsIdentity.GetCurrent().User.Value,out first);}
    static void UpdateComponent(string package,string target,string role){
        var current=PayloadManifest.Read(target,role,false,true);
        var incoming=PayloadManifest.Read(Path.Combine(package,InstallFiles.Source(role)),role,false);
        if(current.revision!=incoming.revision)UpdateManager.Apply(package,target,role,false,true);
    }
    internal static void Prepare(string package,string root,string name,string actor,string password,int port=8781,object[] personnel=null,bool training=false){
        bool first;
        using(var mutex=OpenMutex(out first)){
            if(!first)throw new IOException("CLOSE_DESKTOP_FIRST");
            try{PrepareLocked(package,root,name,actor,password,port,personnel,training);}finally{mutex.ReleaseMutex();}
        }
    }
    static void PrepareLocked(string package,string root,string name,string actor,string password,int port,object[] personnel,bool training){
        Directory.CreateDirectory(root);
        InstallFiles.ValidateTree(root);
        EnsureComponent(package,Local(root),"local");
        EnsureComponent(package,Client(root),"client");
        if(!Configured(root)){
            if(Directory.Exists(Path.Combine(Local(root),"data")))throw new IOException("DATA_DIRECTORY_EXISTS");
            var plan=new Dictionary<string,object>{
                {"store",new{id=training?"training-market":"market01",name=name,timezone="Europe/Berlin"}},
                {"host","127.0.0.1"},{"port",port.ToString()},{"ownerId","owner"},{"ownerName",actor},{"ownerPin",password},
                {"personnel",personnel??new object[0]},{"register",true},{"defaultShelf",!training},
                {"posId","pos-terminal"},{"sourceId","pos-source"},{"training",training},{"allocationMode",training?"shelf_and_unallocated":"shelf_only"}
            };
            Provisioning.Create(Local(root),"local",plan);
        }
        if(!File.Exists(Path.Combine(Local(root),"data","local.sqlite")))throw new IOException("DATABASE_MISSING");
        // Existing quick installations also receive code updates; the data tree stays authoritative.
        ReviewLock(Local(root));
        UpdateComponent(package,Local(root),"local");
        UpdateComponent(package,Client(root),"client");
    }
    internal static void OpenProfessionalClient(string package){
        // Use the new user-scoped client, not an old Program Files copy that may
        // only accept long API keys. Never move or copy the server's business data.
        string root=Path.Combine(UserAppData(),"SahinProfessionalClient");
        Directory.CreateDirectory(root);string client=Client(root);
        EnsureComponent(package,client,"client");
        var current=PayloadManifest.Read(client,"client",true,true);
        var incoming=PayloadManifest.Read(Path.Combine(package,InstallFiles.Source("client")),"client",true);
        if(current.revision!=incoming.revision)UpdateManager.Apply(package,client,"client",false);
        Process.Start(new ProcessStartInfo(Path.Combine(client,"Sahin.exe")){UseShellExecute=false,WorkingDirectory=client});
    }
    internal static void Shortcut(string root){
        string launcher=Path.Combine(root,"SahinBaslat.exe");
        if(!String.Equals(Application.ExecutablePath,launcher,StringComparison.OrdinalIgnoreCase))File.Copy(Application.ExecutablePath,launcher,true);
        string link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Şahin Market.lnk");
        Type type=Type.GetTypeFromProgID("WScript.Shell");object shell=Activator.CreateInstance(type);
        object shortcut=type.InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{link});Type st=shortcut.GetType();
        st.InvokeMember("TargetPath",BindingFlags.SetProperty,null,shortcut,new object[]{launcher});
        st.InvokeMember("Arguments",BindingFlags.SetProperty,null,shortcut,new object[]{"--quick-open"});
        st.InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,shortcut,new object[]{root});
        st.InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
    }
    static int Port(string target){
        var cfg=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(target,"data","config.json")));
        if(Convert.ToString(cfg["host"])!="127.0.0.1"||cfg.ContainsKey("tlsKey"))throw new IOException("QUICK_LOCAL_ONLY");
        int port=Convert.ToInt32(cfg["port"]);if(port<1||port>65535)throw new IOException("INVALID_NUMBER");return port;
    }
    static void RequireFreePort(int port){
        var listener=new TcpListener(IPAddress.Loopback,port);listener.ExclusiveAddressUse=true;
        try{listener.Start();}catch(SocketException){throw new IOException("SERVICE_PORT_IN_USE");}finally{listener.Stop();}
    }
    static void ReviewLock(string target){
        string path=Path.Combine(target,"data","runtime.lock");if(!File.Exists(path))return;
        int pid;if(!Int32.TryParse(File.ReadAllText(path),out pid)||pid<1)throw new IOException("RUNTIME_LOCK_REVIEW");
        try{using(var process=Process.GetProcessById(pid)){if(!process.HasExited)throw new IOException("RUNTIME_LOCK_REVIEW");}}
        catch(ArgumentException){}
        // Only the exclusively owned quick installation, only a demonstrably dead PID.
        File.Move(path,path+".stale-"+Guid.NewGuid().ToString("N"));
    }
    internal static Process Start(string root){
        string target=Local(root);if(!InstallFiles.OwnedInstall(target,"local")||!Configured(root))throw new IOException("SETUP_REQUIRED");
        InstallFiles.ValidateTree(target);
        if(!File.Exists(Path.Combine(target,"data","local.sqlite")))throw new IOException("DATABASE_MISSING");
        int port=Port(target);RequireFreePort(port);ReviewLock(target);
        string stopFile=Path.Combine(target,"data","service.stop");if(File.Exists(stopFile))File.Delete(stopFile);
        var info=new ProcessStartInfo(Path.Combine(target,"runtime","node.exe"),
            Provisioning.Quote(Path.Combine(target,"apps","runtime","start.mjs"))+" local "+Provisioning.Quote(Path.Combine(target,"data"))+" --service-child");
        info.UseShellExecute=false;info.CreateNoWindow=true;info.WorkingDirectory=target;
        info.RedirectStandardError=true;info.RedirectStandardOutput=true;
        var process=Process.Start(info);
        process.OutputDataReceived+=delegate{};process.ErrorDataReceived+=delegate{};
        process.BeginOutputReadLine();process.BeginErrorReadLine();
        try{
            for(int i=0;i<35;i++){
                if(process.HasExited)throw new IOException("SERVICE_RUNTIME_FAILED");
                string lockFile=Path.Combine(target,"data","runtime.lock");
                int pid;
                if(File.Exists(lockFile)&&Int32.TryParse(File.ReadAllText(lockFile),out pid)&&pid==process.Id){
                    try{if(Provisioning.CheckHealth(target,"local","http://127.0.0.1:"+port)=="HEALTH_OK")return process;}catch(WebException){}
                }
                Thread.Sleep(300);
            }
            throw new IOException("HEALTH_UNREACHABLE");
        }catch{Stop(root,process);throw;}
    }
    internal static void Stop(string root,Process process){
        if(process==null)return;
        string stop=Path.Combine(Local(root),"data","service.stop");
        try{if(!process.HasExited){File.WriteAllText(stop,"stop");if(!process.WaitForExit(25000)){process.Kill();process.WaitForExit(5000);}}}
        finally{process.Dispose();if(File.Exists(stop))File.Delete(stop);}
    }
    internal static void OpenTraining(string package){
        string root=Path.Combine(Path.GetTempPath(),"SahinMarket-Training-"+Guid.NewGuid().ToString("N"));
        try {
            Prepare(package,root,"Deneme marketi / Schulungsfiliale","Deneme", "012345",18793,training:true);
            MessageBox.Show("Yönetici / Inhaber: Deneme — 012345\nKasa / Kasse: Kasa — 012346\nDepo / Lager: Depo — 012347\n\nRol değiştirmek için üst soldaki bağlantıyı kes düğmesini kullan.\nZum Rollenwechsel oben links die Verbindung trennen.","ŞahinMarket");
            Open(root,true);
        } finally {
            if(Directory.Exists(root)){InstallFiles.ValidateTree(root);Directory.Delete(root,true);}
        }
    }
    internal static void Open(string root,bool training=false){
        bool first;
        using(var mutex=OpenMutex(out first)){
            if(!first){MessageBox.Show("Şahin zaten açık. / Sahin ist bereits geöffnet.","Şahin");return;}
            Process server=null;
            try{
                if(!training&&ProfessionalExists())throw new IOException("QUICK_PROFESSIONAL_EXISTS");
                server=Start(root);
                string client=Client(root);
                if(!InstallFiles.OwnedInstall(client,"client"))throw new IOException("PACKAGE_INCOMPLETE");
                var info=new ProcessStartInfo(Path.Combine(client,"Sahin.exe"),"--quick-origin=http://127.0.0.1:"+Port(Local(root)));
                info.UseShellExecute=false;info.WorkingDirectory=client;
                using(var desktop=Process.Start(info)){desktop.WaitForExit();}
            }finally{try{Stop(root,server);}finally{mutex.ReleaseMutex();}}
        }
    }
}
