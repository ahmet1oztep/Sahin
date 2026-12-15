using System;
using System.IO;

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
    internal static string Destination(string role) {
        Source(role);
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            role == "local" ? "SahinMarket" : role == "central" ? "SahinMerkez" : "SahinDesktop");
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
    internal static void Install(string source, string target) {
        if (Directory.Exists(target) || File.Exists(target)) throw new IOException("DESTINATION_EXISTS");
        if (Directory.Exists(Path.Combine(source, "data"))) throw new IOException("SOURCE_CONTAINS_DATA");
        ValidateTree(source);
        string parent = Path.GetDirectoryName(target);
        if ((File.GetAttributes(parent) & FileAttributes.ReparsePoint) != 0) throw new IOException("REPARSE_POINT");
        string staging = Path.Combine(parent, ".sahin-install-" + Guid.NewGuid().ToString("N"));
        try {
            CopyTree(source, staging);
            Directory.Move(staging, target);
        } finally {
            if (Directory.Exists(staging)) Directory.Delete(staging, true);
        }
    }
    internal static void CheckPackage(string root) {
        foreach (string role in new[] {"local", "central", "client"}) {
            string folder = Path.Combine(root, Source(role));
            if (!File.Exists(Path.Combine(folder, Executable(role)))) throw new IOException("PACKAGE_INCOMPLETE");
            if (role != "client" && (!File.Exists(Path.Combine(folder, "apps", "runtime", "setup-bridge.mjs")) ||
                 !File.Exists(Path.Combine(folder, "Install-Service.ps1")) ||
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
        } finally { Directory.Delete(root, true); }
    }
}
