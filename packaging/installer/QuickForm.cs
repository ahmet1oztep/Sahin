using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using System.Threading.Tasks;

internal sealed class QuickForm:Form {
    readonly string package;
    PersonnelFields personnel;
    readonly Button generate=new Button{AutoSize=true};
    readonly TextBox name=new TextBox(),actor=new TextBox(),password=new TextBox(),confirm=new TextBox();
    readonly ComboBox language=new ComboBox();
    readonly Label headline=new Label(),description=new Label(),status=new Label();
    readonly Label nameLabel=new Label(),actorLabel=new Label(),passwordLabel=new Label(),confirmLabel=new Label();
    readonly Button install=new Button(),professional=new Button(),training=new Button{AutoSize=true};
    readonly FlowLayoutPanel fields=new FlowLayoutPanel();
    readonly Button back=new Button{AutoSize=true},next=new Button{AutoSize=true};
    readonly Label progress=new Label{AutoSize=true},review=new Label{AutoSize=true,MaximumSize=new Size(465,0)};
    int stage;
    bool busy;
    string T(string a,string b){return language.SelectedIndex==1?b:a;}
    internal bool OpenQuick {get;private set;}
    internal bool Professional {get;private set;}
    internal bool Training {get;private set;}
    internal QuickForm(string package){
        this.package=package;Text="Şahin Market";StartPosition=FormStartPosition.CenterScreen;
        Size=new Size(570,550);MinimumSize=new Size(510,470);Font=new Font("Segoe UI",11);
        var layout=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,AutoScroll=true,Padding=new Padding(24)};
        language.DropDownStyle=ComboBoxStyle.DropDownList;language.Items.AddRange(new object[]{"Türkçe","Deutsch"});language.SelectedIndex=0;
        headline.AutoSize=true;headline.Font=new Font("Segoe UI",24,FontStyle.Bold);
        description.AutoSize=true;description.MaximumSize=new Size(465,0);
        status.AutoSize=true;status.MaximumSize=new Size(465,0);
        fields.AutoSize=true;fields.FlowDirection=FlowDirection.TopDown;fields.WrapContents=false;
        Add(nameLabel,name);Add(actorLabel,actor);Add(passwordLabel,password);Add(confirmLabel,confirm);
        actor.Text="";name.MaxLength=100;actor.MaxLength=100;password.MaxLength=confirm.MaxLength=6;
        generate.Click+=delegate{password.Text=confirm.Text=PersonnelFields.NewPin();};
        fields.Controls.Add(generate);
        password.UseSystemPasswordChar=confirm.UseSystemPasswordChar=true;
        install.AutoSize=professional.AutoSize=true;install.Height=40;
        layout.Controls.Add(language);layout.Controls.Add(headline);layout.Controls.Add(description);layout.Controls.Add(progress);layout.Controls.Add(fields);layout.Controls.Add(review);
        var navigation=new FlowLayoutPanel{AutoSize=true};
        navigation.Controls.Add(back);navigation.Controls.Add(next);navigation.Controls.Add(install);layout.Controls.Add(navigation);
        back.Click+=delegate{if(stage>0)stage--;Translate();};
        next.Click+=delegate{if(ValidateStage()){stage++;status.Text="";Translate();}};layout.Controls.Add(professional);layout.Controls.Add(training);layout.Controls.Add(status);
        Controls.Add(layout);AcceptButton=install;
        language.SelectedIndexChanged+=delegate{Translate();};
        training.Click+=delegate{if(!busy){Training=true;Close();}};
        professional.Click+=delegate{Professional=true;Close();};
        install.Click+=async delegate{await Install();};
        FormClosing+=delegate(object sender,FormClosingEventArgs e){if(busy)e.Cancel=true;};
        Translate();
    }
    void Add(Label label,TextBox box){label.AutoSize=true;box.Width=350;fields.Controls.Add(label);fields.Controls.Add(box);}
    void Translate(){
        bool existing=QuickInstall.Configured(QuickInstall.Root),professionalExists=QuickInstall.ProfessionalExists();
        headline.Text=T("Şahin'e hoş geldiniz","Willkommen bei Sahin");
        description.Text=professionalExists?T("Mevcut market sunucunuz korunuyor. Yönetici kurulumu ile güncelleyebilir veya mevcut personel uygulamasını açabilirsiniz.","Ihr bestehender Filialserver bleibt erhalten. Über die professionelle Einrichtung aktualisieren oder den vorhandenen Arbeitsplatz öffnen."):existing?T("Marketiniz hazır. Yeni paket varsa veriler korunarak güncellenir.","Ihre Filiale ist bereit. Neue Pakete aktualisieren die Anwendung ohne Datenverlust."):T("Marketinizi kurun. Windows yönetici izni gerekmez.","Filiale einrichten. Keine Windows-Administratorrechte erforderlich.");
        nameLabel.Text=T("Market ve şube adı","Markt- und Filialname");actorLabel.Text=T("Yöneticinin adı","Name der Leitung");
        passwordLabel.Text=T("PIN (6 rakam)","PIN (6 Ziffern)");confirmLabel.Text=T("PIN tekrar","PIN wiederholen");
        generate.Text=T("PIN üret","PIN erzeugen");
        if(personnel==null){personnel=new PersonnelFields(language.SelectedIndex==1);fields.Controls.Add(personnel);}
        bool wizard=!existing&&!professionalExists;
        progress.Visible=wizard;
        progress.Text=(stage+1)+" / 4   "+new[]{
            T("Market ve şube","Markt und Filiale"),T("Yönetici","Leitung"),
            T("Personel","Personal"),T("Kontrol ve başlat","Prüfen und starten")}[stage];
        if(wizard)description.Text=new[]{
            T("Bu bilgisayarda çalışacak marketin adını girin.","Geben Sie den Namen der Filiale auf diesem Computer ein."),
            T("Girişte kullanacağınız adı ve altı haneli PIN’i belirleyin.","Legen Sie Ihren Anmeldenamen und die sechsstellige PIN fest."),
            T("Giriş yetkisi verilecek personeli ekleyin. Listeyi boş bırakabilirsiniz.","Fügen Sie Personal mit Zugang hinzu. Die Liste darf leer bleiben."),
            T("Kurulum dosyaları ve yerel bağlantı kontrol edilir. İlk girişten sonra Tanımlar ekranından stok aktarabilirsiniz.","Installationsdateien und lokale Verbindung werden geprüft. Nach der Anmeldung können Sie unter Stammdaten Bestand importieren.")}[stage];
        fields.Visible=wizard&&stage<3;
        nameLabel.Visible=name.Visible=stage==0;
        actorLabel.Visible=actor.Visible=passwordLabel.Visible=password.Visible=confirmLabel.Visible=confirm.Visible=generate.Visible=stage==1;
        personnel.Visible=stage==2;
        review.Visible=wizard&&stage==3;
        review.Text=T("Market","Filiale")+": "+name.Text.Trim()+Environment.NewLine+T("Yönetici","Leitung")+": "+actor.Text.Trim();
        back.Text=T("Geri","Zurück");next.Text=T("İleri","Weiter");
        back.Visible=wizard&&stage>0;next.Visible=wizard&&stage<3;
        install.Visible=!wizard||stage==3;
        AcceptButton=wizard&&stage<3?next:install;
        install.Text=professionalExists?T("Mevcut kurulumu aç","Bestehende Installation öffnen"):existing?T("Güncelle ve aç","Aktualisieren und öffnen"):T("Kur ve başlat","Installieren und starten");
        training.Text=T("Deneme marketini aç","Schulungsfiliale öffnen");
        professional.Text=T("Profesyonel sunucu / mevcut kurulumu güncelle","Professioneller Server / Installation aktualisieren");
    }
    bool ValidateStage(){
        if(stage==0&&String.IsNullOrWhiteSpace(name.Text)){
            status.Text=T("Market adını girin.","Geben Sie den Filialnamen ein.");return false;
        }
        if(stage==1&&(String.IsNullOrWhiteSpace(actor.Text)||actor.Text.Contains(":")||!PersonnelFields.ValidPin(password.Text)||password.Text!=confirm.Text)){
            status.Text=T("Yönetici adını ve eşleşen altı haneli PIN’i girin.","Geben Sie Namen und übereinstimmende sechsstellige PIN ein.");return false;
        }
        if(stage==2){
            try{personnel.ReadPlan();}
            catch(ArgumentException ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);return false;}
        }
        return true;
    }
    async Task Install(){
        if(busy)return;
        if(QuickInstall.ProfessionalExists()){try{QuickInstall.OpenProfessionalClient(package);Close();}catch(Exception ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);}return;}
        bool existing=QuickInstall.Configured(QuickInstall.Root);
        string n=name.Text.Trim(),a=actor.Text.Trim(),p=password.Text;
        if(!existing){
            if(n.Length==0||a.Length==0||a.Contains(":")){
                status.Text=T("Market adı ve kullanıcı adını kontrol edin.","Filialname und Benutzername prüfen.");return;}
            if(!PersonnelFields.ValidPin(p)||p!=confirm.Text){
                status.Text=T("Eşleşen altı haneli PIN girin.","Übereinstimmende sechsstellige PIN eingeben.");return;}
        }
        object[] roster;
        try{roster=existing?null:personnel.ReadPlan();}
        catch(ArgumentException ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);return;}
        busy=true;install.Enabled=professional.Enabled=fields.Enabled=language.Enabled=false;
        status.Text=T("Market hazırlanıyor…","Filiale wird vorbereitet…");
        try{
            await Task.Run(delegate{QuickInstall.Prepare(package,QuickInstall.Root,n,a,p,personnel:roster);});
            QuickInstall.Shortcut(QuickInstall.Root);
            password.Clear();confirm.Clear();OpenQuick=true;
        }catch(Exception ex){status.Text=SetupMessages.Explain(ex.Message,language.SelectedIndex==1);}
        finally{busy=false;install.Enabled=professional.Enabled=fields.Enabled=language.Enabled=true;}
        if(OpenQuick)Close();
    }
}
