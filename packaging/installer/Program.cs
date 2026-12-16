using System;
using System.IO;
using System.Windows.Forms;
using System.Security.Principal;

internal static class Program {
    [STAThread]
    static int Main(string[] args) {
        try {
            string root = AppDomain.CurrentDomain.BaseDirectory;
#if TRAINING_ONLY
            InstallFiles.CheckPackage(root,true);
            if(Array.IndexOf(args,"--check-package")>=0||Array.IndexOf(args,"--check-quick-user")>=0){
                int fixture=Array.IndexOf(args,"--quick-test-root");
                string parent=fixture>=0&&fixture+1<args.Length?Path.GetFullPath(args[fixture+1]):null;
                if(Array.IndexOf(args,"--check-quick-user")>=0){
                    using(var current=WindowsIdentity.GetCurrent())
                        if(new WindowsPrincipal(current).IsInRole(WindowsBuiltInRole.Administrator)||parent==null)
                            throw new IOException("QUICK_TEST_MUST_BE_STANDARD_USER");
                }
                QuickInstallSelfTest.RunTraining(root,parent);return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            QuickInstall.OpenTraining(root);
            return 0;
#else
            if (Array.IndexOf(args,"--check-package") >= 0) {
                InstallFiles.CheckPackage(root); InstallFiles.SelfTest(); CodeSwap.SelfTest(); ProvisioningSelfTest.Run(root); QuickInstallSelfTest.Run(root); return 0;
            }
            if(Array.IndexOf(args,"--check-quick-user")>=0){
                using(var current=WindowsIdentity.GetCurrent())
                    if(new WindowsPrincipal(current).IsInRole(WindowsBuiltInRole.Administrator))throw new IOException("QUICK_TEST_MUST_BE_STANDARD_USER");
                // A CI secondary-logon identity may have no initialized shell profile. Its
                // isolated writable fixture is explicitly provisioned by the runner.
                int fixture=Array.IndexOf(args,"--quick-test-root");
                if(fixture<0||fixture+1>=args.Length||!Path.IsPathRooted(args[fixture+1]))throw new IOException("QUICK_TEST_ROOT_REQUIRED");
                string parent=Path.GetFullPath(args[fixture+1]);Directory.CreateDirectory(parent);
                string temp=Path.Combine(parent,"Temp");Directory.CreateDirectory(temp);
                Environment.SetEnvironmentVariable("TEMP",temp);Environment.SetEnvironmentVariable("TMP",temp);
                QuickInstallSelfTest.Run(root,parent);return 0;
            }
            if (Array.IndexOf(args,"--check-service") >= 0) { ServiceSetupSelfTest.Run(root); return 0; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if(Array.IndexOf(args,"--quick-open")>=0){QuickInstall.Open(QuickInstall.Root);return 0;}
            if(Array.IndexOf(args,"--professional")<0){
                InstallFiles.CheckPackage(root);
                using(var quick=new QuickForm(root)){
                    Application.Run(quick);
                    if(quick.OpenQuick){QuickInstall.Open(QuickInstall.Root);return 0;}
                    if(quick.Training){QuickInstall.OpenTraining(root);return 0;}
                    if(!quick.Professional)return 0;
                }
            }
            var identity = WindowsIdentity.GetCurrent();
            if (!new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator)) {
                try {
                    var elevated=new System.Diagnostics.ProcessStartInfo(Application.ExecutablePath);
                    elevated.UseShellExecute=true;elevated.Verb="runas";elevated.Arguments="--professional";
                    System.Diagnostics.Process.Start(elevated);return 0;
                } catch(System.ComponentModel.Win32Exception) {
                    MessageBox.Show("Kurulum için Windows yönetici onayı gerekir. / Die Einrichtung benötigt Windows-Administratorrechte.","Şahin");return 1;
                }
            }
            InstallFiles.CheckPackage(root);
            bool first;
            using(var mutex=new System.Threading.Mutex(true,@"Global\SahinInstaller",out first)){
                if(!first){MessageBox.Show("Başka bir Şahin kurulumu çalışıyor. / Eine Sahin-Einrichtung läuft bereits.","Şahin");return 1;}
                try{Application.Run(new SetupForm(root));}finally{mutex.ReleaseMutex();}
            }
            return 0;
#endif
        } catch (Exception ex) {
            if(Array.IndexOf(args,"--check-quick-user")>=0){try{int i=Array.IndexOf(args,"--quick-test-log");string log=i>=0&&i+1<args.Length?args[i+1]:Path.Combine(Path.GetTempPath(),"sahin-quick-test-error.txt");File.WriteAllText(log,ex.ToString());}catch{}} else if (Array.IndexOf(args,"--check-package") >= 0 || Array.IndexOf(args,"--check-service") >= 0) { try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"installer-test-error.txt"),ex.ToString()); } catch {} } else MessageBox.Show(SetupMessages.Explain(ex.Message,false)+"\n"+SetupMessages.Explain(ex.Message,true),"Şahin");
            return 1;
        }
    }
}
