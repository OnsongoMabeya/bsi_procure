$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$backupRoot = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { Join-Path $projectRoot 'backups' }
$retentionDays = if ($env:BACKUP_RETENTION_DAYS) { [int]$env:BACKUP_RETENTION_DAYS } else { 30 }
$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$targetDir = Join-Path $backupRoot $timestamp
$mysqlTemp = "/tmp/bsi-database-$timestamp.sql"
$uploadsTemp = "/tmp/bsi-uploads-$timestamp.tar.gz"

if ($retentionDays -lt 1) {
    throw 'BACKUP_RETENTION_DAYS must be a positive whole number'
}

New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
$databaseBackup = Join-Path $targetDir 'database.sql'
$uploadsBackup = Join-Path $targetDir 'uploads.tar.gz'
Push-Location $projectRoot
try {
    & docker compose exec -T mysql sh -c "MYSQL_PWD=`"`$MYSQL_ROOT_PASSWORD`" mysqldump --single-transaction --routines --triggers --user=root `"`$MYSQL_DATABASE`" > $mysqlTemp"
    if ($LASTEXITCODE -ne 0) { throw 'Database dump failed' }
    & docker compose cp "mysql:$mysqlTemp" $databaseBackup
    if ($LASTEXITCODE -ne 0) { throw 'Could not copy the database dump from the MySQL container' }
    & docker compose exec -T mysql rm -f $mysqlTemp
    if ($LASTEXITCODE -ne 0) { throw 'Could not remove the temporary database dump' }

    & docker compose exec -T backend tar -czf $uploadsTemp -C /app uploads
    if ($LASTEXITCODE -ne 0) { throw 'Uploaded-file archive failed' }
    & docker compose cp "backend:$uploadsTemp" $uploadsBackup
    if ($LASTEXITCODE -ne 0) { throw 'Could not copy the uploaded-file archive from the backend container' }
    & docker compose exec -T backend sh -c "tar -tzf '$uploadsTemp' > /dev/null"
    if ($LASTEXITCODE -ne 0) { throw 'Uploaded-file archive verification failed' }
    & docker compose exec -T backend rm -f $uploadsTemp
    if ($LASTEXITCODE -ne 0) { throw 'Could not remove the temporary uploaded-file archive' }

    if (!(Test-Path $databaseBackup) -or (Get-Item $databaseBackup).Length -eq 0) {
        throw 'Database backup is empty'
    }
    if (!(Test-Path $uploadsBackup) -or (Get-Item $uploadsBackup).Length -eq 0) {
        throw 'Uploaded-file backup is empty'
    }
    $cutoff = (Get-Date).AddDays(-$retentionDays)
    Get-ChildItem -Path $backupRoot -Directory |
        Where-Object { $_.Name -match '^20\d{6}_\d{6}$' -and $_.LastWriteTime -lt $cutoff } |
        Remove-Item -Recurse -Force

    Write-Output "Backup completed and verified: $targetDir"
}
finally {
    & docker compose exec -T mysql rm -f $mysqlTemp 2>$null
    & docker compose exec -T backend rm -f $uploadsTemp 2>$null
    Pop-Location
}
