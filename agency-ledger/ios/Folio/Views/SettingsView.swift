import FolioKit
import SwiftUI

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
                Section(model.t("Appearance")) {
                    Picker("", selection: $model.appearance) {
                        Text(model.t("Automatic")).tag(Appearance.system)
                        Text(model.t("Light")).tag(Appearance.light)
                        Text(model.t("Dark")).tag(Appearance.dark)
                    }
                    .pickerStyle(.segmented)
                }

                // Customers paying and refunds waiting: for whoever handles the money.
                if model.serverSendsPush, model.can("finance.view") || model.can("cash.write") {
                    Section {
                        Toggle(model.t("Tell me when a customer pays"), isOn: Binding(
                            get: { model.pushWanted },
                            set: { on in Task { await model.setPush(on) } }))
                    } header: {
                        Text(model.t("Notifications"))
                    } footer: {
                        Text(model.t("Also when a refund is waiting for you to hand back. Only on this phone, and only while you are signed in."))
                    }
                }

                Section {
                    Toggle(model.t("Lock with Face ID"), isOn: Binding(
                        get: { model.lockWanted },
                        set: { on in Task { await model.setLock(on) } }))
                } footer: {
                    Text(model.t("Folio asks for Face ID or your phone’s passcode each time you come back to it."))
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
                    LegalLink(page: .terms)
                    LegalLink(page: .privacy)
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

/// The Terms of Service and Privacy Policy, on the server's website (Safari opens them).
struct LegalLink: View {
    enum Page: String { case terms, privacy }
    @Environment(AppModel.self) private var model
    let page: Page

    var body: some View {
        if let url = URL(string: model.serverAddress)?.appending(path: page.rawValue) {
            Link(destination: url) {
                Text(model.t(page == .terms ? "Terms of Service" : "Privacy Policy"))
                    .font(.folio(15, .regular, model.language))
            }
        }
    }
}
