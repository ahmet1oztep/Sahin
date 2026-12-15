using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Windows.Forms;

internal sealed class PersonnelFields : FlowLayoutPanel {
    readonly DataGridView grid = new DataGridView { Width = 425, Height = 125, AllowUserToAddRows = true, AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill };
    readonly string[] roles = {"warehouse", "cashier", "manager", "auditor"};
    internal static bool ValidPin(string value) { return Regex.IsMatch(value ?? "", @"\A[0-9]{6}\z"); }
    internal static string NewPin() {
        using(var rng = RandomNumberGenerator.Create()) {
            var bytes = new byte[4];
            uint value;
            do { rng.GetBytes(bytes); value = BitConverter.ToUInt32(bytes, 0); } while(value >= 4294000000U);
            return (value % 1000000).ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
        }
    }

    internal PersonnelFields(bool de) {
        FlowDirection = FlowDirection.TopDown; WrapContents = false; AutoSize = true;
        grid.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = de ? "Name" : "Ad", MaxInputLength = 100 });
        var role = new DataGridViewComboBoxColumn { HeaderText = de ? "Rolle" : "Görev" };
        string[] labels = de ? new[]{"Lager","Kasse","Leitung","Prüfung"} : new[]{"Depo","Kasiyer","Müdür","Denetçi"};
        role.DataSource = roles.Select((value, index) => new {Value=value, Label=labels[index]}).ToList();
        role.ValueMember="Value"; role.DisplayMember="Label";
        grid.Columns.Add(role);
        grid.Columns.Add(new DataGridViewTextBoxColumn { HeaderText = "PIN", MaxInputLength = 6 });
        Controls.Add(new Label {AutoSize=true, Text=de ? "Personal (optional)" : "Personel (isteğe bağlı)"});
        Controls.Add(grid);
        var buttons = new FlowLayoutPanel {AutoSize=true};
        var generate = new Button {AutoSize=true, Text=de ? "PIN für Zeile erzeugen" : "Satır için PIN üret"};
        var remove = new Button {AutoSize=true, Text=de ? "Zeile entfernen" : "Satırı kaldır"};
        generate.Click += delegate {grid.EndEdit();var row=grid.CurrentRow;if(row!=null&&!row.IsNewRow)row.Cells[2].Value=NewPin();};
        remove.Click += delegate {grid.EndEdit();var row=grid.CurrentRow;if(row!=null&&!row.IsNewRow)grid.Rows.Remove(row);};
        buttons.Controls.Add(generate);buttons.Controls.Add(remove);Controls.Add(buttons);
    }

    internal object[] ReadPlan() {
        grid.EndEdit();
        var rows=new List<object>();
        foreach(DataGridViewRow row in grid.Rows) {
            if(row.IsNewRow)continue;
            string name=Convert.ToString(row.Cells[0].Value).Trim();
            string role=Convert.ToString(row.Cells[1].Value);
            string pin=Convert.ToString(row.Cells[2].Value);
            if(name.Length==0&&role.Length==0&&pin.Length==0)continue;
            if(name.Length==0||!roles.Contains(role)||!ValidPin(pin))throw new ArgumentException("INVALID_STAFF");
            rows.Add(new {name,role,pin});
        }
        if(rows.Count>100)throw new ArgumentException("INVALID_STAFF");
        return rows.ToArray();
    }
}
