import Foundation

/// What a booking knows about the trip beyond the sale, as the server keeps
/// it (shared/travel.ts): flights and tickets, passports, and where a visa
/// application is.

/// One flight: "TK 789 · 15 Jan · EBL → IST · 03:10 – 05:30".
public struct Segment: Codable, Sendable, Equatable, Hashable {
    public let airline: String
    public let flight: String
    public let cls: String?
    /// YYYY-MM-DD.
    public let date: String
    public let from: String
    public let to: String
    /// HH:MM, local.
    public let depart: String?
    public let arrive: String?
    /// Arrives the next day: "+1".
    public let nextDay: Bool
}

extension Segment {
    public init(airline: String, flight: String, cls: String? = nil, date: String, from: String, to: String,
                depart: String? = nil, arrive: String? = nil, nextDay: Bool = false) {
        self.airline = airline
        self.flight = flight
        self.cls = cls
        self.date = date
        self.from = from
        self.to = to
        self.depart = depart
        self.arrive = arrive
        self.nextDay = nextDay
    }

    /// A flight typed in: "TK 789", the date (YYYY-MM-DD) and the airports as
    /// three letters; times are optional. Nil when a part it needs is missing,
    /// with the same rules as the website and the server.
    public static func typed(code: String, date: String, from: String, to: String,
                             depart: String? = nil, arrive: String? = nil, nextDay: Bool = false) -> Segment? {
        let compact = code.uppercased().filter { !$0.isWhitespace }
        guard compact.count >= 3, compact.count <= 6 else { return nil }
        let airline = String(compact.prefix(2))
        let number = String(compact.dropFirst(2))
        guard airline.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }), airline.contains(where: \.isLetter),
              number.allSatisfy({ $0.isASCII && $0.isNumber }), (1...4).contains(number.count) else { return nil }
        let airport = { (s: String) -> String? in
            let a = s.trimmingCharacters(in: .whitespaces).uppercased()
            return a.count == 3 && a.allSatisfy({ $0.isASCII && $0.isLetter }) ? a : nil
        }
        guard let from = airport(from), let to = airport(to), date.count == 10 else { return nil }
        return Segment(airline: airline, flight: number, date: date, from: from, to: to,
                       depart: depart, arrive: arrive, nextDay: arrive != nil && nextDay)
    }
}

/// A ticket's flights in a line.
public enum Flights {
    /// "EBL → IST → EBL" (and " · " between trips that don't connect).
    public static func route(_ segments: [Segment]) -> String {
        var trips: [[String]] = []
        for s in segments {
            if let last = trips.last?.last, last == s.from { trips[trips.count - 1].append(s.to) } else { trips.append([s.from, s.to]) }
        }
        return trips.map { $0.joined(separator: " → ") }.joined(separator: " · ")
    }

    /// "EBL → IST → EBL, Turkish Airlines", as the website writes it.
    public static func description(_ segments: [Segment]) -> String {
        guard !segments.isEmpty else { return "" }
        var airlines: [String] = []
        for s in segments where !airlines.contains(Airlines.name(s.airline)) { airlines.append(Airlines.name(s.airline)) }
        return "\(route(segments)), \(airlines.joined(separator: " / "))"
    }
}

public struct Ticket: Codable, Sendable, Equatable, Hashable {
    public let number: String
    public let passenger: String?
}

public struct Passport: Codable, Sendable, Equatable, Hashable {
    public let name: String
    public let number: String
    public let nationality: String?
    /// YYYY-MM-DD.
    public let expiry: String?
    /// From the server, on a booking: "ends" (before the trip) or "short"
    /// (less than six months after it starts). Never sent back.
    public let issue: String?

    public init(name: String, number: String, nationality: String?, expiry: String?, issue: String? = nil) {
        self.name = name
        self.number = number
        self.nationality = nationality
        self.expiry = expiry
        self.issue = issue
    }

    enum CodingKeys: String, CodingKey { case name, number, nationality, expiry, issue }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(name, forKey: .name)
        try c.encode(number, forKey: .number)
        try c.encode(nationality, forKey: .nationality)
        try c.encode(expiry, forKey: .expiry)
    }
}

/// A visa application, from the day it's taken to the day it's handed over.
public enum VisaStage {
    public static let all = ["received", "submitted", "approved", "rejected", "delivered"]
    public static let labels = [
        "received": "Received", "submitted": "Submitted", "approved": "Approved",
        "rejected": "Rejected", "delivered": "Delivered",
    ]
    public static func label(_ stage: String) -> String { labels[stage] ?? stage }
}

