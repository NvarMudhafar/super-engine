import FolioKit
import SwiftUI

/// New booking, or changes to one: what was sold, to whom, for how much,
/// and what it cost. The profit fills in as you type, as on the website.
struct BookingFormView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// Nil for a new booking.
    let editing: BookingDetail?
    var customer: PartyRef? = nil
    let onSaved: (Int) -> Void

    @State private var draft: BookingDraft?
    @State private var staff: [StaffMember] = []
    @State private var rateOpen = false
    @State private var rateTexts: [String: String] = [:]
    @State private var moreOpen = false
    @State private var busy = false
    @State private var error: String?
    @State private var key = APIClient.newIdempotencyKey()
    /// What reading a pasted PNR found, or why it found nothing.
    @State private var pnrNote: String?
    @State private var pnrBusy = false
    /// The same, for each extra ticket in the booking.
    @State private var itemPnrNotes: [UUID: String] = [:]

    var body: some View {
        NavigationStack {
            Group {
                if let draft, let me = model.me {
                    form(draft, me: me)
                } else {
                    ProgressView()
                }
            }
            .navigationTitle(editing.map { model.t("Edit B-{n}", ["n": $0.booking.number]) } ?? model.t("New booking"))
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(editing == nil ? model.t("Save booking") : model.t("Save changes")) { Task { await save() } }
                        .disabled(busy || draft?.problem != nil)
                }
            }
        }
        .task { await prepare() }
    }

    private func binding<T>(_ path: WritableKeyPath<BookingDraft, T>, default value: T) -> Binding<T> {
        Binding(get: { draft?[keyPath: path] ?? value }, set: { draft?[keyPath: path] = $0 })
    }

    /// A field of one extra item, found by its id (safe while items are added and removed).
    private func item<T>(_ id: UUID, _ path: WritableKeyPath<ItemDraft, T>, default value: T) -> Binding<T> {
        Binding(
            get: { draft?.extraItems.first { $0.id == id }?[keyPath: path] ?? value },
            set: { v in
                if let i = draft?.extraItems.firstIndex(where: { $0.id == id }) { draft?.extraItems[i][keyPath: path] = v }
            })
    }

    /// The service chips: "Flight", "Hotel", "Visa"…
    @ViewBuilder
    private func servicePicker(_ selected: String, pick: @escaping (String) -> Void) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Service.keys, id: \.self) { key in
                    let on = selected == key
                    Button(model.t(Service.label(key))) { pick(key) }
                        .font(.folio(14, on ? .semibold : .regular, model.language))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7)
                        .foregroundStyle(on ? Color.white : Folio.ink)
                        .background(on ? Folio.action : Folio.tint, in: Capsule())
                        .buttonStyle(.plain)
                }
            }
        }
    }

    /// A second (third…) thing in the booking: its own service, travellers, supplier, price and cost.
    @ViewBuilder
    private func extraItemSection(_ x: ItemDraft, number: Int, _ d: BookingDraft) -> some View {
        let hints = x.hints
        Section {
            servicePicker(x.service) { key in item(x.id, \.service, default: x.service).wrappedValue = key }
            VStack(alignment: .leading, spacing: 4) {
                FieldLabel(text: model.t("Description"))
                TextField(model.t(hints.description), text: item(x.id, \.description, default: ""))
            }
            VStack(alignment: .leading, spacing: 4) {
                FieldLabel(text: model.t("Passenger name(s)"))
                TextField("", text: item(x.id, \.passengers, default: ""), axis: .vertical)
                    .lineLimit(1...5)
            }
            VStack(alignment: .leading, spacing: 4) {
                FieldLabel(text: model.t(hints.reference))
                TextField("", text: item(x.id, \.reference, default: ""))
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
            }
            OptionalDateRow(label: model.t(hints.travel), iso: item(x.id, \.travelDate, default: nil))
            if let ret = hints.ret {
                OptionalDateRow(label: model.t(ret), iso: item(x.id, \.returnDate, default: nil), from: x.travelDate)
            }
            if x.service == "flight" || x.service == "change" {
                HStack {
                    Text(model.t("Paste a PNR")).font(.folio(14, .semibold, model.language))
                    Spacer()
                    PasteButton(payloadType: String.self) { strings in
                        guard let text = strings.first else { return }
                        Task { @MainActor in await readPnr(text, into: x.id) }
                    }
                    .buttonBorderShape(.capsule)
                    .tint(Folio.action)
                }
                if let note = itemPnrNotes[x.id] {
                    Text(note).font(.folio(13, .medium, model.language)).foregroundStyle(x.segments == nil ? Folio.muted : Folio.profit)
                }
                ForEach(x.segments ?? [], id: \.self) { s in FlightRow(segment: s) }
            }
            // In the booking's currencies, chosen on the first item.
            MoneyField(label: model.t("Customer pays you"), text: item(x.id, \.priceText, default: ""), currency: d.priceCurrency,
                       currencies: [d.priceCurrency], onCurrency: { _ in }, hint: hints.price.map { model.t($0) })
            MoneyField(label: model.t("You pay the supplier"), text: item(x.id, \.costText, default: ""), currency: d.costCurrency,
                       currencies: [d.costCurrency], onCurrency: { _ in },
                       hint: model.t(hints.cost ?? "Leave at 0 if it is your own service."))
            PartyField(kind: "supplier", label: model.t("Supplier"), value: item(x.id, \.supplier, default: nil), optional: true)
            Button(role: .destructive) {
                draft?.extraItems.removeAll { $0.id == x.id }
            } label: {
                Label(model.t("Remove"), systemImage: "trash")
            }
        } header: {
            Text(model.t("Item {n}: {service}", ["n": number, "service": model.t(Service.label(x.service))]))
        }
    }

    @ViewBuilder
    private func form(_ d: BookingDraft, me: Me) -> some View {
        let currencies = me.company.currencies
        let hints = d.hints
        Form {
            Section(d.extraItems.isEmpty ? model.t("What did you sell?") : model.t("Item {n}: {service}", ["n": 1, "service": model.t(Service.label(d.service))])) {
                servicePicker(d.service) { draft?.service = $0 }
                PartyField(kind: "customer", label: model.t("Customer"), value: binding(\.customer, default: nil))
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel(text: model.t("Description"))
                    TextField(model.t(hints.description), text: binding(\.description, default: ""))
                }
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel(text: model.t("Passenger name(s)"))
                    TextField("", text: binding(\.passengers, default: ""), axis: .vertical)
                        .lineLimit(1...5)
                    Text(model.t("One per line, as on the passport.")).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                }
                VStack(alignment: .leading, spacing: 4) {
                    FieldLabel(text: model.t(hints.reference))
                    TextField("", text: binding(\.reference, default: ""))
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                }
                OptionalDateRow(label: model.t(hints.travel), iso: binding(\.travelDate, default: nil))
                if let ret = hints.ret {
                    OptionalDateRow(label: model.t(ret), iso: binding(\.returnDate, default: nil), from: d.travelDate)
                }
            }

            // Flights: paste the reservation and the booking fills itself in.
            if d.service == "flight" || d.service == "change" {
                Section {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(model.t("Paste a PNR")).font(.folio(15, .semibold, model.language))
                            Text(model.t("Copy the reservation from Amadeus, Galileo or Sabre, then tap Paste."))
                                .font(.folio(12, .regular, model.language))
                                .foregroundStyle(Folio.muted)
                        }
                        Spacer()
                        if pnrBusy {
                            ProgressView()
                        } else {
                            // The system's own Paste button: no "Allow Paste" question.
                            PasteButton(payloadType: String.self) { strings in
                                guard let text = strings.first else { return }
                                Task { @MainActor in await readPnr(text) }
                            }
                            .buttonBorderShape(.capsule)
                            .tint(Folio.action)
                        }
                    }
                    if let pnrNote {
                        Text(pnrNote)
                            .font(.folio(13, .medium, model.language))
                            .foregroundStyle(d.segments == nil ? Folio.muted : Folio.profit)
                    }
                    if let segments = d.segments, !segments.isEmpty {
                        ForEach(segments, id: \.self) { s in
                            FlightRow(segment: s)
                        }
                    }
                }
            }

            Section(model.t("Price")) {
                // The supplier is usually paid in the same currency; it can be changed after.
                MoneyField(label: model.t("Customer pays you"), text: binding(\.priceText, default: ""), currency: d.priceCurrency,
                           currencies: currencies, onCurrency: { draft?.priceCurrency = $0; draft?.costCurrency = $0 }, hint: hints.price.map { model.t($0) })
                MoneyField(label: model.t("You pay the supplier"), text: binding(\.costText, default: ""), currency: d.costCurrency,
                           currencies: currencies, onCurrency: { draft?.costCurrency = $0 },
                           hint: model.t(hints.cost ?? "Leave at 0 if it is your own service."))
                PartyField(kind: "supplier", label: model.t("Supplier"), value: binding(\.supplier, default: nil), optional: true)
                if d.extraItems.isEmpty {
                    profitRow(d, me: me)
                    rateLine(d, me: me)
                }
            }

            ForEach(Array(d.extraItems.enumerated()), id: \.element.id) { n, x in
                extraItemSection(x, number: n + 2, d)
            }

            Section {
                Button {
                    draft?.addItem()
                } label: {
                    Label(model.t("Add another item: ticket, hotel, visa…"), systemImage: "plus.circle.fill")
                        .font(.folio(15, .semibold, model.language))
                }
            }

            if !d.extraItems.isEmpty {
                Section(model.t("Total")) {
                    ResultRow(label: model.t("Customer pays you"), value: d.price.map { model.money($0, d.priceCurrency) } ?? "—")
                    ResultRow(label: model.t("You pay suppliers"), value: model.money(d.cost, d.costCurrency))
                    profitRow(d, me: me)
                    rateLine(d, me: me)
                }
            }

            Section {
                DisclosureGroup(isExpanded: $moreOpen) {
                    DatePicker(model.t("Booking date"), selection: ISODay.binding(binding(\.date, default: me.today)), displayedComponents: .date)
                    if !staff.isEmpty {
                        Picker(model.t("Sold by"), selection: binding(\.agentId, default: nil)) {
                            ForEach(staff.filter { $0.active || $0.id == d.agentId }) { u in
                                Text(u.name).tag(Optional(u.id))
                            }
                        }
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        FieldLabel(text: model.t("Notes for your staff"))
                        TextField(model.t("Customers never see this"), text: binding(\.notes, default: ""))
                    }
                } label: {
                    Text(model.t("More options: date, sales agent, notes")).font(.folio(14, .regular, model.language))
                }
            }

            if let error { Section { ErrorNote(message: error) } }
        }
    }

    @ViewBuilder
    private func profitRow(_ d: BookingDraft, me: Me) -> some View {
        let currencies = me.company.currencies
        let profit = d.profit(base: me.company.baseCurrency, today: me.rates, enabled: currencies)
        let price = d.price ?? 0
        let hint: String = {
            if profit?.approximate == true { return model.t("Price and cost are in different currencies, so this uses the exchange rate below.") }
            if price > 0, let p = profit { return model.t("{pct}% of the price", ["pct": String(format: "%.1f", Double(p.value) / Double(price) * 100)]) }
            return model.t("Fills in as you type.")
        }()
        ResultRow(label: model.t("Your profit"),
                  value: profit.map { model.money($0.value, $0.currency, sign: true) } ?? "—",
                  tone: (profit?.value ?? 0) < 0 ? Folio.overdue : Folio.profit,
                  hint: hint)
    }

    @ViewBuilder
    private func rateLine(_ d: BookingDraft, me: Me) -> some View {
        let currencies = d.rateCurrencies(enabled: me.company.currencies)
        let sale = d.saleRates(today: me.rates, enabled: me.company.currencies)
        if !currencies.isEmpty {
            if rateOpen {
                VStack(alignment: .leading, spacing: 8) {
                    FieldLabel(text: model.t("Exchange rate for this sale:"))
                    ForEach(currencies, id: \.self) { c in
                        HStack {
                            Text(model.t("1 USD =")).font(.amount(14))
                            TextField("", text: Binding(
                                get: { rateTexts[c.rawValue] ?? Exchange.rateText(sale[c.rawValue] ?? 0) },
                                set: { text in
                                    rateTexts[c.rawValue] = text
                                    if let r = Exchange.parseRate(text) { draft?.agreedRates[c.rawValue] = r }
                                }))
                                .keyboardType(.decimalPad)
                                .font(.amount(16))
                            Text(c.rawValue).font(.amount(14)).foregroundStyle(Folio.muted)
                        }
                        .environment(\.layoutDirection, .leftToRight)
                        .accessibilityLabel(model.t("{currency} per US dollar for this sale", ["currency": c.rawValue]))
                    }
                    Button(model.t("Use today’s rate")) {
                        draft?.agreedRates = [:]
                        rateTexts = [:]
                        rateOpen = false
                    }
                    .font(.folio(13, .semibold, model.language))
                }
            } else {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.t("Exchange rate for this sale:")).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                        Text(currencies.map { Exchange.usdRate($0, sale[$0.rawValue] ?? 0, language: model.language) }.joined(separator: " · ")
                             + model.t(d.usesAgreedRate(today: me.rates, enabled: me.company.currencies) ? " (agreed rate)" : " (today’s rate)"))
                            .font(.folio(13, .medium, model.language))
                    }
                    Spacer()
                    Button(model.t("Change")) { rateOpen = true }.font(.folio(13, .semibold, model.language))
                }
            }
        }
    }

    private func prepare() async {
        guard draft == nil, let me = model.me else { return }
        if let editing {
            draft = .editing(editing)
            moreOpen = editing.booking.notes?.isEmpty == false || editing.booking.date != me.today
        } else {
            draft = .new(today: me.today, company: me.company, userId: me.user.id, customer: customer)
            if model.shot == "newbooking" { await fillForScreenshot(today: me.today) }
        }
        // "Sold by": owners and accountants choose; agents sell as themselves.
        if me.seesFinance { staff = (try? await model.client.staff()) ?? [] }
    }

    /// Screenshots: a flight being entered, with the profit showing.
    private func fillForScreenshot(today: String) async {
        guard var d = draft, let day = ISODay.date(today) else { return }
        let customer = try? await model.client.parties(kind: "customer", search: "Hawre", limit: 1).value.first
        let supplier = try? await model.client.parties(kind: "supplier", search: "Erbil", limit: 1).value.first
        let later = { (days: Int) in ISODay.string(ISODay.calendar.date(byAdding: .day, value: days, to: day) ?? day) }
        d.customer = customer.map { PartyRef(id: $0.id, name: $0.name) }
        d.supplier = supplier.map { PartyRef(id: $0.id, name: $0.name) }
        d.description = "EBL → IST → EBL, Turkish Airlines"
        d.passengers = "HAWRE ABDULLAH\nSHNO ABDULLAH"
        d.reference = "K7PQ2M"
        d.travelDate = later(14)
        d.returnDate = later(21)
        d.priceText = "900"
        d.costText = "790"
        draft = d
    }

    /// The server reads the paste (the same reader as the website's) and the draft takes what it found.
    private func readPnr(_ text: String, into itemId: UUID? = nil) async {
        pnrBusy = true
        defer { pnrBusy = false }
        do {
            let p = try await model.client.readPnr(text, date: draft?.date)
            guard !p.isEmpty else {
                let nothing = model.t("Nothing found yet. Paste the whole reservation, as the system shows it.")
                if let itemId { itemPnrNotes[itemId] = nothing } else { pnrNote = nothing }
                return
            }
            if let itemId, let i = draft?.extraItems.firstIndex(where: { $0.id == itemId }) {
                // That ticket's flights; passports join the booking's, one per traveller.
                draft?.extraItems[i].apply(p)
                if !p.passports.isEmpty {
                    let kept = (draft?.passports ?? []).filter { x in !p.passports.contains { $0.name == x.name } }
                    draft?.passports = kept + p.passports
                }
            } else {
                draft?.apply(p)
            }
            let found = [
                p.locator.map { model.t("PNR {ref}", ["ref": $0]) },
                p.passengers.isEmpty ? nil : model.tp("{n} passenger", "{n} passengers", p.passengers.count),
                p.segments.isEmpty ? nil : model.tp("{n} flight", "{n} flights", p.segments.count),
                p.tickets.isEmpty ? nil : model.tp("{n} ticket", "{n} tickets", p.tickets.count),
                p.passports.isEmpty ? nil : model.tp("{n} passport", "{n} passports", p.passports.count),
            ].compactMap { $0 }
            let note = model.t("Found: {what}", ["what": found.joined(separator: " · ")])
            if let itemId { itemPnrNotes[itemId] = note } else { pnrNote = note }
        } catch {
            self.error = model.handle(error)
        }
    }

    private func save() async {
        guard let draft, let me = model.me else { return }
        if let problem = draft.problem {
            error = model.t(problem)
            return
        }
        guard let input = draft.input(today: me.rates, enabled: me.company.currencies) else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let id = try await model.client.saveBooking(input, id: editing?.booking.id, idempotencyKey: key)
            model.changedHere()
            model.saved(model.t("Booking saved"))
            dismiss()
            onSaved(id)
        } catch {
            self.error = model.handle(error)
            key = model.keyAfter(error, key)
        }
    }
}

/// One flight: "15 Jan · TK 789 · EBL → IST · 03:10 – 05:30 +1".
struct FlightRow: View {
    @Environment(AppModel.self) private var model
    let segment: Segment

    var body: some View {
        HStack {
            Text(model.date(segment.date, short: true))
                .font(.folio(13, .medium, model.language))
                .frame(minWidth: 56, alignment: .leading)
            Text(verbatim: "\(segment.airline) \(segment.flight)").font(.amount(13, .semibold))
            Spacer()
            Text(verbatim: "\(segment.from) → \(segment.to)").font(.amount(13))
            Text(verbatim: [segment.depart, segment.arrive.map { $0 + (segment.nextDay ? " +1" : "") }].compactMap { $0 }.joined(separator: " – "))
                .font(.amount(12))
                .foregroundStyle(Folio.muted)
        }
        .environment(\.layoutDirection, .leftToRight)
    }
}
