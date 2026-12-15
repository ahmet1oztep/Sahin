using System;
using System.IO;
using System.Collections.Generic;
internal static class ProvisioningSelfTest {
    internal static void Run(string package) {
        string root=Path.Combine(Path.GetTempPath(),"sahin-provision-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            string local=Path.Combine(root,"local"),central=Path.Combine(root,"central");
            Directory.CreateDirectory(local);Directory.CreateDirectory(central);
            string localCode=Path.Combine(package,InstallFiles.Source("local"));
            var plan=new Dictionary<string,object>{
                {"store",new {id="",name="",timezone="Europe/Berlin"}},
                {"host","127.0.0.1"},{"port","8781"},{"tlsKey",""},{"tlsCert",""},
                {"uiOrigin",""},{"ownerId","owner"},{"posId","pos-terminal"},{"sourceId","pos-source"},
                {"transferEndpoint",""},{"stockKeyPath",""},
                {"masterFiles",new Dictionary<string,string>{{"staff",""},{"suppliers",""},{"locations",""},{"products",""}}}
            };
            bool refused=false;
            try{Provisioning.Create(local,"local",plan,localCode);}
            catch(Exception e){refused=e.Message=="INVALID_ID";}
            if(!refused||Directory.Exists(Path.Combine(local,"data")))throw new IOException("SETUP_GUI_VALIDATION_TEST_FAILED");
            plan["store"]=new {id="pilot01",name="Şahin Test",timezone="Europe/Berlin"};
            Provisioning.Create(local,"local",plan,localCode);
            if(!File.Exists(Path.Combine(local,"data","local.sqlite")))throw new IOException("SETUP_GUI_LOCAL_TEST_FAILED");
            var centralPlan=new Dictionary<string,object>{{"stores",new[]{new{id="pilot01",name="pilot01",timezone="Europe/Berlin"}}},{"host","127.0.0.1"},{"port","8782"},{"tlsKey",""},{"tlsCert",""}};
            Provisioning.Create(central,"central",centralPlan,Path.Combine(package,InstallFiles.Source("central")));
            if(!File.Exists(Path.Combine(central,"data","central.sqlite")))throw new IOException("SETUP_GUI_CENTRAL_TEST_FAILED");
        } finally {Directory.Delete(root,true);}
    }
}
