using System;
using System.Drawing;
using System.Windows.Forms;
internal sealed class OwnerPasswordForm:Form {
    readonly TextBox actor=new TextBox(),password=new TextBox(),confirm=new TextBox();
    internal string Actor {get{return actor.Text.Trim();}}
    internal string Password {get{return password.Text;}}
    internal OwnerPasswordForm(bool de){
        Text=de?"Inhaber-PIN":"Yönetici PIN’i";Size=new Size(480,360);StartPosition=FormStartPosition.CenterParent;Font=new Font("Segoe UI",10);
        var layout=new FlowLayoutPanel{Dock=DockStyle.Fill,FlowDirection=FlowDirection.TopDown,WrapContents=false,Padding=new Padding(18)};
        actor.Text="owner";actor.Width=password.Width=confirm.Width=380;password.UseSystemPasswordChar=confirm.UseSystemPasswordChar=true;
        password.MaxLength=confirm.MaxLength=6;
        layout.Controls.Add(new Label{AutoSize=true,MaximumSize=new Size(400,0),Text=de?"Der Dienst wird kurz angehalten und aktualisiert. Betriebsdaten bleiben erhalten.":"Sunucu kısa süre durdurulur ve güncellenir. İşletme verileri korunur."});
        layout.Controls.Add(new Label{AutoSize=true,Text=de?"Benutzername":"Kullanıcı adı"});layout.Controls.Add(actor);
        layout.Controls.Add(new Label{AutoSize=true,Text=de?"Neue PIN (6 Ziffern)":"Yeni PIN (6 rakam)"});layout.Controls.Add(password);
        layout.Controls.Add(new Label{AutoSize=true,Text=de?"Wiederholen":"Tekrar"});layout.Controls.Add(confirm);
        var generate=new Button{AutoSize=true,Text=de?"PIN erzeugen":"PIN üret"};
        generate.Click+=delegate{password.Text=confirm.Text=PersonnelFields.NewPin();};
        layout.Controls.Add(generate);
        var button=new Button{AutoSize=true,Text=de?"Speichern":"Kaydet"};
        button.Click+=delegate{
            if(!System.Text.RegularExpressions.Regex.IsMatch(Actor,"^[A-Za-z0-9_-]{1,64}$")||!PersonnelFields.ValidPin(Password)||Password!=confirm.Text){MessageBox.Show(de?"Eingaben prüfen.":"Bilgileri kontrol edin.");return;}
            DialogResult=DialogResult.OK;Close();
        };
        layout.Controls.Add(button);Controls.Add(layout);AcceptButton=button;
    }
}
