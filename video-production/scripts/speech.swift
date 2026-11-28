import AVFoundation
import Foundation

let text = CommandLine.arguments[1]
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let voice = AVSpeechSynthesisVoice(identifier: "com.apple.ttsbundle.gryphon-neural_Simone_en-US_premium")
    ?? AVSpeechSynthesisVoice(language: "en-US")
let speech = AVSpeechUtterance(string: text)
speech.voice = voice
speech.rate = 0.43
speech.pitchMultiplier = 0.96
let synth = AVSpeechSynthesizer()
var file: AVAudioFile?
var complete = false
synth.write(speech) { buffer in
    guard let pcm = buffer as? AVAudioPCMBuffer else { return }
    if pcm.frameLength == 0 {
        complete = true
        return
    }
    do {
        if file == nil {
            file = try AVAudioFile(forWriting: output, settings: pcm.format.settings,
                commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
        }
        try file?.write(from: pcm)
    } catch {
        fputs("Speech file write failed.\n", stderr)
        exit(2)
    }
}
let deadline = Date().addingTimeInterval(22)
while !complete && Date() < deadline {
    RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.04))
}
if !complete || file == nil { exit(2) }
