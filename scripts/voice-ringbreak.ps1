# Run with PowerShell 7 on Windows with the Mandarin SAPI voices installed.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$bank = Join-Path $PSScriptRoot '../games/assets/ringbreak/radio.json'
$lines = Get-Content -LiteralPath $bank -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable
$folder = Join-Path ([System.IO.Path]::GetTempPath()) 'ringbreak-waves'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$tts = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    foreach ($key in $lines.Keys) {
        $entry = $lines[$key]
        if ($entry[0] -eq 'bot') {
            $tts.SelectVoice('Microsoft Yaoyao')
            $tts.Rate = 3
        } else {
            $tts.SelectVoice('Microsoft Kangkang')
            $tts.Rate = 2
        }
        $tts.SetOutputToWaveFile((Join-Path $folder "$key.wav"))
        $tts.Speak($entry[1].Replace(' E ', ' 伊 '))
        $tts.SetOutputToNull()
    }
} finally {
    $tts.Dispose()
}
python (Join-Path $PSScriptRoot 'encode-ringbreak.py') $folder
