import FolioKit
import SwiftUI
import UIKit

/// Folio's colours and type, from the brand kit's tokens (brand-kit/tokens)
/// and the website's dark theme (web/brand/theme.css). Money states always
/// carry a word or a sign as well as a colour.
enum Folio {
    /// Pure black in dark mode; cards (surface) stay a lifted dark so they stand out.
    static let page = Color(light: 0xF5F7F6, dark: 0x000000)
    static let surface = Color(light: 0xFFFFFF, dark: 0x151B1A)
    static let tint = Color(light: 0xEEF7F5, dark: 0x1C2523)
    static let ink = Color(light: 0x0B2A27, dark: 0xE6F0ED)
    static let muted = Color(light: 0x4E6461, dark: 0x9DAEAA)
    static let line = Color(light: 0xE6ECEA, dark: 0x222B29)
    static let border = Color(light: 0xD5DEDB, dark: 0x2C3735)
    /// Buttons: Folio Teal, white text.
    static let action = Color(light: 0x0C5E57, dark: 0x127065)
    /// Links and selected things.
    static let actionText = Color(light: 0x0C5E57, dark: 0x86D8C6)
    /// The fold only, never text.
    static let apricot = Color(hex: 0xF0956A)
    /// A WhatsApp green people recognise, deep enough for white text (5.4:1).
    static let whatsApp = Color(hex: 0x0B7A43)
    /// The same green as text: lighter on dark backgrounds.
    static let whatsAppText = Color(light: 0x0B7A43, dark: 0x5FD38D)

    static let profit = Color(light: 0x0C5E57, dark: 0x6FD0BC)
    static let collect = Color(light: 0xA6532C, dark: 0xF4A982)
    static let collectSoft = Color(light: 0xFDECE3, dark: 0x3A2317)
    static let overdue = Color(light: 0xB42318, dark: 0xFF9C92)
    static let overdueSoft = Color(light: 0xFDECEA, dark: 0x3D1A17)
    static let paid = Color(light: 0x0C5E57, dark: 0x86D8C6)
    static let paidSoft = Color(light: 0xDCEFE9, dark: 0x173A33)
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }

    init(light: UInt32, dark: UInt32) {
        self.init(UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
        })
    }
}

extension Font {
    /// Manrope for English and every number; Noto Kufi Arabic for Kurdish and
    /// Arabic, drawn 10% smaller because it runs large (as on the website).
    static func folio(_ size: CGFloat, _ weight: Font.Weight = .regular, _ language: Language = .en) -> Font {
        language != .en
            ? .custom("Noto Kufi Arabic", size: size * 0.9).weight(weight)
            : .custom("Manrope", size: size).weight(weight)
    }

    /// Amounts: always Manrope, figures lined up.
    static func amount(_ size: CGFloat, _ weight: Font.Weight = .semibold) -> Font {
        .custom("Manrope", size: size).weight(weight).monospacedDigit()
    }
}

/// The folded corner: a cut at 45° in the top-right corner with an apricot
/// flap, once per screen. It stays top-right in Kurdish too.
struct FoldedCorner: View {
    var size: CGFloat = 22
    var background: Color = Folio.page
    var color: Color = Folio.apricot

    var body: some View {
        ZStack {
            // The cut-away half shows what's behind the card.
            Triangle(corner: .topRight).fill(background)
            Triangle(corner: .bottomLeft).fill(color)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }

    struct Triangle: Shape {
        enum Corner { case topRight, bottomLeft }
        let corner: Corner

        func path(in rect: CGRect) -> Path {
            var p = Path()
            switch corner {
            case .topRight:
                p.move(to: CGPoint(x: rect.minX, y: rect.minY))
                p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
                p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
            case .bottomLeft:
                p.move(to: CGPoint(x: rect.minX, y: rect.minY))
                p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
                p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            }
            p.closeSubpath()
            return p
        }
    }
}
