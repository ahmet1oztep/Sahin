using System;
using System.IO;
using System.Net;
using System.Text;
using System.Diagnostics;
internal static class QuickInstallSelfTest {
    internal static void Run(string package){
        string root=Path.Combine(Path.GetTempPath(),"sahin-quick-"+Guid.NewGuid().ToString("N"));
        Process server=null;
        try{
            QuickInstall.Prepare(package,root,"Quick Test","owner","Test-password-123!",18791);
            string marker=Path.Combine(QuickInstall.Local(root),"data","preserve.txt");File.WriteAllText(marker,"preserved");
            QuickInstall.Prepare(package,root,"ignored","ignored","ignored");
            server=QuickInstall.Start(root);
            var req=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:18791/app?screen=personnel");
            req.Proxy=null;req.Timeout=10000;req.Headers["Authorization"]="Basic "+Convert.ToBase64String(Encoding.ASCII.GetBytes("owner:Test-password-123!"));
            using(var response=(HttpWebResponse)req.GetResponse())using(var reader=new StreamReader(response.GetResponseStream()))
                if(!reader.ReadToEnd().Contains("Personel yönetimi"))throw new IOException("QUICK_LOGIN_TEST_FAILED");
            QuickInstall.Stop(root,server);server=null;
            if(File.Exists(Path.Combine(QuickInstall.Local(root),"data","runtime.lock"))||File.ReadAllText(marker)!="preserved")throw new IOException("QUICK_PRESERVE_TEST_FAILED");
            server=QuickInstall.Start(root);QuickInstall.Stop(root,server);server=null;
        }finally{if(server!=null)QuickInstall.Stop(root,server);if(Directory.Exists(root))Directory.Delete(root,true);}
    }
}
