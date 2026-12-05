import FolioKit
import SwiftUI

struct CustomersView: View {
    @Environment(AppModel.self) private var model
    @State private var search = ""
    @State private var data: Fetched<[Party]>?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                if let data, data.fromCache { OfflineNote(savedAt: data.savedAt).listRowSeparator(.hidden) }
                if let error { ErrorNote(message: error).listRowSeparator(.hidden) }
                ForEach(data?.value ?? []) { c in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(c.name).font(.folio(15, .semibold, model.language)).foregroundStyle(Folio.ink)
                            if let phone = c.phone { Text(phone).font(.folio(13)).foregroundStyle(Folio.muted) }
                        }
                        Spacer()
                        if c.balances.values.contains(where: { $0 > 0 }) {
                            // Money a customer owes is "to collect": a word and a colour.
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(model.balances(c.balances)).font(.amount(14)).foregroundStyle(Folio.collect)
                                StatusBadge(text: model.t("Owes you"), tone: .collect)
                            }
                        } else {
                            StatusBadge(text: model.t("Settled"), tone: .neutral)
                        }
                    }
                    .padding(.vertical, 2)
                }
            }
            .listStyle(.plain)
            .navigationTitle(model.t("Customers"))
            .searchable(text: $search, prompt: model.t("Search"))
            .refreshable { await load() }
            .task(id: "\(search)|\(model.dataVersion)") {
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled else { return }
                await load()
            }
        }
    }

    private func load() async {
        do {
            data = try await model.client.customers(search: search)
            error = nil
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var devices: [Device] = []

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                if let me = model.me {
                    Section {
                        Text(me.user.name).font(.folio(17, .semibold, model.language))
                        Text(me.user.email).font(.folio(14)).foregroundStyle(Folio.muted)
                        Text(me.company.name).font(.folio(14, .regular, model.language)).foregroundStyle(Folio.muted)
                    }
                }
                Section(model.t("Language / زمان")) {
                    Picker("", selection: $model.language) {
                        ForEach(Language.allCases, id: \.self) { Text($0.name).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section(model.t("Where you are signed in")) {
                    ForEach(devices) { d in
                        HStack {
                            Image(systemName: d.kind == "app" ? "iphone" : "desktopcomputer").foregroundStyle(Folio.muted)
                            VStack(alignment: .leading) {
                                Text(d.device ?? model.t(d.kind == "app" ? "Folio app" : "A web browser"))
                                Text(model.t("Last used {when}", ["when": model.date(d.lastUsedAt ?? d.createdAt)]))
                                    .font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                            }
                            Spacer()
                            if d.current { StatusBadge(text: model.t("This device"), tone: .paid) }
                        }
                    }
                }
                Section(model.t("Server")) {
                    Text(model.serverAddress).font(.folio(14)).foregroundStyle(Folio.muted)
                        .environment(\.layoutDirection, .leftToRight)
                }
                Section {
                    Button(model.t("Sign out"), role: .destructive) { Task { await model.signOut() } }
                }
            }
            .navigationTitle(model.t("Settings"))
            .task { devices = (try? await model.client.devices()) ?? [] }
        }
    }
}
