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
                // Figures roll to their new value after a refresh.
                .contentTransition(.numericText())
                .animation(.smooth, value: value)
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
            .background(Folio.action.opacity(configuration.isPressed ? 0.85 : 1), in: Capsule())
            .pressable(configuration.isPressed)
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
            .pressable(configuration.isPressed)
    }
}

extension View {
    /// The slight give of a button under the finger, as in Apple's own apps.
    func pressable(_ pressed: Bool) -> some View {
        scaleEffect(pressed ? 0.97 : 1)
            .animation(.snappy(duration: 0.18), value: pressed)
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

/// The confirmation capsule over the app after a save.
struct ToastView: View {
    @Environment(AppModel.self) private var model
    let text: String

    var body: some View {
        Label(text, systemImage: "checkmark.circle.fill")
            .font(.folio(14, .semibold, model.language))
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(Folio.action, in: Capsule())
            .shadow(color: .black.opacity(0.18), radius: 12, y: 4)
            .accessibilityAddTraits(.isStaticText)
    }
}

/// WhatsApp reminder to a customer who owes: tap to open WhatsApp on their
/// chat with the message already typed (in the app's language); touch and
/// hold to pick English, Kurdish or Arabic. Nothing shows without a phone
/// number or anything owed.
struct WhatsAppReminder: View {
    enum Style { case button, tile, icon }

    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    let phone: String?
    let name: String
    let owing: Balances
    var booking: (ref: String, service: String)? = nil
    var style: Style = .button
    @State private var sent = 0

    var body: some View {
        if Phone.whatsAppNumber(phone) != nil, owing.contains(where: { $0.value > 0 }) {
            Menu {
                Section(model.t("Send the reminder in")) {
                    ForEach(Language.allCases, id: \.self) { lang in
                        Button(lang.name) { send(lang) }
                    }
                }
            } label: {
                label
            } primaryAction: {
                send(model.language)
            }
            .sensoryFeedback(.impact(weight: .light), trigger: sent)
            .accessibilityHint(model.t("Opens WhatsApp with the message typed in"))
        }
    }

    @ViewBuilder
    private var label: some View {
        switch style {
        case .button:
            Label(model.t("WhatsApp reminder"), systemImage: "message.fill")
                .font(.folio(15, .semibold, model.language))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(Folio.whatsApp, in: Capsule())
        case .tile:
            Label(model.t("Remind"), systemImage: "message.fill")
                .labelStyle(TileLabelStyle(language: model.language))
                .foregroundStyle(Folio.whatsAppText)
                .frame(maxWidth: .infinity, minHeight: 64)
                .background(Folio.surface, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(Folio.border, lineWidth: 1))
        case .icon:
            Image(systemName: "message.fill")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 38, height: 38)
                .background(Folio.whatsApp, in: Circle())
                .accessibilityLabel(model.t("WhatsApp reminder"))
        }
    }

    private func send(_ language: Language) {
        let l = Localizer.load(language)
        let text = Reminder.text(name: name, agency: model.me?.company.name ?? "", amount: Reminder.amount(owing, language),
                                 booking: booking.map { (ref: $0.ref, service: l.t($0.service)) }, l)
        guard Phone.whatsAppNumber(phone) != nil else { return }
        sent += 1
        openURL.whatsApp(phone, text: text)
    }
}

extension OpenURLAction {
    /// Opens the chat in the WhatsApp app itself; when it is not installed,
    /// wa.me in the browser, which offers to install it.
    func whatsApp(_ phone: String?, text: String? = nil) {
        guard let web = Phone.whatsApp(phone, text: text) else { return }
        guard let app = Phone.whatsAppApp(phone, text: text) else { return self(web) }
        self(app) { opened in if !opened { self(web) } }
    }
}

/// A grey outline of a figure while the home screen loads.
struct SkeletonTile: View {
    var body: some View {
        Card {
            Text(verbatim: "Sales this month")
            Text(verbatim: "$0,000.00").font(.amount(24, .bold))
            Text(verbatim: "00 bookings")
        }
        .redacted(reason: .placeholder)
        .accessibilityHidden(true)
    }
}
