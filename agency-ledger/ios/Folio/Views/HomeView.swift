import FolioKit
import SwiftUI

struct HomeView: View {
    @Environment(AppModel.self) private var model
    @State private var data: Fetched<Dashboard>?
    @State private var error: String?
    @State private var adding = false
    @State private var showReport = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let data, data.fromCache { OfflineNote(savedAt: data.savedAt) }
                    if let error { ErrorNote(message: error) }
                    if let me = model.me, let home = data?.value {
                        Text(me.company.name)
                            .font(.folio(14, .medium, model.language))
                            .foregroundStyle(Folio.muted)
                        tiles(home, me: me)
                        if me.seesFinance {
                            NavigationLink {
                                ReportsView()
                            } label: {
                                HStack {
                                    Label(model.t("Profit report"), systemImage: "chart.bar")
                                        .font(.folio(15, .semibold, model.language))
                                    Spacer()
                                    Image(systemName: "chevron.forward").imageScale(.small).foregroundStyle(Folio.muted)
                                }
                                .padding(14)
                                .background(Folio.surface, in: RoundedRectangle(cornerRadius: 14))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(Folio.border, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                        recent(home)
                    } else if error == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(40)
                    }
                }
                .padding(16)
            }
            .background(Folio.page)
            .navigationTitle(model.t("Home"))
            .navigationDestination(for: Int.self) { BookingDetailView(id: $0) }
            .toolbar {
                if model.can("bookings.write"), model.canWrite {
                    ToolbarItem(placement: .primaryAction) {
                        Button { adding = true } label: { Label(model.t("New booking"), systemImage: "plus") }
                    }
                }
            }
            .sheet(isPresented: $adding) {
                BookingFormView(editing: nil) { id in model.open(bookingId: id) }
            }
            .navigationDestination(isPresented: $showReport) { ReportsView() }
            .onAppear { if model.shot == "report" { showReport = true } }
            .refreshable { await load() }
            .task(id: model.dataVersion) { await load() }
        }
    }

    @ViewBuilder
    private func tiles(_ home: Dashboard, me: Me) -> some View {
        let base = home.baseCurrency
        let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
        LazyVGrid(columns: columns, spacing: 12) {
            if let month = home.thisMonth {
                StatTile(label: model.t("Sales this month"), value: model.money(month.salesBase, base),
                         sub: model.tp("{n} booking", "{n} bookings", home.bookingsThisMonth ?? 0))
                // The month's profit carries the screen's folded corner, as on the website.
                StatTile(label: model.t("Profit this month"), value: model.money(month.grossProfitBase, base, sign: true),
                         valueColor: month.grossProfitBase < 0 ? Folio.overdue : Folio.profit, folded: true)
                StatTile(label: model.t("Customers owe you"), value: model.money(home.receivablesBase, base), valueColor: Folio.collect)
                StatTile(label: model.t("Cash you have"), value: model.money(home.cashBase, base))
            } else {
                // Sales agents: their own day.
                StatTile(label: model.t("Your bookings today"), value: String(home.myBookingsToday), folded: true)
                StatTile(label: model.t("Money you took in today"), value: model.balances(home.myTakingsToday, empty: model.money(0, base)))
            }
        }
    }

    @ViewBuilder
    private func recent(_ home: Dashboard) -> some View {
        if !home.recentBookings.isEmpty {
            Text(model.t("Recent bookings"))
                .font(.folio(18, .bold, model.language))
                .foregroundStyle(Folio.ink)
                .padding(.top, 8)
            Card(padding: 0) {
                ForEach(home.recentBookings) { b in
                    NavigationLink(value: b.id) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: "B-\(b.number) · \(b.customerName)")
                                    .font(.folio(15, .semibold, model.language))
                                    .foregroundStyle(Folio.ink)
                                Text([model.t(Service.label(b.service)), b.description, model.date(b.date, short: true)].compactMap { $0 }.joined(separator: " · "))
                                    .font(.folio(13, .regular, model.language))
                                    .foregroundStyle(Folio.muted)
                                    .lineLimit(1)
                            }
                            Spacer()
                            Text(model.money(b.price, b.priceCurrency)).font(.amount(15))
                                .foregroundStyle(b.status == "void" ? Folio.muted : Folio.ink)
                                .strikethrough(b.status == "void")
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                    }
                    if b.id != home.recentBookings.last?.id { Divider().overlay(Folio.line) }
                }
            }
        }
    }

    private func load() async {
        do {
            data = try await model.client.dashboard()
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}
