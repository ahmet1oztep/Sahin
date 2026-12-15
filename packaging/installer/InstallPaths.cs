using System;
using System.IO;

internal static class InstallPaths {
    internal static string ProgramRoot {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"SahinMarket");}}
    internal static string DataRoot {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"SahinMarket");}}
    internal static string Canonical(string role) {
        return Path.Combine(ProgramRoot,role=="local"?"market":role=="central"?"central":"desktop");
    }
    internal static bool UsesExternalData(string target) {
        var path=Path.GetFullPath(target).TrimEnd(Path.DirectorySeparatorChar);
        return String.Equals(path,Canonical("local"),StringComparison.OrdinalIgnoreCase)||String.Equals(path,Canonical("central"),StringComparison.OrdinalIgnoreCase);
    }
    internal static string Data(string target) {
        return UsesExternalData(target)?Path.Combine(DataRoot,Path.GetFileName(Path.GetFullPath(target).TrimEnd(Path.DirectorySeparatorChar))):Path.Combine(target,"data");
    }
}