/// The airlines agencies here sell most, for an itinerary (shared/travel.ts: AIRLINES).
public enum Airlines {
    public static let names: [String: String] = [
        "IA": "Iraqi Airways", "IF": "Fly Baghdad", "TK": "Turkish Airlines", "VF": "AJet", "PC": "Pegasus",
        "XQ": "SunExpress", "QR": "Qatar Airways", "EK": "Emirates", "FZ": "flydubai", "EY": "Etihad",
        "G9": "Air Arabia", "3L": "Air Arabia Abu Dhabi", "RJ": "Royal Jordanian", "ME": "Middle East Airlines",
        "GF": "Gulf Air", "KU": "Kuwait Airways", "WY": "Oman Air", "SV": "Saudia", "XY": "flynas",
        "F3": "flyadeal", "MS": "EgyptAir", "J2": "Azerbaijan Airlines", "A3": "Aegean", "OS": "Austrian",
        "LH": "Lufthansa", "AF": "Air France", "KL": "KLM", "BA": "British Airways", "W5": "Mahan Air",
        "IR": "Iran Air", "UX": "Air Europa", "PS": "Ukraine International", "SU": "Aeroflot", "QS": "Smartwings",
    ]
    public static func name(_ code: String) -> String { names[code] ?? code }
}

extension Documents {
    static func pax(_ text: String?) -> [String] {
        (text ?? "").split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    // MARK: Itinerary

    /// For the travellers: passengers and tickets, flights, the PNR. No prices.
    /// The itinerary of a booking, or (`item`) of one ticket in a booking of several: its passengers, PNR and flights.
    public static func itinerary(_ d: BookingDetail, item: BookingDetail.Item? = nil, company: Company, today: String, _ l: Localizer) -> PrintedDocument {
        let b = d.booking
        let description = item.map { $0.description } ?? b.description
        let reference = item.map { $0.reference } ?? b.reference
        let travelDate = item.map { $0.travelDate } ?? b.travelDate
        let returnDate = item.map { $0.returnDate } ?? b.returnDate
        let lang = l.language
        let date = { (iso: String?) in DateFormat.day(iso, language: lang) }
        let ref = "B-\(b.number)"
        let tickets = item.map { $0.tickets ?? [] } ?? b.tickets ?? []
        let names = pax(item?.passengers ?? b.passengers)
        var blocks: [PrintedDocument.Block] = []
        if !names.isEmpty {
            var rows = names.map { name in
                PrintedDocument.Row(cells: [name, tickets.first { $0.passenger == name }.map { ltr($0.number) } ?? "—"])
            }
            for t in tickets where t.passenger == nil || !names.contains(t.passenger!) {
                rows.append(.init(cells: [t.passenger ?? "—", ltr(t.number)]))
            }
            blocks.append(.table(.init(heading: nil,
                                       columns: [.init(title: l.t("Passenger"), numeric: false, weight: 2), .init(title: l.t("Ticket"), numeric: true, weight: 1.4)],
                                       rows: rows, footer: nil)))
        }
        let segments = item.map { $0.segments ?? [] } ?? b.segments ?? []
        if !segments.isEmpty {
            let rows = segments.map { s in
                PrintedDocument.Row(
                    cells: [date(s.date), ltr("\(s.airline) \(s.flight)"), ltr(s.from), ltr(s.to), ltr(s.depart ?? "—"), ltr((s.arrive ?? "—") + (s.nextDay ? " +1" : ""))],
                    details: [Airlines.name(s.airline) + (s.cls.map { " · " + l.t("Class {cls}", ["cls": $0]) } ?? "")]
                )
            }
            blocks.append(.table(.init(heading: nil,
                                       columns: [
                                           .init(title: l.t("Date"), numeric: false, weight: 1.3),
                                           .init(title: l.t("Flight"), numeric: false, weight: 1.6),
                                           .init(title: l.t("From"), numeric: false, weight: 0.8),
                                           .init(title: l.t("To"), numeric: false, weight: 0.8),
                                           .init(title: l.t("Departs"), numeric: true, weight: 1),
                                           .init(title: l.t("Arrives"), numeric: true, weight: 1),
                                       ],
                                       rows: rows, footer: nil)))
        } else {
            var fields: [PrintedDocument.Field] = []
            if let r = description, !r.isEmpty { fields.append(.init(label: l.t("Route"), value: r)) }
            if let t = travelDate { fields.append(.init(label: l.t("Departure"), value: date(t))) }
            if let r = returnDate { fields.append(.init(label: l.t("Return"), value: date(r))) }
            if !fields.isEmpty { blocks.append(.fields(fields)) }
        }
        blocks.append(.text(l.t("Times are local to each airport. Check in at least three hours before an international flight, with the passport named on the ticket.")))
        var meta = [l.t("No. {ref}", ["ref": ref]), l.t("Date {date}", ["date": date(today)])]
        if let pnr = reference, !pnr.isEmpty { meta.insert(l.t("PNR {ref}", ["ref": pnr]), at: 0) }
        let (name, lines) = agency(company)
        return PrintedDocument(
            fileName: l.t("Itinerary {ref}", ["ref": ref]),
            language: lang,
            agencyName: name,
            agencyLines: lines,
            title: l.t("ITINERARY"),
            meta: meta,
            party: .init(kicker: l.t("Prepared for"), name: d.customer.name, contact: nil),
            blocks: blocks,
            total: nil,
            note: nil,
            signatures: [],
            credit: l.t("Made with folioiraq.com"),
            accent: accent(company),
            folded: company.docFold ?? true
        )
    }

    // MARK: Hotel or travel voucher

    static let voucherDates: [String: (String, String)] = [
        "hotel": ("Check-in", "Check-out"), "umrah_hajj": ("Departure", "Return"), "package": ("Start", "End"),
        "transport": ("Date", "Return"), "insurance": ("Cover starts", "Cover ends"), "other": ("Date", "Until"),
    ]

    /// Which traveller document a booking prints, if any: an itinerary for
    /// flights, a voucher for stays and trips, none for visas.
    public static func travelDocumentTitle(_ service: String) -> String? {
        switch service {
        case "flight", "change": return "Itinerary"
        case "hotel": return "Hotel voucher"
        case "visa": return nil
        default: return "Voucher"
        }
    }

    /// For the travellers: a hotel voucher, or a voucher for a package, Umrah,
    /// transport or cover. No prices.
    public static func travelVoucher(_ d: BookingDetail, company: Company, today: String, _ l: Localizer) -> PrintedDocument {
        let b = d.booking
        let lang = l.language
        let date = { (iso: String?) in DateFormat.day(iso, language: lang) }
        let ref = "B-\(b.number)"
        let hotel = b.service == "hotel"
        let (startLabel, endLabel) = voucherDates[b.service] ?? voucherDates["other"]!
        let names = pax(b.passengers)
        var fields: [PrintedDocument.Field] = []
        let what = hotel ? (b.description ?? "—") : [l.t(Service.label(b.service)), b.description].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: " — ")
        fields.append(.init(label: l.t(hotel ? "Hotel and room" : "Service"), value: what))
        fields.append(.init(label: l.t(hotel ? "Guests" : "Travellers"), value: names.isEmpty ? d.customer.name : names.joined(separator: ", ")))
        if let t = b.travelDate { fields.append(.init(label: l.t(startLabel), value: date(t))) }
        if let r = b.returnDate { fields.append(.init(label: l.t(endLabel), value: date(r))) }
        if hotel, let n = nights(b.travelDate, b.returnDate) { fields.append(.init(label: l.t("Nights"), value: String(n))) }
        if let r = b.reference, !r.isEmpty { fields.append(.init(label: l.t(hotel ? "Confirmation number" : "Reference"), value: ltr(r))) }
        fields.append(.init(label: l.t("Booked by"), value: d.customer.name))
        let (name, lines) = agency(company)
        return PrintedDocument(
            fileName: l.t("Voucher {ref}", ["ref": ref]),
            language: lang,
            agencyName: name,
            agencyLines: lines,
            title: l.t(hotel ? "HOTEL VOUCHER" : "VOUCHER"),
            meta: [l.t("No. {ref}", ["ref": ref]), l.t("Date {date}", ["date": date(today)])],
            party: nil,
            blocks: [.fields(fields), .text(l.t(hotel ? "Please show this voucher at check-in." : "Please keep this voucher with you while you travel."))],
            total: nil,
            note: nil,
            signatures: [],
            credit: l.t("Made with folioiraq.com"),
            accent: accent(company),
            folded: company.docFold ?? true
        )
    }

    /// Nights between check-in and check-out.
    static func nights(_ from: String?, _ to: String?) -> Int? {
        guard let from, let to, to > from else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withFullDate]
        guard let a = f.date(from: from), let b = f.date(from: to) else { return nil }
        return Int((b.timeIntervalSince(a) / 86_400).rounded())
    }
}
