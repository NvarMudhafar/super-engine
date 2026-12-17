import Foundation
import Testing
@testable import FolioKit

/// A booking with the trip beyond the sale, as the server sends it.
func tripBookingJSON(service: String = "flight") -> String {
    bookingJSON().replacingOccurrences(of: #""service":"flight""#, with: #""service":"\#(service)""#)
        .replacingOccurrences(of: #""createdAt":"2026-12-01T09:00:00Z""#, with: #"""
        "createdAt":"2026-12-01T09:00:00Z",
        "segments":[{"airline":"TK","flight":"789","cls":"Y","date":"2026-12-20","from":"EBL","to":"IST","depart":"03:10","arrive":"05:30","nextDay":false},
                    {"airline":"TK","flight":"788","cls":"Y","date":"2026-12-27","from":"IST","to":"EBL","depart":"20:50","arrive":"00:50","nextDay":true}],
        "tickets":[{"number":"235-2401234567","passenger":"Aram Ali"}],
        "passports":[{"name":"Aram Ali","number":"A1234567","nationality":"IRQ","expiry":"2027-03-01","issue":"short"}],
        "visaStatus":null,"visaStatusAt":null
        """#)
}

/// Flights, a ticket and a passport, as a booking from before has them.
struct TripFields: Decodable {
    let segments: [Segment]
    let tickets: [Ticket]
    let passports: [Passport]
}
let tripJSON = """
{"segments":[{"airline":"TK","flight":"789","cls":"Y","date":"2027-01-15","from":"EBL","to":"IST","depart":"03:10","arrive":"05:30","nextDay":false}],
 "tickets":[{"number":"235-2401234567","passenger":"MOHAMMAD ALI"}],
 "passports":[{"name":"MOHAMMAD ALI","number":"A12345678","nationality":"IRQ","expiry":"2027-03-15"}]}
"""

@Suite struct TripsTests {
    let company: Company

    init() throws {
        company = try decode(companyJSON)
    }

    @Test func aBookingCarriesItsFlightsTicketsAndPassports() throws {
        let d = try decode(tripBookingJSON(), as: BookingDetail.self)
        #expect(d.booking.segments?.count == 2)
        #expect(d.booking.segments?[1].nextDay == true)
        #expect(d.booking.tickets?.first?.number == "235-2401234567")
        #expect(d.booking.passports?.first?.issue == "short")
        // An older server's booking still reads, with none of it.
        let old = try decode(bookingJSON(), as: BookingDetail.self)
        #expect(old.booking.segments == nil && old.booking.visaStatus == nil)
    }

    @Test func aFlightCanBeTypedIn() throws {
        let s = try #require(Segment.typed(code: "tk 789", date: "2027-01-15", from: "ebl", to: "IST", depart: "03:10", arrive: "05:30"))
        #expect(s.airline == "TK" && s.flight == "789" && s.from == "EBL" && s.to == "IST" && s.cls == nil && !s.nextDay)
        #expect(Segment.typed(code: "IA0123", date: "2027-01-15", from: "BGW", to: "EBL")?.flight == "0123")
        // A part missing or wrong: nothing to save yet.
        #expect(Segment.typed(code: "789", date: "2027-01-15", from: "EBL", to: "IST") == nil)
        #expect(Segment.typed(code: "TK 789", date: "", from: "EBL", to: "IST") == nil)
        #expect(Segment.typed(code: "TK 789", date: "2027-01-15", from: "Erbil", to: "IST") == nil)
        // Next day means nothing without an arrival time.
        #expect(Segment.typed(code: "TK 788", date: "2027-01-25", from: "IST", to: "EBL", nextDay: true)?.nextDay == false)
        let back = try #require(Segment.typed(code: "TK 788", date: "2027-01-25", from: "IST", to: "EBL"))
        #expect(Flights.description([s, back]) == "EBL → IST → EBL, Turkish Airlines")
    }

    @Test func tripFieldsAreSentOnlyWhenThereAreSome() throws {
        let p = try decode(tripJSON, as: TripFields.self)
        var input = BookingInput(date: "2026-12-12", service: "flight", customerId: 3, supplierId: nil, description: "", passengers: "",
                                 reference: "", travelDate: nil, returnDate: nil, price: 50000, priceCurrency: .USD, cost: 0,
                                 costCurrency: .USD, agentId: nil, notes: "", rates: [:])
        let plain = String(data: try JSONEncoder().encode(input), encoding: .utf8)!
        // Left out, so an edit from the phone keeps flights and passports added on the website.
        #expect(!plain.contains("segments") && !plain.contains("tickets") && !plain.contains("passports"))
        input.segments = p.segments
        input.tickets = p.tickets
        input.passports = p.passports
        let full = String(data: try JSONEncoder().encode(input), encoding: .utf8)!
        #expect(full.contains(#""segments":[{"#))
        #expect(full.contains(#""number":"A12345678""#))
        #expect(!full.contains("issue"), "the server's warning is never sent back")
    }

    @Test func eachTicketInABookingHasItsOwnItinerary() throws {
        let items = #"""
        [{"id":1,"service":"flight","description":"EBL → IST","passengers":"Aram Ali","reference":"X7K2PQ","travelDate":"2026-12-20","returnDate":null,"supplierId":4,"supplierName":"Qandil Travel","price":30000,"refundedPrice":0,
          "segments":[{"airline":"TK","flight":"789","cls":"Y","date":"2026-12-20","from":"EBL","to":"IST","depart":"04:30","arrive":"06:35","nextDay":false}],
          "tickets":[{"number":"2352401234567","passenger":"Aram Ali"}]},
         {"id":2,"service":"flight","description":"EBL → DXB","passengers":"Shno Aziz","reference":"Y8L3RQ","travelDate":"2026-12-22","returnDate":null,"supplierId":4,"supplierName":"Qandil Travel","price":28000,"refundedPrice":0,
          "segments":[{"airline":"FZ","flight":"212","cls":"Y","date":"2026-12-22","from":"EBL","to":"DXB","depart":"10:00","arrive":"12:10","nextDay":false}],
          "tickets":[{"number":"1412401234567","passenger":"Shno Aziz"}]}]
        """#
        let d = try decode(bookingJSON(items: items), as: BookingDetail.self)
        let second = try #require(d.items?.last)
        let doc = Documents.itinerary(d, item: second, company: company, today: "2026-12-12", .load(.en))
        #expect(doc.meta.first == "PNR Y8L3RQ")
        guard case let .table(pax) = doc.blocks[0], case let .table(flights) = doc.blocks[1] else {
            Issue.record("expected the passengers, then the flights")
            return
        }
        #expect(pax.rows.map { $0.cells[0] } == ["Shno Aziz"], "only this ticket's passenger")
        #expect(flights.rows.count == 1)
        #expect(flights.rows[0].cells[3].contains("DXB"))
    }

    @Test func theItineraryHasPassengersTicketsAndFlightsButNoPrices() throws {
        let d = try decode(tripBookingJSON(), as: BookingDetail.self)
        let doc = Documents.itinerary(d, company: company, today: "2026-12-12", .load(.en))
        #expect(doc.title == "ITINERARY")
        #expect(doc.meta.first == "PNR X7K2PQ")
        #expect(doc.total == nil)
        guard case let .table(pax) = doc.blocks[0], case let .table(flights) = doc.blocks[1] else {
            Issue.record("expected the passengers, then the flights")
            return
        }
        #expect(pax.rows.map { $0.cells[0] } == ["Aram Ali", "Shno Aziz"])
        #expect(pax.rows[0].cells[1].contains("235-2401234567"))
        #expect(pax.rows[1].cells[1] == "—")
        #expect(flights.rows.count == 2)
        #expect(flights.rows[1].cells[5].contains("00:50 +1"))
        #expect(flights.rows[0].details == ["Turkish Airlines · Class Y"])
        let all = doc.blocks.description + doc.meta.joined()
        #expect(!all.contains("450.00"), "no prices on a traveller's document")
        #expect(Documents.travelDocumentTitle("flight") == "Itinerary")
        #expect(Documents.travelDocumentTitle("visa") == nil)
    }

    @Test func aHotelVoucherHasTheStayAndTheNights() throws {
        let d = try decode(tripBookingJSON(service: "hotel"), as: BookingDetail.self)
        let doc = Documents.travelVoucher(d, company: company, today: "2026-12-12", .load(.en))
        #expect(doc.title == "HOTEL VOUCHER")
        guard case let .fields(fields) = doc.blocks[0] else {
            Issue.record("expected fields")
            return
        }
        let byLabel = Dictionary(uniqueKeysWithValues: fields.map { ($0.label, $0.value) })
        #expect(byLabel["Guests"] == "Aram Ali, Shno Aziz")
        #expect(byLabel["Nights"] == "7")
        #expect(byLabel["Confirmation number"]?.contains("X7K2PQ") == true)
        #expect(Documents.travelDocumentTitle("hotel") == "Hotel voucher")
        // In Kurdish too.
        let ku = Documents.travelVoucher(d, company: company, today: "2026-12-12", .load(.ckb))
        #expect(ku.title != "HOTEL VOUCHER")
    }
}
