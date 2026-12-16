using System;
using System.IO;
using System.Security.AccessControl;
using System.Security.Principal;

// Fixed, independent installation roots. Never overwrite an installed component.
internal static class InstallFiles {
    internal static string Source(string role) {
        switch (role) {
            case "local": return "01-Market-Yerel-Sunucusu";
            case "central": return "05-Merkezi-Sunucu";
            case "client": return "02-Masaustu-Istemcisi";
            default: throw new ArgumentException("INVALID_ROLE");
        }
    }
    internal static string Executable(string role) {
        return role == "local" ? "SahinMarket.exe" : role == "central" ? "SahinMerkez.exe" : "Sahin.exe";
    }
    internal static string LegacyDestination(string role) {
        Source(role);
        return Path.Combine(Path.GetDirectoryName(InstallPaths.ProgramRoot),
            role=="local"?"SahinMarket":role=="central"?"SahinMerkez":"SahinDesktop");
    }
    internal static string Destination(string role) {
        string legacy=LegacyDestination(role);
        if(File.Exists(Path.Combine(legacy,".sahin-install-role"))||File.Exists(Path.Combine(legacy,"data","config.json")))return legacy;
        // A legacy local server replaces its entire code directory during updates.
        if(File.Exists(Path.Combine(InstallPaths.ProgramRoot,".sahin-install-role"))||File.Exists(Path.Combine(InstallPaths.ProgramRoot,"data","config.json")))return legacy;
        return InstallPaths.Canonical(role);
    }
    internal static void ValidateTree(string folder) {
        if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("REPARSE_POINT");
        foreach (string file in Directory.GetFiles(folder))
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("REPARSE_POINT");
        foreach (string child in Directory.GetDirectories(folder)) ValidateTree(child);
    }
    private static void CopyTree(string source, string target) {
        Directory.CreateDirectory(target);
        foreach (string file in Directory.GetFiles(source))
            File.Copy(file, Path.Combine(target, Path.GetFileName(file)), false);
        foreach (string child in Directory.GetDirectories(source))
            CopyTree(child, Path.Combine(target, Path.GetFileName(child)));
    }
    // Restrict server staging before any key or database is created. The service
    // installer grants its virtual account access later; regular users never see keys.
    private static DirectorySecurity ServerSecurity() {
        var acl = new DirectorySecurity();
        acl.SetAccessRuleProtection(true,false);
        var admins = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid,null);
        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null);
        acl.SetOwner(admins);
        foreach(var sid in new[]{admins,system})
            acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,
                InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit,
                PropagationFlags.None,AccessControlType.Allow));
        return acl;
    }
    private static void ProtectServer(string folder) { Directory.SetAccessControl(folder,ServerSecurity()); }
    internal static void EnsureDataParent(string target) {
        if(!InstallPaths.UsesExternalData(target))return;
        string root=InstallPaths.DataRoot,marker=Path.Combine(root,".sahin-data-root");
        if(!Directory.Exists(root)) {
            Directory.CreateDirectory(root,ServerSecurity());
            using(var file=new FileStream(marker,FileMode.CreateNew,FileAccess.Write,FileShare.None)){}
        }
        if((File.GetAttributes(root)&FileAttributes.ReparsePoint)!=0||!File.Exists(marker)||(File.GetAttributes(marker)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("INSTALL_NOT_MANAGED");
        if(Directory.Exists(InstallPaths.Data(target)))ValidateTree(InstallPaths.Data(target));
    }
    // Copy only inherited ACLs from the root for new code; never touch live data ACLs.
    internal static void InheritCodeAcl(string root) {
        foreach(string folder in Directory.GetDirectories(root)) {
            var acl=new DirectorySecurity();
            acl.SetAccessRuleProtection(false,false);
            Directory.SetAccessControl(folder,acl);
            InheritCodeAcl(folder);
        }
        foreach(string file in Directory.GetFiles(root)) {
            var acl=new FileSecurity();
            acl.SetAccessRuleProtection(false,false);
            File.SetAccessControl(file,acl);
        }
    }
    // A power loss during a code swap must never be mistaken for a new store.
    internal static bool Interrupted(string target) {
        string parent=Path.GetDirectoryName(target),name=Path.GetFileName(target);
        if(!Directory.Exists(parent))return false;
        foreach(string sibling in Directory.GetDirectories(parent,name+".*")) {
            string suffix=Path.GetFileName(sibling).Substring(name.Length);
            if(suffix!=".previous"&&!suffix.StartsWith(".next-")&&!suffix.StartsWith(".saved-"))continue;
            if((File.GetAttributes(sibling)&FileAttributes.ReparsePoint)!=0||
               !Directory.Exists(target)||Directory.Exists(Path.Combine(sibling,"data")))return true;
        }
        return false;
    }
    internal static void RequireNotInterrupted(string target) {
        if(Interrupted(target))throw new IOException("INTERRUPTED_UPDATE_REVIEW");
    }
    internal static bool OwnedInstall(string target,string role) {
        if (!Directory.Exists(target)) return false;
        if ((File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0) return false;
        string marker=Path.Combine(target,".sahin-install-role");
        return File.Exists(marker) && (File.GetAttributes(marker)&FileAttributes.ReparsePoint)==0 &&
            File.ReadAllText(marker)==role && File.Exists(Path.Combine(target,Executable(role)));
    }
    internal static void Install(string source, string target, string role=null,bool userMode=false) {
        if(role!=null)RequireNotInterrupted(target);
        if (Directory.Exists(target) || File.Exists(target)) throw new IOException("DESTINATION_EXISTS");
        if (Directory.Exists(Path.Combine(source, "data"))) throw new IOException("SOURCE_CONTAINS_DATA");
        ValidateTree(source);
        string parent = Path.GetDirectoryName(target);
        if(!Directory.Exists(parent))Directory.CreateDirectory(parent);
        for(string part=parent;part!=null;part=Path.GetDirectoryName(part))
            if((File.GetAttributes(part)&FileAttributes.ReparsePoint)!=0)throw new IOException("REPARSE_POINT");
        string staging = Path.Combine(parent, ".sahin-install-" + Guid.NewGuid().ToString("N"));
        try {
            Directory.CreateDirectory(staging);
            if(!userMode&&(role=="local"||role=="central")) ProtectServer(staging);
            CopyTree(source, staging);
            if(role!=null) {
                File.WriteAllText(Path.Combine(staging,".sahin-install-role"),role);
                PayloadManifest.Read(staging,role,true,true);
            }
            Directory.Move(staging, target);
        } finally {
            if (Directory.Exists(staging)) Directory.Delete(staging, true);
        }
    }
    internal static void CheckPackage(string root,bool trainingOnly=false) {
        foreach (string role in trainingOnly?new[]{"local","client"}:new[]{"local","central","client"}) {
            string folder = Path.Combine(root, Source(role));
            if (!File.Exists(Path.Combine(folder, Executable(role)))) throw new IOException("PACKAGE_INCOMPLETE");
            PayloadManifest.Read(folder,role,true);
            if (role != "client" && (!File.Exists(Path.Combine(folder, "apps", "runtime", "setup-bridge.mjs")) ||
                 !File.Exists(Path.Combine(folder, "runtime", "node.exe")))) throw new IOException("PACKAGE_INCOMPLETE");
        }
    }
    internal static void SelfTest() {
        string root = Path.Combine(Path.GetTempPath(), "sahin-install-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            string source = Path.Combine(root, "source"), dest = Path.Combine(root, "dest");
            Directory.CreateDirectory(source); File.WriteAllText(Path.Combine(source, "sample"), "original");
            Install(source, dest);
            File.WriteAllText(Path.Combine(dest, "sample"), "preserve");
            bool refused = false;
            try { Install(source, dest); } catch (IOException e) { refused = e.Message == "DESTINATION_EXISTS"; }
            if (!refused || File.ReadAllText(Path.Combine(dest, "sample")) != "preserve") throw new Exception("INSTALL_TEST_FAILED");
            Directory.CreateDirectory(Path.Combine(dest+".previous","data"));
            if(!Interrupted(dest))throw new IOException("INTERRUPTION_TEST_FAILED");
            Directory.Move(dest,Path.Combine(root,"moved"));
            if(!Interrupted(dest))throw new IOException("INTERRUPTION_TEST_FAILED");
        } finally { Directory.Delete(root, true); }
    }
}
