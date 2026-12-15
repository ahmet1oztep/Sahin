using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Threading.Tasks;

// Only UI and orchestration. No database queries, credential generation or business rules here.
internal sealed class SetupForm : Form {
    readonly string root;
    readonly ComboBox role = new ComboBox(), language = new ComboBox();
    readonly FlowLayoutPanel fields = new FlowLayoutPanel();
    readonly Label heading = new Label(), status = new Label(), targetLabel = new Label();
    readonly Button install = new Button(), service = new Button();
    readonly Dictionary<string,TextBox> values = new Dictionary<string,TextBox>();
    string installedTarget, installedRole;
    bool busy;
    string T(string tr,string de) { return language.SelectedIndex == 1 ? de : tr; }
    string Role { get { return new[]{"local","central","client"}[Math.Max(0,role.SelectedIndex)]; } }

    internal SetupForm(string root) {
        this.root=root;
        Text="Şahin | Kurulum / Einrichtung"; Size=new Size(740,760); MinimumSize=new Size(540,440);
        StartPosition=FormStartPosition.CenterScreen; Font=new Font("Segoe UI",10);
        var layout=new TableLayoutPanel { Dock=DockStyle.Fill, ColumnCount=1, RowCount=6, Padding=new Padding(18) };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize)); layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize)); layout.RowStyles.Add(new RowStyle(SizeType.Percent,100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize)); layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        heading.AutoSize=true; heading.Font=new Font("Segoe UI",20,FontStyle.Bold);
        var selectors=new FlowLayoutPanel { Dock=DockStyle.Top, AutoSize=true };
        language.DropDownStyle=ComboBoxStyle.DropDownList; language.Items.AddRange(new object[]{"Türkçe","Deutsch"}); language.SelectedIndex=0;
        role.DropDownStyle=ComboBoxStyle.DropDownList; role.Width=300;
        selectors.Controls.Add(language); selectors.Controls.Add(role);
        fields.Dock=DockStyle.Fill; fields.FlowDirection=FlowDirection.TopDown; fields.WrapContents=false; fields.AutoScroll=true;
        targetLabel.AutoSize=true; status.AutoSize=true; status.MaximumSize=new Size(630,0);
        var actions=new FlowLayoutPanel { AutoSize=true, Dock=DockStyle.Fill };
        install.AutoSize=true; service.AutoSize=true; service.Enabled=false;
        actions.Controls.Add(install); actions.Controls.Add(service);
        layout.Controls.Add(heading); layout.Controls.Add(selectors); layout.Controls.Add(targetLabel);
        layout.Controls.Add(fields); layout.Controls.Add(actions); layout.Controls.Add(status);
        Controls.Add(layout);
        RefreshRoles();
        role.SelectedIndexChanged += delegate { if(!busy) RefreshFields(); };
        language.SelectedIndexChanged += delegate { if(!busy) { RefreshRoles(); RefreshFields(); } };
        install.Click += async delegate { await InstallAsync(); };
        service.Click += delegate { try { Provisioning.StartServiceSetup(installedTarget); } catch(Exception e) { status.Text=e.Message; } };
        FormClosing += delegate(object sender,FormClosingEventArgs e) { if(busy) e.Cancel=true; };
        RefreshFields();
    }
    void RefreshRoles() {
        int index=Math.Max(0,role.SelectedIndex); role.Items.Clear();
        role.Items.AddRange(new object[]{T("Market sunucusu","Filialserver"),T("Merkezi sunucu","Zentralserver"),T("Personel bilgisayarı","Arbeitsplatz")});
        role.SelectedIndex=index;
    }
    void Field(string key,string title,string initial="",bool file=false) {
        var row=new FlowLayoutPanel { AutoSize=true, FlowDirection=FlowDirection.LeftToRight, WrapContents=false };
        var label=new Label { Text=title, Width=225, Padding=new Padding(0,6,0,0) };
        var input=new TextBox { Width=245, Text=initial };
        row.Controls.Add(label); row.Controls.Add(input); values[key]=input;
        if(file) {
            var browse=new Button { Text="…",Width=34 };
            browse.Click+=delegate { using(var dialog=new OpenFileDialog()) { if(dialog.ShowDialog()==DialogResult.OK) input.Text=dialog.FileName; } };
            row.Controls.Add(browse);
        }
        fields.Controls.Add(row);
    }
    void RefreshFields() {
        // Preserve user-entered values when switching language, not when changing component.
        var previous=new Dictionary<string,string>();
        if(values.ContainsKey("roleMarker") && values["roleMarker"].Text==Role)
            foreach(var pair in values) previous[pair.Key]=pair.Value.Text;
        fields.Controls.Clear(); values.Clear();
        values["roleMarker"]=new TextBox { Text=Role };
        heading.Text=T("Şahin Kurulum Merkezi","Sahin Einrichtungszentrum");
        targetLabel.Text=InstallFiles.Destination(Role);
        install.Text=T("Kur ve yapılandır","Installieren und konfigurieren");
        service.Text=T("Windows hizmetini kur","Windows-Dienst einrichten");
        service.Enabled=installedTarget!=null && installedRole==Role && Role!="client";
        if(Role=="client") {
            fields.Controls.Add(new Label { AutoSize=true, MaximumSize=new Size(460,0), Text=T("Personel uygulaması kurulur. İlk açılışta market sunucusu adresi ve erişim bilgileri girilir.","Der Arbeitsplatz wird installiert. Beim ersten Start Serveradresse und Zugangsdaten eingeben.") });
            return;
        }
        Field("storeId",T("Şube kodu (merkez: virgülle ayır)","Filial-ID (Zentrale: kommagetrennt)"));
        if(Role=="local") Field("storeName",T("Şube adı","Filialname"));
        Field("timezone",T("Saat dilimi","Zeitzone"),"Europe/Berlin");
        Field("host",T("Dinleme adresi","Listen-Adresse"),"127.0.0.1");
        Field("port","Port",Role=="local"?"8781":"8782");
        Field("tlsKey",T("TLS özel anahtar (isteğe bağlı)","TLS Schlüssel (optional)"),"",true);
        Field("tlsCert",T("TLS sertifikası","TLS Zertifikat"),"",true);
        if(Role=="local") {
            Field("uiOrigin",T("Personel HTTPS adresi","Arbeitsplatz HTTPS-Adresse"));
            Field("ownerId",T("Yetkili kullanıcı","Eigentümer"),"owner");
            Field("posId",T("POS makine kullanıcısı","POS-Konto"),"pos-terminal");
            Field("sourceId",T("POS kaynak kodu","POS-Quelle"),"pos-source");
            Field("staff",T("Personel TSV","Personal TSV"),"",true);
            Field("suppliers",T("Tedarikçi TSV","Lieferanten TSV"),"",true);
            Field("locations",T("Raf / depo TSV","Lagerplätze TSV"),"",true);
            Field("products",T("Ürün TSV","Artikel TSV"),"",true);
            Field("transferEndpoint",T("Merkez HTTPS stok adresi","Zentrale HTTPS Stock-Adresse"));
            Field("stockKeyPath",T("Şube anahtar dosyası","Filial-Schlüsseldatei"),"",true);
        }
        foreach(var pair in previous) if(values.ContainsKey(pair.Key)) values[pair.Key].Text=pair.Value;
    }
    string V(string key) { return values[key].Text.Trim(); }
    Dictionary<string,object> Plan() {
        var p=new Dictionary<string,object>();
        foreach(string key in new[]{"host","port","tlsKey","tlsCert"}) p[key]=V(key);
        if(Role=="central") {
            var stores=new List<object>();
            foreach(string id in V("storeId").Split(',')) stores.Add(new {id=id.Trim(),name=id.Trim(),timezone=V("timezone")});
            p["stores"]=stores;
        } else {
            p["store"]=new {id=V("storeId"),name=V("storeName"),timezone=V("timezone")};
            foreach(string key in new[]{"uiOrigin","ownerId","posId","sourceId","transferEndpoint","stockKeyPath"}) p[key]=V(key);
            var master=new Dictionary<string,string>();
            foreach(string key in new[]{"staff","suppliers","locations","products"}) master[key]=V(key);
            p["masterFiles"]=master;
        }
        return p;
    }
    async Task InstallAsync() {
        string component=Role, destination=InstallFiles.Destination(component);
        if(Directory.Exists(destination) || File.Exists(destination)) {
            // A previously copied but unconfigured server may be resumed only after explicit confirmation.
            // Never re-provision an existing database or overwrite its binaries.
            if(component=="client" || Directory.Exists(Path.Combine(destination,"data")) ||
                !File.Exists(Path.Combine(destination,"apps","runtime","setup-bridge.mjs"))) {
                status.Text=T("Mevcut kurulum korunuyor. Üzerine yazılmadı.","Vorhandene Installation bleibt unverändert."); return;
            }
            status.Text=T("Mevcut tamamlanmamış klasör var; yetkili kontrolü gerekiyor.","Unvollständiger Ordner vorhanden; Administratorprüfung erforderlich."); return;
        }
        var plan=component=="client"?null:Plan();
        if(MessageBox.Show(destination+"\n\n"+T("Yeni kurulum başlatılsın mı?","Neue Installation starten?"),Text,MessageBoxButtons.YesNo)!=DialogResult.Yes) return;
        busy=true; install.Enabled=false; service.Enabled=false; role.Enabled=false; language.Enabled=false; fields.Enabled=false;
        status.Text=T("Dosyalar kuruluyor…","Dateien werden installiert…");
        try {
            await Task.Run(delegate {
                InstallFiles.Install(Path.Combine(root,InstallFiles.Source(component)),destination);
                if(component!="client") Provisioning.Create(destination,component,plan);
            });
            installedTarget=destination; installedRole=component;
            if(component=="client") {
                // A normal user's desktop shortcut is deliberately not created under the elevated account.
                status.Text=T("Kurulum tamamlandı. Sahin.exe dosyasını normal kullanıcı olarak açın.","Installation abgeschlossen. Sahin.exe als normaler Benutzer starten.");
            } else {
                status.Text=T("Veri tabanı hazır. Windows hizmetini kur düğmesiyle devam edin.","Datenbank bereit. Weiter mit Windows-Dienst einrichten.");
                service.Enabled=true;
            }
        } catch(Exception ex) {
            status.Text=T("Kurulum tamamlanamadı; mevcut veriler silinmedi. ","Installation nicht abgeschlossen; vorhandene Daten bleiben erhalten. ")+ex.Message;
        } finally { busy=false; install.Enabled=true; role.Enabled=true; language.Enabled=true; fields.Enabled=true; }
    }
}
