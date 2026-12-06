import FolioKit
import SwiftUI

struct BookingsView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var data: Fetched<BookingList>?
    @State private var error: String?
    @State private var adding = false

    var body: some View {
        @Bindable var model = model
        NavigationStack(path: $model.bookingsPath) {
            List {
                if let data, data.fromCache {
                    OfflineNote(savedAt: data.savedAt).listRowSeparator(.hidden)
                }
                if let error {
                    ErrorNote(message: error).listRowSeparator(.hidden)
                }
                ForEach(data?.value.rows ?? []) { b in
                    NavigationLink(value: b.id) { BookingRowView(booking: b) }
                }
                if let data, data.value.rows.isEmpty {
                    Text(model.t(search.isEmpty ? "No bookings yet" : "No bookings match"))
                        .font(.folio(15, .regular, model.language))
                        .foregroundStyle(Folio.muted)
                }
            }
            .listStyle(.plain)
            .navigationTitle(model.t("Bookings"))
            .navigationDestination(for: Int.self) { BookingDetailView(id: $0) }
            .searchable(text: $search, prompt: model.t("Passenger, PNR, ticket number, customer or B-number"))
            .refreshable { await load() }
            .toolbar {
                if model.can("bookings.write"), model.canWrite {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            adding = true
                        } label: {
                            Label(model.t("New booking"), systemImage: "plus")
                        }
                    }
                }
            }
            .sheet(isPresented: $adding) {
                BookingFormView(editing: nil) { id in model.bookingsPath.append(id) }
            }
            .onAppear { if model.shot == "newbooking" { adding = true } }
            // Reload when the search changes (after a short pause) or the books change anywhere.
            .task(id: "\(search)|\(model.dataVersion)") {
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled else { return }
                await load()
            }
        }
    }

    private func load() async {
        do {
            data = try await model.client.bookings(search: search)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct BookingRowView: View {
    @Environment(AppModel.self) private var model
    let booking: BookingRow

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text("\(booking.ref) · \(booking.customerName)")
                        .font(.folio(15, .semibold, model.language))
                        .foregroundStyle(Folio.ink)
                    if booking.isVoid { StatusBadge(text: model.t("Deleted"), tone: .overdue) }
                }
                Text([model.t(Service.label(booking.service)), booking.description, model.date(booking.date, short: true)].compactMap { $0 }.joined(separator: " · "))
                    .font(.folio(13, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                    .lineLimit(2)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 3) {
                Text(model.money(booking.price - booking.refundedPrice, booking.priceCurrency))
                    .font(.amount(15))
                    .foregroundStyle(Folio.ink)
                if let profit = booking.profitBase, let base = model.me?.company.baseCurrency, !booking.isVoid {
                    Text(model.money(profit, base, sign: true))
                        .font(.amount(12, .medium))
                        .foregroundStyle(profit < 0 ? Folio.overdue : Folio.profit)
                }
            }
        }
        .padding(.vertical, 4)
    }
}

struct BookingDetailView: View {
    enum Sheet: Identifiable {
        case pay, refund, edit
        var id: Self { self }
    }

