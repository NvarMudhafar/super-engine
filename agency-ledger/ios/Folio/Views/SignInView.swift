import FolioKit
import SwiftUI

struct SignInView: View {
    @Environment(AppModel.self) private var model
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        @Bindable var model = model
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Picker("", selection: $model.language) {
                    ForEach(Language.allCases, id: \.self) { Text($0.name).tag($0) }
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 220)
                .frame(maxWidth: .infinity, alignment: .trailing)

                Image(model.language == .ckb ? "LogoSorani" : "Logo")
                    .resizable()
                    .scaledToFit()
                    .frame(height: 48)
                    .padding(.top, 24)

                Text(model.t("Sign in"))
                    .font(.folio(30, .bold, model.language))
                    .foregroundStyle(Folio.ink)

                VStack(alignment: .leading, spacing: 6) {
                    Text(model.t("Email")).font(.folio(13, .semibold, model.language)).foregroundStyle(Folio.muted)
                    TextField("", text: $email)
                        .textContentType(.username)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .environment(\.layoutDirection, .leftToRight)
                        .fieldStyle()
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text(model.t("Password")).font(.folio(13, .semibold, model.language)).foregroundStyle(Folio.muted)
                    SecureField("", text: $password)
                        .textContentType(.password)
                        .environment(\.layoutDirection, .leftToRight)
                        .fieldStyle()
                }

                if let error { ErrorNote(message: error) }

                Button {
                    Task { await signIn() }
                } label: {
                    if busy { ProgressView().tint(.white) } else { Text(model.t("Sign in")) }
                }
                .buttonStyle(FolioButtonStyle())
                .disabled(busy || email.isEmpty || password.isEmpty)

                DisclosureGroup(model.t("Server")) {
                    TextField("https://app.example.iq", text: $model.serverAddress)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .environment(\.layoutDirection, .leftToRight)
                        .fieldStyle()
                        .padding(.top, 8)
                }
                .font(.folio(14, .medium, model.language))
                .foregroundStyle(Folio.muted)

                HStack(spacing: 16) {
                    LegalLink(page: .terms)
                    LegalLink(page: .privacy)
                }
                .frame(maxWidth: .infinity)
                .tint(Folio.muted)
            }
            .padding(24)
        }
        .background(Folio.page)
    }

    private func signIn() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await model.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
        } catch {
            self.error = model.handle(error)
        }
    }
}

struct ChoosePasswordView: View {
    @Environment(AppModel.self) private var model
    let name: String
    @State private var password = ""
    @State private var again = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Image(model.language == .ckb ? "LogoSorani" : "Logo")
                    .resizable().scaledToFit().frame(height: 44).padding(.top, 32)
                Text(model.t("Choose your own password"))
                    .font(.folio(26, .bold, model.language))
                    .foregroundStyle(Folio.ink)
                Text(model.t("Hello {name}. You signed in with a temporary password. Choose your own to continue: only you will know it.", ["name": name]))
                    .font(.folio(15, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                SecureField(model.t("New password"), text: $password).textContentType(.newPassword).fieldStyle()
                SecureField(model.t("Type it again"), text: $again).textContentType(.newPassword).fieldStyle()
                Text(model.t("At least 8 characters.")).font(.folio(12, .regular, model.language)).foregroundStyle(Folio.muted)
                if let error { ErrorNote(message: error) }
                Button {
                    Task { await save() }
                } label: {
                    if busy { ProgressView().tint(.white) } else { Text(model.t("Save and continue")) }
                }
                .buttonStyle(FolioButtonStyle())
                .disabled(busy || password.count < 8)
                Button(model.t("Sign out")) { Task { await model.signOut() } }
                    .frame(maxWidth: .infinity)
            }
            .padding(24)
        }
        .background(Folio.page)
    }

    private func save() async {
        guard password == again else {
            error = model.t("The two passwords are not the same.")
            return
        }
        busy = true
        defer { busy = false }
        do {
            try await model.client.changePassword(to: password)
            await model.refreshMe()
        } catch {
            self.error = model.handle(error)
        }
    }
}

extension View {
    /// Folio's input: 16 pt text (no zoom), 8 pt corners, a visible edge.
    func fieldStyle() -> some View {
        self
            .font(.custom("Manrope", size: 16))
            .padding(.horizontal, 12)
            .frame(minHeight: 46)
            .background(Folio.surface, in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color(light: 0x7D8F8B, dark: 0x6A7C78), lineWidth: 1))
    }
}
