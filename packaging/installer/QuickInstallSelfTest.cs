using System;
using System.IO;
using System.Net;
using System.Text;
using System.Diagnostics;
internal static class QuickInstallSelfTest {
    internal static void RunTraining(string package,string parent){
        string root=Path.Combine(parent??Path.GetTempPath(),"sahin-training-test-"+Guid.NewGuid().ToString("N"));
        Process server=null;
        try{
            QuickInstall.PrepareTraining(package,root);
            server=QuickInstall.Start(root);
            var roles=new[]{
                new[]{ "Deneme:012345","personnel","Personel yönetimi" },
                new[]{ "Kasa:012346","register","data-register lang=" },
                new[]{ "Depo:012347","stock","data-role=\"warehouse\"" }
            };
            foreach(var role in roles){
                var request=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:18793/app?lang=tr&screen="+role[1]);
                request.Proxy=null;request.Timeout=10000;
                request.Headers["Authorization"]="Basic "+Convert.ToBase64String(Encoding.ASCII.GetBytes(role[0]));
                using(var response=(HttpWebResponse)request.GetResponse())using(var reader=new StreamReader(response.GetResponseStream()))
                    if(!reader.ReadToEnd().Contains(role[2]))throw new IOException("TRAINING_ROLE_TEST_FAILED: "+role[1]);
            }
        }finally{
            if(server!=null)QuickInstall.Stop(root,server);
            if(Directory.Exists(root)){InstallFiles.ValidateTree(root);Directory.Delete(root,true);}
        }
    }
    internal static void Run(string package,string parent=null){
        string root=Path.Combine(parent??Path.GetTempPath(),"sahin-quick-"+Guid.NewGuid().ToString("N"));
        Process server=null;
        try{
            QuickInstall.Prepare(package,root,"Quick Test","owner","483025",18791);
            string marker=Path.Combine(QuickInstall.Local(root),"data","preserve.txt");File.WriteAllText(marker,"preserved");
            // Force an actual same-schema code update on the isolated local component.
            string manifest=Path.Combine(QuickInstall.Local(root),PayloadManifest.Name);
            var old=PayloadManifest.Read(QuickInstall.Local(root),"local",false,true);
            File.WriteAllText(manifest,File.ReadAllText(manifest).Replace(old.revision,new string('0',40)));
            QuickInstall.Prepare(package,root,"ignored","ignored","ignored");
            if(PayloadManifest.Read(QuickInstall.Local(root),"local",false,true).revision!=old.revision||File.ReadAllText(marker)!="preserved")throw new IOException("QUICK_UPDATE_TEST_FAILED");
            server=QuickInstall.Start(root);
            var req=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:18791/app?screen=personnel");
            req.Proxy=null;req.Timeout=10000;req.Headers["Authorization"]="Basic "+Convert.ToBase64String(Encoding.ASCII.GetBytes("owner:483025"));
            using(var response=(HttpWebResponse)req.GetResponse())using(var reader=new StreamReader(response.GetResponseStream()))
                if(!reader.ReadToEnd().Contains("Personel yönetimi"))throw new IOException("QUICK_LOGIN_TEST_FAILED");
            QuickInstall.Stop(root,server);server=null;
            if(File.Exists(Path.Combine(QuickInstall.Local(root),"data","runtime.lock"))||File.ReadAllText(marker)!="preserved")throw new IOException("QUICK_PRESERVE_TEST_FAILED");
            server=QuickInstall.Start(root);QuickInstall.Stop(root,server);server=null;
        }finally{if(server!=null)QuickInstall.Stop(root,server);if(Directory.Exists(root))Directory.Delete(root,true);}
    }
}
