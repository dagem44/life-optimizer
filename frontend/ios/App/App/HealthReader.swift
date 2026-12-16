import Foundation
import HealthKit

/// Reads Apple Health. It never asks to write, and nothing it reads leaves the phone.
final class HealthReader {
    private let store = HKHealthStore()
    private var watching: [HKObserverQuery] = []
    private let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = .current
        return c
    }()
    private static let askedKey = "life-health-asked"

    static var available: Bool { HKHealthStore.isHealthDataAvailable() }

    private let steps = HKQuantityType(.stepCount)
    private let energy = HKQuantityType(.activeEnergyBurned)
    private let heart = HKQuantityType(.heartRate)
    private let resting = HKQuantityType(.restingHeartRate)
    private let weight = HKQuantityType(.bodyMass)
    private let fat = HKQuantityType(.bodyFatPercentage)
    private let sleep = HKCategoryType(.sleepAnalysis)
    private var types: [HKSampleType] { [steps, energy, heart, resting, weight, fat, sleep, HKObjectType.workoutType()] }

    func connect() async throws {
        try await store.requestAuthorization(toShare: [], read: Set(types))
        UserDefaults.standard.set(true, forKey: Self.askedKey)
    }

    /// Asks iOS to wake the app when something new is recorded, even while it is closed.
    /// Has to run at every launch, and only after he has been asked.
    func watch(_ changed: @escaping () -> Void) {
        guard Self.available, UserDefaults.standard.bool(forKey: Self.askedKey), watching.isEmpty else { return }
        for type in types {
            let query = HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                if error == nil { changed() }
                // Not answering makes iOS stop calling.
                done()
            }
            store.execute(query)
            watching.append(query)
            store.enableBackgroundDelivery(for: type, frequency: .hourly) { _, _ in }
        }
    }

    /// One dictionary for each of the last days. A kind he didn't share is simply missing:
    /// iOS doesn't tell apps which ones those are.
    func read(days count: Int) async -> [[String: Any]] {
        let today = calendar.startOfDay(for: Date())
        guard let from = calendar.date(byAdding: .day, value: 1 - max(1, min(count, 90)), to: today) else { return [] }
        let perMinute = HKUnit.count().unitDivided(by: .minute())

        async let stepDays = daily(steps, .count(), .cumulativeSum, from)
        async let energyDays = daily(energy, .kilocalorie(), .cumulativeSum, from)
        async let heartDays = daily(heart, perMinute, .discreteAverage, from)
        async let restingDays = daily(resting, perMinute, .discreteAverage, from)
        async let weightDays = latest(weight, .pound(), from)
        async let fatDays = latest(fat, .percent(), from)
        async let sleepDays = asleep(from)
        async let workoutDays = workouts(from)

        var out: [String: [String: Any]] = [:]
        func put(_ name: String, _ values: [String: Double]) {
            for (day, value) in values { out[day, default: ["date": day]][name] = value }
        }
        put("steps", await stepDays)
        put("activeCalories", await energyDays)
        put("heartRate", await heartDays)
        put("restingHeartRate", await restingDays)
        put("weightLb", await weightDays)
        // HealthKit keeps 18% as 0.18.
        put("bodyFatPct", (await fatDays).mapValues { $0 * 100 })
        put("sleepHours", await sleepDays)
        for (day, list) in await workoutDays { out[day, default: ["date": day]]["workouts"] = list }
        return out.values.sorted { ($0["date"] as? String ?? "") < ($1["date"] as? String ?? "") }
    }

    private func daily(_ type: HKQuantityType, _ unit: HKUnit, _ options: HKStatisticsOptions, _ from: Date) async -> [String: Double] {
        await withCheckedContinuation { next in
            let query = HKStatisticsCollectionQuery(
                quantityType: type, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: nil),
                options: options, anchorDate: from, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { [calendar] _, results, _ in
                var days: [String: Double] = [:]
                results?.enumerateStatistics(from: from, to: Date()) { s, _ in
                    let quantity = options.contains(.cumulativeSum) ? s.sumQuantity() : s.averageQuantity()
                    if let quantity { days[HealthDays.key(s.startDate, calendar)] = quantity.doubleValue(for: unit) }
                }
                next.resume(returning: days)
            }
            store.execute(query)
        }
    }

    private func samples(_ type: HKSampleType, _ from: Date) async -> [HKSample] {
        await withCheckedContinuation { next in
            store.execute(HKSampleQuery(
                sampleType: type, predicate: HKQuery.predicateForSamples(withStart: from, end: nil), limit: HKObjectQueryNoLimit,
                sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]
            ) { _, found, _ in next.resume(returning: found ?? []) })
        }
    }

    /// The last reading of each day, because a scale is stepped on more than once.
    private func latest(_ type: HKQuantityType, _ unit: HKUnit, _ from: Date) async -> [String: Double] {
        var days: [String: Double] = [:]
        for case let s as HKQuantitySample in await samples(type, from) { days[HealthDays.key(s.startDate, calendar)] = s.quantity.doubleValue(for: unit) }
        return days
    }

    private func asleep(_ from: Date) async -> [String: Double] {
        let real = Set(HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue))
        // Starts the evening before, or the first night would be cut at midnight.
        let spans = await samples(sleep, from.addingTimeInterval(-6 * 3600))
            .compactMap { $0 as? HKCategorySample }
            .filter { real.contains($0.value) }
            .map { HealthDays.Span(start: $0.startDate, end: $0.endDate) }
        return HealthDays.sleepHours(spans, calendar)
    }

    private func workouts(_ from: Date) async -> [String: [[String: Any]]] {
        var days: [String: [[String: Any]]] = [:]
        for case let w as HKWorkout in await samples(.workoutType(), from) {
            days[HealthDays.key(w.startDate, calendar), default: []].append(["type": Self.name(w.workoutActivityType), "minutes": w.duration / 60])
        }
        return days
    }

    private static func name(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .traditionalStrengthTraining, .functionalStrengthTraining: return "Strength"
        case .running: return "Run"
        case .walking: return "Walk"
        case .cycling: return "Ride"
        case .swimming: return "Swim"
        case .basketball: return "Basketball"
        case .soccer: return "Soccer"
        case .yoga: return "Yoga"
        case .highIntensityIntervalTraining: return "Intervals"
        case .boxing, .kickboxing, .martialArts: return "Fighting"
        case .climbing: return "Climbing"
        case .hiking: return "Hike"
        default: return "Workout"
        }
    }
}
