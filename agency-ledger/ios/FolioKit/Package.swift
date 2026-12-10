// swift-tools-version: 6.0
// FolioKit: everything the Folio iPhone app knows about the Folio server,
// with no UI in it, so it builds and tests on macOS, iOS and Linux alike.
import PackageDescription

let package = Package(
    name: "FolioKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "FolioKit", targets: ["FolioKit"]),
    ],
    targets: [
        .target(name: "FolioKit", resources: [.copy("Resources/ckb.json"), .copy("Resources/ar.json")]),
        .testTarget(name: "FolioKitTests", dependencies: ["FolioKit"]),
    ]
)
