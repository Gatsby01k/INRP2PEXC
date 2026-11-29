// The app section's QR code (ADR 0035): `swift apps/web/scripts/app-qr.swift <url> <out.svg>` writes the modules as SVG
// and prints what Apple's own barcode reader decodes from them. Copy the path into `_landing/app/qr.ts`.
import CoreImage
import Foundation
import Vision
import AppKit

let text = CommandLine.arguments[1]
let out = CommandLine.arguments[2]
let f = CIFilter(name: "CIQRCodeGenerator")!
f.setValue(text.data(using: .utf8), forKey: "inputMessage")
f.setValue("M", forKey: "inputCorrectionLevel")
let img = f.outputImage!
let ctx = CIContext()
let cg = ctx.createCGImage(img, from: img.extent)!
let w = cg.width, h = cg.height
let rep = NSBitmapImageRep(cgImage: cg)
// CoreImage adds a 1-module quiet zone on each side; keep only the modules.
var path = ""
var dark = 0
for y in 1..<(h - 1) {
  for x in 1..<(w - 1) {
    let c = rep.colorAt(x: x, y: y)!
    if c.brightnessComponent < 0.5 { path += "M\(x - 1) \(y - 1)h1v1h-1z"; dark += 1 }
  }
}
let n = w - 2
let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"-2 -2 \(n + 4) \(n + 4)\" shape-rendering=\"crispEdges\"><path d=\"\(path)\"/></svg>"
try! svg.write(toFile: out, atomically: true, encoding: .utf8)
// Decode it back with Vision to prove it reads.
let scaled = img.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
let big = ctx.createCGImage(scaled, from: scaled.extent)!
let req = VNDetectBarcodesRequest()
try! VNImageRequestHandler(cgImage: big).perform([req])
let payloads = (req.results ?? []).compactMap { $0.payloadStringValue }
print("modules \(n)x\(n), dark \(dark), decoded: \(payloads)")
