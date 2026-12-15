using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.ComponentModel;
using System.Security.AccessControl;
using System.Security.Principal;
using System.ServiceProcess;
using System.Web.Script.Serialization;
using System.Threading;
using Microsoft.Win32;

// Native SCM; no shell, PowerShell, execution-policy changes or privileged runtime identity.
internal static class ServiceSetup {
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern IntPtr OpenSCManager(string machine,string database,uint access);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern IntPtr CreateService(IntPtr manager,string name,string display,uint access,uint type,uint start,uint error,string binary,string group,IntPtr tag,string dependencies,string account,string password);
    [DllImport("advapi32.dll",SetLastError=true)]
    static extern bool CloseServiceHandle(IntPtr handle);
    [DllImport("advapi32.dll",SetLastError=true)]
    static extern bool DeleteService(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)]
    struct SidInfo { public uint type; }
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern bool ChangeServiceConfig2(IntPtr service,uint level,ref SidInfo info);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    internal static extern bool ChangeServiceConfig(IntPtr service,uint type,uint start,uint error,string binary,string group,IntPtr tag,string dependencies,string account,string password,string displayName);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]
    static extern IntPtr OpenService(IntPtr manager,string name,uint access);
    static readonly SecurityIdentifier Admin=new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);
    static readonly SecurityIdentifier SystemSid=new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null);
    static Exception Native(string code) {return new IOException(code+": "+Marshal.GetLastWin32Error());}
    static string Account(string name) {return @"NT SERVICE\"+name;}
    static void NoReparse(string path) {
        for(string p=Path.GetFullPath(path);p!=null;p=Path.GetDirectoryName(p))
            if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new IOException("REPARSE_POINT");
    }
    static void SetAcl(string path,bool directory,SecurityIdentifier sid,bool writable) {
        FileSystemSecurity acl=directory?(FileSystemSecurity)new DirectorySecurity():new FileSecurity();
        acl.SetAccessRuleProtection(true,false);acl.SetOwner(Admin);
        var inherit=directory?InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit:InheritanceFlags.None;
        foreach(var id in new[]{Admin,SystemSid,sid})
            acl.AddAccessRule(new FileSystemAccessRule(id,id==sid?(writable?FileSystemRights.Modify:FileSystemRights.ReadAndExecute):FileSystemRights.FullControl,inherit,PropagationFlags.None,AccessControlType.Allow));
        // Load the existing DACL first so explicit obsolete ACEs are actually removed.
        FileSystemSecurity current=directory?(FileSystemSecurity)Directory.GetAccessControl(path):File.GetAccessControl(path);
        current.SetSecurityDescriptorBinaryForm(acl.GetSecurityDescriptorBinaryForm(),AccessControlSections.Access|AccessControlSections.Owner);
        if(directory)Directory.SetAccessControl(path,(DirectorySecurity)current);else File.SetAccessControl(path,(FileSecurity)current);
    }
    static void ProtectTree(string root,SecurityIdentifier sid,bool data) {
        SetAcl(root,true,sid,data);
        foreach(var file in Directory.GetFiles(root))SetAcl(file,false,sid,data);
        foreach(var folder in Directory.GetDirectories(root))
            ProtectTree(folder,sid,data);
    }
    static void ProtectRuntime(string root,SecurityIdentifier sid) {
        SetAcl(root,true,sid,false);
        foreach(var file in Directory.GetFiles(root))SetAcl(file,false,sid,false);
        foreach(var folder in Directory.GetDirectories(root))
            ProtectTree(folder,sid,String.Equals(Path.GetFileName(folder),"data",StringComparison.OrdinalIgnoreCase));
    }
    static void VerifyIdentity(string name) {
        using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+name)) {
            if(key==null||!String.Equals(Convert.ToString(key.GetValue("ObjectName")),Account(name),StringComparison.OrdinalIgnoreCase)||
                Convert.ToInt32(key.GetValue("Type",0))!=16||Convert.ToInt32(key.GetValue("Start",0))!=2)
                throw new IOException("SERVICE_IDENTITY_MISMATCH");
        }
    }
    static void ValidateConfig(string target,string role) {
        string data=InstallPaths.Data(target),cfg=Path.Combine(data,"config.json");
        if(!File.Exists(cfg))throw new IOException("SETUP_REQUIRED");
        if(!File.Exists(Path.Combine(data,role+".sqlite")))throw new IOException("DATABASE_MISSING");
        var c=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(cfg));
        object value;
        if(c.TryGetValue("storeId",out value)&&Convert.ToString(value)=="demo")throw new IOException("SERVICE_DEMO_REFUSED");
        if(c.TryGetValue("storeKeyEnvs",out value)&&value is Dictionary<string,object>&&((Dictionary<string,object>)value).ContainsKey("demo"))throw new IOException("SERVICE_DEMO_REFUSED");
        if(c.TryGetValue("recoveryPending",out value)&&value is bool&&(bool)value)throw new IOException("RECOVERY_PENDING");
    }
    static bool PathMissing(string path) {
        try { File.GetAttributes(path); return false; }
        catch(FileNotFoundException){return true;}
        catch(DirectoryNotFoundException){return true;}
    }
    static string RegisteredCommand(string name) {
        using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+name)){
            if(key==null)return null;
            return Convert.ToString(key.GetValue("ImagePath"));
        }
    }
    static void SetServiceCommand(IntPtr handle,string command) {
        if(!ChangeServiceConfig(handle,uint.MaxValue,uint.MaxValue,uint.MaxValue,command,null,IntPtr.Zero,null,null,null,null))
            throw Native("SERVICE_PATH_REPAIR_FAILED");
    }
    static string StaleLegacyCommand(string target,string role,string registered,string expected) {
        if(registered==null||String.Equals(registered,expected,StringComparison.OrdinalIgnoreCase))return null;
        string legacy=InstallFiles.LegacyDestination(role);
        if(!InstallPaths.UsesExternalData(target)||
           !String.Equals(registered,UpdateManager.ServiceCommand(legacy,role),StringComparison.OrdinalIgnoreCase)||
           !PathMissing(Path.Combine(legacy,InstallFiles.Executable(role)))||!PathMissing(Path.Combine(legacy,"data")))
            throw new IOException("SERVICE_PATH_MISMATCH");
        PayloadManifest.Read(target,role,true,true);
        return registered;
    }
    internal static void Remove(string target,string role){
        using(var existing=UpdateManager.ExistingService(target,role)){
            if(existing==null)return;
            VerifyIdentity(UpdateManager.ServiceName(role));
            if(existing.Status!=ServiceControllerStatus.Stopped)throw new IOException("STOP_SERVICE_FIRST");
        }
        var manager=OpenSCManager(null,null,1);
        if(manager==IntPtr.Zero)throw Native("SCM_ACCESS_FAILED");
        try {
            var handle=OpenService(manager,UpdateManager.ServiceName(role),0x10000);
            if(handle==IntPtr.Zero)throw Native("SCM_ACCESS_FAILED");
            try {if(!DeleteService(handle))throw Native("SERVICE_REMOVE_FAILED");}
            finally{CloseServiceHandle(handle);}
        }finally{CloseServiceHandle(manager);}
    }
    internal static string Run(string target,string role,string[] approved) {
        if(role!="local"&&role!="central")throw new IOException("INVALID_ROLE");
        if(!String.Equals(Path.GetFullPath(target),InstallFiles.Destination(role),StringComparison.OrdinalIgnoreCase)||!InstallFiles.OwnedInstall(target,role))throw new IOException("INSTALL_NOT_MANAGED");
        InstallFiles.RequireNotInterrupted(target);NoReparse(target);InstallFiles.ValidateTree(target);ValidateConfig(target,role);
        if(!Provisioning.ExternalFiles(target).SequenceEqual(approved,StringComparer.OrdinalIgnoreCase))throw new IOException("EXTERNAL_APPROVAL_CHANGED");
        foreach(string path in approved){if(!File.Exists(path))throw new IOException("INPUT_FILE_MISSING");NoReparse(path);}
        string name=UpdateManager.ServiceName(role);
        string expected=UpdateManager.ServiceCommand(target,role),registered=RegisteredCommand(name);
        string stale=StaleLegacyCommand(target,role,registered,expected);
        bool exists=registered!=null;
        using(var existing=exists?new ServiceController(name):null){
            if(exists){
                VerifyIdentity(name);
                if(stale==null&&existing.Status==ServiceControllerStatus.Running)return "SERVICE_STARTED";
                if(existing.Status!=ServiceControllerStatus.Stopped)throw new IOException("SERVICE_BUSY");
            }
        }
        if(File.Exists(Path.Combine(InstallPaths.Data(target),"runtime.lock")))throw new IOException("RUNTIME_LOCK_REVIEW");
        IntPtr manager=OpenSCManager(null,null,3),handle=IntPtr.Zero;
        if(manager==IntPtr.Zero)throw Native("SCM_ACCESS_FAILED");
        bool created=false,repointed=false;
        var previous=new Dictionary<string,FileSecurity>(StringComparer.OrdinalIgnoreCase);
        try {
            if(!exists){
                handle=CreateService(manager,name,name,0xF01FF,16,2,1,
                    expected,null,IntPtr.Zero,null,Account(name),null);
                if(handle==IntPtr.Zero)throw Native("SERVICE_CREATE_FAILED");
                created=true;
            } else {
                handle=OpenService(manager,name,0xF01FF);
                if(handle==IntPtr.Zero)throw Native("SCM_ACCESS_FAILED");
            }
            if(stale!=null){
                if(!String.Equals(RegisteredCommand(name),stale,StringComparison.OrdinalIgnoreCase))throw new IOException("SERVICE_PATH_MISMATCH");
                SetServiceCommand(handle,expected);repointed=true;
            }
            var info=new SidInfo{type=1};
            if(!ChangeServiceConfig2(handle,5,ref info))throw Native("SERVICE_SID_FAILED");
            var sid=(SecurityIdentifier)new NTAccount(Account(name)).Translate(typeof(SecurityIdentifier));
            try {
                ProtectRuntime(target,sid);
                if(InstallPaths.UsesExternalData(target)){
                    string data=InstallPaths.Data(target);
                    NoReparse(data);InstallFiles.ValidateTree(data);ProtectTree(data,sid,true);
                }
                foreach(string path in approved){
                    var acl=File.GetAccessControl(path);previous.Add(path,File.GetAccessControl(path));
                    acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.Read,AccessControlType.Allow));
                    File.SetAccessControl(path,acl);
                }
            } catch(Exception ex){throw new IOException("SERVICE_ACL_FAILED: "+ex.GetType().Name,ex);}
            using(var service=new ServiceController(name)){
                try{service.Start();service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(40));}
                catch(InvalidOperationException ex){var win=ex.InnerException as Win32Exception;throw new IOException("SERVICE_START_FAILED"+(win==null?"":": "+win.NativeErrorCode),ex);}
                catch(System.ServiceProcess.TimeoutException ex){throw new IOException("SERVICE_START_TIMEOUT",ex);}
            }
            return "SERVICE_STARTED";
        } catch {
            // Do not delete pre-existing registrations or business data. Newly created
            // registrations are removed only after confirming the service is stopped.
            bool stopped=false;
            if(handle!=IntPtr.Zero){
                try{using(var service=new ServiceController(name)){
                    service.Refresh();
                    if(service.Status!=ServiceControllerStatus.Stopped){service.Stop();service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(40));}
                    stopped=true;
                }}catch{}
                if(stopped){
                    if(created&&!DeleteService(handle))throw Native("SERVICE_CLEANUP_FAILED");
                    if(repointed)SetServiceCommand(handle,stale);
                    foreach(var pair in previous)File.SetAccessControl(pair.Key,pair.Value);
                } else throw new IOException("SERVICE_CLEANUP_REVIEW");
            }
            throw;
        } finally {if(handle!=IntPtr.Zero)CloseServiceHandle(handle);CloseServiceHandle(manager);}
    }
    static string FailureCode(string target) {
        string path=Path.Combine(InstallPaths.Data(target),"service.failure");
        if(File.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)==0){
            string code=File.ReadAllText(path).Trim();
            if(new[]{"SERVICE_PORT_IN_USE","SERVICE_BIND_DENIED","DATABASE_MISSING","RECOVERY_PENDING","RUNTIME_LOCK_REVIEW","SERVICE_RUNTIME_FAILED"}.Contains(code))return code;
        }
        return "SERVICE_EXITED";
    }
    internal static string Health(string target,string role,string origin) {
        if(String.IsNullOrWhiteSpace(origin)){
            string result=Provisioning.CheckHealthOriginRequired(target,role);
            if(result!=null)return result;
        }
        for(int i=0;i<15;i++){
            using(var service=UpdateManager.ExistingService(target,role)){
                if(service==null||service.Status==ServiceControllerStatus.Stopped)throw new IOException(FailureCode(target));
            }
            try{return Provisioning.CheckHealth(target,role,origin);}
            catch(System.Net.WebException ex){
                if(ex.Status==System.Net.WebExceptionStatus.TrustFailure||ex.Status==System.Net.WebExceptionStatus.SecureChannelFailure)throw new IOException("HEALTH_TLS_FAILED",ex);
                if(i==14)throw new IOException("HEALTH_UNREACHABLE: "+ex.Status,ex);
            }
            Thread.Sleep(500);
        }
        throw new IOException("HEALTH_UNREACHABLE");
    }
}
