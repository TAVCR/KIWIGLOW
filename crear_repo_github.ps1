param(
  [Parameter(Mandatory = $true)][string]$RemoteUrl,
  [Parameter(Mandatory = $true)][string]$Token,
  [Parameter(Mandatory = $false)][string]$Visibility = "private"
)

$ErrorActionPreference = "Stop"

if ($Token.Trim().Length -eq 0) {
  Write-Error "Token vacio."
  exit 1
}

$match = [regex]::Match($RemoteUrl, 'github\.com[:/](?<owner>[^/]+)/(?<repo>[^/.]+)(?:\.git)?/?$')
if (-not $match.Success) {
  Write-Error "URL de GitHub invalida: $RemoteUrl"
  exit 1
}

$owner = $match.Groups['owner'].Value
$repo = $match.Groups['repo'].Value
$private = $true
if ($Visibility.ToLower() -eq "public") { $private = $false }

$headers = @{
  Authorization = "Bearer $Token"
  Accept = "application/vnd.github+json"
  "X-GitHub-Api-Version" = "2022-11-28"
  "User-Agent" = "kiwiglow-repo-bootstrap"
}

# Check if repository already exists.
$repoExists = $false
try {
  Invoke-RestMethod -Method Get -Uri "https://api.github.com/repos/$owner/$repo" -Headers $headers | Out-Null
  $repoExists = $true
} catch {
  $status = $_.Exception.Response.StatusCode.value__
  if ($status -ne 404) {
    Write-Error "Error verificando repo: HTTP $status"
    exit 1
  }
}

if ($repoExists) {
  Write-Host "[OK] El repositorio ya existe: $owner/$repo"
  exit 0
}

# Figure out whether to create under user or org.
$me = Invoke-RestMethod -Method Get -Uri "https://api.github.com/user" -Headers $headers
$payload = @{
  name = $repo
  private = $private
  auto_init = $false
  description = "KiwiGlow landing page"
} | ConvertTo-Json

try {
  if ($owner.ToLower() -eq $me.login.ToLower()) {
    Invoke-RestMethod -Method Post -Uri "https://api.github.com/user/repos" -Headers $headers -ContentType "application/json" -Body $payload | Out-Null
  } else {
    Invoke-RestMethod -Method Post -Uri "https://api.github.com/orgs/$owner/repos" -Headers $headers -ContentType "application/json" -Body $payload | Out-Null
  }
  Write-Host "[OK] Repositorio creado: $owner/$repo"
  exit 0
} catch {
  $status = $_.Exception.Response.StatusCode.value__
  if ($status -eq 422) {
    Write-Host "[OK] Repositorio ya existe o nombre no disponible (422). Continuando..."
    exit 0
  }
  Write-Error "No se pudo crear repo: HTTP $status"
  exit 1
}
