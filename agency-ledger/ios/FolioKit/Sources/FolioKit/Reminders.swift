import Foundation

/// Phone numbers as people type them ("0750 123 4567", "+964 750…"), turned
/// into links that open the phone app or WhatsApp.
public enum Phone {
    /// Digits and a leading +, nothing else.
    static func digits(_ phone: String?) -> String {
        (phone ?? "").filter { $0.isNumber || $0 == "+" }
    }

    /// tel: link, or nil when there is no usable number.
    public static func call(_ phone: String?) -> URL? {
        let d = digits(phone)
        return d.count >= 5 ? URL(string: "tel:\(d)") : nil
    }

    /// The number as wa.me wants it: country code, no + and no leading zeros.
    /// An Iraqi number written locally (0750…) gets 964 in front.
    public static func whatsAppNumber(_ phone: String?) -> String? {
        var n = digits(phone).replacingOccurrences(of: "+", with: "")
        guard n.count >= 5 else { return nil }
        if n.hasPrefix("00") { n.removeFirst(2) } else if n.hasPrefix("0") { n = "964" + n.dropFirst() }
        return n
    }

    /// A wa.me link: opens WhatsApp on that chat, with `text` already typed in
    /// (sending stays with the person). Nil when there is no usable number.
    /// Works without WhatsApp too: the page offers to install it.
    public static func whatsApp(_ phone: String?, text: String? = nil) -> URL? {
        guard let number = whatsAppNumber(phone) else { return nil }
        var parts = URLComponents()
        parts.scheme = "https"
        parts.host = "wa.me"
        parts.path = "/" + number
        if let text, !text.isEmpty {
            parts.percentEncodedQueryItems = [URLQueryItem(name: "text", value: encode(text))]
        }
        return parts.url
    }

    /// The same chat straight in the WhatsApp app (whatsapp://send), with no
    /// stop in the browser. Opening it fails when WhatsApp is not installed;
    /// then use `whatsApp(_:text:)`.
    public static func whatsAppApp(_ phone: String?, text: String? = nil) -> URL? {
        guard let number = whatsAppNumber(phone) else { return nil }
        var parts = URLComponents()
        parts.scheme = "whatsapp"
        parts.host = "send"
        var query = [URLQueryItem(name: "phone", value: number)]
        if let text, !text.isEmpty { query.append(URLQueryItem(name: "text", value: encode(text))) }
        parts.percentEncodedQueryItems = query
        return parts.url
    }

    /// Encoded by hand: URLComponents leaves & = + in a value as they are,
    /// which would cut the message short.
    static func encode(_ text: String) -> String? {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&=+#?/")
        return text.addingPercentEncoding(withAllowedCharacters: allowed)
    }
}

/// The friendly WhatsApp message asking a customer to pay what they owe.
public enum Reminder {
    /// In `l`'s language. With a booking, the message names it; without, it
    /// is about their whole balance. `amount` is already written out.
    public static func text(name: String, agency: String, amount: String, booking: (ref: String, service: String)? = nil, _ l: Localizer) -> String {
        if let booking {
            return l.t("Hello {name}, a friendly reminder from {agency}: {amount} is still due for booking {ref} ({service}). Thank you!",
                       ["name": name, "agency": agency, "amount": amount, "ref": booking.ref, "service": booking.service])
        }
        return l.t("Hello {name}, a friendly reminder from {agency}: {amount} is still outstanding on your account. Thank you!",
                   ["name": name, "agency": agency, "amount": amount])
    }

    /// What they owe, as it reads in the message: "$120.00 · 150,000 IQD".
    public static func amount(_ owing: Balances, _ language: Language) -> String {
        MoneyFormat.balances(owing.filter { $0.value > 0 }, language: language, empty: "")
    }
}
