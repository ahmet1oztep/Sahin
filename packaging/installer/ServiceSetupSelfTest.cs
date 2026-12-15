using System;
using System.IO;
using System.Collections.Generic;
using System.ServiceProcess;
using System.Runtime.InteropServices;
using System.Threading;
internal static class ServiceSetupSelfTest {
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr OpenSCManager(string a,string b,uint c);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr OpenService(IntPtr a,string b,uint c);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool DeleteService(IntPtr a);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool CloseServiceHandle(IntPtr a);
    static void RegisterOldPath(string name,string role){
        var manager=OpenSCManager(null,null,1);
        if(manager==IntPtr.Zero)throw new IOException("TEST_SCM_ACCESS_FAILED");
        try{
            var service=OpenService(manager,name,2);
            if(service==IntPtr.Zero)throw new IOException("TEST_SCM_ACCESS_FAILED");
            try{
                var command=UpdateManager.ServiceCommand(InstallFiles.LegacyDestination(role),role);
                if(!ServiceSetup.ChangeServiceConfig(service,uint.MaxValue,uint.MaxValue,uint.MaxValue,command,null,IntPtr.Zero,null,null,null,null))
                    throw new IOException("TEST_SCM_PATH_CHANGE_FAILED");
            }finally{CloseServiceHandle(service);}
        }finally{CloseServiceHandle(manager);}
    }
    internal static void Run(string package){
        if(Environment.GetEnvironmentVariable("GITHUB_ACTIONS")!="true")throw new IOException("CI_ONLY");
        foreach(string role in new[]{"local","central"}){
            string target=InstallFiles.Destination(role),name=UpdateManager.ServiceName(role);
            if(Directory.Exists(target)||File.Exists(target)||Directory.Exists(InstallPaths.Data(target)))throw new IOException("TEST_TARGET_EXISTS");
            using(var key=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+name))
                if(key!=null)throw new IOException("TEST_SERVICE_EXISTS");
            bool installed=false;
            try{
                InstallFiles.Install(Path.Combine(package,InstallFiles.Source(role)),target,role);installed=true;
                var plan=new Dictionary<string,object>{{"host","127.0.0.1"},{"port",role=="local"?"18781":"18782"},{"tlsKey",""},{"tlsCert",""}};
                if(role=="local"){
                    plan["store"]=new{id="pilot01",name="Test",timezone="Europe/Berlin"};
                    foreach(var key in new[]{"uiOrigin","transferEndpoint","stockKeyPath"})plan[key]="";
                    plan["ownerId"]="owner";plan["posId"]="pos-terminal";plan["sourceId"]="pos-source";
                    plan["masterFiles"]=new Dictionary<string,string>{{"staff",""},{"suppliers",""},{"locations",""},{"products",""}};
                }else plan["stores"]=new[]{new{id="pilot01",name="Test",timezone="Europe/Berlin"}};
                Provisioning.Create(target,role,plan);
                string marker=Path.Combine(InstallPaths.Data(target),"preserve-test.txt");File.WriteAllText(marker,"preserved");
                bool refused=false;
                try{ServiceSetup.Run(target,role,new[]{"C:\\not-approved"});}catch(IOException ex){refused=ex.Message=="EXTERNAL_APPROVAL_CHANGED";}
                if(!refused)throw new IOException("APPROVAL_TEST_FAILED");
                string lockFile=Path.Combine(InstallPaths.Data(target),"runtime.lock");File.WriteAllText(lockFile,"12345");
                refused=false;try{ServiceSetup.Run(target,role,new string[0]);}catch(IOException ex){refused=ex.Message=="RUNTIME_LOCK_REVIEW";}
                if(!refused||!File.Exists(lockFile))throw new IOException("LOCK_TEST_FAILED");
                File.Delete(lockFile);
                ServiceSetup.Run(target,role,new string[0]);
                if(ServiceSetup.Health(target,role,"")!="HEALTH_OK")throw new IOException("SCM_HEALTH_TEST_FAILED");
                ServiceSetup.Run(target,role,new string[0]);
                UpdateManager.Stop(target,role);
                RegisterOldPath(name,role);
                ServiceSetup.Run(target,role,new string[0]);
                if(ServiceSetup.Health(target,role,"")!="HEALTH_OK"||File.ReadAllText(marker)!="preserved")throw new IOException("SCM_PATH_REPAIR_TEST_FAILED");
                Console.WriteLine("SAHIN_STALE_PATH_REPAIR_OK "+role);
                UpdateManager.Stop(target,role);
                if(role=="local"){
                    UpdateManager.Apply(package,target,role,false);
                    Provisioning.Create(target,role,new Dictionary<string,object>{{"actorId","owner"},{"password","628401"}},null,"owner-password-bridge.mjs");
                    ServiceSetup.Run(target,role,new string[0]);
                    if(ServiceSetup.Health(target,role,"")!="HEALTH_OK"||File.ReadAllText(marker)!="preserved")throw new IOException("SCM_UPGRADE_TEST_FAILED");
                    var req=(System.Net.HttpWebRequest)System.Net.WebRequest.Create("http://127.0.0.1:18781/app?screen=personnel");
                    req.Proxy=null;req.Timeout=10000;
                    req.Headers["Authorization"]="Basic "+Convert.ToBase64String(System.Text.Encoding.ASCII.GetBytes("owner:628401"));
                    using(var response=(System.Net.HttpWebResponse)req.GetResponse())using(var reader=new StreamReader(response.GetResponseStream()))
                        if(!reader.ReadToEnd().Contains("Personel yönetimi"))throw new IOException("SCM_UPGRADE_LOGIN_TEST_FAILED");
                    UpdateManager.Stop(target,role);
                }
                UpdateManager.Uninstall(target,role);
                if(Directory.Exists(target)||File.ReadAllText(marker)!="preserved")throw new IOException("UNINSTALL_DATA_TEST_FAILED");
                InstallFiles.Install(Path.Combine(package,InstallFiles.Source(role)),target,role);
                if(ServiceSetup.Run(target,role,new string[0])!="SERVICE_STARTED"||ServiceSetup.Health(target,role,"")!="HEALTH_OK")
                    throw new IOException("REINSTALL_DATA_TEST_FAILED");
            }finally{
                if(installed){
                    UpdateManager.Stop(target,role);
                    IntPtr manager=OpenSCManager(null,null,1);
                    if(manager==IntPtr.Zero)throw new IOException("TEST_SCM_ACCESS_FAILED");
                    try{IntPtr svc=OpenService(manager,name,0x10000);if(svc!=IntPtr.Zero){try{if(!DeleteService(svc))throw new IOException("TEST_SERVICE_DELETE_FAILED");}finally{CloseServiceHandle(svc);}}}finally{CloseServiceHandle(manager);}
                    if(InstallPaths.UsesExternalData(target)&&Directory.Exists(InstallPaths.Data(target))){InstallFiles.ValidateTree(InstallPaths.Data(target));Directory.Delete(InstallPaths.Data(target),true);}
                    Directory.Delete(target,true);
                    if(Directory.Exists(CodeSwap.Previous(target)))Directory.Delete(CodeSwap.Previous(target),true);
                }
            }
        }
    }
}
