import FolioKit
import LocalAuthentication
import Observation
import SwiftUI
import UIKit
import UserNotifications

/// The app's state: who is signed in, which language, which server, and a
/// counter that moves whenever the books change anywhere (this phone, the
/// website, another phone), so open screens load again.
@MainActor
@Observable
final class AppModel {
    enum Phase {
        case starting
        case signedOut
        case choosePassword(Me)
        case ready(Me)
        case needsUpdate(String)
    }

    enum Tab: Hashable { case home, bookings, people, money, settings }

    var phase: Phase = .starting
    /// Moves when the books change; screens use it as their `.task(id:)`.
    var dataVersion = 0

    /// A short confirmation shown over the app after a save ("Booking saved"),
    /// with a success tap. Goes by itself after a moment.
    struct Toast: Equatable {
        let id = UUID()
        let text: String
    }
    private(set) var toast: Toast?
    /// Counts successful saves, for the success haptic.
    private(set) var saves = 0

    func saved(_ text: String) {
        let toast = Toast(text: text)
        self.toast = toast
        saves += 1
        Task {
            try? await Task.sleep(for: .seconds(2.2))
            if self.toast == toast { self.toast = nil }
        }
    }
    var tab: Tab = .home
    /// The Bookings tab's open screens: a notification about a booking opens it here.
    var bookingsPath: [Int] = []

    var language: Language {
        didSet {
            UserDefaults.standard.set(language.rawValue, forKey: Keys.language)
            localizer = .load(language)
            // Notifications are worded on the server, in the language it was last told.
            if pushWanted, deviceToken != nil { Task { await sendPushToken() } }
        }
    }

    private(set) var localizer: Localizer

    var serverAddress: String {
        didSet {
            UserDefaults.standard.set(serverAddress, forKey: Keys.server)
            client = Self.makeClient(serverAddress)
            sync = SyncMonitor(client: client)
        }
    }

    private(set) var client: APIClient
    private(set) var sync: SyncMonitor

