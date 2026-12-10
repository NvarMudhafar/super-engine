import FolioKit
import SwiftUI

/// The first start, before signing in: four pages on what Folio does, each
/// with a picture made from the app's own cards. Swipe or tap Next; Skip or
/// Get started goes on to signing in. The language can be changed at the top
/// (the pages follow it, right to left in Kurdish and Arabic). Shown once.
struct OnboardingView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var index = 0
    /// Which way the pages slide: forward is towards the reading direction's end.
    @State private var forward = true

    private enum Art { case welcome, booking, owed, documents }

    private struct Page {
        let art: Art
        let title: String
        let text: String
    }

    private let pages: [Page] = [
        Page(art: .welcome, title: "Every ticket, every dinar, in balance.",
             text: "The account book for travel agencies in Kurdistan and Iraq: the same books as the website, in your pocket."),
        Page(art: .booking, title: "Record a booking once",
             text: "Price, cost and profit as you type, in dollars or dinars: flights, hotels, visas and packages."),
        Page(art: .owed, title: "Know who owes you",
             text: "See who owes what at a glance, and send a polite WhatsApp reminder in one tap."),
        Page(art: .documents, title: "Invoices and receipts, ready to send",
             text: "A4 PDFs with your logo, in Kurdish, Arabic or English, to share on WhatsApp in seconds."),
    ]

    private var last: Int { pages.count - 1 }

    var body: some View {
        VStack(spacing: 0) {
            topBar
            ZStack {
                pageView(pages[index])
                    .id(index)
                    .transition(slide)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .gesture(swipe)
            dots
            Button {
                index == last ? finish() : go(to: index + 1)
            } label: {
                Text(model.t(index == last ? "Get started" : "Next"))
                    .contentTransition(.opacity)
            }
            .buttonStyle(FolioButtonStyle())
            .padding(.horizontal, 24)
            .padding(.top, 20)
            .padding(.bottom, 12)
        }
        .background(Folio.page.ignoresSafeArea())
        .sensoryFeedback(.selection, trigger: index)
    }

    // MARK: Parts

    private var topBar: some View {
        @Bindable var model = model
        return HStack {
            Menu {
                Picker(model.t("Language / زمان"), selection: $model.language) {
                    ForEach(Language.allCases, id: \.self) { Text($0.name).tag($0) }
                }
            } label: {
                Label(model.language.name, systemImage: "globe")
                    .font(.folio(14, .semibold, model.language))
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    .background(Folio.surface, in: Capsule())
                    .overlay(Capsule().stroke(Folio.border, lineWidth: 1))
            }
            .accessibilityLabel(model.t("Language / زمان"))
            Spacer()
            if index < last {
                Button(model.t("Skip")) { finish() }
                    .font(.folio(15, .semibold, model.language))
                    .foregroundStyle(Folio.muted)
            }
        }
        .tint(Folio.actionText)
        .padding(.horizontal, 20)
        .frame(height: 52)
    }

    private func pageView(_ page: Page) -> some View {
        VStack(spacing: 28) {
            Spacer(minLength: 4)
            art(page.art)
                .frame(maxWidth: 340)
                .frame(height: 250)
                .accessibilityHidden(true)
            VStack(spacing: 12) {
                Text(model.t(page.title))
                    .font(.folio(27, .bold, model.language))
                    .foregroundStyle(Folio.ink)
                    .accessibilityAddTraits(.isHeader)
                Text(model.t(page.text))
                    .font(.folio(16, .regular, model.language))
                    .foregroundStyle(Folio.muted)
                    .lineSpacing(3)
            }
            .multilineTextAlignment(.center)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 28)
            Spacer(minLength: 4)
        }
        .padding(.horizontal, 16)
    }

    private var dots: some View {
        HStack(spacing: 8) {
            ForEach(pages.indices, id: \.self) { i in
                Capsule()
                    .fill(i == index ? Folio.action : Folio.border)
                    .frame(width: i == index ? 22 : 8, height: 8)
            }
        }
        .animation(.smooth(duration: 0.3), value: index)
        .accessibilityElement()
        .accessibilityLabel(model.t("Page {n} of {total}", ["n": index + 1, "total": pages.count]))
    }

    // MARK: Moving between pages

    /// Slides in from the end of the line when going forward, from its start
    /// when going back (leading and trailing follow the language's direction).
    private var slide: AnyTransition {
        if reduceMotion { return .opacity }
        return .asymmetric(
            insertion: .move(edge: forward ? .trailing : .leading).combined(with: .opacity),
            removal: .move(edge: forward ? .leading : .trailing).combined(with: .opacity)
        )
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 20).onEnded { drag in
            let dx = drag.translation.width
            guard abs(dx) > 50, abs(dx) > abs(drag.translation.height) else { return }
            // Swiping towards the start of the line moves forward: left in
            // English, right in Kurdish and Arabic.
            let towardsStart = model.language.isRightToLeft ? dx > 0 : dx < 0
            go(to: towardsStart ? index + 1 : index - 1)
        }
    }

    private func go(to target: Int) {
        guard pages.indices.contains(target), target != index else { return }
        forward = target > index
        // After the direction is drawn, so the leaving page slides the right way.
        Task { @MainActor in
            withAnimation(reduceMotion ? .easeInOut(duration: 0.2) : .smooth(duration: 0.4)) { index = target }
        }
    }

    private func finish() {
        withAnimation(.smooth) { model.onboarded = true }
    }

    // MARK: Pictures, made from the app's own pieces

    @ViewBuilder
    private func art(_ art: Art) -> some View {
        switch art {
        case .welcome: welcomeArt
        case .booking: bookingArt
        case .owed: owedArt
        case .documents: documentsArt
        }
    }

    private var welcomeArt: some View {
        VStack(spacing: 22) {
            Image(model.language == .ckb ? "LogoSorani" : "Logo")
                .resizable()
                .scaledToFit()
                .frame(height: 52)
            HStack(spacing: 12) {
                StatTile(label: model.t("Profit this month"), value: model.money(428_000, .USD, sign: true),
                         valueColor: Folio.profit, folded: true)
                StatTile(label: model.t("Customers owe you"), value: model.money(245_000_000, .IQD), valueColor: Folio.collect)
            }
        }
    }

    private var bookingArt: some View {
        Card {
            HStack {
                Text(verbatim: "B-1024").font(.amount(17, .bold)).foregroundStyle(Folio.ink)
                Spacer()
                StatusBadge(text: model.t("Paid"), tone: .paid)
            }
            HStack(spacing: 6) {
                Image(systemName: "airplane").foregroundStyle(Folio.actionText)
                Text(model.t("Flight")).font(.folio(14, .medium, model.language)).foregroundStyle(Folio.muted)
                Text(verbatim: "EBL → IST").font(.folio(14, .medium)).foregroundStyle(Folio.muted)
                    .environment(\.layoutDirection, .leftToRight)
            }
            Divider().overlay(Folio.line).padding(.vertical, 4)
            artRow(model.t("Price"), model.money(42_000, .USD))
            artRow(model.t("Cost"), model.money(38_000, .USD))
            artRow(model.t("Profit"), model.money(4_000, .USD, sign: true), color: Folio.profit, bold: true)
        }
        .overlay(alignment: model.language.isRightToLeft ? .topLeading : .topTrailing) { FoldedCorner() }
        .padding(.horizontal, 12)
    }

    private func artRow(_ label: String, _ value: String, color: Color = Folio.ink, bold: Bool = false) -> some View {
        HStack {
            Text(label).font(.folio(15, .medium, model.language)).foregroundStyle(Folio.muted)
            Spacer()
            Text(value).font(.amount(16, bold ? .bold : .semibold)).foregroundStyle(color)
        }
    }

    /// Sample customers, named as they would be written in each language.
    private var sampleNames: (String, String) {
        switch model.language {
        case .en: ("Hawre Aziz", "Sara Kamal")
        case .ckb: ("هاوڕێ عەزیز", "سارا کەمال")
        case .ar: ("هاوري عزيز", "سارة كمال")
        }
    }

    private var owedArt: some View {
        Card(padding: 0) {
            Text(model.t("Customers who owe you"))
                .font(.folio(15, .bold, model.language))
                .foregroundStyle(Folio.ink)
                .padding(.horizontal, 16)
                .padding(.top, 14)
            owedRow(sampleNames.0, model.money(35_000, .USD))
            Divider().overlay(Folio.line)
            owedRow(sampleNames.1, model.money(125_000_000, .IQD))
                .padding(.bottom, 4)
        }
        .padding(.horizontal, 12)
    }

    private func owedRow(_ name: String, _ amount: String) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(name).font(.folio(15, .semibold, model.language)).foregroundStyle(Folio.ink)
                Text(amount).font(.amount(14)).foregroundStyle(Folio.collect)
            }
            Spacer()
            Image(systemName: "message.fill")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 38, height: 38)
                .background(Folio.whatsApp, in: Circle())
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private var documentsArt: some View {
        VStack(spacing: 16) {
            // An A4 page in miniature: name, lines, the total on apricot, the fold.
            VStack(alignment: .leading, spacing: 9) {
                HStack {
                    Image(model.language == .ckb ? "LogoSorani" : "Logo")
                        .resizable()
                        .scaledToFit()
                        .frame(height: 13)
                    Spacer()
                    Text(model.t("Invoice")).font(.folio(10, .bold, model.language)).foregroundStyle(Folio.ink)
                }
                ForEach([0.9, 0.6, 0.75], id: \.self) { width in
                    Capsule().fill(Folio.line).frame(height: 5).frame(maxWidth: .infinity, alignment: .leading)
                        .scaleEffect(x: width, anchor: .leading)
                }
                Spacer(minLength: 0)
                HStack {
                    Text(model.t("Total")).font(.folio(9, .bold, model.language))
                    Spacer()
                    Text(model.money(42_000, .USD)).font(.amount(10, .bold))
                }
                .foregroundStyle(Folio.ink)
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .background(Folio.apricot.opacity(0.35), in: RoundedRectangle(cornerRadius: 4))
            }
            .padding(14)
            .frame(width: 140, height: 198)
            .background(Folio.surface, in: RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(Folio.border, lineWidth: 1))
            // The fold stays top-right whichever way the language reads.
            .overlay(alignment: model.language.isRightToLeft ? .topLeading : .topTrailing) { FoldedCorner(size: 18) }
            .shadow(color: .black.opacity(0.08), radius: 10, y: 4)
            HStack(spacing: 8) {
                ForEach(Language.allCases, id: \.self) { lang in
                    Text(lang.name)
                        .font(.folio(13, .semibold, lang))
                        .foregroundStyle(lang == model.language ? .white : Folio.actionText)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(lang == model.language ? Folio.action : Folio.tint, in: Capsule())
                }
            }
        }
    }
}
