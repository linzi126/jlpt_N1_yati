# Synthesize Japanese text to WAV with built-in Windows (WinRT OneCore) voices.
# Usage: powershell.exe -NoProfile -File tools\tts.ps1 jobs.json
# jobs.json: [{ "text": "...", "voice": "Ichiro", "out": "absolute-path.wav" }, ...]
param([string]$JobsFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(-1); $task.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$jobs = Get-Content -Raw -Encoding UTF8 $JobsFile | ConvertFrom-Json
foreach ($j in $jobs) {
  $v = $voices | Where-Object { $_.DisplayName -like ('*' + $j.voice + '*') } | Select-Object -First 1
  if (-not $v) { throw "Voice not found: $($j.voice)" }
  $synth.Voice = $v
  $stream = Await ($synth.SynthesizeTextToStreamAsync($j.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $null = Await ($reader.LoadAsync($size)) ([UInt32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes($j.out, $bytes)
}
Write-Output ("done " + $jobs.Count)
