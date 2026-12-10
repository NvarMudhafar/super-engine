import FolioKit
import SwiftUI

/// The day at a glance, top to bottom:
/// 1. the agency and today's date;
/// 2. the everyday actions: New booking, then Customer paid, Pay supplier and
///    Expense, each only for those whose role allows it;
/// 3. the month's figures;
/// 4. the customers who owe the most, each with a WhatsApp reminder;
/// 5. the profit report and the latest bookings.
struct HomeView: View {
    enum Sheet: Identifiable {
        case booking, customerPaid, paySupplier, expense
        var id: Self { self }
    }

    /// Opening a customer from the home screen.
    struct CustomerRoute: Hashable { let id: Int }

    @Environment(AppModel.self) private var model
    @State private var data: Fetched<Dashboard>?
    @State private var error: String?
    @State private var sheet: Sheet?
    @State private var showReport = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if let data, data.fromCache { OfflineNote(savedAt: data.savedAt) }
                    if let error { ErrorNote(message: error) }
                    if let me = model.me {
                        Text(verbatim: "\(me.company.name) · \(model.date(data?.value.today ?? me.today))")
                            .font(.folio(14, .medium, model.language))
                            .foregroundStyle(Folio.muted)
                            .padding(.top, -6)
                        if model.canWrite { actions }
                        if let home = data?.value {
                            tiles(home)
                            debtors(home)
                            if me.seesFinance { reportLink }
                            recent(home)
                        } else if error == nil {
                            skeleton
                        }
                    }
                }
                .padding(16)
            }
            .background(Folio.page)
            .navigationTitle(model.t("Home"))
            .navigationDestination(for: Int.self) { BookingDetailView(id: $0) }
            .navigationDestination(for: CustomerRoute.self) { PartyDetailView(id: $0.id) }
            .navigationDestination(isPresented: $showReport) { ReportsView() }
            .sheet(item: $sheet) { which in
                switch which {
                case .booking: BookingFormView(editing: nil) { id in model.open(bookingId: id) }
                case .customerPaid: PaymentView(kind: .customerPaid)
                case .paySupplier: PaymentView(kind: .paySupplier)
                case .expense: ExpenseView()
                }
            }
            .sensoryFeedback(.impact(weight: .light), trigger: sheet) { _, new in new != nil }
            .onAppear { if model.shot == "report" { showReport = true } }
            .refreshable { await load() }
            .task(id: model.dataVersion) { await load() }
        }
    }

    // MARK: Actions

    private struct QuickAction: Identifiable {
        let sheet: Sheet
        let title: String
        let icon: String
        var id: Sheet { sheet }
    }

    /// The money actions this person may take, in the order of a working day.
    private var moneyActions: [QuickAction] {
        var list: [QuickAction] = []
        if model.can("receipts.write") { list.append(QuickAction(sheet: .customerPaid, title: "Customer paid", icon: "tray.and.arrow.down")) }
        if model.can("cash.write") {
            list.append(QuickAction(sheet: .paySupplier, title: "Pay supplier", icon: "tray.and.arrow.up"))
            list.append(QuickAction(sheet: .expense, title: "Expense", icon: "cart"))
        }
        return list
    }

    /// New booking first and large; the money actions as tiles under it.
    private var actions: some View {
        VStack(spacing: 10) {
            if model.can("bookings.write") {
                Button { sheet = .booking } label: { Label(model.t("New booking"), systemImage: "plus") }
                    .buttonStyle(FolioButtonStyle())
            }
            let money = moneyActions
            if !money.isEmpty {
                HStack(spacing: 10) {
                    ForEach(money) { action in
                        Button { sheet = action.sheet } label: { Label(model.t(action.title), systemImage: action.icon) }
                    }
                }
                .buttonStyle(ActionTileStyle(language: model.language))
            }
        }
    }

    // MARK: Figures

    @ViewBuilder
    private func tiles(_ home: Dashboard) -> some View {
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

    private var skeleton: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            ForEach(0..<4, id: \.self) { _ in SkeletonTile() }
        }
    }

    // MARK: Who owes you

    /// The customers who owe the most, with a WhatsApp reminder each.
    @ViewBuilder
    private func debtors(_ home: Dashboard) -> some View {
        if let debtors = home.topDebtors, !debtors.isEmpty {
            sectionTitle(model.t("Customers who owe you"))
            Card(padding: 0) {
                ForEach(debtors) { d in
                    HStack(spacing: 12) {
                        NavigationLink(value: CustomerRoute(id: d.id)) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(d.name)
                                    .font(.folio(15, .semibold, model.language))
                                    .foregroundStyle(Folio.ink)
                                    .lineLimit(1)
                                Text(model.balances(d.balances.filter { $0.value > 0 }))
                                    .font(.amount(14))
                                    .foregroundStyle(Folio.collect)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        WhatsAppReminder(phone: d.phone, name: d.name, owing: d.balances, style: .icon)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    if d.id != debtors.last?.id { Divider().overlay(Folio.line) }
                }
            }
        }
    }

    // MARK: Report and recent bookings

    private var reportLink: some View {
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

    @ViewBuilder
    private func recent(_ home: Dashboard) -> some View {
        if !home.recentBookings.isEmpty {
            sectionTitle(model.t("Recent bookings"))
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
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if b.id != home.recentBookings.last?.id { Divider().overlay(Folio.line) }
                }
            }
        }
    }

    private func sectionTitle(_ text: String) -> some View {
        Text(text)
            .font(.folio(18, .bold, model.language))
            .foregroundStyle(Folio.ink)
            .padding(.bottom, -8)
    }

    private func load() async {
        do {
            let fresh = try await model.client.dashboard()
            withAnimation(.smooth) { data = fresh }
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}
