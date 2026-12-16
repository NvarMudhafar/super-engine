import FolioKit
import SwiftUI
import UIKit

/// Draws an invoice, receipt or statement (FolioKit's PrintedDocument) as an
/// A4 PDF, the way the website prints it: the agency's logo and name first,
/// the folded corner top right (unless the agency turned it off), the final
/// total on a soft fill of its highlight colour, "Made with folioiraq.com" at the
/// foot. Always light, even in dark mode. Long statements
/// carry on over more pages, with the column titles repeated.
@MainActor
enum DocumentPDF {
    static let page = CGSize(width: 595, height: 842) // A4 in points
    static let margin: CGFloat = 40
    /// The agency's logo, at most this tall and 160 wide, as the website prints it.
    static let logoHeight: CGFloat = 48

    /// Writes the PDF to a temporary file and returns where. `logo` is the
    /// agency's own, drawn above its name on the first page.
    static func render(_ doc: PrintedDocument, logo: UIImage? = nil) throws -> URL {
        try render([doc], logo: logo)
    }

    /// Several documents in one PDF, each starting on its own page (itineraries, one per traveller).
    /// The file is named after the first.
    static func render(_ docs: [PrintedDocument], logo: UIImage? = nil) throws -> URL {
        guard let first = docs.first else { throw CocoaError(.fileWriteUnknown) }
        let name = first.fileName.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(name).pdf")
        var box = CGRect(origin: .zero, size: page)
        guard let context = CGContext(url as CFURL, mediaBox: &box, nil) else { throw CocoaError(.fileWriteUnknown) }
        for doc in docs { draw(doc, logo: logo, into: context) }
        context.closePDF()
        return url
    }

    private static func draw(_ doc: PrintedDocument, logo: UIImage?, into context: CGContext) {
        let pages = paginate(doc, logo: logo != nil)
        for (i, items) in pages.enumerated() {
            let view = DocumentPageView(doc: doc, logo: logo, items: items, first: i == 0, last: i == pages.count - 1, pageNumber: pages.count > 1 ? (i + 1, pages.count) : nil)
                .frame(width: page.width, height: page.height)
                .environment(\.layoutDirection, doc.language.isRightToLeft ? .rightToLeft : .leftToRight)
                .environment(\.colorScheme, .light)
            let renderer = ImageRenderer(content: view)
            renderer.proposedSize = ProposedViewSize(page)
            renderer.render { _, draw in
                context.beginPDFPage(nil)
                draw(context)
                context.endPDFPage()
            }
        }
    }

    /// What goes on a page, in order.
    enum Item {
        case party(PrintedDocument.PartyBlock)
        case heading(String)
        case columns([PrintedDocument.Column])
        case row(PrintedDocument.Row, [PrintedDocument.Column])
        case footer(PrintedDocument.Row, [PrintedDocument.Column])
        case fields([PrintedDocument.Field])
        case text(String)
        case total(PrintedDocument.Field)
        case note(String)
        case signatures([String])

        /// A generous guess at the height, so nothing runs off the page.
        var height: CGFloat {
            switch self {
            case .party: 64
            case .heading: 30
            case .columns: 26
            case let .row(r, _): 30 + CGFloat(r.details.count) * 15
            case .footer: 30
            case let .fields(f): CGFloat(f.count) * 30
            case .text: 40
            case .total: 56
            case let .note(n): 30 + CGFloat(n.split(whereSeparator: \.isNewline).count + n.count / 80) * 15
            case .signatures: 90
            }
        }
    }

    static func paginate(_ doc: PrintedDocument, logo: Bool = false) -> [[Item]] {
        // The foot holds the credit, and the signature lines on the last page.
        let header: CGFloat = logo ? 150 + Self.logoHeight + 10 : 150, laterHeader: CGFloat = 40
        let foot: CGFloat = doc.signatures.isEmpty ? 40 : 40 + 70
        var pages: [[Item]] = [[]]
        var room = page.height - 2 * margin - header - foot
        func place(_ item: Item, repeating columns: [PrintedDocument.Column]? = nil) {
            if item.height > room, !(pages.last?.isEmpty ?? true) {
                pages.append([])
                room = page.height - 2 * margin - laterHeader - foot
                if let columns { pages[pages.count - 1].append(.columns(columns)); room -= Item.columns(columns).height }
            }
            pages[pages.count - 1].append(item)
            room -= item.height
        }
        if let party = doc.party { place(.party(party)) }
        for block in doc.blocks {
            switch block {
            case let .table(t):
                if let h = t.heading { place(.heading(h)) }
                place(.columns(t.columns))
                for r in t.rows { place(.row(r, t.columns), repeating: t.columns) }
                if let f = t.footer { place(.footer(f, t.columns), repeating: t.columns) }
            case let .fields(f): place(.fields(f))
            case let .text(s): place(.text(s))
            }
        }
        if let total = doc.total { place(.total(total)) }
        if let note = doc.note { place(.note(note)) }
        return pages
    }
}

