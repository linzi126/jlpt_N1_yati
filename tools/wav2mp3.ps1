# Convert WAV to small MP3 using the built-in Windows Media Foundation encoder (WinRT MediaTranscoder).
# Usage: powershell.exe -NoProfile -File tools\wav2mp3.ps1 jobs.json
# jobs.json: [{ "in": "C:\\...\\a.wav", "out": "C:\\...\\a.mp3" }, ...]
param([string]$JobsFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFolder, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.AudioEncodingProperties, Windows.Media.MediaProperties, ContentType = WindowsRuntime]

$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
$asTaskOp = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$asTaskAct = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
$asTaskActP = ($ext | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' })[0]
function Await($op, [Type]$t) { $task = $asTaskOp.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(-1); $task.Result }
function AwaitProgress($op) { $task = $asTaskActP.MakeGenericMethod([double]).Invoke($null, @($op)); $null = $task.Wait(-1) }

# 32 kbps mono MP3 at 16 kHz: clear enough for speech, very small files
$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3([Windows.Media.MediaProperties.AudioEncodingQuality]::Low)
$profile.Audio = [Windows.Media.MediaProperties.AudioEncodingProperties]::CreateMp3(16000, 1, 32000)
$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder

$jobs = Get-Content -Raw -Encoding UTF8 $JobsFile | ConvertFrom-Json
foreach ($j in $jobs) {
  $src = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($j.in)) ([Windows.Storage.StorageFile])
  $dir = Await ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync([IO.Path]::GetDirectoryName($j.out))) ([Windows.Storage.StorageFolder])
  $dst = Await ($dir.CreateFileAsync([IO.Path]::GetFileName($j.out), [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
  $prep = Await ($transcoder.PrepareFileTranscodeAsync($src, $dst, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $prep.CanTranscode) { throw ("Cannot transcode " + $j.in + ": " + $prep.FailureReason) }
  AwaitProgress ($prep.TranscodeAsync())
}
Write-Output ("mp3 done " + $jobs.Count)
