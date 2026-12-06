import FolioKit
import SwiftUI

/// The profit report, as on the website's Reports page: sales, what they cost,
/// office expenses and profit for a period, then each service's share.
/// In the base currency, each amount at the rate of its own day.
struct ReportsView: View {
    @Environment(AppModel.self) private var model
    @State private var period: ReportPeriod = .thisMonth
    @State private var profit: Fetched<ProfitReport>?
    @State private var sales: Fetched<SalesReport>?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Picker(model.t("Period"), selection: $period) {
                    ForEach(ReportPeriod.allCases, id: \.self) { Text(model.t($0.label)).tag($0) }
                }
                .pickerStyle(.segmented)
                if let profit, profit.fromCache { OfflineNote(savedAt: profit.savedAt) }
                if let error { ErrorNote(message: error) }
                if let d = profit?.value { summary(d) } else if error == nil { ProgressView().frame(maxWidth: .infinity).padding(40) }
                if let s = sales?.value { byService(s) }
            }
            .padding(16)
        }
        .background(Folio.page)
        .navigationTitle(model.t("Profit"))
        .refreshable { await load() }
        .task(id: "\(period.rawValue)|\(model.dataVersion)") { await load() }
        // Screenshots: a whole month.
        .onAppear { if model.shot == "report" { period = .lastMonth } }
    }

    @ViewBuilder
    private func summary(_ d: ProfitReport) -> some View {
        let cur = d.baseCurrency
        Card {
            Text(verbatim: "\(model.date(d.from)) – \(model.date(d.to))").font(.folio(13, .medium, model.language)).foregroundStyle(Folio.muted)
            DetailRow(label: model.t("Sales"), value: model.money(d.income.total.base, cur))
            DetailRow(label: model.t("What you paid suppliers for them"), value: "−" + model.money(d.cost.total.base, cur))
            DetailRow(label: model.t("Profit on sales"), value: model.money(d.grossProfit.base, cur, sign: true), valueColor: tone(d.grossProfit.base))
            if d.refundsKept != 0 {
                DetailRow(label: model.t(d.refundsKept > 0 ? "Includes what you kept from refunds" : "Includes what refunds cost you"),
                          value: model.money(abs(d.refundsKept), cur), valueColor: Folio.muted)
            }
            Divider().overlay(Folio.line)
            DetailRow(label: model.t("Office expenses"), value: "−" + model.money(d.expenses.total.base, cur))
            ForEach(d.expenses.rows) { r in
                DetailRow(label: "   " + model.accountName(r.name), value: model.money(r.base, cur), valueColor: Folio.muted)
            }
            if d.exchangeResult != 0 {
                DetailRow(label: model.t(d.exchangeResult > 0 ? "Gained on exchange rates" : "Lost on exchange rates"),
                          value: model.money(d.exchangeResult, cur, sign: true))
            }
            Divider().overlay(Folio.line)
            HStack {
                Text(model.t("Profit")).font(.folio(17, .bold, model.language))
                Spacer()
                Text(model.money(d.netProfit, cur, sign: true)).font(.amount(22, .bold)).foregroundStyle(tone(d.netProfit))
            }
            Text(model.t("Dinar and other amounts are counted in {currency} at the rate on the day of each sale or payment.", ["currency": cur.rawValue]))
                .font(.folio(11, .regular, model.language))
                .foregroundStyle(Folio.muted)
        }
        // The report's one folded corner.
        .overlay(alignment: model.language.isRightToLeft ? .topLeading : .topTrailing) { FoldedCorner() }
    }

    @ViewBuilder
    private func byService(_ s: SalesReport) -> some View {
        Text(model.t("By service")).font(.folio(17, .bold, model.language)).foregroundStyle(Folio.ink).padding(.top, 4)
        Card {
            if s.rows.isEmpty {
                Text(model.t("No bookings in this period")).foregroundStyle(Folio.muted)
            }
            ForEach(s.rows) { r in
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.t(Service.label(r.label))).font(.folio(15, .semibold, model.language))
                        Text(model.tp("{n} booking", "{n} bookings", r.bookings)).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(model.money(r.salesBase, s.baseCurrency)).font(.amount(14))
                        Text(model.money(r.profitBase, s.baseCurrency, sign: true)).font(.amount(13)).foregroundStyle(tone(r.profitBase))
                    }
                }
                .padding(.vertical, 3)
            }
        }
    }

    private func tone(_ v: Int) -> Color { v < 0 ? Folio.overdue : v > 0 ? Folio.profit : Folio.ink }

    private func load() async {
        guard let me = model.me else { return }
        let (from, to) = period.range(today: me.today)
        let client = model.client
        do {
            async let p = client.profitReport(from: from, to: to)
            async let s = client.salesByService(from: from, to: to)
            (profit, sales) = try await (p, s)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}
