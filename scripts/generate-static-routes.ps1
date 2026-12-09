$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$sourcePath = Join-Path $projectRoot "index.html"
$sourceHtml = Get-Content -Raw -LiteralPath $sourcePath

if ($sourceHtml.Contains('<base href="../" />')) {
  throw "The root index.html must not contain the nested-page base tag."
}

$routeHtml = $sourceHtml.Replace("<head>", "<head>`r`n  <base href=""../"" />")
$routeFolders = @("chats", "friends", "smails", "texting", "profile", "chat", "group", "gallery")

foreach ($folder in $routeFolders) {
  $routePath = Join-Path $projectRoot $folder
  if (-not (Test-Path -LiteralPath $routePath)) {
    New-Item -ItemType Directory -Path $routePath | Out-Null
  }
  Set-Content -LiteralPath (Join-Path $routePath "index.html") -Value $routeHtml -Encoding utf8
}

Write-Output "Generated static route pages from index.html."
