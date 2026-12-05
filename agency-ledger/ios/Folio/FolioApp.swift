import FolioKit
import SwiftUI

@main
struct FolioApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                // Kurdish reads right to left: SwiftUI mirrors the layout.
                .environment(\.layoutDirection, model.language.isRightToLeft ? .rightToLeft : .leftToRight)
                .environment(\.locale, Locale(identifier: model.language.rawValue))
                .tint(Folio.actionText)
                .task { await model.start() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { model.becameActive() }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        switch model.phase {
        case .starting:
            ZStack {
                Folio.page.ignoresSafeArea()
                ProgressView()
            }
        case .signedOut:
            SignInView()
        case let .choosePassword(me):
            ChoosePasswordView(name: me.user.name)
        case .ready:
            MainView()
        case let .needsUpdate(message):
            NeedsUpdateView(message: message)
        }
    }
}

struct MainView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        TabView {
            HomeView()
                .tabItem { Label(model.t("Home"), systemImage: "square.grid.2x2") }
            BookingsView()
                .tabItem { Label(model.t("Bookings"), systemImage: "ticket") }
            CustomersView()
                .tabItem { Label(model.t("Customers"), systemImage: "person.2") }
            SettingsView()
                .tabItem { Label(model.t("Settings"), systemImage: "gearshape") }
        }
    }
}

struct NeedsUpdateView: View {
    @Environment(AppModel.self) private var model
    let message: String

    var body: some View {
        VStack(spacing: 16) {
            Image("Logo").resizable().scaledToFit().frame(height: 44)
            Text(model.t(message))
                .font(.folio(17, .medium, model.language))
                .multilineTextAlignment(.center)
                .foregroundStyle(Folio.ink)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Folio.page)
    }
}
