import FolioKit
import SwiftUI

/// Customers, and (for owners and accountants) suppliers: who owes what.
struct PeopleView: View {
    @Environment(AppModel.self) private var model
    @State private var kind = "customer"
    @State private var search = ""
    @State private var data: Fetched<[Party]>?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                if model.can("finance.view") {
                    Picker("", selection: $kind) {
                        Text(model.t("Customers")).tag("customer")
                        Text(model.t("Suppliers")).tag("supplier")
                    }
                    .pickerStyle(.segmented)
                    .listRowSeparator(.hidden)
                }
                if let data, data.fromCache { OfflineNote(savedAt: data.savedAt).listRowSeparator(.hidden) }
                if let error { ErrorNote(message: error).listRowSeparator(.hidden) }
                ForEach(data?.value ?? []) { p in
                    NavigationLink(value: p.id) { PartyRow(party: p) }
                }
            }
            .listStyle(.plain)
            .navigationTitle(model.t(kind == "customer" ? "Customers" : "Suppliers"))
            .navigationDestination(for: Int.self) { PartyDetailView(id: $0) }
            .searchable(text: $search, prompt: model.t(kind == "customer" ? "Search customers…" : "Search suppliers…"))
            .refreshable { await load() }
            .task(id: "\(kind)|\(search)|\(model.dataVersion)") {
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled else { return }
                await load()
            }
        }
    }

    private func load() async {
        do {
            data = try await model.client.parties(kind: kind, search: search)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct PartyRow: View {
    @Environment(AppModel.self) private var model
    let party: Party

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(party.name).font(.folio(15, .semibold, model.language)).foregroundStyle(Folio.ink)
                if let phone = party.phone {
                    Text(phone).font(.folio(13)).foregroundStyle(Folio.muted).environment(\.layoutDirection, .leftToRight)
                }
            }
            Spacer()
            BalanceBadge(kind: party.kind, balances: party.balances)
        }
        .padding(.vertical, 2)
    }
}

/// What someone owes, or is owed, as a word and a colour.
struct BalanceBadge: View {
    @Environment(AppModel.self) private var model
    let kind: String
    let balances: Balances

    var body: some View {
        let owing = balances.filter { $0.value > 0 }
        let credit = balances.filter { $0.value < 0 }
        if !owing.isEmpty {
            VStack(alignment: .trailing, spacing: 2) {
                Text(model.balances(owing)).font(.amount(14)).foregroundStyle(Folio.collect)
                StatusBadge(text: model.t(kind == "customer" ? "Owes you" : "You owe them"), tone: .collect)
            }
        } else if !credit.isEmpty {
            VStack(alignment: .trailing, spacing: 2) {
                Text(model.balances(credit.mapValues { -$0 })).font(.amount(14)).foregroundStyle(Folio.ink)
                StatusBadge(text: model.t(kind == "customer" ? "Paid in advance" : "They owe you"), tone: .neutral)
            }
        } else {
            StatusBadge(text: model.t("Settled"), tone: .neutral)
        }
    }
}

/// One customer or supplier: what they owe, their statement, and getting paid or paying.
struct PartyDetailView: View {
    enum Sheet: Identifiable {
        case pay, booking
        var id: Self { self }
    }

    @Environment(AppModel.self) private var model
    let id: Int
    @State private var data: Fetched<PartyDetail>?
    @State private var error: String?
    @State private var sheet: Sheet?
    @State private var period: ReportPeriod = .thisYear

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let data, data.fromCache { OfflineNote(savedAt: data.savedAt) }
                if let error { ErrorNote(message: error) }
                if let p = data?.value { content(p) } else if error == nil { ProgressView().frame(maxWidth: .infinity).padding(40) }
            }
            .padding(16)
        }
        .background(Folio.page)
        .navigationTitle(data?.value.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $sheet) { which in
            if let p = data?.value {
                switch which {
                case .pay:
                    PaymentView(kind: p.kind == "customer" ? .customerPaid : .paySupplier,
                                preset: .init(party: PartyRef(id: p.id, name: p.name)))
                case .booking:
                    BookingFormView(editing: nil, customer: PartyRef(id: p.id, name: p.name)) { id in model.open(bookingId: id) }
                }
            }
        }
        .refreshable { await load() }
        .task(id: model.dataVersion) { await load() }
    }

    @ViewBuilder
    private func content(_ p: PartyDetail) -> some View {
        let customer = p.kind == "customer"
        Card {
            HStack {
                Text(model.t(customer ? "They owe you" : "You owe them"))
                    .font(.folio(14, .medium, model.language)).foregroundStyle(Folio.muted)
                Spacer()
                BalanceBadge(kind: p.kind, balances: p.balances)
            }
            if let phone = p.phone, !phone.isEmpty {
                let digits = phone.filter { $0.isNumber || $0 == "+" }
                HStack(spacing: 16) {
                    Text(phone).font(.folio(15, .medium)).environment(\.layoutDirection, .leftToRight)
                    Spacer()
                    if let tel = URL(string: "tel:\(digits)") {
                        Link(destination: tel) { Image(systemName: "phone.fill") }
                            .accessibilityLabel(model.t("Call"))
                    }
                    if let wa = URL(string: "https://wa.me/\(whatsAppNumber(digits))") {
                        Link(destination: wa) { Image(systemName: "message.fill") }
                            .accessibilityLabel("WhatsApp")
                    }
                }
            }
            DetailRow(label: model.t("Bookings"), value: String(p.bookings))
            if let last = p.lastBooking { DetailRow(label: model.t("Last booking"), value: model.date(last)) }
            if let notes = p.notes, !notes.isEmpty { DetailRow(label: model.t("Notes"), value: notes) }
        }

        if model.canWrite {
            HStack(spacing: 10) {
                if customer, model.can("receipts.write") {
                    Button(model.t("Customer paid")) { sheet = .pay }.buttonStyle(FolioButtonStyle())
                }
                if !customer, model.can("cash.write") {
                    Button(model.t("Pay a supplier")) { sheet = .pay }.buttonStyle(FolioButtonStyle())
                }
                if customer, model.can("bookings.write") {
                    Button(model.t("New booking")) { sheet = .booking }
                        .font(.folio(15, .semibold, model.language))
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .overlay(Capsule().stroke(Folio.action, lineWidth: 1.5))
                }
            }
        }

        // The statement: everything with them, with running balances, to send them as a PDF.
        if customer || model.can("finance.view") {
            Text(model.t("Statement")).font(.folio(17, .bold, model.language)).foregroundStyle(Folio.ink).padding(.top, 6)
            Card {
                Picker(model.t("Period"), selection: $period) {
                    ForEach(ReportPeriod.allCases, id: \.self) { Text(model.t($0.label)).tag($0) }
                }
                if let me = model.me {
                    ShareDocumentButton(title: model.t("Share statement"), systemImage: "doc.text") {
                        let (from, to) = period.range(today: me.today)
                        let statement = try await model.client.statement(partyId: p.id, from: from, to: to).value
                        return Documents.statement(statement, company: me.company, model.localizer)
                    }
                    .font(.folio(15, .semibold, model.language))
                }
            }
        }
    }

    /// wa.me wants the number with the country code and no leading zeros: 0750… → 964750….
    private func whatsAppNumber(_ digits: String) -> String {
        var n = digits.replacingOccurrences(of: "+", with: "")
        if n.hasPrefix("00") { n.removeFirst(2) } else if n.hasPrefix("0") { n = "964" + n.dropFirst() }
        return n
    }

    private func load() async {
        do {
            data = try await model.client.party(id)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}
