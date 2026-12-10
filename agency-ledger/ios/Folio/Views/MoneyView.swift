import FolioKit
import SwiftUI

/// The profit report, cash boxes and accounts, paying suppliers and
/// expenses, and the latest money in and out. For owners and accountants.
struct MoneyView: View {
    enum Sheet: Identifiable {
        case supplier, expense
        var id: Self { self }
    }

    @Environment(AppModel.self) private var model
    @State private var accounts: Fetched<[Account]>?
    @State private var recent: Fetched<VoucherList>?
    @State private var error: String?
    @State private var sheet: Sheet?
    @State private var showReport = false

    var body: some View {
        NavigationStack {
            List {
                if let accounts, accounts.fromCache { OfflineNote(savedAt: accounts.savedAt).listRowSeparator(.hidden) }
                if let error { ErrorNote(message: error).listRowSeparator(.hidden) }

                if model.canWrite {
                    Section {
                        HStack(spacing: 10) {
                            Button(model.t("Pay a supplier")) { sheet = .supplier }.buttonStyle(FolioButtonStyle())
                            Button(model.t("Pay an expense")) { sheet = .expense }.buttonStyle(FolioButtonStyle())
                        }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    }
                }

                if model.can("finance.view") {
                    Section {
                        NavigationLink { ReportsView() } label: {
                            Label(model.t("Profit report"), systemImage: "chart.bar")
                                .font(.folio(15, .semibold, model.language))
                        }
                    }
                }

                Section(model.t("Cash boxes, bank accounts and wallets")) {
                    ForEach((accounts?.value ?? []).filter { $0.role == "money" && !$0.archived }) { a in
                        HStack {
                            Text(model.accountName(a.name)).font(.folio(15, .medium, model.language))
                            Spacer()
                            if let c = a.currency {
                                Text(model.money(a.balance ?? 0, c)).font(.amount(15))
                                    .foregroundStyle((a.balance ?? 0) < 0 ? Folio.overdue : Folio.ink)
                            }
                        }
                    }
                }

                Section(model.t("Latest money in and out")) {
                    if let rows = recent?.value.rows, rows.isEmpty {
                        Text(model.t("No money movements in this period")).foregroundStyle(Folio.muted)
                    }
                    ForEach(recent?.value.rows ?? []) { v in
                        NavigationLink(value: v) { VoucherRowView(voucher: v) }
                    }
                }
            }
            .navigationTitle(model.t("Money"))
            .navigationDestination(for: VoucherRow.self) { VoucherDetailView(voucher: $0) }
            .navigationDestination(isPresented: $showReport) { ReportsView() }
            .onAppear { if model.shot == "report" { showReport = true } }
            .refreshable { await load() }
            .task(id: model.dataVersion) { await load() }
            .sheet(item: $sheet) { which in
                switch which {
                case .supplier: PaymentView(kind: .paySupplier)
                case .expense: ExpenseView()
                }
            }
        }
    }

    private func load() async {
        // As it was last time, at once; then the server's, both at the same time.
        if accounts == nil, let saved = await model.client.saved({ try await $0.accounts() }) { accounts = saved }
        if recent == nil, let saved = await model.client.saved({ try await $0.vouchers(limit: 30) }) { recent = saved }
        let client = model.client
        do {
            async let freshAccounts = client.accounts()
            async let freshRecent = client.vouchers(limit: 30)
            let (a, r) = try await (freshAccounts, freshRecent)
            withAnimation(.smooth) {
                accounts = a
                recent = r
            }
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct VoucherRowView: View {
    @Environment(AppModel.self) private var model
    let voucher: VoucherRow

    var body: some View {
        let v = voucher
        let incoming = v.type == "receipt"
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 2) {
                Text(who(v)).font(.folio(15, .semibold, model.language)).foregroundStyle(Folio.ink).lineLimit(1)
                Text([v.ref, model.date(v.date, short: true), model.accountName(v.moneyAccountName)].joined(separator: " · "))
                    .font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
            }
            Spacer()
            // In or out: a sign as well as a colour.
            Text((incoming ? "+" : v.type == "transfer" ? "" : "−") + model.money(v.amount, v.currency))
                .font(.amount(15))
                .foregroundStyle(incoming ? Folio.profit : Folio.ink)
        }
    }

    private func who(_ v: VoucherRow) -> String {
        if let p = v.partyName { return p }
        if let c = v.counterAccountName { return model.accountName(c) }
        return model.t(v.type == "expense" ? "Expense" : "Transfer / exchange")
    }
}

struct VoucherDetailView: View {
    @Environment(AppModel.self) private var model
    let voucher: VoucherRow

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let me = model.me {
                    let doc = Documents.voucher(voucher, company: me.company, model.localizer)
                    Card {
                        Text(doc.title).font(.folio(13, .bold, model.language)).foregroundStyle(Folio.actionText)
                        if let total = doc.total { DetailRow(label: total.label, value: total.value) }
                        if case let .fields(fields) = doc.blocks.first {
                            ForEach(Array(fields.enumerated()), id: \.offset) { _, f in DetailRow(label: f.label, value: f.value) }
                        }
                        if let by = voucher.createdBy { DetailRow(label: model.t("Recorded by"), value: by) }
                    }
                    ShareDocumentButton(title: model.t(voucher.type == "receipt" ? "Share receipt" : "Share voucher"), systemImage: "doc.text") { doc }
                        .buttonStyle(FolioButtonStyle())
                }
            }
            .padding(16)
        }
        .background(Folio.page)
        .navigationTitle(voucher.ref)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// "Pay an expense": rent, salaries, electricity…, from a cash box.
