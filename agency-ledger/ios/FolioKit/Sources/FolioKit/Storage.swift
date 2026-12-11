import Foundation
#if canImport(Security)
import Security
#endif

/// Where the sign-in token lives between launches.
public protocol TokenStore: Sendable {
    func load() -> String?
    func save(_ token: String?)
}

/// Keeps the token in memory only: for tests and previews.
public final class MemoryTokenStore: TokenStore, @unchecked Sendable {
    private let lock = NSLock()
    private var token: String?

    public init(_ token: String? = nil) {
        self.token = token
    }

    public func load() -> String? {
        lock.lock(); defer { lock.unlock() }
        return token
    }

    public func save(_ token: String?) {
        lock.lock(); defer { lock.unlock() }
        self.token = token
    }
}

#if canImport(Security)
/// The device's keychain: survives app restarts, stays on this device (not
/// in backups), readable once the phone has been unlocked after a restart.
public final class KeychainTokenStore: TokenStore {
    let service: String
    let account: String

    public init(service: String = "com.folioiraq.app", account: String = "session-token") {
        self.service = service
        self.account = account
    }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    public func load() -> String? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    public func save(_ token: String?) {
        SecItemDelete(query as CFDictionary)
        guard let token else { return }
        var q = query
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
}
#endif

/// The last good answer to each read, on disk, so the app can show the
/// books it last saw while offline. Cleared when the person signs out.
public final class ResponseCache: @unchecked Sendable {
    public let directory: URL
    private let lock = NSLock()

    public init(directory: URL) {
        self.directory = directory
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    /// Caches/Folio in the app's sandbox.
    public static func standard() -> ResponseCache {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        return ResponseCache(directory: base.appendingPathComponent("Folio", isDirectory: true))
    }

    private func file(for key: String) -> URL {
        // A file name from the request's address, kept short and safe.
        var hash: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in key.utf8 {
            hash ^= UInt64(byte)
            hash = hash &* 0x100_0000_01b3
        }
        return directory.appendingPathComponent(String(hash, radix: 16) + ".json")
    }

    public func store(_ data: Data, for key: String) {
        lock.lock(); defer { lock.unlock() }
        try? data.write(to: file(for: key), options: .atomic)
    }

    public func load(for key: String) -> (data: Data, savedAt: Date)? {
        lock.lock(); defer { lock.unlock() }
        let url = file(for: key)
        guard let data = try? Data(contentsOf: url) else { return nil }
        let saved = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate] as? Date) ?? Date.distantPast
        return (data, saved)
    }

    public func clear() {
        lock.lock(); defer { lock.unlock() }
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }
}
