using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Net;
using System.Reflection;

// Bridge to the existing Node provisioning engine; no duplicated database code.
internal static class Provisioning {
    internal static string Quote(string value) {
        if (value.Contains("\"")) throw new ArgumentException("INVALID_PATH");
        return "\"" + value.TrimEnd('\\') + "\"";
    }
    internal static void Create(string target, string role, Dictionary<string,object> plan) {
        var info = new ProcessStartInfo(Path.Combine(target,"runtime","node.exe"),
            Quote(Path.Combine(target,"apps","runtime","setup-bridge.mjs")) + " " + role + " " + Quote(Path.Combine(target,"data")));
        info.UseShellExecute = false; info.CreateNoWindow = true; info.WorkingDirectory = target;
        info.RedirectStandardInput = true; info.RedirectStandardOutput = true; info.RedirectStandardError = true;
        info.StandardOutputEncoding = Encoding.UTF8; info.StandardErrorEncoding = Encoding.UTF8;
        using (var child = Process.Start(info)) {
            var output = child.StandardOutput.ReadToEndAsync();
            var error = child.StandardError.ReadToEndAsync();
            var json = new JavaScriptSerializer().Serialize(plan);
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            child.StandardInput.BaseStream.Write(bytes, 0, bytes.Length);
            child.StandardInput.Close();
            if (!child.WaitForExit(180000)) { child.Kill(); child.WaitForExit(); throw new Exception("SETUP_TIMEOUT"); }
            Task.WaitAll(output,error);
            if (child.ExitCode != 0 || !output.Result.Contains("KURULUM_OK")) {
                string code = error.Result.Trim();
                throw new Exception(System.Text.RegularExpressions.Regex.IsMatch(code,"^[A-Z0-9_]{1,100}$") ? code : "SETUP_FAILED");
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
    internal static string StartServiceSetup(string target) {
        // External certificate ACLs still require a separate operator approval.
        var config=Config(target);
        bool external=!String.IsNullOrEmpty(Get(config,"tlsKey"))||!String.IsNullOrEmpty(Get(config,"tlsCert"))||config.ContainsKey("email");
        var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"WindowsPowerShell","v1.0","powershell.exe"),
            "-NoProfile " + (external?"":"-NonInteractive ") + "-File " + Quote(Path.Combine(target,"Install-Service.ps1"))+(external?"":" -Confirmed"));
        info.WorkingDirectory=target; info.UseShellExecute=false; info.CreateNoWindow=!external;
        using(var child=Process.Start(info)) {
            if(external) return "EXTERNAL_APPROVAL";
            child.WaitForExit();
            if(child.ExitCode!=0)throw new Exception("SERVICE_SETUP_FAILED");
        }
        return "SERVICE_STARTED";
    }
    internal static string CheckHealth(string target,string role) {
        var c=Config(target);
        string origin=Get(c,"uiOrigin");
        if(String.IsNullOrEmpty(origin)){
            if(!String.IsNullOrEmpty(Get(c,"tlsKey"))) return "TLS_HEALTH_ORIGIN_REQUIRED";
            origin="http://127.0.0.1:"+Get(c,"port");
        }
        var url=new Uri(new Uri(origin),"/health");
        if(url.Scheme!="https"&&!(url.Scheme=="http"&&url.Host=="127.0.0.1"))throw new Exception("INVALID_HEALTH_ORIGIN");
        var req=(HttpWebRequest)WebRequest.Create(url);
        req.Timeout=5000; req.ReadWriteTimeout=5000; req.AllowAutoRedirect=false;
        using(var response=(HttpWebResponse)req.GetResponse())
        using(var stream=new StreamReader(response.GetResponseStream())){
            char[] buffer=new char[4096];int count=stream.ReadBlock(buffer,0,buffer.Length);
            var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new string(buffer,0,count));
            if(Get(data,"service")!="sahin-"+role||Get(data,"apiVersion")!="1")throw new Exception("UNEXPECTED_HEALTH_RESPONSE");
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
        st.InvokeMember("Save",BindingFlags.InvokeMethod,null,shortcut,null);
    }
}
