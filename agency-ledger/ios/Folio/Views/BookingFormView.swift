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

    /// How many of the same were sold.
    private func quantityRow(_ value: Binding<Int>) -> some View {
        Stepper(value: value, in: 1...999) {
            HStack {
                Text(model.t("Quantity")).font(.folio(15, .regular, model.language))
                Spacer()
                Text(verbatim: "\(value.wrappedValue)").font(.amount(16, .semibold))
            }
        }
    }

    /// "3 × $300.00 = $900.00", once there is more than one.
    private func eachHint(_ text: String, _ currency: Currency, _ quantity: Int) -> String? {
        guard quantity > 1, let one = typedAmount(text, currency), one > 0 else { return nil }
        return "\(quantity) × \(model.money(one, currency)) = \(model.money(one * quantity, currency))"
    }

    /// "$900.00 · 375,000 IQD".
    private func amounts(_ list: [CurrencyTotal]) -> String {
        list.map { model.money($0.net, $0.currency) }.joined(separator: " · ")
    }

    /// A second (third…) thing in the booking: its own service, travellers, supplier, price and cost.
    @ViewBuilder
    private func extraItemSection(_ x: ItemDraft, number: Int, currencies: [Currency]) -> some View {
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
            // A ticket's flights, typed one at a time, for the itinerary.
            if x.service == "flight" || x.service == "change" || !(x.segments ?? []).isEmpty {
                FlightRows(segments: item(x.id, \.segments, default: nil)) { all in
                    guard let i = draft?.extraItems.firstIndex(where: { $0.id == x.id }) else { return }
                    if draft?.extraItems[i].description.isEmpty == true { draft?.extraItems[i].description = Flights.description(all) }
                    if draft?.extraItems[i].travelDate == nil { draft?.extraItems[i].travelDate = all.first?.date }
                }
            }
            quantityRow(item(x.id, \.quantity, default: 1))
            // Each item in its own currencies: a ticket in dollars, a visa in dinars.
            MoneyField(label: model.t(x.quantity > 1 ? "Customer pays you, each" : "Customer pays you"),
                       text: item(x.id, \.priceText, default: ""), currency: x.priceCurrency, currencies: currencies,
                       onCurrency: { c in
                           item(x.id, \.priceCurrency, default: c).wrappedValue = c
                           item(x.id, \.costCurrency, default: c).wrappedValue = c
                       },
                       hint: eachHint(x.priceText, x.priceCurrency, x.quantity) ?? hints.price.map { model.t($0) })
            MoneyField(label: model.t(x.quantity > 1 ? "You pay the supplier, each" : "You pay the supplier"),
                       text: item(x.id, \.costText, default: ""), currency: x.costCurrency, currencies: currencies,
                       onCurrency: { c in item(x.id, \.costCurrency, default: c).wrappedValue = c },
                       hint: eachHint(x.costText, x.costCurrency, x.quantity) ?? model.t(hints.cost ?? "Leave at 0 if it is your own service."))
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

            // A ticket's flights, typed one at a time, for the itinerary.
            if d.service == "flight" || d.service == "change" || !(d.segments ?? []).isEmpty {
                Section(model.t("Flights")) {
                    FlightRows(segments: binding(\.segments, default: nil)) { all in
                        // Left empty, the route and airline; the travel date, the first flight's.
                        if draft?.description.isEmpty == true { draft?.description = Flights.description(all) }
                        if draft?.travelDate == nil { draft?.travelDate = all.first?.date }
                    }
                }
            }

            Section(model.t("Price")) {
                quantityRow(binding(\.quantity, default: 1))
                // The supplier is usually paid in the same currency; it can be changed after.
                MoneyField(label: model.t(d.quantity > 1 ? "Customer pays you, each" : "Customer pays you"), text: binding(\.priceText, default: ""), currency: d.priceCurrency,
                           currencies: currencies, onCurrency: { draft?.priceCurrency = $0; draft?.costCurrency = $0 },
                           hint: eachHint(d.priceText, d.priceCurrency, d.quantity) ?? hints.price.map { model.t($0) })
                MoneyField(label: model.t(d.quantity > 1 ? "You pay the supplier, each" : "You pay the supplier"), text: binding(\.costText, default: ""), currency: d.costCurrency,
                           currencies: currencies, onCurrency: { draft?.costCurrency = $0 },
                           hint: eachHint(d.costText, d.costCurrency, d.quantity) ?? model.t(hints.cost ?? "Leave at 0 if it is your own service."))
                PartyField(kind: "supplier", label: model.t("Supplier"), value: binding(\.supplier, default: nil), optional: true)
                if d.extraItems.isEmpty {
                    profitRow(d, me: me)
                    rateLine(d, me: me)
                }
            }

            ForEach(Array(d.extraItems.enumerated()), id: \.element.id) { n, x in
                extraItemSection(x, number: n + 2, currencies: currencies)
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
                    ResultRow(label: model.t("Customer pays you"), value: d.isPriced ? amounts(d.prices) : "—")
                    ResultRow(label: model.t("You pay suppliers"), value: amounts(d.costs))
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
        let price = d.prices.first?.amount ?? 0
        let hint: String = {
            if profit?.approximate == true { return model.t("This sale is in more than one currency, so this uses the exchange rate below.") }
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
/// A ticket's flights: one row each (swipe to remove) and a button that adds one.
struct FlightRows: View {
    @Environment(AppModel.self) private var model
    @Binding var segments: [Segment]?
    /// After a flight is added, with all of them.
    let onAdded: ([Segment]) -> Void
    @State private var adding = false

    var body: some View {
        ForEach(Array((segments ?? []).enumerated()), id: \.offset) { _, s in
            FlightRow(segment: s)
        }
        .onDelete { offsets in
            var list = segments ?? []
            list.remove(atOffsets: offsets)
            segments = list
        }
        Button((segments ?? []).isEmpty ? model.t("Add a flight") : model.t("Add another flight")) { adding = true }
            .font(.folio(15, .semibold, model.language))
            .sheet(isPresented: $adding) {
                // The next flight usually leaves from where the last one landed.
                FlightSheet(from: segments?.last?.to ?? "", date: segments?.last?.date) { s in
                    let all = (segments ?? []) + [s]
                    segments = all
                    onAdded(all)
                }
            }
    }
}

/// One flight, typed in: the flight number, the date, the airports and, if
/// known, the times.
struct FlightSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var date: Date
    @State private var from: String
    @State private var to = ""
    @State private var withTimes = false
    @State private var depart = FlightSheet.at(hour: 9)
    @State private var arrive = FlightSheet.at(hour: 11)
    @State private var nextDay = false
    let onAdd: (Segment) -> Void

    init(from: String, date: String?, onAdd: @escaping (Segment) -> Void) {
        _from = State(initialValue: from)
        _date = State(initialValue: ISODay.date(date) ?? .now)
        self.onAdd = onAdd
    }

    private static func at(hour: Int) -> Date {
        ISODay.calendar.date(bySettingHour: hour, minute: 0, second: 0, of: .now) ?? .now
    }

    private static func hhmm(_ d: Date) -> String {
        let c = ISODay.calendar.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    private var segment: Segment? {
        Segment.typed(code: code, date: ISODay.string(date), from: from, to: to,
                      depart: withTimes ? Self.hhmm(depart) : nil, arrive: withTimes ? Self.hhmm(arrive) : nil,
                      nextDay: withTimes && nextDay)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    codeField(model.t("Flight number"), $code, "TK 789")
                    DatePicker(model.t("Date"), selection: $date, displayedComponents: .date)
                    codeField(model.t("From"), $from, "EBL")
                    codeField(model.t("To"), $to, "IST")
                } footer: {
                    Text(model.t("Each flight needs its flight number (such as TK 789), its date, and the airports it flies from and to (such as EBL and IST)."))
                }
                Section {
                    Toggle(model.t("Departure and arrival times"), isOn: $withTimes)
                    if withTimes {
                        DatePicker(model.t("Departs"), selection: $depart, displayedComponents: .hourAndMinute)
                        DatePicker(model.t("Arrives"), selection: $arrive, displayedComponents: .hourAndMinute)
                        Toggle(model.t("Next day"), isOn: $nextDay)
                    }
                }
            }
            .navigationTitle(model.t("Add a flight"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(model.t("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(model.t("Add")) {
                        guard let segment else { return }
                        onAdd(segment)
                        dismiss()
                    }
                    .disabled(segment == nil)
                }
            }
        }
    }

    /// A short code field (a flight number or an airport), capitals, left to right.
    private func codeField(_ label: String, _ text: Binding<String>, _ example: String) -> some View {
        LabeledContent(label) {
            TextField(label, text: text, prompt: Text(verbatim: example))
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled()
                .multilineTextAlignment(.trailing)
                .environment(\.layoutDirection, .leftToRight)
        }
    }
}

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