struct ExpenseView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var boxes: [Account] = []
    @State private var kinds: [Account] = []
    @State private var accountId: Int?
    @State private var expenseId: Int?
    @State private var amount = ""
    @State private var date = ""
    @State private var reference = ""
    @State private var note = ""
    @State private var busy = false
    @State private var error: String?
    @State private var key = APIClient.newIdempotencyKey()
    @State private var saved: VoucherRow?

    private var box: Account? { boxes.first { $0.id == accountId } }

    var body: some View {
        NavigationStack {
            Form {
                if let saved, let me = model.me {
                    SavedNote(text: model.t("{amount} paid from {account}.", ["amount": model.money(saved.amount, saved.currency), "account": model.accountName(saved.moneyAccountName)]))
                    ShareDocumentButton(title: model.t("Share voucher")) { Documents.voucher(saved, company: me.company, model.localizer) }
                    Button(model.t("Done")) { dismiss() }
                } else {
                    Section {
                        Picker(model.t("What was it for?"), selection: $expenseId) {
                            Text(model.t("Choose…")).tag(Int?.none)
                            ForEach(kinds) { k in Text(model.accountName(k.name)).tag(Optional(k.id)) }
                        }
                        Picker(model.t("Paid from"), selection: $accountId) {
                            ForEach(boxes) { a in Text(model.boxName(a)).tag(Optional(a.id)) }
                        }
                        if let c = box?.currency {
                            MoneyField(label: model.t("Amount"), text: $amount, currency: c)
                        }
                    }
                    Section {
                        DatePicker(model.t("Date"), selection: ISODay.binding($date), displayedComponents: .date)
                        TextField(model.t("Reference"), text: $reference)
                        TextField(model.t("Note"), text: $note)
                    }
                    if let error { Section { ErrorNote(message: error) } }
                }
            }
            .navigationTitle(saved.map { model.t("{ref} saved", ["ref": $0.ref]) } ?? model.t("Pay an expense"))
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                if saved == nil {
                    ToolbarItem(placement: .cancellationAction) { Button(model.t("Cancel")) { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button(model.t("Save")) { Task { await save() } }
                            .disabled(busy || expenseId == nil || accountId == nil || amount.isEmpty)
                    }
                }
            }
        }
        .task { await prepare() }
    }

    private func prepare() async {
        guard boxes.isEmpty, let me = model.me else { return }
        date = me.today
        do {
            let all = try await model.client.accounts().value.filter { !$0.archived }
            boxes = all.filter { $0.role == "money" }
            kinds = all.filter { $0.role == "expense" }
            accountId = (boxes.first { $0.currency == me.company.baseCurrency } ?? boxes.first)?.id
        } catch {
            self.error = model.handle(error)
        }
    }

    private func save() async {
        guard let box, let c = box.currency, let expenseId else { return }
        guard let minor = typedAmount(amount, c), minor > 0 else {
            error = model.t("Enter an amount.")
            return
        }
        busy = true
        error = nil
        defer { busy = false }
        let input = VoucherInput.expense(date: date, moneyAccountId: box.id, amount: minor, expenseAccountId: expenseId,
                                         reference: reference.isEmpty ? nil : reference, memo: note.isEmpty ? nil : note)
        do {
            let created = try await model.client.recordVoucher(input, idempotencyKey: key)
            model.changedHere()
            model.saved(model.t("Saved"))
            saved = try? await model.client.voucher(created.id)
            if saved == nil { dismiss() }
        } catch {
            self.error = model.handle(error)
            key = model.keyAfter(error, key)
        }
    }
}