    @Environment(AppModel.self) private var model
    let id: Int
    @State private var data: Fetched<BookingDetail>?
    @State private var error: String?
    @State private var sheet: Sheet?
    @State private var deleting = false
    @State private var deleteReason = ""
    @State private var shotShown = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let data, data.fromCache { OfflineNote(savedAt: data.savedAt) }
                if let error { ErrorNote(message: error) }
                if let detail = data?.value { content(detail) } else if error == nil { ProgressView().frame(maxWidth: .infinity).padding(40) }
            }
            .padding(16)
        }
        .background(Folio.page)
        .navigationTitle(data.map { "B-\($0.value.booking.number)" } ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let detail = data?.value { actions(detail) }
        }
        .sheet(item: $sheet) { which in
            if let detail = data?.value {
                switch which {
                case .pay:
                    PaymentView(kind: .customerPaid, preset: .init(
                        party: PartyRef(id: detail.customer.id, name: detail.customer.name),
                        booking: (detail.booking.id, detail.booking.ref, detail.left),
                        currency: detail.booking.priceCurrency,
                        rates: detail.booking.rates))
                case .refund:
                    RefundView(detail: detail)
                case .edit:
                    BookingFormView(editing: detail) { _ in }
                }
            }
        }
        .alert(model.t("Delete {what}?", ["what": data.map { "B-\($0.value.booking.number)" } ?? ""]), isPresented: $deleting) {
            TextField(model.t("e.g. entered twice"), text: $deleteReason)
            Button(model.t("Delete"), role: .destructive) { Task { await delete() } }
            Button(model.t("Cancel"), role: .cancel) {}
        } message: {
            Text(model.t("Use this for something entered by mistake. It comes out of every balance and report. A crossed-out copy stays in the history, so nothing disappears without a trace."))
        }
        .refreshable { await load() }
        .task(id: model.dataVersion) {
            await load()
            // Screenshots: "Customer paid", open.
            if model.shot == "pay", !shotShown, data != nil {
                shotShown = true
                sheet = .pay
            }
        }
    }

    @ToolbarContentBuilder
    private func actions(_ d: BookingDetail) -> some ToolbarContent {
        let active = d.booking.isActive && model.canWrite
        if active, model.can("receipts.write"), d.left > 0 {
            ToolbarItem(placement: .primaryAction) {
                Button(model.t("Customer paid")) { sheet = .pay }
            }
        }
        ToolbarItem(placement: .secondaryAction) {
            if let me = model.me {
                ShareDocumentButton(title: model.t("Invoice"), systemImage: "doc.text") {
                    Documents.invoice(d, company: me.company, model.localizer)
                }
            }
        }
        if active, model.can("bookings.refund") {
            ToolbarItem(placement: .secondaryAction) {
                Button { sheet = .refund } label: { Label(model.t("Refund"), systemImage: "arrow.uturn.backward") }
            }
        }
        // A refunded booking is changed with refunds, not edits.
        if active, model.can("bookings.manage"), d.booking.refundedPrice == 0, (d.booking.refundedCost ?? 0) == 0 {
            ToolbarItem(placement: .secondaryAction) {
                Button { sheet = .edit } label: { Label(model.t("Edit"), systemImage: "pencil") }
            }
        }
        if active, model.can("bookings.manage") {
            ToolbarItem(placement: .secondaryAction) {
                Button(role: .destructive) {
                    deleteReason = ""
                    deleting = true
                } label: { Label(model.t("Delete"), systemImage: "trash") }
            }
        }
    }

    @ViewBuilder
    private func content(_ d: BookingDetail) -> some View {
        let b = d.booking
        HStack {
            Text(model.t(Service.label(b.service)))
                .font(.folio(22, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Spacer()
            if !b.isActive {
                StatusBadge(text: model.t("Deleted"), tone: .overdue)
            } else if d.due <= 0 {
                EmptyView()
            } else if d.received >= d.due {
                StatusBadge(text: model.t("Paid"), tone: .paid)
            } else if d.received > 0 {
                StatusBadge(text: model.t("Part paid · {amount} left", ["amount": model.money(d.left, b.priceCurrency)]), tone: .collect)
            } else {
                StatusBadge(text: model.t("Not paid yet"), tone: .collect)
            }
        }
        if !b.isActive, let reason = b.voidReason { ErrorNote(message: model.t("Deleted: {reason}", ["reason": reason])) }
        Card {
            DetailRow(label: model.t("Customer"), value: d.customer.name)
            if let phone = d.customer.phone { DetailRow(label: model.t("Phone"), value: phone) }
            if let description = b.description, !description.isEmpty { DetailRow(label: model.t("Description"), value: description) }
            if let passengers = b.passengers, !passengers.isEmpty { DetailRow(label: model.t("Passengers"), value: passengers) }
            if let reference = b.reference, !reference.isEmpty { DetailRow(label: model.t("Reference"), value: reference) }
            if let travel = b.travelDate {
                DetailRow(label: model.t("Travel"), value: model.date(travel) + (b.returnDate.map { " – \(model.date($0))" } ?? ""))
            }
            if let supplier = d.supplier { DetailRow(label: model.t("Bought from"), value: supplier.name) }
            if let agent = d.agent { DetailRow(label: model.t("Sales agent"), value: agent.name) }
            DetailRow(label: model.t("Date"), value: model.date(b.date))
            if let notes = b.notes, !notes.isEmpty { DetailRow(label: model.t("Notes"), value: notes) }
        }
        Card {
            DetailRow(label: model.t("Customer pays"), value: model.money(b.price, b.priceCurrency))
            if b.refundedPrice > 0 { DetailRow(label: model.t("Refunded to customer"), value: model.money(-b.refundedPrice, b.priceCurrency)) }
            DetailRow(label: model.t("Paid so far"), value: model.money(d.received, b.priceCurrency))
            if d.left > 0, b.isActive { DetailRow(label: model.t("Left to pay"), value: model.money(d.left, b.priceCurrency), valueColor: Folio.collect) }
            // Cost and profit: owners and accountants only (the server leaves them out for agents).
            if let cost = b.cost {
                Divider().overlay(Folio.line)
                DetailRow(label: model.t("You pay the supplier"), value: model.money(cost, b.costCurrency))
                if let back = b.refundedCost, back > 0 { DetailRow(label: model.t("Supplier gave back"), value: model.money(-back, b.costCurrency)) }
            }
            if let profit = b.profitBase, let base = model.me?.company.baseCurrency {
                DetailRow(label: model.t("Your profit"), value: model.money(profit, base, sign: true), valueColor: profit < 0 ? Folio.overdue : Folio.profit)
            }
            if let rates = b.rates, !rates.isEmpty {
                Text(model.t("Exchange rate for this sale:") + " " + rates.sorted { $0.key < $1.key }
                    .map { Exchange.usdRate(Currency($0.key), $0.value, language: model.language) }.joined(separator: " · "))
                    .font(.folio(12, .regular, model.language))
                    .foregroundStyle(Folio.muted)
            }
        }
        if !d.refunds.isEmpty {
            Text(model.t("Refunds"))
                .font(.folio(17, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Card {
                ForEach(d.refunds) { r in
                    DetailRow(label: [model.date(r.date, short: true), r.note].compactMap { $0 }.joined(separator: " · "),
                              value: model.money(r.customerAmount, b.priceCurrency))
                }
            }
        }
        if !d.vouchers.isEmpty {
            Text(model.t("Payments for this booking"))
                .font(.folio(17, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Card {
                ForEach(d.vouchers) { v in
                    DetailRow(label: "\(v.ref) · \(model.date(v.date, short: true)) · \(model.accountName(v.accountName))",
                              value: model.money(v.amount, v.currency),
                              valueColor: v.status == "void" ? Folio.muted : Folio.ink)
                }
            }
        }
    }

    private func load() async {
        do {
            data = try await model.client.booking(id)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }

    private func delete() async {
        let reason = deleteReason.trimmingCharacters(in: .whitespaces)
        guard !reason.isEmpty else {
            error = model.t("Why are you deleting it?")
            return
        }
        do {
            try await model.client.deleteBooking(id, reason: reason, idempotencyKey: APIClient.newIdempotencyKey())
            model.changedHere()
        } catch {
            self.error = model.handle(error)
        }
    }
}
