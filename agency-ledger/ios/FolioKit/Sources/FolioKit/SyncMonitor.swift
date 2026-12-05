import Foundation

/// Keeps the app in step with the website and other phones.
///
/// Every change to the books moves the company's change counter on the
/// server (`GET /api/sync`). The monitor asks for it every few seconds while
/// the app is open, and calls `onChange` when it moves, so the open screen
/// can load again. Cheap: one tiny request, no data until something changed.
///
/// Later, a push notification from the server can call `checkNow()` so
/// changes arrive at once instead of within `interval`.
public actor SyncMonitor {
    let client: APIClient
    let interval: Duration
    private(set) public var version: Int?
    private var running: Task<Void, Never>?

    public init(client: APIClient, interval: Duration = .seconds(15)) {
        self.client = client
        self.interval = interval
    }

    /// Start asking. Calling it again restarts with the new handler.
    public func start(onChange: @escaping @Sendable (SyncState) async -> Void) {
        running?.cancel()
        running = Task { [weak self] in
            while !Task.isCancelled {
                if let state = await self?.checkNow(), state.changed {
                    await onChange(state.state)
                }
                try? await Task.sleep(for: self?.interval ?? .seconds(15))
            }
        }
    }

    public func stop() {
        running?.cancel()
        running = nil
    }

    /// Ask now (say, when the app comes back to the screen). `changed` is
    /// false on the first answer: there is nothing to compare it with yet.
    @discardableResult
    public func checkNow() async -> (state: SyncState, changed: Bool)? {
        guard let state = try? await client.syncState() else { return nil }
        let changed = version != nil && version != state.version
        version = state.version
        return (state, changed)
    }
}
