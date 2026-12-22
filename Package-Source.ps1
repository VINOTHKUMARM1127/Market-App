param([string]$OutputFile = 'Door2Life-reviewed.zip')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = $PSScriptRoot
$target = Join-Path $root $OutputFile
if (Test-Path -LiteralPath $target) { throw 'Select a new output filename.' }
$privateValues = @()
$privateFile = Join-Path $root 'supabase/.env'
if (Test-Path -LiteralPath $privateFile) {
  $privateValues = @(Get-Content -LiteralPath $privateFile | Where-Object {
    $_ -match '^(R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|RAZORPAY_KEY_SECRET|RAZORPAY_KEY_ID|SUPABASE_SERVICE_ROLE_KEY|RAZORPAY_WEBHOOK_SECRET)='
  } | ForEach-Object { ($_ -split '=',2)[1].Trim() } | Where-Object { $_.Length -gt 8 })
}
function Get-ReleaseFiles([string]$Directory) {
  foreach ($item in Get-ChildItem -LiteralPath $Directory -Force) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
    if ($item.PSIsContainer) {
      if ($item.Name -notin @('node_modules','dist','build','web-build','.git','.vercel','.temp','.expo','.cache','.vscode','.idea')) {
        Get-ReleaseFiles $item.FullName
      }
    } elseif (($item.Name -notlike '.env*' -or $item.Name -eq '.env.example') -and
        $item.Name -notin @('credentials.json','google-services.json','GoogleService-Info.plist','.npmrc') -and
        $item.Extension -notin @('.zip','.pem','.p12','.jks','.keystore','.p8','.key','.log','.apk','.aab','.ipa','.bak')) {
      $item
    }
  }
}
$files = @(Get-ReleaseFiles $root)
foreach ($file in $files) {
  $source = [IO.File]::ReadAllText($file.FullName)
  foreach ($value in $privateValues) {
    if ($source.Contains($value)) { throw "Private configuration found in $($file.Name)" }
  }
}
$zip = [IO.Compression.ZipFile]::Open($target, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in $files) {
    $path = 'Door2Life/' + $file.FullName.Substring($root.Length + 1).Replace('\','/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $path) | Out-Null
  }
} finally { $zip.Dispose() }
$zip = [IO.Compression.ZipFile]::OpenRead($target)
try {
  if ($zip.Entries.Count -ne $files.Count) { throw 'Archive is incomplete.' }
  foreach ($entry in $zip.Entries) {
    if ($entry.FullName -match '/(node_modules|\.temp|dist|\.expo)/|/\.env(?!\.example$)') { throw "Unexpected file $($entry.FullName)" }
    $stream = $entry.Open()
    try { $stream.CopyTo([IO.Stream]::Null) } finally { $stream.Dispose() }
  }
  Write-Output "Verified $($zip.Entries.Count) source files."
} finally { $zip.Dispose() }
Get-FileHash -LiteralPath $target | Format-List
