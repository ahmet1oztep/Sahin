using System;
using System.IO;

// Offline same-volume directory swap. Data is moved, never copied back from a stale backup.
// A fixed previous directory and a unique next directory preserve evidence after interruption.
internal static class CodeSwap {
    internal static string Previous(string target) { return target+".previous"; }
    internal static void RequireIdle(string target) {
        if(File.Exists(Path.Combine(InstallPaths.Data(target),"runtime.lock")))throw new IOException("RUNTIME_LOCK_REVIEW");
    }
    internal static void Swap(string target,string next,string previous,Action check) {
        if(Directory.Exists(previous)||File.Exists(previous))throw new IOException("PREVIOUS_VERSION_EXISTS");
        InstallFiles.ValidateTree(target); InstallFiles.ValidateTree(next);
        RequireIdle(target);
        bool hasData=Directory.Exists(Path.Combine(target,"data"));
        if(Directory.Exists(Path.Combine(next,"data"))||File.Exists(Path.Combine(next,"data")))throw new IOException("UPDATE_CONTAINS_DATA");
        Directory.Move(target,previous);
        try {
            Directory.Move(next,target);
            if(hasData)Directory.Move(Path.Combine(previous,"data"),Path.Combine(target,"data"));
            if(check!=null)check();
        } catch {
            // Do not delete any directory on failure. If rollback itself is interrupted,
            // the administrator retains both code trees and the single authoritative data tree.
            if(Directory.Exists(target)) {
                if(hasData&&Directory.Exists(Path.Combine(target,"data")))
                    Directory.Move(Path.Combine(target,"data"),Path.Combine(previous,"data"));
                Directory.Move(target,next);
            }
            Directory.Move(previous,target);
            throw;
        }
    }
    internal static void SelfTest() {
        string root=Path.Combine(Path.GetTempPath(),"sahin-swap-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            string target=Path.Combine(root,"app"),next=Path.Combine(root,"next"),previous=Previous(target);
            Directory.CreateDirectory(Path.Combine(target,"data"));Directory.CreateDirectory(next);
            File.WriteAllText(Path.Combine(target,"code"),"old");
            File.WriteAllText(Path.Combine(next,"code"),"new");
            string data=Path.Combine(target,"data","ledger");File.WriteAllText(data,"original");
            bool failed=false;
            try {Swap(target,next,previous,delegate{throw new IOException("SIMULATED_FAILURE");});}
            catch(IOException e){failed=e.Message=="SIMULATED_FAILURE";}
            if(!failed||File.ReadAllText(data)!="original"||File.ReadAllText(Path.Combine(target,"code"))!="old"||Directory.Exists(previous))
                throw new IOException("ROLLBACK_TEST_FAILED");
            Swap(target,next,previous,null);
            File.WriteAllText(data,"new sale");
            string displaced=Path.Combine(root,"displaced");
            Swap(target,previous,displaced,null);
            if(File.ReadAllText(data)!="new sale"||File.ReadAllText(Path.Combine(target,"code"))!="old"||
               Directory.Exists(Path.Combine(displaced,"data")))throw new IOException("DATA_PRESERVATION_TEST_FAILED");
        } finally {Directory.Delete(root,true);}
    }
}
