using System;
using System.IO;
using System.Diagnostics;
using System.ServiceProcess;
using Microsoft.Win32;

// The service must be stopped and the runtime lock absent before any code swap.
// Schema-changing upgrades require a dedicated migration release; never rewind live data.
internal static class UpdateManager {
    internal static string ServiceName(string role) {return role=="local"?"SahinMarket":"SahinMerkez";}
    internal static string ServiceCommand(string target,string role) {
        return Provisioning.Quote(Path.Combine(target,InstallFiles.Executable(role)))+" --service";
    }
    internal static ServiceController ExistingService(string target,string role) {
        if(role=="client")return null;
        string name=ServiceName(role);
        using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\"+name)) {
            if(key==null)return null;
            string expected=ServiceCommand(target,role);
            if(!String.Equals(Convert.ToString(key.GetValue("ImagePath")),expected,StringComparison.OrdinalIgnoreCase))
                throw new IOException("SERVICE_PATH_MISMATCH");
        }
        return new ServiceController(name);
    }
    private static void RequireStopped(string target,string role,bool userMode=false) {
        using(var service=userMode?null:ExistingService(target,role)) {
            if(service!=null&&service.Status!=ServiceControllerStatus.Stopped)
                throw new IOException("STOP_SERVICE_FIRST");
        }
        CodeSwap.RequireIdle(target);
        if(role=="client") {
            foreach(var p in Process.GetProcessesByName("Sahin")) using(p) {
                // Conservative: close all Sahin desktop clients before replacing files.
                throw new IOException("CLOSE_DESKTOP_FIRST");
            }
        }
    }
    internal static void Stop(string target,string role) {
        using(var service=ExistingService(target,role)) {
            if(service!=null&&service.Status!=ServiceControllerStatus.Stopped) {
                service.Stop();service.WaitForStatus(ServiceControllerStatus.Stopped,TimeSpan.FromSeconds(40));
            }
        }
        CodeSwap.RequireIdle(target);
    }
    internal static bool StartExisting(string target,string role) {
        InstallFiles.RequireNotInterrupted(target);
        using(var service=ExistingService(target,role)) {
            if(service==null)return false;
            if(service.Status==ServiceControllerStatus.Stopped)service.Start();
            service.WaitForStatus(ServiceControllerStatus.Running,TimeSpan.FromSeconds(30));
            return true;
        }
    }
    internal static void Uninstall(string target,string role){
        if(!String.Equals(InstallPaths.Canonical(role),target,StringComparison.OrdinalIgnoreCase)||!InstallFiles.OwnedInstall(target,role))
            throw new IOException("INSTALL_NOT_MANAGED");
        InstallFiles.RequireNotInterrupted(target);
        PayloadManifest.Read(target,role,true,true);
        var previous=CodeSwap.Previous(target);
        bool hasPrevious=Directory.Exists(previous);
        if(hasPrevious){
            if(!InstallFiles.OwnedInstall(previous,role))throw new IOException("INSTALL_NOT_MANAGED");
            PayloadManifest.Read(previous,role,true,true);
        }
        if(role!="client")Stop(target,role);
        RequireStopped(target,role);
        string suffix=".removed-"+Guid.NewGuid().ToString("N"),removed=target+suffix,removedPrevious=previous+suffix;
        Directory.Move(target,removed);
        try{
            if(hasPrevious)Directory.Move(previous,removedPrevious);
            if(role!="client")ServiceSetup.Remove(target,role);
        }catch{
            if(Directory.Exists(removedPrevious))Directory.Move(removedPrevious,previous);
            Directory.Move(removed,target);
            throw;
        }
        Directory.Delete(removed,true);
        if(hasPrevious)Directory.Delete(removedPrevious,true);
    }
    private static void RequireDataLayout(string target,PayloadManifest manifest){
        if(InstallPaths.UsesExternalData(target)&&manifest.dataLayout!=1)throw new IOException("DATA_LAYOUT_UNSUPPORTED");
    }
    private static void Check(string code,string data,string role,int evidenceVersion=1,int passwordAuth=2) {
        if(role=="client")return;
        var info=new ProcessStartInfo(Path.Combine(code,"runtime","node.exe"),
            Provisioning.Quote(Path.Combine(code,"apps","runtime","update-check.mjs"))+" "+role+" "+Provisioning.Quote(data)+" 2 "+evidenceVersion+" "+passwordAuth);
        info.UseShellExecute=false;info.CreateNoWindow=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
        using(var p=Process.Start(info)) {
            var output=p.StandardOutput.ReadToEndAsync();var error=p.StandardError.ReadToEndAsync();
            if(!p.WaitForExit(60000)){p.Kill();p.WaitForExit();throw new IOException("UPDATE_CHECK_TIMEOUT");}
            System.Threading.Tasks.Task.WaitAll(output,error);
            if(p.ExitCode!=0||!output.Result.Contains("UPDATE_CHECK_OK")) {
                string message=error.Result.Trim();
                throw new IOException(System.Text.RegularExpressions.Regex.IsMatch(message,"^[A-Z0-9_]{1,100}$")?message:"UPDATE_CHECK_FAILED");
            }
        }
    }
    internal static string Apply(string package,string target,string role,bool rollback,bool userMode=false) {
        InstallFiles.RequireNotInterrupted(target);
        if(!InstallFiles.OwnedInstall(target,role))throw new IOException("INSTALL_NOT_MANAGED");
        if(userMode&&role!="local"&&role!="client")throw new IOException("INVALID_ROLE");
        RequireStopped(target,role,userMode);
        InstallFiles.ValidateTree(target);
        var previous=CodeSwap.Previous(target);
        string trustedChecker=Path.Combine(package,InstallFiles.Source(role));
        PayloadManifest.Read(trustedChecker,role,true);
        string incoming=target+".next-"+Guid.NewGuid().ToString("N");
        string older=target+".saved-"+Guid.NewGuid().ToString("N");
        if(role!="client"&&!Directory.Exists(InstallPaths.Data(target)))throw new IOException("DATA_DIRECTORY_MISSING");
        if(rollback) {
            if(!InstallFiles.OwnedInstall(previous,role)||Directory.Exists(Path.Combine(previous,"data")))
                throw new IOException("ROLLBACK_NOT_AVAILABLE");
            // Previous versions must carry a manifest; older unmanaged packages are refused.
            var candidate=PayloadManifest.Read(previous,role,true,true);
            RequireDataLayout(target,candidate);
            Check(trustedChecker,InstallPaths.Data(target),role,candidate.posEvidence,candidate.passwordAuth);
            Check(previous,InstallPaths.Data(target),role);
            CodeSwap.Swap(target,previous,older,delegate{Check(target,InstallPaths.Data(target),role);});
            return "ROLLBACK_OK";
        }
        string source=Path.Combine(package,InstallFiles.Source(role));
        var incomingManifest=PayloadManifest.Read(source,role,true);
        RequireDataLayout(target,incomingManifest);
        Check(trustedChecker,InstallPaths.Data(target),role,incomingManifest.posEvidence,incomingManifest.passwordAuth);
        InstallFiles.Install(source,incoming,role,userMode);
        PayloadManifest.Read(incoming,role,true,true);
        // Retain the exact effective service account ACL of the existing root.
        if(role!="client"&&!userMode) {
            Directory.SetAccessControl(incoming,Directory.GetAccessControl(target));
            // Children were initially protected by staging ACL; inherit the updated root.
            InstallFiles.InheritCodeAcl(incoming);
        }
        Check(incoming,InstallPaths.Data(target),role);
        if(Directory.Exists(previous)) {
            if(!InstallFiles.OwnedInstall(previous,role)||Directory.Exists(Path.Combine(previous,"data")))
                throw new IOException("PREVIOUS_VERSION_REVIEW");
            Directory.Move(previous,older);
        }
        CodeSwap.Swap(target,incoming,previous,delegate{Check(target,InstallPaths.Data(target),role);});
        return "UPDATE_OK";
    }
}
