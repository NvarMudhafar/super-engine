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

    private enum Keys {
        static let language = "folio.language"
        static let server = "folio.server"
        static let push = "folio.push"
        static let lock = "folio.lock"
    }

    init() {
        let defaults = UserDefaults.standard
        let saved = defaults.string(forKey: Keys.language).flatMap(Language.init(rawValue:))
        let system = Locale.preferredLanguages.first ?? "en"
        let language = saved ?? (system.hasPrefix("ckb") || system.hasPrefix("ku") ? .ckb : .en)
        self.language = language
        localizer = .load(language)
        let address = defaults.string(forKey: Keys.server)
            ?? Bundle.main.object(forInfoDictionaryKey: "FolioServerURL") as? String ?? ""
        serverAddress = address
        // Locals, not self.client: the model isn't fully set up yet.
        let api = Self.makeClient(address)
        client = api
        sync = SyncMonitor(client: api)
        pushWanted = defaults.bool(forKey: Keys.push)
        let lock = defaults.bool(forKey: Keys.lock)
        lockWanted = lock
        // Locked from the start when the app opens fresh.
        locked = lock
    }

    private static func makeClient(_ address: String) -> APIClient {
        APIClient(
            baseURL: URL(string: address.trimmingCharacters(in: .whitespaces)) ?? URL(string: "https://invalid.example")!,
            tokens: KeychainTokenStore(),
            cache: .standard()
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

    /// An entry's description as the server wrote it, translated.
    func memo(_ text: String?) -> String { Labels.memo(text, localizer) }

    // MARK: Signing in and out

    func start() async {
        if client.isSignedIn { await refreshMe() } else { phase = .signedOut }
        serverSendsPush = (try? await client.publicConfig().push) ?? false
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
    }

    /// What to do about an error: some change the whole app (signed out,
    /// too old); the rest come back as a message for the screen to show.
    func handle(_ error: Error) -> String? {
        guard let error = error as? APIError else { return t("Something went wrong on our side. Please try again.") }
        switch error {
        case .signedOut:
            client.tokens.save(nil)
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
