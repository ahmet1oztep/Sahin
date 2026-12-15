using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

// Integrity of the offline payload, not publisher authentication. Use only a trusted release ZIP.
internal sealed class PayloadManifest {
    public string role {get;set;}
    public string revision {get;set;}
    public int schema {get;set;}
    public int posEvidence {get;set;}
    public int passwordAuth {get;set;}
    public int dataLayout {get;set;}
    public Dictionary<string,string> files {get;set;}
    internal const string Name="sahin-payload.json";
    internal static PayloadManifest Read(string root,string role,bool verifyFiles,bool managed=false) {
        InstallFiles.ValidateTree(root);
        var manifest=new JavaScriptSerializer{MaxJsonLength=16*1024*1024}
            .Deserialize<PayloadManifest>(File.ReadAllText(Path.Combine(root,Name)));
        if(manifest==null||manifest.role!=role||manifest.files==null||manifest.files.Count==0||
           !System.Text.RegularExpressions.Regex.IsMatch(manifest.revision??"","^[a-f0-9]{40}$")||
           manifest.schema!=(role=="client"?0:2)||manifest.posEvidence<0||manifest.posEvidence>1||manifest.passwordAuth<0||manifest.passwordAuth>2||manifest.dataLayout<0||manifest.dataLayout>1)throw new IOException("INVALID_PAYLOAD_MANIFEST");
        if(!verifyFiles)return manifest;
        var expected=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var pair in manifest.files) {
            string key=pair.Key;
            if(String.IsNullOrEmpty(key)||Path.IsPathRooted(key)||key.Contains("\\")||
               key.Split('/').Any(x=>x==""||x=="."||x==".."||x.Contains(":")||x.EndsWith(".")||x.EndsWith(" "))||
               key.StartsWith("data/",StringComparison.OrdinalIgnoreCase)||key.Equals(Name,StringComparison.OrdinalIgnoreCase)||
               !expected.Add(key))throw new IOException("INVALID_PAYLOAD_PATH");
            string path=Path.Combine(root,key.Replace('/','\\'));
            using(var hash=SHA256.Create())
            using(var stream=File.OpenRead(path)) {
                if(!String.Equals(BitConverter.ToString(hash.ComputeHash(stream)).Replace("-",""),pair.Value,StringComparison.OrdinalIgnoreCase))
                    throw new IOException("PAYLOAD_HASH_MISMATCH");
            }
        }
        foreach(string path in Directory.GetFiles(root,"*",SearchOption.AllDirectories)) {
            string relative=path.Substring(root.TrimEnd('\\').Length+1).Replace('\\','/');
            if(relative!=Name&&!(managed&&relative==".sahin-install-role")&&!expected.Contains(relative))throw new IOException("UNEXPECTED_PAYLOAD_FILE");
        }
        return manifest;
    }
}
