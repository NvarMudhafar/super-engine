import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Sends one HTTP request. The app uses `URLSessionTransport`; tests swap in
/// a stand-in so they run without a server.
public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

public struct URLSessionTransport: HTTPTransport, @unchecked Sendable {
    let session: URLSession

    public init(session: URLSession = .shared) {
        self.session = session
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }
}

/// Who is calling: sent as `X-Folio-Client: ios/1.0 (7)`, so the server can
/// ask builds that are too old to update.
public struct ClientInfo: Sendable, Equatable {
    public var platform: String
    public var version: String
    public var build: Int

    public init(platform: String = "ios", version: String, build: Int) {
        self.platform = platform
        self.version = version
        self.build = build
    }

    /// From the app's Info.plist (CFBundleShortVersionString, CFBundleVersion).
    public static var current: ClientInfo {
        let info = Bundle.main.infoDictionary ?? [:]
        return ClientInfo(
            version: info["CFBundleShortVersionString"] as? String ?? "0",
            build: Int(info["CFBundleVersion"] as? String ?? "") ?? 0
        )
    }

    var header: String { "\(platform)/\(version) (\(build))" }
}

/// Talks to one Folio server, as one signed-in person.
///
/// Every request carries the bearer token from the `TokenStore`. Every write
/// carries an `Idempotency-Key`, and is sent again with the same key if the
/// connection drops, so a payment recorded on a bad mobile connection is
/// recorded once. Successful reads are kept in the `ResponseCache`, so the
/// app can show the last known books while offline.
public final class APIClient: Sendable {
    public let baseURL: URL
    public let clientInfo: ClientInfo
    public let tokens: TokenStore
    public let cache: ResponseCache?
    let transport: HTTPTransport
    /// Pauses between attempts of a write whose connection failed.
    let retryDelays: [Duration]

    public init(
        baseURL: URL,
        tokens: TokenStore,
        clientInfo: ClientInfo = .current,
        cache: ResponseCache? = nil,
        transport: HTTPTransport = URLSessionTransport(),
        retryDelays: [Duration] = [.milliseconds(500), .seconds(1), .seconds(2)]
    ) {
        self.baseURL = baseURL
        self.tokens = tokens
        self.clientInfo = clientInfo
        self.cache = cache
        self.transport = transport
        self.retryDelays = retryDelays
    }

    static let decoder = JSONDecoder()
    static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.outputFormatting = [.sortedKeys]
        return e
    }()

    // MARK: - Reads

    /// GET a path such as `/bookings`. Query items with nil values are left out.
    public func get<T: Decodable>(_ path: String, query: [String: String?] = [:], as type: T.Type = T.self) async throws -> T {
        try await fetch(path, query: query, as: type).value
    }

    /// GET, falling back to the last copy saved for this path when the server
    /// can't be reached. `fromCache` says which one you got.
    public func fetch<T: Decodable>(_ path: String, query: [String: String?] = [:], as type: T.Type = T.self) async throws -> Fetched<T> {
        let request = try makeRequest("GET", path, query: query)
        let cacheKey = request.url?.absoluteString ?? path
        if Self.savedOnly {
            // Inside `saved(_:)`: the phone's copy or nothing, no network.
            guard let saved = cache?.load(for: cacheKey), let value = try? decode(T.self, from: saved.data) else {
                throw APIError.offline
            }
            return Fetched(value: value, fromCache: false, savedAt: saved.savedAt)
        }
        do {
            let data = try await perform(request)
            let value = try decode(T.self, from: data)
            cache?.store(data, for: cacheKey)
            return Fetched(value: value, fromCache: false, savedAt: Date())
        } catch APIError.offline {
            if let saved = cache?.load(for: cacheKey), let value = try? decode(T.self, from: saved.data) {
                return Fetched(value: value, fromCache: true, savedAt: saved.savedAt)
            }
            throw APIError.offline
        }
    }

    /// Set while `saved(_:)` runs: reads come from the phone only.
    @TaskLocal static var savedOnly = false

    /// What a read gave last time, straight from the phone with no network,
    /// or nil when there is no saved copy. Screens show it at once and then
    /// replace it with the server's answer, so they never open empty:
    ///
    ///     data = await client.saved { try await $0.dashboard() }
    public func saved<T: Sendable>(_ read: @Sendable (APIClient) async throws -> T) async -> T? {
        guard cache != nil else { return nil }
        return try? await Self.$savedOnly.withValue(true) { try await read(self) }
    }

    // MARK: - Writes

    /// POST, PUT, PATCH or DELETE with a JSON body. `idempotencyKey` defaults
    /// to a fresh one per call; pass your own to make a whole screen's "Save"
    /// safe to press twice (keep the key until the save succeeds).
    @discardableResult
    public func send<Body: Encodable, T: Decodable>(
        _ method: String,
        _ path: String,
        body: Body,
        idempotencyKey: String = APIClient.newIdempotencyKey(),
        as type: T.Type = T.self
    ) async throws -> T {
        var request = try makeRequest(method, path)
        request.httpBody = try Self.encoder.encode(body)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(idempotencyKey, forHTTPHeaderField: "Idempotency-Key")
        var attempt = 0
        while true {
            do {
                return try decode(T.self, from: try await perform(request))
            } catch APIError.offline where attempt < retryDelays.count {
                // Same key: if the first attempt did reach the server, this one
                // gets its answer back instead of doing the work again.
                try await Task.sleep(for: retryDelays[attempt])
                attempt += 1
            } catch let APIError.server(status, _, _) where status == 409 && attempt < retryDelays.count {
                // The first attempt is still being handled.
                try await Task.sleep(for: retryDelays[attempt])
                attempt += 1
            }
        }
    }

    public static func newIdempotencyKey() -> String {
        "ios-" + UUID().uuidString.lowercased()
    }

    // MARK: - Plumbing

    func makeRequest(_ method: String, _ path: String, query: [String: String?] = [:]) throws -> URLRequest {
        let clean = path.hasPrefix("/") ? String(path.dropFirst()) : path
        guard var components = URLComponents(url: baseURL.appendingPathComponent("api").appendingPathComponent(clean), resolvingAgainstBaseURL: false) else {
            throw APIError.badAddress
        }
        let items = query.compactMap { key, value in value.map { URLQueryItem(name: key, value: $0) } }.sorted { $0.name < $1.name }
        if !items.isEmpty { components.queryItems = items }
        guard let url = components.url else { throw APIError.badAddress }
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(clientInfo.header, forHTTPHeaderField: "X-Folio-Client")
        if let token = tokens.load() {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    func perform(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: HTTPURLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch is CancellationError {
            throw CancellationError()
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch {
            throw APIError.offline
        }
        guard (200..<300).contains(response.statusCode) else {
            let signingIn = request.url?.path.hasPrefix("/api/auth/") ?? false
            throw APIError.from(status: response.statusCode, body: data, signingIn: signingIn)
        }
        return data
    }

    func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        do {
            return try Self.decoder.decode(T.self, from: data.isEmpty ? Data("null".utf8) : data)
        } catch {
            throw APIError.unreadable(String(describing: error))
        }
    }
}

/// A value from the server, or the last saved copy when offline.
public struct Fetched<T> {
    public let value: T
    public let fromCache: Bool
    public let savedAt: Date
}

extension Fetched: Sendable where T: Sendable {}

/// An empty JSON body, for writes that send nothing.
public struct NoBody: Codable, Sendable {
    public init() {}
}

/// `{ "ok": true }` and other answers the caller doesn't need.
public struct Ignored: Decodable, Sendable {
    public init(from decoder: Decoder) throws {}
}