/// One A4 page.
struct DocumentPageView: View {
    let doc: PrintedDocument
    var logo: UIImage? = nil
    let items: [DocumentPDF.Item]
    let first: Bool
    var last = true
    let pageNumber: (Int, Int)?

    private var lang: Language { doc.language }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if first { header } else { smallHeader }
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in itemView(item) }
            Spacer(minLength: 0)
            // Signature lines at the foot of the last page, above the credit.
            if last, !doc.signatures.isEmpty { itemView(.signatures(doc.signatures)).padding(.bottom, 20) }
            HStack {
                Text(doc.credit).font(.folio(9, .regular, lang)).foregroundStyle(muted)
                Spacer()
                if let pageNumber {
                    Text(verbatim: "\(pageNumber.0) / \(pageNumber.1)").font(.amount(9, .regular)).foregroundStyle(muted)
                }
            }
        }
        .padding(DocumentPDF.margin)
        .frame(width: DocumentPDF.page.width, height: DocumentPDF.page.height, alignment: .topLeading)
        .background(Color.white)
        // The folded corner, top right in both languages, unless the agency turned it off.
        .overlay(alignment: lang.isRightToLeft ? .topLeading : .topTrailing) {
            if doc.folded { FoldedCorner(size: 34, background: Color(hex: 0xE6ECEA), color: accent) }
        }
    }

    private var header: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                if let logo {
                    Image(uiImage: logo)
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: 160, maxHeight: DocumentPDF.logoHeight, alignment: .leading)
                        .padding(.bottom, 6)
                }
                Text(doc.agencyName).font(.folio(20, .bold, lang)).foregroundStyle(ink)
                ForEach(doc.agencyLines, id: \.self) { Text($0).font(.folio(10, .regular, lang)).foregroundStyle(muted) }
            }
            Spacer(minLength: 24)
            VStack(alignment: .trailing, spacing: 4) {
                Text(doc.title).font(.folio(18, .bold, lang)).foregroundStyle(teal)
                ForEach(doc.meta, id: \.self) { Text($0).font(.folio(10, .regular, lang)).foregroundStyle(muted) }
            }
        }
        .padding(.bottom, 28)
    }

    private var smallHeader: some View {
        HStack {
            Text(doc.agencyName).font(.folio(11, .semibold, lang))
            Spacer()
            Text([doc.title, doc.meta.first ?? ""].joined(separator: " · ")).font(.folio(10, .regular, lang))
        }
        .foregroundStyle(muted)
        .padding(.bottom, 14)
    }

    @ViewBuilder
    private func itemView(_ item: DocumentPDF.Item) -> some View {
        switch item {
        case let .party(p):
            VStack(alignment: .leading, spacing: 3) {
                Text(p.kicker.uppercased()).font(.folio(9, .semibold, lang)).foregroundStyle(muted)
                Text(p.name).font(.folio(14, .semibold, lang)).foregroundStyle(ink)
                if let c = p.contact { Text(c).font(.folio(10, .regular, lang)).foregroundStyle(muted) }
            }
            .padding(.bottom, 18)
        case let .heading(h):
            Text(h).font(.folio(13, .bold, lang)).foregroundStyle(ink).padding(.top, 8).padding(.bottom, 6)
        case let .columns(cols):
            tableRow(cols.map(\.title), cols, font: .folio(9, .semibold, lang), color: muted)
                .padding(.vertical, 6)
                .overlay(alignment: .bottom) { Rectangle().fill(ink).frame(height: 1) }
        case let .row(r, cols):
            VStack(alignment: .leading, spacing: 2) {
                tableRow(r.cells, cols, font: .folio(10, r.subtle ? .medium : .regular, lang), color: r.subtle ? muted : ink)
                ForEach(r.details, id: \.self) { Text($0).font(.folio(9, .regular, lang)).foregroundStyle(muted) }
            }
            .padding(.vertical, 6)
            .overlay(alignment: .bottom) { Rectangle().fill(line).frame(height: 0.5) }
        case let .footer(r, cols):
            tableRow(r.cells, cols, font: .folio(10, .bold, lang), color: ink)
                .padding(.vertical, 7)
        case let .fields(fields):
            VStack(spacing: 0) {
                ForEach(Array(fields.enumerated()), id: \.offset) { _, f in
                    HStack(alignment: .firstTextBaseline) {
                        Text(f.label).font(.folio(11, .regular, lang)).foregroundStyle(muted).frame(width: 140, alignment: .leading)
                        Text(f.value).font(.folio(12, .medium, lang)).foregroundStyle(ink)
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 7)
                    .overlay(alignment: .bottom) { Rectangle().fill(line).frame(height: 0.5) }
                }
            }
        case let .text(s):
            Text(s).font(.folio(11, .regular, lang)).foregroundStyle(muted).padding(.vertical, 12)
        case let .total(t):
            // The final total: a thin rule of the highlight colour over a soft fill of it.
            HStack {
                Text(t.label).font(.folio(12, .semibold, lang))
                Spacer()
                Text(t.value).font(.amount(16, .bold))
            }
            .foregroundStyle(ink)
            .padding(12)
            .background(Color(hex: Self.tint(doc.accent)))
            .overlay(alignment: .top) { Rectangle().fill(accent).frame(height: 1.5) }
            .padding(.top, 12)
        case let .note(n):
            Text(n).font(.folio(10, .regular, lang)).foregroundStyle(muted).padding(.top, 18)
        case let .signatures(s):
            HStack(spacing: 40) {
                ForEach(s, id: \.self) { label in
                    VStack(alignment: .leading, spacing: 6) {
                        Rectangle().fill(muted).frame(height: 0.75)
                        Text(label).font(.folio(9, .regular, lang)).foregroundStyle(muted)
                    }
                }
            }
            // One line (a receipt) takes half the width, as on the website.
            .frame(maxWidth: s.count == 1 ? (DocumentPDF.page.width - 2 * DocumentPDF.margin - 40) / 2 : .infinity, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 24)
        }
    }

    private func tableRow(_ cells: [String], _ cols: [PrintedDocument.Column], font: Font, color: Color) -> some View {
        let total = cols.map(\.weight).reduce(0, +)
        let width = DocumentPDF.page.width - 2 * DocumentPDF.margin
        return HStack(alignment: .firstTextBaseline, spacing: 6) {
            ForEach(Array(cols.enumerated()), id: \.offset) { i, col in
                Text(i < cells.count ? cells[i] : "")
                    .font(font)
                    .foregroundStyle(color)
                    .lineLimit(col.numeric ? 1 : 3)
                    .minimumScaleFactor(col.numeric ? 0.7 : 1)
                    .frame(width: width * col.weight / total - 6, alignment: col.numeric ? .trailing : .leading)
            }
        }
    }

    // The light theme's colours, fixed: paper is white.
    private var ink: Color { Color(hex: 0x0B2A27) }
    private var muted: Color { Color(hex: 0x4E6461) }
    private var line: Color { Color(hex: 0xE6ECEA) }
    private var teal: Color { Color(hex: 0x0C5E57) }
    /// The agency's highlight colour (Folio's apricot unless it picked another).
    private var accent: Color { Color(hex: doc.accent) }

    /// 18% of the colour on white, as the website prints it (color-mix).
    static func tint(_ rgb: UInt32) -> UInt32 {
        func mix(_ shift: UInt32) -> UInt32 {
            let c = Double((rgb >> shift) & 0xFF)
            return UInt32((c * 0.18 + 255 * 0.82).rounded()) << shift
        }
        return mix(16) | mix(8) | mix(0)
    }
}

