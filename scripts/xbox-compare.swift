// Make compact pairs for review. Keep each original capture and movie as evidence.
import Foundation
import AppKit
import AVFoundation
import CoreMedia
import CoreVideo
import ImageIO
import CoreImage

let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let review = root.appendingPathComponent("review", isDirectory: true)
let manager = FileManager.default
try manager.createDirectory(at: review, withIntermediateDirectories: true)
let labels = try String(contentsOf: root.appendingPathComponent("results.txt"), encoding: .utf8)
    .split(separator: "\n").map(String.init)
let before = labels.filter { $0.contains("_before_") }
let all = Set(labels)
let missing = before.filter { !all.contains($0.replacingOccurrences(of: "_before_", with: "_after_")) }
let counts = "Captured \(labels.count) of 384 screens, \(before.count - missing.count) of 192 pairs."
try ([counts] + missing).joined(separator: "\n").write(to: review.appendingPathComponent("coverage.txt"), atomically: true, encoding: .utf8)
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
            guard all.contains(label) else { continue }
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
    let jpg = bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.87])!
    try jpg.write(to: review.appendingPathComponent(String(format: "comparison-%02d.jpg", index)))
}

for start in stride(from: 0, to: before.count, by: 4) {
    try autoreleasepool { try makeSheet(Array(before[start..<min(start + 4, before.count)]), start / 4 + 1) }
}

// Retain a bounded sample around very dark or light transitions for visual review.
let thumbnailContext = CIContext(options: [.cacheIntermediates: false])

// Flag frames that need closer inspection. A dark frame alone cannot diagnose a flash.
func inspect(_ url: URL) throws -> String {
    let asset = AVURLAsset(url: url)
    let reader = try AVAssetReader(asset: asset)
    guard let track = asset.tracks(withMediaType: .video).first else { throw CocoaError(.fileReadCorruptFile) }
    let output = AVAssetReaderTrackOutput(track: track,
        outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    guard reader.startReading() else { throw CocoaError(.fileReadCorruptFile) }
    var frame = 0
    var captured = 0
    var lastCapture = -1.0
    var dark = [String]()
    var white = [String]()
    while let sample = output.copyNextSampleBuffer() {
        guard let buffer = CMSampleBufferGetImageBuffer(sample) else { continue }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        let bytes = CVPixelBufferGetBaseAddress(buffer)!.assumingMemoryBound(to: UInt8.self)
        let pitch = CVPixelBufferGetBytesPerRow(buffer)
        let w = CVPixelBufferGetWidth(buffer)
        let h = CVPixelBufferGetHeight(buffer)
        var bright = 0
        var ink = 0
        for y in stride(from: h/10, to: h*9/10, by: 12) {
            for x in stride(from: w/12, to: w*11/12, by: 12) {
                let pos = y * pitch + 4 * x
                if max(bytes[pos], bytes[pos+1], bytes[pos+2]) > 75 { bright += 1 }
                if min(bytes[pos], bytes[pos+1], bytes[pos+2]) < 200 { ink += 1 }
            }
        }
        CVPixelBufferUnlockBaseAddress(buffer, .readOnly)
        let time = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        if (bright < 6 || ink < 6) && captured < 12 && time - lastCapture >= 0.6 {
            let frameImage = CIImage(cvPixelBuffer: buffer)
            let scale = min(1.0, 420.0 / frameImage.extent.width)
            let thumb = frameImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            if let cg = thumbnailContext.createCGImage(thumb, from: thumb.extent.integral),
               let bytes = NSBitmapImageRep(cgImage: cg).representation(using: .jpeg, properties: [.compressionFactor: 0.9]) {
                let name = url.deletingPathExtension().lastPathComponent
                let stamp = String(format: "%.3f", time)
                try bytes.write(to: review.appendingPathComponent("transition-\(name)-\(stamp).jpg"))
                lastCapture = time
                captured += 1
            }
        }
        if bright < 6 { dark.append(String(format: "%.3f", CMSampleBufferGetPresentationTimeStamp(sample).seconds)) }
        if ink < 6 { white.append(String(format: "%.3f", CMSampleBufferGetPresentationTimeStamp(sample).seconds)) }
        frame += 1
    }
    guard reader.status == .completed, frame > 0 else { throw CocoaError(.fileReadCorruptFile) }
    return "\(url.lastPathComponent)\t\(frame)\t\(dark.joined(separator: ","))\t\(white.joined(separator: ","))"
}
let movies = try manager.contentsOfDirectory(at: root, includingPropertiesForKeys: nil).filter { $0.pathExtension == "mov" }
var report = ["movie\tframes\tnear-black content (seconds)\tnear-white content (seconds)"]
var unreadable = 0
for url in movies.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
    do {
        report.append(try autoreleasepool { try inspect(url) })
    } catch {
        unreadable += 1
        report.append("\(url.lastPathComponent)\t0\tunreadable")
    }
}
try report.joined(separator: "\n").write(to: review.appendingPathComponent("frames.tsv"), atomically: true, encoding: .utf8)
precondition(labels.count == 384 && before.count == 192 && all.count == 384 && missing.isEmpty, counts)
precondition(movies.count == 16 && unreadable == 0, "The recordings are incomplete")
