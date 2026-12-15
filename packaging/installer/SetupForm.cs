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
    readonly Button install = new Button(), service = new Button(), health = new Button(), update = new Button(), rollback = new Button(), stop = new Button();
    readonly Dictionary<string,TextBox> values = new Dictionary<string,TextBox>();
    string installedTarget, installedRole;
    bool refreshing,advancedOpen;
    readonly List<Control> advancedRows=new List<Control>();
    bool advancedField;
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
        health.AutoSize=true; health.Enabled=false;
        actions.Controls.Add(install); actions.Controls.Add(service); actions.Controls.Add(health);
        foreach(var b in new[]{update,rollback,stop}) { b.AutoSize=true; actions.Controls.Add(b); }
        layout.Controls.Add(heading); layout.Controls.Add(selectors); layout.Controls.Add(targetLabel);
        layout.Controls.Add(fields); layout.Controls.Add(actions); layout.Controls.Add(status);
        Controls.Add(layout);
        RefreshRoles();
        role.SelectedIndexChanged += delegate { if(!busy&&!refreshing) RefreshFields(); };
        language.SelectedIndexChanged += delegate { if(!busy) { RefreshRoles(); RefreshFields(); } };
        install.Click += async delegate { await InstallAsync(); };
        service.Click += async delegate { await ServerActionAsync(true); };
        health.Click += async delegate { await ServerActionAsync(false); };
        update.Click += async delegate { await UpdateAsync(false,false); };
        rollback.Click += async delegate { await UpdateAsync(true,false); };
        stop.Click += async delegate { await UpdateAsync(false,true); };
        FormClosing += delegate(object sender,FormClosingEventArgs e) { if(busy) e.Cancel=true; };
        RefreshFields();
    }
    void RefreshRoles() {
        refreshing=true; int index=Math.Max(0,role.SelectedIndex); role.Items.Clear();
        role.Items.AddRange(new object[]{T("Market sunucusu","Filialserver"),T("Merkezi sunucu","Zentralserver"),T("Personel bilgisayarı","Arbeitsplatz")});
        role.SelectedIndex=index; refreshing=false;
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
        if(advancedField){advancedRows.Add(row);row.Visible=advancedOpen;}
    }
    void RefreshFields() {
        // Preserve user-entered values when switching language, not when changing component.
        var previous=new Dictionary<string,string>();
        if(values.ContainsKey("roleMarker") && values["roleMarker"].Text==Role)
            foreach(var pair in values) previous[pair.Key]=pair.Value.Text;
        while(fields.Controls.Count>0)fields.Controls[0].Dispose(); values.Clear(); advancedRows.Clear(); advancedField=false;
        values["roleMarker"]=new TextBox { Text=Role };
        heading.Text=T("Şahin Kurulum Merkezi","Sahin Einrichtungszentrum");
        targetLabel.Text=InstallFiles.Destination(Role);
        install.Text=T("Kur ve otomatik başlat","Installieren und automatisch starten");
        service.Text=T("Sunucuyu başlat / onar","Server starten / reparieren");
        health.Text=T("Bağlantıyı denetle","Verbindung prüfen");
        string target=InstallFiles.Destination(Role);
        bool configured=Role!="client"&&InstallFiles.OwnedInstall(target,Role)&&File.Exists(Path.Combine(InstallPaths.Data(target),"config.json"));
        service.Enabled=configured; health.Enabled=configured||Role=="client";
        install.Visible=!configured&&!InstallFiles.OwnedInstall(target,"client");
        service.Visible=configured; health.Visible=configured||Role=="client";
        update.Text=Role=="client"?T("Güncelle / onar","Aktualisieren / reparieren"):T("Güncelle ve başlat","Aktualisieren und starten");
        rollback.Text=T("Önceki koda dön","Vorherigen Code wiederherstellen");
        stop.Text=T("Hizmeti durdur","Dienst stoppen");
        update.Enabled=InstallFiles.OwnedInstall(target,Role)&&(Role=="client"||configured);
        rollback.Enabled=update.Enabled&&Directory.Exists(CodeSwap.Previous(target));
        stop.Enabled=configured;
        update.Visible=update.Enabled;rollback.Visible=rollback.Enabled;stop.Visible=configured;
        if(InstallFiles.Interrupted(target)){
            install.Enabled=service.Enabled=health.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=false;
            status.Text=T("Yarım kalan güncelleme bulundu. Veri klasörlerini silmeyin; yetkili kurtarma gerekiyor.","Unterbrochene Aktualisierung erkannt. Datenordner nicht löschen; Administratorprüfung erforderlich.");
        } else install.Enabled=!configured && !InstallFiles.OwnedInstall(target,"client");
        fields.Controls.Add(new Label {AutoSize=true,MaximumSize=new Size(600,0),Text=configured?T("Mevcut veriler bulundu. Yeniden kurulum gerekmiyor; sunucuyu başlat / onar düğmesine basın.","Vorhandene Daten gefunden. Keine Neuinstallation nötig; Server starten / reparieren wählen."):T("1. Bileşeni seçin. 2. Gerekli alanları doldurun. 3. Kurulumu başlatın. Diğer alanlar isteğe bağlıdır.","1. Komponente wählen. 2. Pflichtfelder ausfüllen. 3. Installation starten. Weitere Angaben sind optional.")});
        bool installOwned=InstallFiles.OwnedInstall(target,Role);
        if(installOwned&&String.Equals(target,InstallPaths.Canonical(Role),StringComparison.OrdinalIgnoreCase)&&!InstallFiles.Interrupted(target)){
            var remove=new Button{AutoSize=true,Text=T("Uygulamayı kaldır (verileri koru)","Anwendung deinstallieren (Daten behalten)")};
            remove.Click+=async delegate{await UninstallAsync();};fields.Controls.Add(remove);
        }
        bool preserved=!installOwned&&Role!="client"&&InstallPaths.UsesExternalData(target)&&File.Exists(Path.Combine(InstallPaths.Data(target),"config.json"));
        if(preserved){
            install.Text=T("Uygulamayı geri kur ve mevcut veriyi aç","Anwendung und vorhandene Daten wieder öffnen");
            fields.Controls.Add(new Label{AutoSize=true,Text=T("Önceki işletme verileri bulundu.","Vorhandene Betriebsdaten gefunden.")});
            return;
        }
        if(configured) {
            Field("healthOrigin",T("HTTPS adresi (varsa)","HTTPS-Adresse (falls vorhanden)"));
            if(Role=="local"&&!InstallFiles.Interrupted(target)){
                var reset=new Button{AutoSize=true,Text=T("Güncelle ve yönetici parolası belirle","Aktualisieren und Inhaberpasswort festlegen")};
                reset.Click+=async delegate{await ResetOwnerAsync();};fields.Controls.Add(reset);
            }
            foreach(var pair in previous) if(values.ContainsKey(pair.Key)) values[pair.Key].Text=pair.Value;
            return;
        }
        if(Role=="client") {
            fields.Controls.Add(new Label { AutoSize=true, MaximumSize=new Size(460,0), Text=T("Personel uygulaması kurulur. İlk açılışta market sunucusu adresi ve erişim bilgileri girilir.","Der Arbeitsplatz wird installiert. Beim ersten Start Serveradresse und Zugangsdaten eingeben.") });
            Field("healthOrigin",T("Market sunucusu adresi","Filialserver-Adresse"),"http://127.0.0.1:8781");
            foreach(var pair in previous) if(values.ContainsKey(pair.Key)) values[pair.Key].Text=pair.Value;
            return;
        }
        Field("storeId",T("Şube kodu * (örn. market01)","Filial-ID * (z. B. market01)"));
        if(Role=="local") Field("storeName",T("Şube adı *","Filialname *"));
        var advancedButton=new Button {AutoSize=true,Text=advancedOpen?T("Gelişmiş ayarları gizle","Erweiterte Einstellungen ausblenden"):T("Gelişmiş ayarlar (isteğe bağlı)","Erweiterte Einstellungen (optional)")};
        advancedButton.Click+=delegate{advancedOpen=!advancedOpen;foreach(var row in advancedRows)row.Visible=advancedOpen;advancedButton.Text=advancedOpen?T("Gelişmiş ayarları gizle","Erweiterte Einstellungen ausblenden"):T("Gelişmiş ayarlar (isteğe bağlı)","Erweiterte Einstellungen (optional)");};
        fields.Controls.Add(new Label {AutoSize=true,MaximumSize=new Size(600,0),Text=T("Varsayılan ayarlar bu bilgisayarda kullanım içindir. Diğer bilgisayarların bağlanması için HTTPS ve ağ ayarları gerekir.","Standardwerte gelten für diesen Computer. Weitere Computer benötigen HTTPS- und Netzwerkeinstellungen.")});
        fields.Controls.Add(advancedButton);advancedField=true;
        Field("timezone",T("Saat dilimi","Zeitzone"),"Europe/Berlin");
        Field("host",T("Dinleme adresi","Listen-Adresse"),"127.0.0.1");
        Field("port","Port",Role=="local"?"8781":"8782");
        Field("healthOrigin",T("Sağlık kontrolü adresi (HTTPS ise)","Prüfadresse (bei HTTPS)"));
        Field("tlsKey",T("TLS özel anahtar (isteğe bağlı)","TLS Schlüssel (optional)"),"",true);
        Field("tlsCert",T("TLS sertifikası","TLS Zertifikat"),"",true);
        if(Role=="local") {
            Field("uiOrigin",T("Personel HTTPS adresi","Arbeitsplatz HTTPS-Adresse"));
            Field("ownerName",T("Yöneticinin adı","Name der Leitung"));
            Field("ownerPin",T("Yönetici PIN’i (6 rakam)","Inhaber-PIN (6 Ziffern)"));
            values["ownerPin"].UseSystemPasswordChar=true;values["ownerPin"].MaxLength=6;
            var generate=new Button{AutoSize=true,Text=T("PIN üret","PIN erzeugen")};generate.Click+=delegate{values["ownerPin"].Text=PersonnelFields.NewPin();};fields.Controls.Add(generate);
            personnel=new PersonnelFields(language.SelectedIndex==1);fields.Controls.Add(personnel);
            nativeRegister=new CheckBox{AutoSize=true,Text=T("Yerleşik Şahin kasasını kullan (harici POS bağlantısı kapalı)","Integrierte Sahin-Kasse verwenden (externer POS deaktiviert)")};
            fields.Controls.Add(nativeRegister);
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
    PersonnelFields personnel;
    CheckBox nativeRegister;
    Dictionary<string,object> Plan() {
        var p=new Dictionary<string,object>();
        foreach(string key in new[]{"host","port","tlsKey","tlsCert"}) p[key]=V(key);
        if(Role=="central") {
            var stores=new List<object>();
            foreach(string id in V("storeId").Split(',')) stores.Add(new {id=id.Trim(),name=id.Trim(),timezone=V("timezone")});
            p["stores"]=stores;
        } else {
            p["store"]=new {id=V("storeId"),name=V("storeName"),timezone=V("timezone")};
            foreach(string key in new[]{"uiOrigin","posId","sourceId","transferEndpoint","stockKeyPath"}) p[key]=V(key);
            var master=new Dictionary<string,string>();
            foreach(string key in new[]{"staff","suppliers","locations","products"}) master[key]=V(key);
            p["masterFiles"]=master;
            if(!PersonnelFields.ValidPin(V("ownerPin"))||V("ownerName").Length==0)throw new ArgumentException("PASSWORD_INVALID");
            p["ownerName"]=V("ownerName");p["ownerPin"]=V("ownerPin");p["personnel"]=personnel.ReadPlan();p["register"]=nativeRegister.Checked;
        }
        return p;
    }
    async Task ServerActionAsync(bool createService) {
        string component=Role,target=InstallFiles.Destination(component);
        if(component!="client"&&!InstallFiles.OwnedInstall(target,component))return;
        if(createService&&component=="client")return;
        string healthOrigin=V("healthOrigin");
        string[] approved=new string[0];
        if(createService) {
            try {
                approved=Provisioning.ExternalFiles(target);
                string explanation=T("Windows otomatik hizmeti kurulsun veya başlatılsın mı?","Automatischen Windows-Dienst einrichten oder starten?");
                if(approved.Length>0)explanation+="\n\n"+T("Hizmete yalnız şu dosyalar için okuma izni verilecek:","Der Dienst erhält Leserechte nur für diese Dateien:")+"\n"+String.Join("\n",approved);
                if(approved.Length>0&&MessageBox.Show(explanation,Text,MessageBoxButtons.YesNo)!=DialogResult.Yes){status.Text=T("Veriler hazır. Dış dosya izni onaylandığında başlatabilirsiniz.","Daten bereit. Nach Freigabe externer Dateien starten.");return;}
            } catch(Exception ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);return;}
        }
        busy=true; fields.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=install.Enabled=service.Enabled=health.Enabled=role.Enabled=language.Enabled=false;
        status.Text=createService?T("2–3/3 Windows hizmeti ve bağlantı denetleniyor…","2–3/3 Windows-Dienst und Verbindung werden geprüft…"):T("Bağlantı denetleniyor…","Verbindung wird geprüft…");
        try {
            string result=await Task.Run(()=>{
                if(createService){ServiceSetup.Run(target,component,approved);return ServiceSetup.Health(target,component,healthOrigin);}
                return Provisioning.CheckHealth(target,component,healthOrigin);
            });
            status.Text=result=="HEALTH_OK"?T("Hazır. Sunucu bağlantısı doğrulandı.","Bereit. Serververbindung bestätigt."):SetupMessages.Explain(result,language.SelectedIndex==1);
        } catch(Exception ex) { status.Text=T("Veriler korundu. ","Daten bleiben erhalten. ")+SetupMessages.Explain(ex.Message,language.SelectedIndex==1); }
        finally { busy=false; fields.Enabled=install.Enabled=role.Enabled=language.Enabled=true; RefreshFields(); }
    }
    async Task UpdateAsync(bool back,bool stopOnly) {
        string component=Role,target=InstallFiles.Destination(component);
        if(!InstallFiles.OwnedInstall(target,component))return;
        string message=stopOnly?T("Sunucu durdurulsun mu?","Server anhalten?"):
            back?T("İşletme verileri korunur. Önce hizmeti durdurun ve personel uygulamalarını kapatın.","Betriebsdaten bleiben erhalten. Zuerst Dienst und Arbeitsplätze schließen."):
            T("Personel uygulamalarını kapatın. Sunucu kısa süre durdurulur, veriler ve parolalar korunarak güncellenir.","Arbeitsplätze schließen. Der Server wird kurz angehalten, Daten und Passwörter bleiben erhalten.");
        if(MessageBox.Show(message,Text,MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
        busy=true;role.Enabled=language.Enabled=fields.Enabled=install.Enabled=service.Enabled=health.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=false;
        try {
            string result=await Task.Run(()=>{
                if(stopOnly){UpdateManager.Stop(target,component);return "STOPPED";}
                if(!back&&component!="client")UpdateManager.Stop(target,component);
                string applied=UpdateManager.Apply(root,target,component,back);
                if(!back&&component!="client"&&UpdateManager.StartExisting(target,component))return "UPDATED_STARTED";
                return applied;
            });
            status.Text=result=="STOPPED"?T("Hizmet durduruldu.","Dienst gestoppt."):result=="UPDATED_STARTED"?T("Güncelleme tamamlandı. Sunucu yeniden başlatıldı; parolanız değişmedi.","Aktualisiert. Server neu gestartet; Passwort unverändert."):
                T("Kod değişimi tamamlandı. Veriler korundu. Sunucuyu başlatıp bağlantıyı denetleyin.","Codewechsel abgeschlossen. Daten erhalten. Server starten und Verbindung prüfen.");
        } catch(Exception ex) { status.Text=T("İşlem tamamlanamadı: ","Vorgang fehlgeschlagen: ")+SetupMessages.Explain(ex.Message,language.SelectedIndex==1); }
        finally {busy=false; role.Enabled=language.Enabled=fields.Enabled=install.Enabled=true; RefreshFields();}
    }
    async Task UninstallAsync(){
        if(busy)return;
        string roleName=Role,target=InstallFiles.Destination(roleName);
        if(MessageBox.Show(T("Bu bileşenin uygulama dosyaları kaldırılacak. İşletme verileri korunacak. Devam edilsin mi?","Die Anwendungsdateien werden entfernt. Betriebsdaten bleiben erhalten. Fortfahren?"),Text,MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
        busy=true;fields.Enabled=role.Enabled=language.Enabled=install.Enabled=service.Enabled=health.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=false;
        try{
            await Task.Run(delegate{UpdateManager.Uninstall(target,roleName);});
            status.Text=T("Uygulama kaldırıldı. İşletme verileri korundu.","Anwendung deinstalliert. Betriebsdaten behalten.");
        }catch(Exception ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);}
        finally{busy=false;fields.Enabled=role.Enabled=language.Enabled=true;RefreshFields();}
    }
    async Task ResetOwnerAsync() {
        if(busy||Role!="local")return;
        string target=InstallFiles.Destination("local");
        string actor,password;
        using(var dialog=new OwnerPasswordForm(language.SelectedIndex==1)){
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            actor=dialog.Actor;password=dialog.Password;
        }
        busy=true;role.Enabled=language.Enabled=fields.Enabled=service.Enabled=health.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=install.Enabled=false;
        status.Text=T("Parola hazırlanıyor…","Passwort wird vorbereitet…");
        try{
            await Task.Run(delegate{
                InstallFiles.RequireNotInterrupted(target);UpdateManager.Stop(target,"local");
                // Upgrade the trusted code in place, preserving the entire data tree.
                var oldManifest=PayloadManifest.Read(target,"local",false);
                var incomingManifest=PayloadManifest.Read(Path.Combine(root,InstallFiles.Source("local")),"local",true);
                if(oldManifest.revision!=incomingManifest.revision)UpdateManager.Apply(root,target,"local",false);
                Provisioning.Create(target,"local",new Dictionary<string,object>{{"actorId",actor},{"password",password}},null,"owner-password-bridge.mjs");
            });
            status.Text=T("Parola hazır. Sunucu başlatılıyor.","Passwort bereit. Server wird gestartet.");
        }catch(Exception ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);}
        finally{password=null;busy=false;role.Enabled=language.Enabled=fields.Enabled=true;RefreshFields();}
        if(status.Text.StartsWith(T("Parola hazır","Passwort bereit")))await ServerActionAsync(true);
    }
    async Task InstallAsync() {
        string component=Role, destination=InstallFiles.Destination(component);
        if(InstallFiles.Interrupted(destination)){status.Text="INTERRUPTED_UPDATE_REVIEW";return;}
        bool reuseData=component!="client"&&InstallPaths.UsesExternalData(destination)&&!Directory.Exists(destination)&&File.Exists(Path.Combine(InstallPaths.Data(destination),"config.json"));
        bool resume=component!="client"&&InstallFiles.OwnedInstall(destination,component)&&!Directory.Exists(InstallPaths.Data(destination));
        if((Directory.Exists(destination)||File.Exists(destination))&&!resume) {
            status.Text=T("Mevcut kurulum korunuyor. Üzerine yazılmadı.","Vorhandene Installation bleibt unverändert."); return;
        }
        if(component!="client"&&!reuseData){
            string[] ids=component=="central"?V("storeId").Split(','):new[]{V("storeId")};
            if(Array.Exists(ids,id=>!System.Text.RegularExpressions.Regex.IsMatch(id.Trim(),"^[A-Za-z0-9_-]{1,64}$")||id.Trim()=="demo")){
                status.Text=SetupMessages.Explain("INVALID_ID",language.SelectedIndex==1);values["storeId"].Focus();return;
            }
            if(component=="local"&&String.IsNullOrWhiteSpace(V("storeName"))){
                status.Text=SetupMessages.Explain("INVALID_TEXT",language.SelectedIndex==1);values["storeName"].Focus();return;
            }
        }
        Dictionary<string,object> plan;
        try{plan=component=="client"||reuseData?null:Plan();}
        catch(ArgumentException ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);return;}
        bool configuredNow=false;
        if(MessageBox.Show(destination+"\n\n"+(resume?T("Yarım kalan yapılandırma yeniden denensin mi?","Unvollständige Konfiguration erneut versuchen?"):T("Yeni kurulum başlatılsın mı?","Neue Installation starten?")),Text,MessageBoxButtons.YesNo)!=DialogResult.Yes) return;
        busy=true; install.Enabled=service.Enabled=health.Enabled=update.Enabled=rollback.Enabled=stop.Enabled=role.Enabled=language.Enabled=fields.Enabled=false;
        status.Text=T("1/3 Dosyalar ve veri tabanı hazırlanıyor…","1/3 Dateien und Datenbank werden vorbereitet…");
        try {
            await Task.Run(delegate {
                if(!resume) InstallFiles.Install(Path.Combine(root,InstallFiles.Source(component)),destination,component);
                if(component=="client")Provisioning.CreateShortcut(destination);
                else if(!reuseData)Provisioning.Create(destination,component,plan,Path.Combine(root,InstallFiles.Source(component)));
            });
            installedTarget=destination; installedRole=component;
            if(component=="client") {
                status.Text=T("Kurulum tamamlandı. Ortak masaüstündeki Şahin kısayolunu normal kullanıcı olarak açın.","Installation abgeschlossen. Sahin-Verknüpfung auf dem gemeinsamen Desktop als normaler Benutzer öffnen.");
            } else {
                configuredNow=true;
                status.Text=T("Veri tabanı hazır. Sunucu başlatılıyor…","Datenbank bereit. Server startet…");
                service.Enabled=health.Enabled=true;
            }
        } catch(Exception ex) {
            status.Text=T("Kurulum tamamlanamadı; mevcut veriler silinmedi. ","Installation nicht abgeschlossen; vorhandene Daten bleiben erhalten. ")+SetupMessages.Explain(ex.Message,language.SelectedIndex==1);
        } finally { busy=false; install.Enabled=true; role.Enabled=true; language.Enabled=true; fields.Enabled=true; RefreshFields(); }
        if(configuredNow)await ServerActionAsync(true);
    }
}
