// Presentation-only triage of existing manager decisions.
// The ordering expresses operational safety and urgency, not a financial forecast.
export function priorityQueue(d, permission) {
  const result = [];
  const add = (key, screen, count, severity) => result.push({ key, screen, count, severity });
  const can = permission;
  const tasks = kinds => d.tasks.filter(task => kinds.includes(task.kind)).length;
  const campaigns = status => d.campaigns.find(c => c.status === status)?.n ?? 0;

  if (!d.ready && can("analytics.read")) {
    add("pos", "posStatus", d.pendingPosReviews || null, "critical");
  }
  const safety = tasks(["review_hold", "date_review"]);
  if (safety && can("task.read")) add("safety", "tasks", safety, "critical");
  if (d.counts.length && can("stock.adjust")) {
    add("count", "counts", d.counts.length, "review");
  }
  // Do not suggest publication as the next action when the stock feed is unreliable.
  if (d.ready) {
    const pending = campaigns("pending"), approved = campaigns("approved");
    if (pending && can("campaign.approve")) add("approve", "campaigns", pending, "review");
    if (approved && can("campaign.publish")) add("confirm", "campaigns", approved, "review");
  }
  const receipts = tasks(["receipt_review", "receipt_close", "shortage_followup"]);
  if (receipts && can("stock.receive")) add("receipt", "receipts", receipts, "review");
  const shelf = tasks(["putaway", "replenish"]);
  if (shelf && can("task.read")) add("shelf", "tasks", shelf, "routine");
  return result;
}

export function renderPriorityQueue(d, { t, permission, url }) {
  const queue = priorityQueue(d, permission);
  const labels = {
    pos: t("Kasa kayıtlarını doğrula", "Kassenbelege abgleichen"),
    safety: t("Bloke ve tarih kontrollerini yap", "Sperren und Datumsprüfungen bearbeiten"),
    count: t("Sayım farklarına karar ver", "Zähldifferenzen bearbeiten"),
    approve: t("İndirim önerilerini incele", "Aktionsvorschläge prüfen"),
    confirm: t("Uygulanan kasa fiyatlarını teyit et", "Aktive Kassenpreise bestätigen"),
    receipt: t("Bekleyen mal kabulünü incele", "Offene Wareneingänge prüfen"),
    shelf: t("Raf ve yerleştirme görevlerini kontrol et", "Regal- und Einräumaufgaben prüfen")
  };
  if (!queue.length) {
    return '<p class="muted">'+t("Yetkiniz kapsamındaki öncelikli işlem kaydı bulunmadı. Bu, fiziksel stok kontrolünün yerine geçmez.","Keine vorrangigen Vorgänge im eigenen Berechtigungsbereich. Dies ersetzt keine physische Bestandsprüfung.")+'</p>';
  }
  return '<ol class="priority-queue" aria-label="'+t("Öncelikli işlemler","Vorrangige Vorgänge")+'">'+queue.map(item =>
    '<li class="priority-'+item.severity+'"><div><b>'+labels[item.key]+'</b>'+
    (item.count===null?'':'<small>'+item.count+' '+t("bekleyen kayıt / görev","offene Einträge / Aufgaben")+'</small>')+
    '</div><a class="decision-link" href="'+url(item.screen)+'">'+t("Aç","Öffnen")+'</a></li>'
  ).join("")+'</ol>';
}
