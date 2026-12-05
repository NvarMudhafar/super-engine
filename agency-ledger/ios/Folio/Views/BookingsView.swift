import FolioKit
import SwiftUI

struct BookingsView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var data: Fetched<BookingList>?
    @State private var error: String?

    var body: some View {
        NavigationStack {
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
    @Environment(AppModel.self) private var model
    let id: Int
    @State private var data: Fetched<BookingDetail>?
    @State private var error: String?
    @State private var takingPayment = false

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
            if let detail = data?.value, canTakePayment(detail) {
                Button(model.t("Customer paid")) { takingPayment = true }
            }
        }
        .sheet(isPresented: $takingPayment) {
            if let detail = data?.value { CustomerPaidView(detail: detail) }
        }
        .refreshable { await load() }
        .task(id: model.dataVersion) { await load() }
    }

    private func canTakePayment(_ d: BookingDetail) -> Bool {
        d.booking.status == "active" && d.left > 0 && (model.me?.can("receipts.write") ?? false) && (model.me?.subscription.writable ?? false)
    }

    @ViewBuilder
    private func content(_ d: BookingDetail) -> some View {
        let b = d.booking
        let due = b.price - b.refundedPrice
        HStack {
            Text(model.t(Service.label(b.service)))
                .font(.folio(22, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Spacer()
            if b.status == "void" {
                StatusBadge(text: model.t("Deleted"), tone: .overdue)
            } else if d.received >= due {
                StatusBadge(text: model.t("Paid"), tone: .paid)
            } else if d.received > 0 {
                StatusBadge(text: model.t("Part paid · {amount} left", ["amount": model.money(d.left, b.priceCurrency)]), tone: .collect)
            } else {
                StatusBadge(text: model.t("Not paid yet"), tone: .collect)
            }
        }
        Card {
            DetailRow(label: model.t("Customer"), value: d.customer.name)
            if let phone = d.customer.phone { DetailRow(label: model.t("Phone"), value: phone) }
            if let description = b.description { DetailRow(label: model.t("Description"), value: description) }
            if let passengers = b.passengers, !passengers.isEmpty { DetailRow(label: model.t("Passengers"), value: passengers) }
            if let reference = b.reference { DetailRow(label: model.t("Reference"), value: reference) }
            if let travel = b.travelDate { DetailRow(label: model.t("Travel date"), value: model.date(travel)) }
            DetailRow(label: model.t("Date"), value: model.date(b.date))
        }
        Card {
            DetailRow(label: model.t("Price"), value: model.money(b.price, b.priceCurrency))
            if b.refundedPrice > 0 { DetailRow(label: model.t("Refunded"), value: model.money(-b.refundedPrice, b.priceCurrency)) }
            DetailRow(label: model.t("Paid so far"), value: model.money(d.received, b.priceCurrency))
            if d.left > 0 { DetailRow(label: model.t("Left to pay"), value: model.money(d.left, b.priceCurrency), valueColor: Folio.collect) }
            // Cost and profit: owners and accountants only (the server leaves them out for agents).
            if let cost = b.cost, let costCurrency = b.costCurrency {
                Divider().overlay(Folio.line)
                DetailRow(label: model.t("Cost"), value: model.money(cost - (b.refundedCost ?? 0), costCurrency))
            }
            if let profit = b.profitBase, let base = model.me?.company.baseCurrency {
                DetailRow(label: model.t("Your profit"), value: model.money(profit, base, sign: true), valueColor: profit < 0 ? Folio.overdue : Folio.profit)
            }
        }
        if !d.vouchers.isEmpty {
            Text(model.t("Payments for this booking"))
                .font(.folio(17, .bold, model.language))
                .foregroundStyle(Folio.ink)
            Card {
                ForEach(d.vouchers) { v in
                    DetailRow(label: "\(model.date(v.date, short: true)) · \(v.accountName)",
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
}
