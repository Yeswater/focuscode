import AppKit
import Foundation

let args = CommandLine.arguments
guard args.count >= 3 else {
    print("usage: render_text input.json output.png")
    exit(2)
}
let input = args[1]
let output = args[2]
let json = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: input)), options: []) as! [String: Any]
let size = NSSize(width: 1280, height: 720)
let image = NSImage(size: size)
image.lockFocus()
let alternate = (json["alternate"] as? Bool) ?? false
let background = alternate ? NSColor(red: 0.06, green: 0.09, blue: 0.16, alpha: 1) : NSColor(red: 0.07, green: 0.09, blue: 0.15, alpha: 1)
background.setFill()
NSBezierPath(rect: NSRect(origin: .zero, size: size)).fill()
let title = json["title"] as! String
let visual = json["visual"] as! String
let narration = json["narration"] as! String
let footer = json["footer"] as! String

func draw(_ text: String, x: CGFloat, y: CGFloat, width: CGFloat, font: NSFont, color: NSColor) {
    let paragraph = NSMutableParagraphStyle()
    paragraph.lineBreakMode = .byWordWrapping
    let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color, .paragraphStyle: paragraph]
    text.draw(in: NSRect(x: x, y: y, width: width, height: 420), withAttributes: attributes)
}

draw(title, x: 72, y: 580, width: 1136, font: NSFont.systemFont(ofSize: 52, weight: .bold), color: .white)
draw(visual, x: 72, y: 440, width: 1136, font: NSFont.systemFont(ofSize: 32), color: NSColor(red: 0.65, green: 0.71, blue: 0.99, alpha: 1))
draw(narration, x: 72, y: 180, width: 1136, font: NSFont.systemFont(ofSize: 42, weight: .semibold), color: .white)
draw(footer, x: 72, y: 42, width: 1136, font: NSFont.systemFont(ofSize: 24), color: NSColor(red: 0.58, green: 0.64, blue: 0.72, alpha: 1))
image.unlockFocus()
let tiff = image.tiffRepresentation!
let rep = NSBitmapImageRep(data: tiff)!
let png = rep.representation(using: .png, properties: [:])!
try png.write(to: URL(fileURLWithPath: output))