    /// Whether this server can send notifications at all (it has an Apple key).
    /// Light or dark by hand, or follow the phone (Settings → Appearance).
    var appearance: Appearance {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: Keys.appearance) }
    }

    /// The agency's logo for PDFs, kept for the version it was fetched at.
    private var logo: (version: String, image: UIImage)?

    /// The agency's logo for invoices, receipts and statements, or nil when it
    /// has none or it can't be had (the PDF is then made without it).
    func agencyLogo() async -> UIImage? {
        guard let version = me?.company.logoVersion else { return nil }
        if let logo, logo.version == version { return logo.image }
        guard let data = try? await client.companyLogo(version: version), let image = UIImage(data: data) else { return nil }
        logo = (version, image)
        return image
    }

    private(set) var serverSendsPush = false
    /// This person wants notifications on this phone.
    var pushWanted: Bool {
        didSet { UserDefaults.standard.set(pushWanted, forKey: Keys.push) }
    }
    private(set) var deviceToken: String?
    /// Ask for Face ID (or the passcode) when coming back to the app.
    var lockWanted: Bool {
        didSet { UserDefaults.standard.set(lockWanted, forKey: Keys.lock) }
    }
    private(set) var locked = false

    /// Marketing screenshots (ios/screenshots.sh): in debug builds the launch
    /// environment can sign in to a demo server and open one screen ("home",
    /// "booking", "pay", "report"…). Always nil in App Store builds.
    let shot: String?

    private enum Keys {
        static let appearance = "folio.appearance"
        static let language = "folio.language"
        static let server = "folio.server"
        static let push = "folio.push"
        static let lock = "folio.lock"
        static let onboarded = "folio.onboarded"
    }

    /// The introduction has been seen or skipped: it shows once, on the first
    /// start, before signing in.
    var onboarded: Bool {
        didSet { if shot == nil { UserDefaults.standard.set(onboarded, forKey: Keys.onboarded) } }
    }

    init() {
        let defaults = UserDefaults.standard
        #if DEBUG
        let env = ProcessInfo.processInfo.environment
        let shot = env["FOLIO_SHOT"].flatMap { $0.isEmpty ? nil : $0 }
        #else
        let env: [String: String] = [:]
        let shot: String? = nil
        #endif
        self.shot = shot
        let saved = defaults.string(forKey: Keys.language).flatMap(Language.init(rawValue:))
        let system = Locale.preferredLanguages.first ?? "en"
        let language = env["FOLIO_SHOT_LANG"].flatMap(Language.init(rawValue:))
            ?? saved ?? (system.hasPrefix("ckb") || system.hasPrefix("ku") ? .ckb : system.hasPrefix("ar") ? .ar : .en)
        self.language = language
        localizer = .load(language)
        let address = env["FOLIO_SHOT_SERVER"] ?? defaults.string(forKey: Keys.server)
            ?? Bundle.main.object(forInfoDictionaryKey: "FolioServerURL") as? String ?? ""
        serverAddress = address
        // Locals, not self.client: the model isn't fully set up yet.
        let api = Self.makeClient(address, screenshots: shot != nil)
        client = api
        sync = SyncMonitor(client: api)
        // Someone already signed in (an update of the app) has no need of it.
        let seen = defaults.bool(forKey: Keys.onboarded) || api.isSignedIn
        if seen, shot == nil { defaults.set(true, forKey: Keys.onboarded) }
        onboarded = shot.map { $0 != "onboarding" } ?? seen
        pushWanted = defaults.bool(forKey: Keys.push)
        appearance = defaults.string(forKey: Keys.appearance).flatMap(Appearance.init(rawValue:)) ?? .system
        let lock = shot == nil && defaults.bool(forKey: Keys.lock)
        lockWanted = lock
        // Locked from the start when the app opens fresh.
        locked = lock
    }

    private static func makeClient(_ address: String, screenshots: Bool = false) -> APIClient {
        APIClient(
            baseURL: URL(string: address.trimmingCharacters(in: .whitespaces)) ?? URL(string: "https://invalid.example")!,
            // Screenshot runs use unsigned Simulator builds, which can't use the Keychain.
            tokens: screenshots ? MemoryTokenStore() as TokenStore : KeychainTokenStore(),
            cache: screenshots ? nil : .standard()
        )
    }

    var me: Me? {
        if case let .ready(me) = phase { return me }
        return nil
    }

    func can(_ permission: String) -> Bool { me?.can(permission) ?? false }
    /// Saving is possible: the subscription hasn't ended.
    var canWrite: Bool { me?.subscription.writable ?? false }
    /// Today's exchange rates.
    var rates: Rates { me?.rates ?? [:] }

    // MARK: Words, money and dates in the reader's language

    func t(_ key: String, _ vars: [String: CustomStringConvertible] = [:]) -> String {
        localizer.t(key, vars)
    }

    func tp(_ one: String, _ other: String, _ n: Int) -> String {
        localizer.tp(one, other, n)
    }

    func money(_ minor: Int?, _ currency: Currency, sign: Bool = false) -> String {
        MoneyFormat.string(minor, currency, sign: sign, language: language)
    }

    func balances(_ balances: Balances, empty: String = "—") -> String {
        MoneyFormat.balances(balances, language: language, empty: empty)
    }

    func date(_ iso: String?, short: Bool = false) -> String {
        DateFormat.day(iso, short: short, language: language)
    }

    /// "Cash box – USD", "Rent" and other built-in names, translated.
    func accountName(_ name: String) -> String { Labels.accountName(name, localizer) }

    /// A cash box in a picker: "Cash box – USD", with the currency added when the name lacks it.
    func boxName(_ a: Account) -> String {
        let name = accountName(a.name)
        guard let c = a.currency, !a.name.contains(c.rawValue) else { return name }
        return "\(name) (\(c))"
    }

    /// An entry's description as the server wrote it, translated.
    func memo(_ text: String?) -> String { Labels.memo(text, localizer) }

    // MARK: Signing in and out

    func start() async {
        if let shot {
            await openForScreenshot(shot)
            return
        }
        // Alongside, not after: it shouldn't hold anything up.
        Task { serverSendsPush = (try? await client.publicConfig().push) ?? false }
        guard client.isSignedIn else {
            phase = .signedOut
            return
        }
        // Open at once on the agency as it was last time; the server's answer
        // replaces it a moment later (or signs out, if the sign-in has ended).
        if case .starting = phase, let saved = await client.saved({ try await $0.me() }), !saved.user.mustChangePassword {
            phase = .ready(saved)
        }
        await refreshMe()
    }

    /// Fetches the other tabs' lists in the background after opening, so each
    /// tab shows its list the moment it's tapped. Their screens still ask the
    /// server again when they open.
    private func warmUp() {
        let client = client
        let money = can("cash.write")
        Task.detached(priority: .utility) {
            async let bookings = client.bookings()
            async let customers = client.parties(kind: "customer")
            _ = try? await bookings
            _ = try? await customers
            if money {
                async let accounts = client.accounts()
                async let vouchers = client.vouchers(limit: 30)
                _ = try? await accounts
                _ = try? await vouchers
            }
        }
    }

    /// Screenshots: sign in with the demo account from the launch environment
    /// and open the screen asked for. Views open their own sheets for "pay",
    /// "newbooking" and "report" when they see `shot`.
    private func openForScreenshot(_ shot: String) async {
        let env = ProcessInfo.processInfo.environment
        guard shot != "signin", shot != "onboarding", let email = env["FOLIO_SHOT_EMAIL"], let password = env["FOLIO_SHOT_PASSWORD"] else {
            phase = .signedOut
            return
        }
        do {
            try await client.signIn(email: email, password: password, device: "Screenshots")
        } catch {
            phase = .signedOut
            return
        }
        await refreshMe()
        switch shot {
        case "bookings", "newbooking": tab = .bookings
        case "booking", "pay":
            tab = .bookings
            if let id = env["FOLIO_SHOT_BOOKING"].flatMap(Int.init) { bookingsPath = [id] }
        case "people": tab = .people
        case "money", "report": tab = .money
        case "settings": tab = .settings
        default: tab = .home
        }
    }

    func signIn(email: String, password: String) async throws {
        try await client.signIn(email: email, password: password, device: UIDevice.current.name)
        locked = false
        await refreshMe()
    }

    func refreshMe() async {
        do {
            let me = try await client.me()
            phase = me.user.mustChangePassword ? .choosePassword(me) : .ready(me)
            if case .ready = phase {
                warmUp()
                await startSync()
                // A fresh sign-in has no token on the server yet: send it again.
                if pushWanted { UIApplication.shared.registerForRemoteNotifications() }
            }
        } catch {
            _ = handle(error)
            if case .starting = phase { phase = .signedOut }
        }
    }

    func signOut() async {
        await sync.stop()
        await client.signOut() // the server forgets this phone's notifications with the sign-in
        phase = .signedOut
        tab = .home
        bookingsPath = []
        logo = nil
    }

    /// What to do about an error: some change the whole app (signed out,
    /// too old); the rest come back as a message for the screen to show.
    func handle(_ error: Error) -> String? {
        guard let error = error as? APIError else { return t("Something went wrong on our side. Please try again.") }
        switch error {
        case .signedOut:
            client.tokens.save(nil)
            client.cache?.clear()
            phase = .signedOut
            return nil
        case .passwordChangeRequired:
            Task { await refreshMe() }
            return nil
        case let .upgradeRequired(message):
            phase = .needsUpdate(message)
            return nil
        case .readOnly:
            // Not the server's "renew to keep working": the App Store does not
            // allow pointing people to pay outside it. Subscriptions are the website's.
            Task { await refreshMe() }
            return t("This account is read-only for now. Your data is safe, and you can still look at everything.")
        default:
            return t(error.message)
        }
    }

    // MARK: Staying in step with the website

    private func startSync() async {
        await sync.start { [weak self] _ in
            guard let self else { return }
            await self.changedHere()
        }
    }

    /// Back on screen: ask right away instead of waiting for the next check.
    func becameActive() {
        guard case .ready = phase else { return }
        Task {
            if let result = await sync.checkNow(), result.changed { dataVersion += 1 }
        }
    }

    /// The retry key for a form's next Save. A save the server answered (a
    /// mistake to fix) needs a fresh key, or Save would get the same answer
    /// back; one that never got through keeps its key, so it can't save twice.
    func keyAfter(_ error: Error, _ key: String) -> String {
        if let e = error as? APIError, case .offline = e { return key }
        return APIClient.newIdempotencyKey()
    }

    /// After this phone saved something: show it now.
    func changedHere() {
        dataVersion += 1
    }

    /// Open a booking, e.g. from a notification.
    func open(bookingId: Int) {
        tab = .bookings
        bookingsPath = [bookingId]
    }

    // MARK: Notifications

    /// Turn notifications on (asks iOS first) or off for this phone.
    func setPush(_ on: Bool) async {
        if on {
            let granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
            pushWanted = granted
            if granted { UIApplication.shared.registerForRemoteNotifications() }
        } else {
            pushWanted = false
            try? await client.unregisterPush()
        }
    }

    /// iOS gave this phone its address for notifications.
    func didRegister(deviceToken data: Data) {
        deviceToken = data.map { String(format: "%02x", $0) }.joined()
        Task { await sendPushToken() }
    }

    private func sendPushToken() async {
        guard pushWanted, let deviceToken, me != nil else { return }
        #if DEBUG
        let sandbox = true // run from Xcode: Apple's test service
        #else
        let sandbox = false
        #endif
        try? await client.registerPush(token: deviceToken, sandbox: sandbox, language: language)
    }

    // MARK: Face ID lock

    /// Left the app: lock it, so the books aren't open on a phone left on a desk.
    func wentToBackground() {
        if lockWanted, me != nil { locked = true }
    }

    func unlock() async {
        let context = LAContext()
        var error: NSError?
        // Face ID or Touch ID, with the phone's passcode when that fails.
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
            locked = false // no passcode set on this phone: nothing to unlock with
            return
        }
        if (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: t("Unlock Folio"))) == true {
            locked = false
        }
    }

    /// Turning the lock on checks it works first.
    func setLock(_ on: Bool) async {
        guard on else {
            lockWanted = false
            return
        }
        let context = LAContext()
        lockWanted = (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: t("Unlock Folio"))) == true
    }
}

/// The app's colours: the phone's setting, or always light or always dark.
enum Appearance: String, CaseIterable {
    case system, light, dark

    var colorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}
