import FolioKit
import Observation
import SwiftUI
import UIKit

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

    var phase: Phase = .starting
    /// Moves when the books change; screens use it as their `.task(id:)`.
    var dataVersion = 0

    var language: Language {
        didSet {
            UserDefaults.standard.set(language.rawValue, forKey: Keys.language)
            localizer = .load(language)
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

    private enum Keys {
        static let language = "folio.language"
        static let server = "folio.server"
    }

    init() {
        let saved = UserDefaults.standard.string(forKey: Keys.language).flatMap(Language.init(rawValue:))
        let system = Locale.preferredLanguages.first ?? "en"
        let language = saved ?? (system.hasPrefix("ckb") || system.hasPrefix("ku") ? .ckb : .en)
        self.language = language
        localizer = .load(language)
        let address = UserDefaults.standard.string(forKey: Keys.server)
            ?? Bundle.main.object(forInfoDictionaryKey: "FolioServerURL") as? String ?? ""
        serverAddress = address
        client = Self.makeClient(address)
        sync = SyncMonitor(client: client)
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

    // MARK: Signing in and out

    func start() async {
        if client.isSignedIn { await refreshMe() } else { phase = .signedOut }
    }

    func signIn(email: String, password: String) async throws {
        try await client.signIn(email: email, password: password, device: UIDevice.current.name)
        await refreshMe()
    }

    func refreshMe() async {
        do {
            let me = try await client.me()
            phase = me.user.mustChangePassword ? .choosePassword(me) : .ready(me)
            if case .ready = phase { await startSync() }
        } catch {
            _ = handle(error)
            if case .starting = phase { phase = .signedOut }
        }
    }

    func signOut() async {
        await sync.stop()
        await client.signOut()
        phase = .signedOut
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
            await MainActor.run { self?.dataVersion += 1 }
        }
    }

    /// Back on screen: ask right away instead of waiting for the next check.
    func becameActive() {
        guard case .ready = phase else { return }
        Task {
            if let result = await sync.checkNow(), result.changed { dataVersion += 1 }
        }
    }

    /// After this phone saved something: show it now.
    func changedHere() {
        dataVersion += 1
    }
}
