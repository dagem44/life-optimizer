import Foundation

/// Turns raw spans of time into days. No HealthKit here, so it can be tested anywhere.
enum HealthDays {
    struct Span { let start: Date; let end: Date }

    static func key(_ date: Date, _ calendar: Calendar) -> String {
        let p = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", p.year ?? 0, p.month ?? 0, p.day ?? 0)
    }

    /// A night belongs to the day you wake up. Falling asleep before midnight is still tomorrow's sleep.
    static func wakeDay(_ span: Span, _ calendar: Calendar) -> String {
        let middle = span.start.addingTimeInterval(span.end.timeIntervalSince(span.start) / 2)
        let evening = calendar.component(.hour, from: middle) >= 18
        return key(evening ? calendar.date(byAdding: .day, value: 1, to: middle) ?? middle : middle, calendar)
    }

    /// Hours asleep for each day. A watch and a phone both report the same night, so overlaps count once.
    static func sleepHours(_ spans: [Span], _ calendar: Calendar) -> [String: Double] {
        var merged: [Span] = []
        for span in spans.filter({ $0.end > $0.start }).sorted(by: { $0.start < $1.start }) {
            if let last = merged.last, span.start <= last.end {
                merged[merged.count - 1] = Span(start: last.start, end: max(last.end, span.end))
            } else {
                merged.append(span)
            }
        }
        var days: [String: Double] = [:]
        for span in merged { days[wakeDay(span, calendar), default: 0] += span.end.timeIntervalSince(span.start) / 3600 }
        return days
    }
}
