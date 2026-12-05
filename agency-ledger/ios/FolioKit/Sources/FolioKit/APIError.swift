import Foundation

/// What went wrong, in the terms the app acts on. The server's own message
/// (in English; look it up with `Localizer.t` to show it in Kurdish) comes
/// with the cases that have one.
public enum APIError: Error, Equatable, Sendable {
    /// The server couldn't be reached: no connection, or it timed out.
    case offline
    /// The token is missing, expired or signed out elsewhere: sign in again.
    case signedOut
    /// Someone else set this person's password: they must choose their own first.
    case passwordChangeRequired
    /// The subscription has ended or is suspended: reading works, saving doesn't.
    case readOnly(String)
    /// This app build is too old for the server.
    case upgradeRequired(String)
    /// The server answered with an error; `message` is meant for people.
    case server(status: Int, message: String, code: String?)
    /// The server address isn't a valid URL.
    case badAddress
    /// The answer wasn't what this version of the app expects.
    case unreadable(String)

    /// Something to show a person (English; translate with `Localizer.t`).
    public var message: String {
        switch self {
        case .offline: return "Cannot reach the server. Check your internet connection and try again."
        case .signedOut: return "Please sign in."
        case .passwordChangeRequired: return "Choose your own password first."
        case let .readOnly(message), let .upgradeRequired(message): return message
        case let .server(_, message, _): return message
        case .badAddress: return "That server address doesn't look right."
        case .unreadable: return "Something went wrong on our side. Please try again."
        }
    }

    struct Body: Decodable {
        let error: String?
        let code: String?
    }

    /// `signingIn`: on the sign-in call a 401 means a wrong password, not an
    /// expired session, and the person should read the server's message.
    static func from(status: Int, body: Data, signingIn: Bool = false) -> APIError {
        let parsed = try? JSONDecoder().decode(Body.self, from: body)
        let message = parsed?.error ?? "Request failed (\(status))."
        switch (status, parsed?.code) {
        case (401, _) where !signingIn: return .signedOut
        case (_, "password_change_required"): return .passwordChangeRequired
        case (402, _), (_, "read_only"): return .readOnly(message)
        case (426, _), (_, "upgrade_required"): return .upgradeRequired(message)
        default: return .server(status: status, message: message, code: parsed?.code)
        }
    }
}