/// A file to hand to the share sheet.
struct SharedFile: Identifiable {
    let url: URL
    var id: String { url.path }
}

/// iOS's share sheet: WhatsApp, Mail, Files, Print…
struct ActivityView: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

/// "Invoice" / "Receipt" / "Statement" buttons: build the document, draw the
/// PDF, open the share sheet.
struct ShareDocumentButton: View {
    @Environment(AppModel.self) private var model
    let title: String
    var systemImage = "square.and.arrow.up"
    let makeAll: () async throws -> [PrintedDocument]

    init(title: String, systemImage: String = "square.and.arrow.up", make: @escaping () async throws -> PrintedDocument) {
        self.title = title
        self.systemImage = systemImage
        self.makeAll = { [try await make()] }
    }

    /// Several documents shared as one PDF, each on its own page.
    init(title: String, systemImage: String = "square.and.arrow.up", makeAll: @escaping () async throws -> [PrintedDocument]) {
        self.title = title
        self.systemImage = systemImage
        self.makeAll = makeAll
    }
    @State private var file: SharedFile?
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        Button {
            Task { await share() }
        } label: {
            if busy { ProgressView() } else { Label(title, systemImage: systemImage) }
        }
        .disabled(busy)
        .sheet(item: $file) { ActivityView(items: [$0.url]).presentationDetents([.medium, .large]) }
        .alert(error ?? "", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {
            Button(model.t("Close"), role: .cancel) {}
        }
    }

    private func share() async {
        busy = true
        defer { busy = false }
        do {
            let docs = try await makeAll()
            let logo = await model.agencyLogo()
            file = SharedFile(url: try DocumentPDF.render(docs, logo: logo))
        } catch {
            self.error = model.handle(error) ?? model.t("Something went wrong on our side. Please try again.")
        }
    }
}
