import FolioKit
import SwiftUI

/// "2026-12-05" ↔ a date for DatePicker, in the Gregorian calendar whatever
/// the phone's setting, so the day never shifts.
enum ISODay {
    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }

    static func date(_ iso: String?) -> Date? {
        guard let iso, iso.count >= 10 else { return nil }
        let p = iso.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 12))
    }

    static func string(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 2026, c.month ?? 1, c.day ?? 1)
    }

    /// A required date ("Booking date").
    static func binding(_ iso: Binding<String>) -> Binding<Date> {
        Binding(get: { date(iso.wrappedValue) ?? .now }, set: { iso.wrappedValue = string($0) })
    }
}

/// A form row label in Folio's type.
struct FieldLabel: View {
    @Environment(AppModel.self) private var model
    let text: String

    var body: some View {
        Text(text).font(.folio(13, .semibold, model.language)).foregroundStyle(Folio.muted)
    }
}

/// An amount with its currency: "450.00 USD", with a currency menu when it can change.
struct MoneyField: View {
    @Environment(AppModel.self) private var model
    let label: String
    @Binding var text: String
    let currency: Currency
    var currencies: [Currency] = []
    var onCurrency: ((Currency) -> Void)? = nil
    var hint: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            FieldLabel(text: label)
            HStack {
                TextField("0", text: $text)
                    .keyboardType(.decimalPad)
                    .font(.amount(20))
                    // Figures always read left to right.
                    .environment(\.layoutDirection, .leftToRight)
                if let onCurrency, currencies.count > 1 {
                    Menu {
                        ForEach(currencies, id: \.self) { c in
                            Button(c.rawValue) { onCurrency(c) }
                        }
                    } label: {
                        HStack(spacing: 2) {
                            Text(currency.rawValue)
                            Image(systemName: "chevron.up.chevron.down").imageScale(.small)
                        }
                        .font(.amount(15))
                    }
                } else {
                    Text(currency.rawValue).font(.amount(15)).foregroundStyle(Folio.muted)
                }
            }
            if let hint {
                Text(hint).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
            }
        }
    }
}

/// A date that can be left empty ("Travel date"): a switch, then the picker.
struct OptionalDateRow: View {
    @Environment(AppModel.self) private var model
    let label: String
    @Binding var iso: String?
    var from: String? = nil

    var body: some View {
        Toggle(isOn: Binding(get: { iso != nil }, set: { iso = $0 ? (iso ?? from ?? model.me?.today) : nil })) {
            FieldLabel(text: label)
        }
        if iso != nil {
            DatePicker(label, selection: Binding(get: { ISODay.date(iso) ?? .now }, set: { iso = ISODay.string($0) }),
                       in: (ISODay.date(from) ?? .distantPast)..., displayedComponents: .date)
                .labelsHidden()
        }
    }
}

/// A customer or supplier field: tap to search, or to add someone new.
struct PartyField: View {
    @Environment(AppModel.self) private var model
    let kind: String
    let label: String
    @Binding var value: PartyRef?
    var optional = false
    @State private var picking = false

    var body: some View {
        Button {
            picking = true
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    FieldLabel(text: label)
                    Text(value?.name ?? model.t(kind == "customer" ? "Search customers…" : "Search suppliers…"))
                        .font(.folio(16, value == nil ? .regular : .semibold, model.language))
                        .foregroundStyle(value == nil ? Folio.muted : Folio.ink)
                }
                Spacer()
                if optional, value != nil {
                    Button {
                        value = nil
                    } label: {
                        Image(systemName: "xmark.circle.fill").foregroundStyle(Folio.muted)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(model.t("Clear"))
                }
                Image(systemName: "chevron.forward").foregroundStyle(Folio.muted).imageScale(.small)
            }
        }
        .buttonStyle(.plain)
        .sheet(isPresented: $picking) {
            PartyPickerSheet(kind: kind) { value = $0 }
        }
    }
}

/// Search the customers (or suppliers); type a name that isn't there to add it.
struct PartyPickerSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let kind: String
    let onPick: (PartyRef) -> Void
    @State private var search = ""
    @State private var results: [Party] = []
    @State private var error: String?
    @State private var adding = false
    @State private var key = APIClient.newIdempotencyKey()

    var body: some View {
        NavigationStack {
            List {
                if let error { ErrorNote(message: error).listRowSeparator(.hidden) }
                let typed = search.trimmingCharacters(in: .whitespaces)
                if !typed.isEmpty, model.can("parties.write"), !results.contains(where: { $0.name.caseInsensitiveCompare(typed) == .orderedSame }) {
                    Button {
                        Task { await add(typed) }
                    } label: {
                        Label(model.t("+ Add “{name}”", ["name": typed]), systemImage: "person.badge.plus")
                            .font(.folio(15, .semibold, model.language))
                    }
                    .disabled(adding)
                }
                ForEach(results) { p in
                    Button {
                        onPick(PartyRef(id: p.id, name: p.name))
                        dismiss()
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.name).font(.folio(15, .semibold, model.language)).foregroundStyle(Folio.ink)
                                if let phone = p.phone {
                                    Text(phone).font(.folio(12)).foregroundStyle(Folio.muted).environment(\.layoutDirection, .leftToRight)
                                }
                            }
                            Spacer()
                            if p.balances.values.contains(where: { $0 != 0 }) {
                                Text(model.balances(p.balances)).font(.amount(13)).foregroundStyle(Folio.muted)
                            }
                        }
                    }
                }
            }
            .listStyle(.plain)
            .navigationTitle(model.t(kind == "customer" ? "Customer" : "Supplier"))
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always),
                        prompt: model.t(kind == "customer" ? "Search customers…" : "Search suppliers…"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
            }
            .task(id: search) {
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled else { return }
                do {
                    results = try await model.client.parties(kind: kind, search: search, limit: 30).value.filter { !$0.archived }
                    error = nil
                } catch {
                    self.error = model.handle(error)
                }
            }
        }
    }

    private func add(_ name: String) async {
        adding = true
        defer { adding = false }
        do {
            let created = try await model.client.createParty(NewParty(kind: kind, name: name), idempotencyKey: key)
            onPick(PartyRef(id: created.id, name: name))
            dismiss()
        } catch {
            self.error = model.handle(error)
            key = model.keyAfter(error, key)
        }
    }
}

/// A sum worked out as you type: "Your profit +$50.00".
struct ResultRow: View {
    @Environment(AppModel.self) private var model
    let label: String
    let value: String
    var tone: Color = Folio.ink
    var hint: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label).font(.folio(15, .semibold, model.language))
                Spacer()
                Text(value).font(.amount(18, .bold)).foregroundStyle(tone)
            }
            if let hint {
                Text(hint).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
            }
        }
        .padding(.vertical, 2)
    }
}

/// After saving: a short confirmation the screen shows before closing.
struct SavedNote: View {
    @Environment(AppModel.self) private var model
    let text: String

    var body: some View {
        Label(text, systemImage: "checkmark.circle.fill")
            .font(.folio(15, .semibold, model.language))
            .foregroundStyle(Folio.paid)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Folio.paidSoft, in: RoundedRectangle(cornerRadius: 10))
    }
}
