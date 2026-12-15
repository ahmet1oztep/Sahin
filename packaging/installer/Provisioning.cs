using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;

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
    internal static void StartServiceSetup(string target) {
        // The existing service installer performs explicit ACL and external certificate approvals.
        // Do not use execution-policy bypass or silently grant access to unrelated files.
        var info = new ProcessStartInfo("powershell.exe", "-NoProfile -File " + Quote(Path.Combine(target,"Install-Service.ps1")));
        info.WorkingDirectory = target; info.UseShellExecute = true;
        Process.Start(info);
    }
}
