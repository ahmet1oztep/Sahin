using System;
using System.IO;
using System.Windows.Forms;
using System.Security.Principal;

internal static class Program {
    [STAThread]
    static int Main(string[] args) {
        try {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            if (Array.IndexOf(args,"--check-package") >= 0) {
                InstallFiles.CheckPackage(root); InstallFiles.SelfTest(); CodeSwap.SelfTest(); ProvisioningSelfTest.Run(root); return 0;
            }
            var identity = WindowsIdentity.GetCurrent();
            if (!new WindowsPrincipal(identity).IsInRole(WindowsBuiltInRole.Administrator)) {
                MessageBox.Show("Yönetici olarak çalıştırın. / Als Administrator ausführen.", "Şahin");
                return 1;
            }
            InstallFiles.CheckPackage(root);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool first;
            using(var mutex=new System.Threading.Mutex(true,@"Global\SahinInstaller",out first)){
                if(!first){MessageBox.Show("Başka bir Şahin kurulumu çalışıyor. / Eine Sahin-Einrichtung läuft bereits.","Şahin");return 1;}
                try{Application.Run(new SetupForm(root));}finally{mutex.ReleaseMutex();}
            }
            return 0;
        } catch (Exception ex) {
            if (Array.IndexOf(args,"--check-package") < 0) MessageBox.Show(ex.Message,"Şahin");
            return 1;
        }
    }
}
