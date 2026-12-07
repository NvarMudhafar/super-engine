import FolioKit
import SwiftUI

/// A white card with Folio's 1 px border and 14 pt corners.
struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) { content }
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Folio.surface, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Folio.border, lineWidth: 1))
    }
}

/// A figure on the home screen. `folded` gives it the screen's one folded corner.
struct StatTile: View {
    @Environment(AppModel.self) private var model
    let label: String
    let value: String
    var sub: String? = nil
    var valueColor: Color = Folio.ink
    var folded = false

    var body: some View {
        Card {
            Text(label)
                .font(.folio(13, .medium, model.language))
                .foregroundStyle(Folio.muted)
            Text(value)
                .font(.amount(24, .bold))
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if let sub {
                Text(sub)
                    .font(.folio(12, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                    .lineLimit(2)
            }
        }
        // The fold stays top-right whichever way the language reads.
        .overlay(alignment: model.language.isRightToLeft ? .topLeading : .topTrailing) {
            if folded { FoldedCorner() }
        }
    }
}

/// Money states: always a word as well as a colour.
struct StatusBadge: View {
    enum Tone { case paid, collect, overdue, neutral }
    @Environment(AppModel.self) private var model
    let text: String
    let tone: Tone

    var body: some View {
        Text(text)
            .font(.folio(12, .semibold, model.language))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .foregroundStyle(foreground)
            .background(background, in: Capsule())
    }

    private var foreground: Color {
        switch tone {
        case .paid: return Folio.paid
        case .collect: return Folio.collect
        case .overdue: return Folio.overdue
        case .neutral: return Folio.muted
        }
    }

    private var background: Color {
        switch tone {
        case .paid: return Folio.paidSoft
        case .collect: return Folio.collectSoft
        case .overdue: return Folio.overdueSoft
        case .neutral: return Folio.tint
        }
    }
}

/// Shown above data that came from the phone's saved copy, not the server.
struct OfflineNote: View {
    @Environment(AppModel.self) private var model
    let savedAt: Date

    var body: some View {
        Label(model.t("Offline: showing what was saved at {time}", ["time": savedAt.formatted(date: .omitted, time: .shortened)]), systemImage: "wifi.slash")
            .font(.folio(13, .medium, model.language))
            .foregroundStyle(Folio.collect)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Folio.collectSoft, in: RoundedRectangle(cornerRadius: 8))
    }
}

struct ErrorNote: View {
    @Environment(AppModel.self) private var model
    let message: String

    var body: some View {
        Text(message)
            .font(.folio(14, .regular, model.language))
            .foregroundStyle(Folio.overdue)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Folio.overdueSoft, in: RoundedRectangle(cornerRadius: 8))
    }
}

/// Folio's pill button: solid teal with white text.
struct FolioButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.custom("Manrope", size: 16).weight(.semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(Folio.action.opacity(configuration.isPressed ? 0.8 : 1), in: Capsule())
    }
}

/// An action on a detail screen, in a tile: an icon over a short word
/// (Invoice, Refund, Edit…). Lay several out in a grid.
struct ActionTileStyle: ButtonStyle {
    var language: Language
    var tint: Color = Folio.actionText

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(TileLabelStyle(language: language))
            .foregroundStyle(tint)
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(configuration.isPressed ? Folio.tint : Folio.surface, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Folio.border, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: 12))
    }
}

struct TileLabelStyle: LabelStyle {
    var language: Language

    func makeBody(configuration: Configuration) -> some View {
        VStack(spacing: 5) {
            configuration.icon.font(.system(size: 18, weight: .semibold))
            configuration.title
                .font(.folio(12, .semibold, language))
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .padding(.horizontal, 4)
    }
}

/// Phone and WhatsApp links for a number as people type it ("0750 123 4567").
enum Contact {
    static func digits(_ phone: String?) -> String {
        (phone ?? "").filter { $0.isNumber || $0 == "+" }
    }

    static func call(_ phone: String?) -> URL? {
        let d = digits(phone)
        return d.count >= 5 ? URL(string: "tel:\(d)") : nil
    }

    /// wa.me wants the number with the country code and no leading zeros: 0750… → 964750….
    static func whatsApp(_ phone: String?) -> URL? {
        var n = digits(phone).replacingOccurrences(of: "+", with: "")
        guard n.count >= 5 else { return nil }
        if n.hasPrefix("00") { n.removeFirst(2) } else if n.hasPrefix("0") { n = "964" + n.dropFirst() }
        return URL(string: "https://wa.me/\(n)")
    }
}

/// A labelled value in a detail screen.
struct DetailRow: View {
    @Environment(AppModel.self) private var model
    let label: String
    let value: String
    var valueColor: Color = Folio.ink

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label)
                .font(.folio(14, .regular, model.language))
                .foregroundStyle(Folio.muted)
            Spacer(minLength: 12)
            Text(value)
                .font(.folio(15, .medium, model.language))
                .foregroundStyle(valueColor)
                .multilineTextAlignment(.trailing)
        }
    }
}
