// Make compact pairs for review. Keep each original capture and movie as evidence.
import Foundation
import AppKit
import AVFoundation
import CoreMedia
import CoreVideo
import ImageIO

let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let review = root.appendingPathComponent("review", isDirectory: true)
let manager = FileManager.default
try manager.createDirectory(at: review, withIntermediateDirectories: true)
let labels = try String(contentsOf: root.appendingPathComponent("results.txt"), encoding: .utf8)
    .split(separator: "\n").map(String.init)
let before = labels.filter { $0.contains("_before_") }
let all = Set(labels)
precondition(labels.count == 320 && before.count == 160 && all.count == 320, "The screen comparison is incomplete")
let pageWidth = 1600
let pageHeight = 1780

func makeSheet(_ names: [String], _ index: Int) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pageWidth, pixelsHigh: pageHeight,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0)!
    let ctx = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = ctx
    ctx.imageInterpolation = .high
    NSColor(white: 0.13, alpha: 1).setFill()
    NSBezierPath(rect: NSRect(x: 0, y: 0, width: CGFloat(pageWidth), height: CGFloat(pageHeight))).fill()
    for (col, first) in names.enumerated() {
        for (row, label) in [first, first.replacingOccurrences(of: "_before_", with: "_after_")].enumerated() {
            precondition(all.contains(label))
            let file = root.appendingPathComponent("shots/" + label + ".jpg")
            let source = CGImageSourceCreateWithURL(file as CFURL, nil)!
            let shot = CGImageSourceCreateImageAtIndex(source, 0, nil)!
            let scale = min(390.0 / CGFloat(shot.width), 844.0 / CGFloat(shot.height))
            let width = CGFloat(shot.width) * scale
            let height = CGFloat(shot.height) * scale
            let x = CGFloat(col * 400)
            let y = CGFloat((1 - row) * 890)
            ctx.cgContext.draw(shot, in: CGRect(x: x + (400 - width)/2, y: y + 6, width: width, height: height))
            let words = label.replacingOccurrences(of: "_", with: " ")
            (words as NSString).draw(at: NSPoint(x: x + 12, y: y + 857),
                withAttributes: [.font: NSFont.systemFont(ofSize: 15, weight: .medium), .foregroundColor: NSColor.white])
        }
    }
    ctx.flushGraphics()
    let jpg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.92])!
    try jpg.write(to: review.appendingPathComponent(String(format: "comparison-%02d.jpg", index)))
}

for start in stride(from: 0, to: before.count, by: 4) {
    try autoreleasepool { try makeSheet(Array(before[start..<(start+4)]), start / 4 + 1) }
}

// Flag frames that need closer inspection. A dark frame alone cannot diagnose a flash.
func inspect(_ url: URL) throws -> String {
    let asset = AVURLAsset(url: url)
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: asset.tracks(withMediaType: .video)[0],
        outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    precondition(reader.startReading())
    var frame = 0
    var dark = [String]()
    while let sample = output.copyNextSampleBuffer() {
        guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        let bytes = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self)
        let pitch = CVPixelBufferGetBytesPerRow(buffer)
        let w = CVPixelBufferGetWidth(buffer)
        let h = CVPixelBufferGetHeight(buffer)
        var bright = 0
        for y in stride(from: h/10, to: h*9/10, by: 12) {
            for x in stride(from: w/12, to: w*11/12, by: 12) {
                let pos = y * pitch + 4 * x
                if max(bytes[pos], bytes[pos+1], bytes[pos+2]) > 75 { bright += 1 }
            }
        }
        CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
        if bright < 6 { dark.append(String(format: "%.3f", CMSampleBufferGetPresentationTimeStamp(sample).seconds)) }
        frame += 1
    }
    precondition(reader.status == .completed && frame > 0)
    return "\(url.lastPathComponent)\t\(frame)\t\(dark.joined(separator: ","))"
}
let movies = try manager.contentsOfDirectory(at: root, includingPropertiesForKeys: nil).filter { $0.pathExtension == "mov" }
var report = ["movie\tframes\tnear-black content (seconds)"]
for url in movies.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
    report.append(try autoreleasepool { try inspect(url) })
}
try report.joined(separator: "\n").write(to: review.appendingPathComponent("frames.tsv"), atomically: true, encoding: .utf8)
precondition(movies.count == 16)
