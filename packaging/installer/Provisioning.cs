using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Net;
using System.Reflection;
using System.Linq;

// Bridge to the existing Node provisioning engine; no duplicated database code.
internal static class Provisioning {
    internal static string Quote(string value) {
        if (value.Contains("\"")) throw new ArgumentException("INVALID_PATH");
        return "\"" + value.TrimEnd('\\') + "\"";
    }
    internal static void Create(string target, string role, Dictionary<string,object> plan, string codeRoot=null) {
        codeRoot=codeRoot??target;
        var info = new ProcessStartInfo(Path.Combine(codeRoot,"runtime","node.exe"),
            Quote(Path.Combine(codeRoot,"apps","runtime","setup-bridge.mjs")) + " " + role + " " + Quote(Path.Combine(target,"data")));
        info.UseShellExecute = false; info.CreateNoWindow = true; info.WorkingDirectory = target;
        info.RedirectStandardInput = true; info.RedirectStandardOutput = true; info.RedirectStandardError = true;
        info.StandardOutputEncoding = Encoding.UTF8; info.StandardErrorEncoding = Encoding.UTF8;
        using (var child = Process.Start(info)) {
            var output = child.StandardOutput.ReadToEndAsync();
            var error = child.StandardError.ReadToEndAsync();
            var json = new JavaScriptSerializer().Serialize(plan);
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            child.StandardInput.BaseStream.Write(bytes, 0, bytes.Length);
            // Close the byte stream directly; do not flush an unused text encoder into JSON.
            child.StandardInput.BaseStream.Close();
            if (!child.WaitForExit(180000)) { child.Kill(); child.WaitForExit(); throw new Exception("SETUP_TIMEOUT"); }
            Task.WaitAll(output,error);
            if (child.ExitCode != 0 || !output.Result.Contains("KURULUM_OK")) {
                var match=System.Text.RegularExpressions.Regex.Match(output.Result,@"(?m)^KURULUM_ERROR ([A-Z0-9_]{1,100})\r?$");
                if(match.Success)throw new Exception(match.Groups[1].Value);
                // Legacy bridge errors may coexist with experimental warnings.
                var codes=error.Result.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries);
                string code=codes.Reverse().FirstOrDefault(x=>System.Text.RegularExpressions.Regex.IsMatch(x,"^[A-Z0-9_]{1,100}$"));
                throw new Exception(code??"SETUP_PROCESS_FAILED");
            }
        }
    }
    private static Dictionary<string,object> Config(string target) {
        return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(
            File.ReadAllText(Path.Combine(target,"data","config.json")));
    }
    private static string Get(Dictionary<string,object> c,string key) {
        object value; return c.TryGetValue(key,out value)?Convert.ToString(value):"";
    }
    // List exact configured external paths for operator approval; never display key contents.
    internal static string[] ExternalFiles(string target) {
        var c=Config(target);
        var paths=new List<string>{Get(c,"tlsKey"),Get(c,"tlsCert")};
        foreach(string section in new[]{"email","transfer"}) {
            object value;
            var map=c.TryGetValue(section,out value)?value as Dictionary<string,object>:null;
            if(map!=null)foreach(string name in new[]{"apiKeyFile","consentKeyFile","keyFile"}) paths.Add(Get(map,name));
        }
        string data=Path.Combine(target,"data")+"\\";
        return paths.Where(x=>!String.IsNullOrWhiteSpace(x)).Select(Path.GetFullPath)
            .Where(x=>!x.StartsWith(data,StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x=>x,StringComparer.OrdinalIgnoreCase).ToArray();
    }
    internal static string StartServiceSetup(string target,string[] approved) {
        if(!ExternalFiles(target).SequenceEqual(approved,StringComparer.OrdinalIgnoreCase))throw new IOException("EXTERNAL_APPROVAL_CHANGED");
        string approval=Path.Combine(target,".service-approval-"+Guid.NewGuid().ToString("N")+".json");
        try {
            File.WriteAllText(approval,new JavaScriptSerializer().Serialize(approved),new UTF8Encoding(false));
            var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","powershell.exe"),
                "-NoProfile -NonInteractive -File "+Quote(Path.Combine(target,"Install-Service.ps1"))+" -Confirmed -ApprovalFile "+Quote(approval));
            info.WorkingDirectory=target;info.UseShellExecute=false;info.CreateNoWindow=true;
            info.RedirectStandardOutput=true;info.RedirectStandardError=true;
            using(var child=Process.Start(info)) {
                var output=child.StandardOutput.ReadToEndAsync();var error=child.StandardError.ReadToEndAsync();
                child.WaitForExit();Task.WaitAll(output,error);
                if(child.ExitCode!=0)throw new Exception("SERVICE_SETUP_FAILED");
            }
            return "SERVICE_STARTED";
        } finally {if(File.Exists(approval))File.Delete(approval);}
    }
    internal static string CheckHealth(string target,string role,string suppliedOrigin) {
        string origin=suppliedOrigin.Trim();
        if(String.IsNullOrEmpty(origin)&&role!="client"){
            var c=Config(target);origin=Get(c,"uiOrigin");
            if(String.IsNullOrEmpty(origin)){
                if(!String.IsNullOrEmpty(Get(c,"tlsKey"))) return "TLS_HEALTH_ORIGIN_REQUIRED";
                origin="http://127.0.0.1:"+Get(c,"port");
            }
        }
        Uri baseUri;
        if(!Uri.TryCreate(origin,UriKind.Absolute,out baseUri)||!String.IsNullOrEmpty(baseUri.UserInfo)||
           !String.IsNullOrEmpty(baseUri.Query)||!String.IsNullOrEmpty(baseUri.Fragment)||baseUri.AbsolutePath!="/"||
           (baseUri.Scheme!="https"&&!(baseUri.Scheme=="http"&&baseUri.Host=="127.0.0.1")))
            throw new Exception("INVALID_HEALTH_ORIGIN");
        var req=(HttpWebRequest)WebRequest.Create(new Uri(baseUri,"/health"));
        req.Timeout=5000; req.ReadWriteTimeout=5000; req.AllowAutoRedirect=false;
        using(var response=(HttpWebResponse)req.GetResponse())
        using(var stream=new StreamReader(response.GetResponseStream())){
            char[] buffer=new char[4096];int count=stream.ReadBlock(buffer,0,buffer.Length);
            var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new string(buffer,0,count));
            if(Get(data,"service")!="sahin-"+(role=="client"?"local":role)||Get(data,"apiVersion")!="1")throw new Exception("UNEXPECTED_HEALTH_RESPONSE");
        }
        return "HEALTH_OK";
    }
    internal static void CreateShortcut(string target) {
        // Common desktop, not the elevated administrator's personal desktop.
        string path=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory),"Sahin.lnk");
        if(File.Exists(path))return;
        Type type=Type.GetTypeFromProgID("WScript.Shell");
        object shell=Activator.CreateInstance(type);
        object shortcut=type.InvokeMember("CreateShortcut",BindingFlags.InvokeMethod,null,shell,new object[]{path});
        Type st=shortcut.GetType();
        st.InvokeMember("TargetPath",BindingFlags.SetProperty,null,shortcut,new object[]{Path.Combine(target,"Sahin.exe")});
        st.InvokeMember("WorkingDirectory",BindingFlags.SetProperty,null,shortcut,new object[]{target});
        st.InvokeMember("IconLocation",BindingFlags.SetProperty,null,shortcut,new object[]{Path.Combine(target,"resources","app","sahin.ico")+",0"});
        st.InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
    }
}
