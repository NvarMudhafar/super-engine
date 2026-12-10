import FolioKit
import SwiftUI

@main
struct FolioApp: App {
    // The delegate holds the model, so a tapped notification can reach it.
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var scenePhase

    /// Iraq's month names and Western digits in Kurdish and Arabic.
    static func locale(_ language: Language) -> String {
        switch language {
        case .en: "en_GB"
        case .ckb: "ckb@numbers=latn"
        case .ar: "ar_IQ@numbers=latn"
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(delegate.model)
                // Kurdish and Arabic read right to left: SwiftUI mirrors the layout.
                .environment(\.layoutDirection, delegate.model.language.isRightToLeft ? .rightToLeft : .leftToRight)
                // Kurdish or Iraqi Arabic with Western digits (as on receipts and the website);
                // day-first dates in English.
                .environment(\.locale, Locale(identifier: Self.locale(delegate.model.language)))
                .tint(Folio.actionText)
                // Settings → Appearance: the phone's setting, or always light or dark.
                .preferredColorScheme(delegate.model.appearance.colorScheme)
                .task { await delegate.model.start() }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active: delegate.model.becameActive()
            case .background: delegate.model.wentToBackground()
            default: break
            }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            switch model.phase {
            case .starting:
                ZStack {
                    Folio.page.ignoresSafeArea()
                    ProgressView()
                }
            case .signedOut:
                if model.onboarded {
                    SignInView()
                } else {
                    OnboardingView()
                }
            case let .choosePassword(me):
                ChoosePasswordView(name: me.user.name)
            case .ready:
                MainView()
            case let .needsUpdate(message):
                NeedsUpdateView(message: message)
            }
        }
        .overlay {
            if model.locked, model.me != nil { LockView() }
        }
        // "Saved" after every save, with a success tap.
        .overlay(alignment: .top) {
            if let toast = model.toast {
                ToastView(text: toast.text)
                    .padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .id(toast.id)
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.85), value: model.toast)
        .sensoryFeedback(.success, trigger: model.saves)
    }
}

struct MainView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.tab) {
            HomeView()
                .tabItem { Label(model.t("Home"), systemImage: "square.grid.2x2") }
                .tag(AppModel.Tab.home)
            BookingsView()
                .tabItem { Label(model.t("Bookings"), systemImage: "ticket") }
                .tag(AppModel.Tab.bookings)
            PeopleView()
                .tabItem { Label(model.t(model.can("finance.view") ? "People" : "Customers"), systemImage: "person.2") }
                .tag(AppModel.Tab.people)
            // Cash boxes, paying suppliers and expenses: owners and accountants.
            if model.can("cash.write") {
                MoneyView()
                    .tabItem { Label(model.t("Money"), systemImage: "banknote") }
                    .tag(AppModel.Tab.money)
            }
            SettingsView()
                .tabItem { Label(model.t("Settings"), systemImage: "gearshape") }
                .tag(AppModel.Tab.settings)
        }
        .sensoryFeedback(.selection, trigger: model.tab)
    }
}

/// Covers the books until Face ID (or the passcode) says it's you.
struct LockView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(spacing: 24) {
            Image(model.language == .ckb ? "LogoSorani" : "Logo").resizable().scaledToFit().frame(height: 44)
            Button {
                Task { await model.unlock() }
            } label: {
                Label(model.t("Unlock Folio"), systemImage: "faceid")
            }
            .buttonStyle(FolioButtonStyle())
            .frame(maxWidth: 280)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Folio.page.ignoresSafeArea())
        .task { await model.unlock() }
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
