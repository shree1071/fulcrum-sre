param(
  [ValidateSet("status", "http_500", "db_timeout", "crash", "stop_redis", "recover")]
  [string]$Fault = "status",
  [string]$WorkbenchUrl = "http://127.0.0.1:8080",
  [switch]$TriggerFulcrum
)

$compose = Join-Path $PSScriptRoot "docker-compose.yml"

switch ($Fault) {
  "status" {
    docker compose -f $compose ps
    try {
      $r = Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/health" -TimeoutSec 3
      Write-Output "STOREFRONT_HEALTH=OK ($($r | ConvertTo-Json -Compress))"
    } catch {
      Write-Output "STOREFRONT_HEALTH=DOWN ($($_.Exception.Message))"
    }
    return
  }
  "crash" {
    Write-Host "[fault] Crashing fulcrum-checkout-api (exit 137)..."
    try {
      Invoke-RestMethod -Uri "http://127.0.0.1:4000/admin/fault" -Method Post -ContentType "application/json" -Body '{"mode":"crash"}' | Out-Null
    } catch {
      docker stop fulcrum-checkout-api | Out-Null
    }
  }
  "stop_redis" {
    Write-Host "[fault] Stopping fulcrum-redis..."
    docker stop fulcrum-redis | Out-Null
  }
  "recover" {
    Write-Host "[recover] Bringing Docker e-commerce stack back to healthy..."
    docker compose -f $compose up -d
    Start-Sleep -Seconds 2
    try {
      Invoke-RestMethod -Uri "http://127.0.0.1:4000/admin/fault" -Method Post -ContentType "application/json" -Body '{"mode":"healthy"}' | Out-Null
    } catch {}
  }
  default {
    Write-Host "[fault] Injecting $Fault on fulcrum-checkout-api..."
    Invoke-RestMethod -Uri "http://127.0.0.1:4000/admin/fault" -Method Post -ContentType "application/json" -Body (@{ mode = $Fault } | ConvertTo-Json) | Out-Null
  }
}

if ($TriggerFulcrum -and $Fault -ne "recover") {
  Write-Host "[fulcrum] Triggering investigation at $WorkbenchUrl/api/docker/probe..."
  try {
    $res = Invoke-RestMethod -Uri "$WorkbenchUrl/api/docker/probe" -Method Post -ContentType "application/json" -Body '{"auto_trigger":true}'
    Write-Output ($res | ConvertTo-Json -Depth 5)
  } catch {
    Write-Warning "Failed to reach Fulcrum Workbench at ${WorkbenchUrl}: $($_.Exception.Message)"
  }
}
