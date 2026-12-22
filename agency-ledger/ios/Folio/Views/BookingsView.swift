import FolioKit
import SwiftUI

struct BookingsView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var data: Fetched<BookingList>?
    /// The search `data` answers.
    @State private var shown: String?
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
            // Reload when the search changes or the books change anywhere;
            // while typing a search, only after a short pause.
            .task(id: "\(search)|\(model.dataVersion)") {
                if !search.isEmpty {
                    try? await Task.sleep(for: .milliseconds(300))
                    guard !Task.isCancelled else { return }
                }
                await load()
            }
        }
    }

    private func load() async {
        let query = search
        // The list as it was last time, at once; then the server's.
        if shown != query, let saved = await model.client.saved({ try await $0.bookings(search: query) }) {
            data = saved
            shown = query
        }
        do {
            let fresh = try await model.client.bookings(search: query)
            withAnimation(.smooth) { data = fresh }
            shown = query
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct BookingRowView: View {
    @Environment(AppModel.self) private var model
    let booking: BookingRow

    /// "Flight", or "3 × Flight".
    private var what: String {
        let service = model.t(Service.label(booking.service))
        guard let n = booking.quantity, n > 1 else { return service }
        return "\(n) × \(service)"
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(verbatim: "\(booking.ref) · \(booking.customerName)")
                        .font(.folio(15, .semibold, model.language))
                        .foregroundStyle(Folio.ink)
                    if booking.isVoid { StatusBadge(text: model.t("Deleted"), tone: .overdue) }
                }
                Text([what, booking.description, model.date(booking.date, short: true)].compactMap { $0 }.joined(separator: " · "))
                    .font(.folio(13, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                    .lineLimit(2)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 3) {
                // A line for each currency it was sold in.
                ForEach(booking.totals, id: \.currency) { p in
                    Text(model.money(p.net, p.currency))
                        .font(.amount(15))
                        .foregroundStyle(Folio.ink)
                }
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
        case pay, refund, edit, itineraries
        var id: Self { self }
    }

    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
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
        .navigationTitle(data?.value.booking.ref ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $sheet) { which in
            if let detail = data?.value {
                switch which {
                case .pay:
                    PaymentView(kind: .customerPaid, preset: .init(
                        party: PartyRef(id: detail.customer.id, name: detail.customer.name),
                        booking: (detail.booking.id, detail.booking.ref, detail.owing.first?.left ?? 0),
                        currency: detail.owing.first?.currency ?? detail.booking.priceCurrency,
                        dues: detail.owing,
                        rates: detail.booking.rates))
                case .refund:
                    RefundView(detail: detail)
                case .edit:
                    BookingFormView(editing: detail) { _ in }
                case .itineraries:
                    ItineraryPicker(detail: detail)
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

    /// The booking's actions, on the page rather than in a menu: "Customer
    /// paid" first and large, then the rest as tiles. Delete is at the foot.
    @ViewBuilder
    private func actionBar(_ d: BookingDetail) -> some View {
        let active = d.booking.isActive && model.canWrite
        let canPay = active && model.can("receipts.write") && !d.owing.isEmpty
        // Several items: edited and refunded item by item on the website.
        let canRefund = active && model.can("bookings.refund") && !d.hasSeveralItems
        // A refunded booking is changed with refunds, not edits.
        let canEdit = active && model.can("bookings.manage") && d.refunds.isEmpty
        VStack(spacing: 10) {
            if canPay {
                Button { sheet = .pay } label: { Label(model.t("Customer paid"), systemImage: "banknote") }
                    .buttonStyle(FolioButtonStyle())
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                if let me = model.me {
                    ShareDocumentButton(title: model.t("Invoice"), systemImage: "doc.text") {
                        Documents.invoice(d, company: me.company, model.localizer)
                    }
                    // For the travellers: the itinerary, or a hotel or travel voucher.
                    if d.hasSeveralItems {
                        // One "Itinerary": a single ticket shares straight away; several open a checklist.
                        let tickets = (d.items ?? []).filter { $0.service == "flight" || $0.service == "change" }
                        if tickets.count > 1 {
                            Button { sheet = .itineraries } label: { Label(model.t("Itinerary"), systemImage: "airplane") }
                        } else if tickets.count == 1 {
                            ShareDocumentButton(title: model.t("Itinerary"), systemImage: "airplane") {
                                Documents.itinerary(d, company: me.company, today: me.today, model.localizer)
                            }
                        }
                    } else if let title = Documents.travelDocumentTitle(d.booking.service) {
                        let flight = d.booking.service == "flight" || d.booking.service == "change"
                        ShareDocumentButton(title: model.t(title), systemImage: flight ? "airplane" : "bed.double") {
                            flight
                                ? Documents.itinerary(d, company: me.company, today: me.today, model.localizer)
                                : Documents.travelVoucher(d, company: me.company, today: me.today, model.localizer)
                        }
                    }
                }
                if canRefund {
                    Button { sheet = .refund } label: { Label(model.t("Refund"), systemImage: "arrow.uturn.backward") }
                }
                if canEdit {
                    Button { sheet = .edit } label: { Label(model.t("Edit"), systemImage: "pencil") }
                }
                if active, !d.owing.isEmpty, Phone.whatsAppNumber(d.customer.phone) != nil {
                    // Still owing: the WhatsApp tile carries the reminder for this booking.
                    WhatsAppReminder(phone: d.customer.phone, name: d.customer.name,
                                     owing: Dictionary(d.owing.map { ($0.currency.rawValue, $0.left) }) { a, _ in a },
                                     booking: (ref: d.booking.ref, service: Service.label(d.booking.service)), style: .tile)
                } else if Phone.whatsAppNumber(d.customer.phone) != nil {
                    Button { openURL.whatsApp(d.customer.phone) } label: { Label(model.t("WhatsApp"), systemImage: "message.fill") }
                }
                if let tel = Phone.call(d.customer.phone) {
                    Button { openURL(tel) } label: { Label(model.t("Call"), systemImage: "phone.fill") }
                }
            }
            .buttonStyle(ActionTileStyle(language: model.language))
            if active, d.hasSeveralItems, model.can("bookings.refund") {
                Text(model.t("Refunds for a booking of several items are made on the website, one item at a time."))
                    .font(.folio(12, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    /// "Flight + Hotel + Visa" for a booking of several items; its one service otherwise.
    private func serviceTitle(_ d: BookingDetail) -> String {
        guard d.hasSeveralItems, let items = d.items else { return model.t(Service.label(d.booking.service)) }
        var names: [String] = []
        for item in items {
            let name = model.t(Service.label(item.service))
            if !names.contains(name) { names.append(name) }
        }
        return names.joined(separator: " + ")
    }

    /// Two tickets, a hotel and a visa…: each with its price (and, for owners, its supplier and profit).
    @ViewBuilder
    private func soldItems(_ d: BookingDetail) -> some View {
        let b = d.booking
        Text(model.t("What was sold"))
            .font(.folio(15, .bold, model.language))
            .foregroundStyle(Folio.ink)
        Card {
            ForEach(d.items ?? []) { item in
                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline) {
                        Text((item.count > 1 ? "\(item.count) × " : "") + model.t(Service.label(item.service)))
                            .font(.folio(15, .semibold, model.language))
                            .foregroundStyle(Folio.ink)
                        Spacer(minLength: 12)
                        Text(model.money(item.price, item.priceCurrency ?? b.priceCurrency))
                            .font(.folio(15, .semibold, model.language))
                            .monospacedDigit()
                            .foregroundStyle(Folio.ink)
                    }
                    let who = (item.passengers ?? "").split(whereSeparator: \.isNewline).joined(separator: ", ")
                    let lines = [item.description, who, item.reference, item.supplierName].compactMap { $0?.isEmpty == false ? $0 : nil }
                    if !lines.isEmpty {
                        Text(lines.joined(separator: " · "))
                            .font(.folio(13, .regular, model.language))
                            .foregroundStyle(Folio.muted)
                    }
                    if let profit = item.profitBase, let base = model.me?.company.baseCurrency {
                        Text(model.t("Your profit") + " " + model.money(profit, base, sign: true))
                            .font(.folio(12, .regular, model.language))
                            .foregroundStyle(profit < 0 ? Folio.overdue : Folio.profit)
                    }
                }
                .padding(.vertical, 4)
                if item.id != d.items?.last?.id { Divider().overlay(Folio.line) }
            }
        }
    }

    @ViewBuilder
    private func content(_ d: BookingDetail) -> some View {
        let b = d.booking
        HStack {
            Text(serviceTitle(d))
                .font(.folio(22, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Spacer()
            if !b.isActive {
                StatusBadge(text: model.t("Deleted"), tone: .overdue)
            } else if d.dues.allSatisfy({ $0.net <= 0 }) {
                EmptyView()
            } else if d.owing.isEmpty {
                StatusBadge(text: model.t("Paid"), tone: .paid)
            } else if d.dues.contains(where: { $0.received > 0 }) {
                StatusBadge(text: model.t("Part paid · {amount} left", ["amount": d.owing.map { model.money($0.left, $0.currency) }.joined(separator: " · ")]), tone: .collect)
            } else {
                StatusBadge(text: model.t("Not paid yet"), tone: .collect)
            }
        }
        if !b.isActive, let reason = b.voidReason { ErrorNote(message: model.t("Deleted: {reason}", ["reason": reason])) }
        if b.isActive { passportWarnings(b) }
        actionBar(d)
        if let stage = b.visaStatus { visaStage(b, stage) }
        if d.hasSeveralItems { soldItems(d) }
        if !(b.segments ?? []).isEmpty || !(b.tickets ?? []).isEmpty || !(b.passports ?? []).isEmpty { travelDetails(b) }
        Card {
            DetailRow(label: model.t("Customer"), value: d.customer.name)
            if let phone = d.customer.phone { DetailRow(label: model.t("Phone"), value: phone) }
            if !d.hasSeveralItems, let item = d.items?.first, item.count > 1 {
                DetailRow(label: model.t("Quantity"), value: "\(item.count) × \(model.money(item.price / item.count, item.priceCurrency ?? b.priceCurrency))")
            }
            if !d.hasSeveralItems, let description = b.description, !description.isEmpty { DetailRow(label: model.t("Description"), value: description) }
            if let passengers = b.passengers, !passengers.isEmpty { DetailRow(label: model.t("Passengers"), value: passengers) }
            if !d.hasSeveralItems, let reference = b.reference, !reference.isEmpty { DetailRow(label: model.t("Reference"), value: reference) }
            if let travel = b.travelDate {
                DetailRow(label: model.t("Travel"), value: model.date(travel) + (b.returnDate.map { " – \(model.date($0))" } ?? ""))
            }
            if !d.hasSeveralItems, let supplier = d.supplier { DetailRow(label: model.t("Bought from"), value: supplier.name) }
            if let agent = d.agent { DetailRow(label: model.t("Sales agent"), value: agent.name) }
            DetailRow(label: model.t("Date"), value: model.date(b.date))
            if let notes = b.notes, !notes.isEmpty { DetailRow(label: model.t("Notes"), value: notes) }
        }
        Card {
            // Each currency on its own: what they pay, what came in, what is left.
            ForEach(d.prices, id: \.currency) { p in
                DetailRow(label: model.t("Customer pays"), value: model.money(p.amount, p.currency))
                if p.refunded > 0 { DetailRow(label: model.t("Refunded to customer"), value: model.money(-p.refunded, p.currency)) }
            }
            ForEach(d.dues, id: \.currency) { due in
                DetailRow(label: model.t("Paid so far"), value: model.money(due.received, due.currency))
                if due.left > 0, b.isActive { DetailRow(label: model.t("Left to pay"), value: model.money(due.left, due.currency), valueColor: Folio.collect) }
            }
            // Cost and profit: owners and accountants only (the server leaves them out for agents).
            if let costs = d.costs {
                Divider().overlay(Folio.line)
                ForEach(costs, id: \.currency) { c in
                    DetailRow(label: model.t(d.hasSeveralItems ? "You pay suppliers" : "You pay the supplier"), value: model.money(c.amount, c.currency))
                    if c.refunded > 0 { DetailRow(label: model.t("Supplier gave back"), value: model.money(-c.refunded, c.currency)) }
                }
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
                              value: model.money(r.customerAmount, r.customerCurrency ?? b.priceCurrency))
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
        // Deleting is rare and can't be undone from the app: kept apart, at the foot.
        if b.isActive, model.canWrite, model.can("bookings.manage") {
            Button(role: .destructive) {
                deleteReason = ""
                deleting = true
            } label: {
                Label(model.t("Delete"), systemImage: "trash")
            }
            .buttonStyle(ActionTileStyle(language: model.language, tint: Folio.overdue))
            .padding(.top, 10)
        }
    }

    /// A passport that ends before the trip, or less than six months after it starts.
    @ViewBuilder
    private func passportWarnings(_ b: BookingDetail.Booking) -> some View {
        let issues = (b.passports ?? []).filter { $0.issue != nil }
        if !issues.isEmpty {
            let ends = issues.contains { $0.issue == "ends" }
            VStack(alignment: .leading, spacing: 4) {
                ForEach(issues, id: \.self) { p in
                    Text(model.t(p.issue == "ends" ? "{name}’s passport ends on {date}, before the trip." : "{name}’s passport ends on {date}, less than 6 months after the trip starts.",
                                 ["name": p.name, "date": model.date(p.expiry)]))
                }
            }
            .font(.folio(14, .medium, model.language))
            .foregroundStyle(ends ? Folio.overdue : Folio.collect)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ends ? Folio.overdueSoft : Folio.collectSoft, in: RoundedRectangle(cornerRadius: 8))
        }
    }

    /// Where the visa application is; anyone who sells can move it on.
    private func visaStage(_ b: BookingDetail.Booking, _ stage: String) -> some View {
        Card {
            HStack {
                Text(model.t("Visa application")).font(.folio(15, .semibold, model.language))
                Spacer()
                if b.isActive, model.canWrite, model.can("bookings.write") {
                    Menu {
                        Picker(model.t("Visa stage"), selection: Binding(get: { stage }, set: { new in Task { await moveVisa(b.id, to: new) } })) {
                            ForEach(VisaStage.all, id: \.self) { Text(model.t(VisaStage.label($0))).tag($0) }
                        }
                    } label: {
                        Label(model.t(VisaStage.label(stage)), systemImage: "chevron.up.chevron.down")
                            .font(.folio(14, .semibold, model.language))
                    }
                } else {
                    StatusBadge(text: model.t(VisaStage.label(stage)), tone: stage == "rejected" ? .overdue : stage == "delivered" ? .paid : .neutral)
                }
            }
            if let since = b.visaStatusAt {
                Text(model.t("Since {date}", ["date": model.date(String(since.prefix(10)))]))
                    .font(.folio(12, .regular, model.language))
                    .foregroundStyle(Folio.muted)
            }
        }
    }

    private func moveVisa(_ bookingId: Int, to stage: String) async {
        do {
            try await model.client.setVisaStage(bookingId: bookingId, stage)
            model.changedHere()
            model.saved(model.t("Visa stage: {stage}", ["stage": model.t(VisaStage.label(stage))]))
            await load()
        } catch {
            self.error = model.handle(error)
        }
    }

    /// Flights, tickets and passports, as the PNR (or the website) gave them.
    private func travelDetails(_ b: BookingDetail.Booking) -> some View {
        Card {
            Text(model.t("Travel details")).font(.folio(15, .semibold, model.language))
            ForEach(b.segments ?? [], id: \.self) { s in FlightRow(segment: s) }
            ForEach(b.tickets ?? [], id: \.self) { t in
                DetailRow(label: model.t("Ticket"), value: t.number + (t.passenger.map { " · \($0)" } ?? ""))
            }
            ForEach(b.passports ?? [], id: \.self) { p in
                VStack(alignment: .leading, spacing: 4) {
                    DetailRow(label: p.name, value: [p.number, p.expiry.map { model.t("ends {date}", ["date": model.date($0)]) }].compactMap { $0 }.joined(separator: " · "))
                    if let issue = p.issue {
                        StatusBadge(text: model.t(issue == "ends" ? "Ends before travel" : "Under 6 months at travel"), tone: issue == "ends" ? .overdue : .collect)
                    }
                }
            }
        }
    }

    private func load() async {
        do {
            if data == nil, let saved = await model.client.saved({ [id] in try await $0.booking(id) }) { data = saved }
            let fresh = try await model.client.booking(id)
            withAnimation(.smooth) { data = fresh }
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
            model.saved(model.t("{ref} deleted", ["ref": data?.value.booking.ref ?? ""]))
        } catch {
            self.error = model.handle(error)
        }
    }
}

/// "Which itineraries?": tick the tickets; each one is a page of the PDF, so every traveller gets their own.
struct ItineraryPicker: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let detail: BookingDetail
    @State private var picked: Set<Int> = []
    @State private var started = false

    private var tickets: [BookingDetail.Item] {
        (detail.items ?? []).filter { $0.service == "flight" || $0.service == "change" }
    }
    /// In the booking's order, whatever order they were ticked in.
    private var chosen: [BookingDetail.Item] { tickets.filter { picked.contains($0.id) } }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(tickets) { item in
                        Button {
                            if picked.contains(item.id) { picked.remove(item.id) } else { picked.insert(item.id) }
                        } label: {
                            HStack(alignment: .top, spacing: 12) {
                                Image(systemName: picked.contains(item.id) ? "checkmark.circle.fill" : "circle")
                                    .font(.system(size: 22))
                                    .foregroundStyle(picked.contains(item.id) ? Folio.actionText : Folio.muted)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(item.description ?? model.t(Service.label(item.service)))
                                        .font(.folio(15, .semibold, model.language))
                                        .foregroundStyle(Folio.ink)
                                    let names = (item.passengers ?? "").split(whereSeparator: \.isNewline).joined(separator: ", ")
                                    let meta = [names, item.reference.map { model.t("PNR {ref}", ["ref": $0]) }, item.travelDate.map { model.date($0) }]
                                        .compactMap { $0?.isEmpty == false ? $0 : nil }
                                    if !meta.isEmpty {
                                        Text(meta.joined(separator: " · "))
                                            .font(.folio(13, .regular, model.language))
                                            .foregroundStyle(Folio.muted)
                                    }
                                }
                            }
                            .contentShape(Rectangle())
                        }
                        .accessibilityAddTraits(picked.contains(item.id) ? .isSelected : [])
                    }
                } header: {
                    HStack {
                        Text(model.t("{n} of {total} ticked", ["n": chosen.count, "total": tickets.count]))
                        Spacer()
                        Button(picked.count == tickets.count ? model.t("Clear") : model.t("Select all")) {
                            picked = picked.count == tickets.count ? [] : Set(tickets.map(\.id))
                        }
                        .font(.folio(13, .semibold, model.language))
                    }
                } footer: {
                    Text(model.t("Each ticket prints on its own page, so every traveller gets their own."))
                }
            }
            .safeAreaInset(edge: .bottom) {
                Group {
                    if let me = model.me, !chosen.isEmpty {
                        ShareDocumentButton(title: model.tp("Share {n} itinerary", "Share {n} itineraries", chosen.count), systemImage: "square.and.arrow.up", makeAll: {
                            chosen.map { Documents.itinerary(detail, item: $0, company: me.company, today: me.today, model.localizer) }
                        })
                        .buttonStyle(FolioButtonStyle())
                    } else {
                        Button(model.t("Tick at least one")) {}
                            .buttonStyle(FolioButtonStyle())
                            .disabled(true)
                    }
                }
                .padding(16)
                .background(.bar)
            }
            .navigationTitle(model.t("Which itineraries?"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
            }
            .onAppear {
                // All ticked to start: printing every ticket is the usual case.
                if !started { picked = Set(tickets.map(\.id)); started = true }
            }
        }
    }
}
